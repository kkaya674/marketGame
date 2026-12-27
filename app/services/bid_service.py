"""Bid submission service for market bidding logic."""

import json
import math
from datetime import datetime
from typing import Any, Dict, List, Optional, Set

from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.models import Bid, Game, Generator, Player
from app.schemas import BidBlockSchema, BidInfo


def bid_blocks(bid: Bid) -> List[Dict[str, float]]:
    """Safely return a bid's deserialized block list."""
    try:
        blocks = bid.bid_blocks_list
    except (TypeError, ValueError):
        return []
    if not isinstance(blocks, list):
        return []
    normalized: List[Dict[str, float]] = []
    for block in blocks:
        if isinstance(block, dict):
            normalized.append(
                {
                    "quantity_mw": float(block.get("quantity_mw", 0.0)),
                    "price_eur_per_mwh": float(block.get("price_eur_per_mwh", 0.0)),
                }
            )
    return normalized


def bid_to_info(bid: Bid) -> BidInfo:
    """Serialize a Bid ORM object to the API BidInfo contract shape."""
    generator_name = ""
    if bid.generator is not None and bid.generator.name:
        generator_name = bid.generator.name
    return BidInfo(
        id=bid.id,
        game_id=bid.game_id,
        player_id=bid.player_id,
        generator_id=bid.generator_id,
        generator_name=generator_name,
        market_type=bid.market_type,
        delivery_hour=int(bid.delivery_end or bid.delivery_start or 0),
        delivery_start=bid.delivery_start,
        delivery_end=bid.delivery_end,
        blocks=[BidBlockSchema(**block) for block in bid_blocks(bid)],
        accepted_quantity=float(bid.accepted_quantity or 0.0),
        status=bid.status,
        submitted_at=bid.submitted_at,
    )


class BidService:
    """Service for handling bid submission, modification, and cancellation."""

    MAX_BULK_ROWS = 24

    def __init__(self, db: Session):
        """Initialize with database session."""
        self.db = db

    # ------------------------------------------------------------------
    # Submit
    # ------------------------------------------------------------------
    def submit_bid(
        self,
        player_id: int,
        generator_id: int,
        market_type: str,
        blocks: List[Any],
        delivery_hour: int,
        commit: bool = True,
    ) -> Bid:
        """Submit a new bid or replace an existing active bid for the same generator/hour."""
        normalized_blocks = self._normalize_blocks(blocks)
        generator = self._validate_bid(
            player_id, generator_id, market_type, normalized_blocks, delivery_hour
        )

        game = self.db.query(Game).filter(Game.id == generator.game_id).first()
        if not game:  # pragma: no cover - FK guarantees game
            raise ValueError("Game not found")
        if game.status != "in_progress":
            raise ValueError("Game is not in progress")
        if generator.status != "online":
            raise ValueError(
                f"Generator {generator.name} is not online (status: {generator.status})"
            )

        turn = int(game.current_turn or 0)

        # Cancel any existing active bid for same generator/hour/turn.
        existing_bids = (
            self.db.query(Bid)
            .filter(
                Bid.game_id == generator.game_id,
                Bid.player_id == player_id,
                Bid.generator_id == generator_id,
                Bid.delivery_end == delivery_hour,
                Bid.market_type == market_type,
                Bid.status == "active",
                or_(Bid.turn == turn, Bid.turn.is_(None)),
            )
            .all()
        )
        for existing_bid in existing_bids:
            existing_bid.status = "cancelled"
        if existing_bids:
            self.db.flush()

        bid = Bid(
            game_id=generator.game_id,
            player_id=player_id,
            generator_id=generator_id,
            turn=turn,
            market_type=market_type,
            delivery_start=delivery_hour,
            delivery_end=delivery_hour,
            bid_blocks=json.dumps(normalized_blocks),
            quantity_mw=sum(b["quantity_mw"] for b in normalized_blocks),
            price_eur_per_mwh=min(b["price_eur_per_mwh"] for b in normalized_blocks),
            status="active",
            accepted_quantity=0.0,
            submitted_at=datetime.utcnow(),
        )
        self.db.add(bid)
        if commit:
            self.db.commit()
            self.db.refresh(bid)
        else:
            self.db.flush()
        return bid

    # ------------------------------------------------------------------
    # Bulk submit
    # ------------------------------------------------------------------
    def bulk_submit(
        self,
        player_id: int,
        generator_id: int,
        market_type: str,
        rows: List[Any],
        cancel_hours: Optional[List[int]] = None,
        commit: bool = True,
    ) -> Dict[str, List[Bid]]:
        """Atomically submit bulk hourly bids and cancel explicitly listed hours.

        All rows, hours, generator and game rules are validated before any
        database mutation. Each row is saved exactly like a single bid at the
        game's current turn (any superseded active bid becomes ``cancelled`` but
        is not reported in ``cancelled``). Every active bid in the current-turn
        scope matching ``cancel_hours`` is cancelled and reported in
        ``cancelled``; hours without an active bid are ignored silently.
        """
        normalized_rows = self._normalize_bulk_rows(rows)
        explicit_cancel_hours = list(cancel_hours or [])

        if len(normalized_rows) > self.MAX_BULK_ROWS:
            raise ValueError("Bulk request exceeds maximum of 24 rows")
        if not normalized_rows and not explicit_cancel_hours:
            raise ValueError("Bulk request must include at least one row or cancel hour")

        self._validate_market_type(market_type)
        generator = self._resolve_generator(player_id, generator_id)
        game = self.db.query(Game).filter(Game.id == generator.game_id).first()
        if not game:  # pragma: no cover - FK guarantees game
            raise ValueError("Game not found")

        # Explicit cancels: 1..24, duplicate values silently de-duplicated.
        cancel_set: Set[int] = set()
        for hour in explicit_cancel_hours:
            if isinstance(hour, bool) or not isinstance(hour, int):
                raise ValueError("Delivery hour must be between 1 and 24")
            self._validate_delivery_hour(hour)
            cancel_set.add(hour)

        # Validate every row before mutating anything (all-or-nothing).
        validated_rows: List[Dict[str, Any]] = []
        seen_hours: Set[int] = set()
        for raw_row in normalized_rows:
            hour = raw_row["delivery_hour"]
            self._validate_delivery_hour(hour)
            if hour in seen_hours:
                raise ValueError(f"Duplicate delivery_hour {hour} in bulk rows")
            seen_hours.add(hour)
            if hour in cancel_set:
                raise ValueError(f"delivery_hour {hour} cannot be both submitted and cancelled")
            blocks = self._normalize_blocks(raw_row["blocks"])
            self._validate_block_count(blocks)
            self._validate_block_values(generator, blocks)
            validated_rows.append({"delivery_hour": hour, "blocks": blocks})

        if validated_rows:
            if game.status != "in_progress":
                raise ValueError("Game is not in progress")
            if generator.status != "online":
                raise ValueError(
                    f"Generator {generator.name} is not online (status: {generator.status})"
                )

        turn = int(game.current_turn or 0)
        saved: List[Bid] = []
        cancelled: List[Bid] = []

        try:
            # Explicit cancellations first, ordered by delivery hour then id.
            for hour in sorted(cancel_set):
                existing_bids = (
                    self.db.query(Bid)
                    .filter(
                        Bid.game_id == generator.game_id,
                        Bid.player_id == player_id,
                        Bid.generator_id == generator_id,
                        Bid.delivery_end == hour,
                        Bid.market_type == market_type,
                        Bid.status == "active",
                        or_(Bid.turn == turn, Bid.turn.is_(None)),
                    )
                    .order_by(Bid.id.asc())
                    .all()
                )
                for existing_bid in existing_bids:
                    existing_bid.status = "cancelled"
                    cancelled.append(existing_bid)

            # Rows are submitted exactly like single bids, in delivery hour order.
            for row in sorted(validated_rows, key=lambda item: item["delivery_hour"]):
                saved.append(
                    self.submit_bid(
                        player_id=player_id,
                        generator_id=generator_id,
                        market_type=market_type,
                        blocks=row["blocks"],
                        delivery_hour=row["delivery_hour"],
                        commit=False,
                    )
                )

            if commit:
                self.db.commit()
                for bid in saved:
                    self.db.refresh(bid)
                for bid in cancelled:
                    self.db.refresh(bid)
            else:
                self.db.flush()
        except Exception:
            self.db.rollback()
            raise

        return {"saved": saved, "cancelled": cancelled}

    # ------------------------------------------------------------------
    # Cancel
    # ------------------------------------------------------------------
    def cancel_bid(self, player_id: int, bid_id: int, commit: bool = True) -> Bid:
        """Cancel an active bid owned by the player."""
        bid = self.db.query(Bid).filter(Bid.id == bid_id).first()
        if not bid:
            raise ValueError(f"Bid {bid_id} not found")
        if bid.player_id != player_id:
            raise ValueError("Player does not own this bid")
        if bid.status != "active":
            raise ValueError(f"Cannot cancel bid with status '{bid.status}'")

        bid.status = "cancelled"
        if commit:
            self.db.commit()
            self.db.refresh(bid)
        else:
            self.db.flush()
        return bid

    # ------------------------------------------------------------------
    # Modify
    # ------------------------------------------------------------------
    def modify_bid(
        self,
        player_id: int,
        bid_id: int,
        new_blocks: List[Any],
        commit: bool = True,
    ) -> Bid:
        """Validate new blocks, cancel old bid and submit a replacement."""
        existing_bid = self.db.query(Bid).filter(Bid.id == bid_id).first()
        if not existing_bid or existing_bid.player_id != player_id:
            raise ValueError("Bid not found or does not belong to player")
        if existing_bid.status != "active":
            raise ValueError(f"Cannot modify bid with status '{existing_bid.status}'")
        if existing_bid.generator_id is None:
            raise ValueError("Bid has no generator and cannot be modified")

        normalized_blocks = self._normalize_blocks(new_blocks)
        generator = self._validate_bid(
            player_id,
            existing_bid.generator_id,
            existing_bid.market_type,
            normalized_blocks,
            existing_bid.delivery_end,
        )
        game = self.db.query(Game).filter(Game.id == generator.game_id).first()
        if game and game.status != "in_progress":
            raise ValueError("Game is not in progress")
        if generator.status != "online":
            raise ValueError(
                f"Generator {generator.name} is not online (status: {generator.status})"
            )

        # All validation passed - now replace atomically.
        self.cancel_bid(player_id, bid_id, commit=False)
        new_bid = self.submit_bid(
            player_id=player_id,
            generator_id=existing_bid.generator_id,
            market_type=existing_bid.market_type,
            blocks=normalized_blocks,
            delivery_hour=existing_bid.delivery_end,
            commit=False,
        )
        if commit:
            self.db.commit()
            self.db.refresh(new_bid)
        return new_bid

    # ------------------------------------------------------------------
    # Validation helpers
    # ------------------------------------------------------------------
    @staticmethod
    def _normalize_blocks(blocks: List[Any]) -> List[Dict[str, float]]:
        normalized = []
        for block in blocks or []:
            if hasattr(block, "model_dump"):
                block = block.model_dump()
            if not isinstance(block, dict):
                raise ValueError("Each bid block must be an object")
            if "quantity_mw" not in block or "price_eur_per_mwh" not in block:
                raise ValueError("Block missing required fields (quantity_mw, price_eur_per_mwh)")
            try:
                quantity = float(block["quantity_mw"])
                price = float(block["price_eur_per_mwh"])
            except (TypeError, ValueError):
                raise ValueError("Block quantity_mw and price_eur_per_mwh must be numbers")
            if not math.isfinite(quantity) or not math.isfinite(price):
                raise ValueError("Block quantity_mw and price_eur_per_mwh must be finite numbers")
            normalized.append(
                {"quantity_mw": quantity, "price_eur_per_mwh": price}
            )
        return normalized

    @staticmethod
    def _normalize_bulk_rows(rows: Optional[List[Any]]) -> List[Dict[str, Any]]:
        """Normalize bulk rows (schema objects or dicts) without business validation."""
        normalized: List[Dict[str, Any]] = []
        for row in rows or []:
            if hasattr(row, "model_dump"):
                row = row.model_dump()
            if not isinstance(row, dict) or "delivery_hour" not in row or "blocks" not in row:
                raise ValueError("Each bulk row must include delivery_hour and blocks")
            hour = row["delivery_hour"]
            if isinstance(hour, bool) or not isinstance(hour, int):
                raise ValueError("Delivery hour must be between 1 and 24")
            normalized.append({"delivery_hour": hour, "blocks": row["blocks"]})
        return normalized

    @staticmethod
    def _validate_market_type(market_type: str) -> None:
        if market_type != "day_ahead":
            raise ValueError(
                f"Unsupported market_type '{market_type}'; only day_ahead is supported in this MVP"
            )

    @staticmethod
    def _validate_delivery_hour(delivery_hour: int) -> None:
        if not (1 <= delivery_hour <= 24):
            raise ValueError("Delivery hour must be between 1 and 24")

    @staticmethod
    def _validate_block_count(blocks: List[Dict[str, float]]) -> None:
        if not blocks:
            raise ValueError("Bid must contain at least one price block")
        if len(blocks) > 10:
            raise ValueError("Bid exceeds maximum of 10 blocks per bid")

    def _resolve_generator(self, player_id: int, generator_id: int) -> Generator:
        """Return the player's generator, enforcing existence, ownership and game scope."""
        generator = self.db.query(Generator).filter(Generator.id == generator_id).first()
        if not generator:
            raise ValueError(f"Generator {generator_id} not found")

        player = self.db.query(Player).filter(Player.id == player_id).first()
        if not player or generator.player_id != player_id:
            raise ValueError("Player does not own this generator")
        if generator.game_id != player.game_id:
            raise ValueError("Generator does not belong to this game")
        return generator

    @staticmethod
    def _validate_block_values(generator: Generator, blocks: List[Dict[str, float]]) -> None:
        """Validate per-block quantity/price rules and total per-hour capacity."""
        total_quantity = 0.0
        previous_price = -1.0
        for i, block in enumerate(blocks):
            quantity = block["quantity_mw"]
            price = block["price_eur_per_mwh"]

            if quantity < 1:
                raise ValueError(f"Block {i}: Quantity must be at least 1 MW")
            if price < 0:
                raise ValueError(f"Block {i}: Price cannot be negative")
            if price > 500:
                raise ValueError(f"Block {i}: Price {price} exceeds maximum of €500/MWh")
            if price < previous_price:
                raise ValueError(
                    f"Blocks must be in ascending price order (block {i} violates this)"
                )
            previous_price = price
            total_quantity += quantity

        if total_quantity > generator.capacity_mw:
            raise ValueError(
                f"Total bid quantity {total_quantity} MW exceeds generator capacity "
                f"{generator.capacity_mw} MW"
            )

    def _validate_bid(
        self,
        player_id: int,
        generator_id: int,
        market_type: str,
        blocks: List[Dict[str, float]],
        delivery_hour: int,
    ) -> Generator:
        """Validate bid against business rules and return the owned generator."""
        self._validate_block_count(blocks)
        self._validate_market_type(market_type)
        self._validate_delivery_hour(delivery_hour)
        generator = self._resolve_generator(player_id, generator_id)
        self._validate_block_values(generator, blocks)
        return generator
