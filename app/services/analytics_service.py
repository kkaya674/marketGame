"""Analytics service - market data aggregation and reporting."""

from typing import Dict, List, Optional

from sqlalchemy import and_, or_
from sqlalchemy.orm import Session

from app.models import Bid, Game, Generator, MarketResult, Player, Transaction
from app.services.bid_service import bid_blocks

ACCEPTED_STATUSES = ("accepted", "partially_filled")


class AnalyticsService:
    """Provide analytics and visualization data for market results."""

    def __init__(self, db: Session):
        self.db = db

    # ------------------------------------------------------------------
    # Clearing results
    # ------------------------------------------------------------------
    def get_market_clearing_results(
        self, game_id: int, turn: int, hour: int
    ) -> Optional[Dict]:
        """Get market clearing results for a specific turn/hour."""
        result = (
            self.db.query(MarketResult)
            .filter(
                and_(
                    MarketResult.game_id == game_id,
                    MarketResult.turn == turn,
                    MarketResult.hour == hour,
                    MarketResult.market_type == "day_ahead",
                )
            )
            .first()
        )
        if not result:
            return None
        return {
            "turn": result.turn,
            "hour": result.hour,
            "clearing_price": result.clearing_price,
            "demand_forecast": result.demand_forecast,
            "demand_actual": result.demand_actual,
            "total_accepted_generation": result.total_accepted_generation,
            "market_type": result.market_type,
        }

    def get_turn_results(self, game_id: int, turn: int) -> List[Dict]:
        """Get all hourly clearing outcomes for a turn sorted by hour."""
        results = (
            self.db.query(MarketResult)
            .filter(
                MarketResult.game_id == game_id,
                MarketResult.turn == turn,
                MarketResult.market_type == "day_ahead",
            )
            .order_by(MarketResult.hour.asc())
            .all()
        )
        return [
            {
                "hour": r.hour,
                "clearing_price": r.clearing_price,
                "demand_forecast": r.demand_forecast,
                "demand_actual": r.demand_actual,
                "total_accepted_generation": r.total_accepted_generation,
            }
            for r in results
        ]

    # ------------------------------------------------------------------
    # Merit order
    # ------------------------------------------------------------------
    def get_merit_order_curve(
        self, game_id: int, turn: int, hour: int
    ) -> Optional[Dict]:
        """Get merit order curve data with bid stack and cumulative quantities."""
        bids = (
            self.db.query(Bid)
            .filter(
                and_(
                    Bid.game_id == game_id,
                    or_(Bid.turn == turn, Bid.turn.is_(None)),
                    Bid.delivery_start <= hour,
                    Bid.delivery_end >= hour,
                    Bid.market_type == "day_ahead",
                    Bid.status != "cancelled",
                )
            )
            .order_by(Bid.id.asc())
            .all()
        )
        if not bids:
            return None

        generators = {
            g.id: g.name
            for g in self.db.query(Generator)
            .filter(Generator.game_id == game_id)
            .all()
        }

        bid_list = []
        for bid in bids:
            if bid.generator_id not in generators:
                continue
            blocks = bid_blocks(bid)
            remaining_accepted = float(bid.accepted_quantity or 0.0)
            for block_idx, block in enumerate(blocks):
                quantity = float(block["quantity_mw"])
                accepted_for_block = min(max(remaining_accepted, 0.0), quantity)
                remaining_accepted -= accepted_for_block
                bid_list.append(
                    {
                        "price": float(block["price_eur_per_mwh"]),
                        "quantity": quantity,
                        "generator": generators[bid.generator_id],
                        "status": bid.status,
                        "accepted_quantity": accepted_for_block,
                        "cumulative_quantity": 0.0,
                        "_sort": (float(block["price_eur_per_mwh"]), bid.id, block_idx),
                    }
                )

        bid_list.sort(key=lambda x: x["_sort"])
        cumulative = 0.0
        for bid_item in bid_list:
            cumulative += bid_item["quantity"]
            bid_item["cumulative_quantity"] = cumulative
            del bid_item["_sort"]

        result = self.get_market_clearing_results(game_id, turn, hour)
        mcp = result["clearing_price"] if result else 0.0
        demand_forecast = result["demand_forecast"] if result else 0.0
        demand_actual = result["demand_actual"] if result and result["demand_actual"] is not None else 0.0
        clearing_quantity = (
            result["total_accepted_generation"]
            if result
            else sum(b["accepted_quantity"] for b in bid_list)
        )

        return {
            "turn": turn,
            "hour": hour,
            "bids": bid_list,
            "mcp": mcp,
            "demand_forecast": demand_forecast,
            "demand_actual": demand_actual,
            "clearing_quantity": clearing_quantity,
        }

    # ------------------------------------------------------------------
    # Price history
    # ------------------------------------------------------------------
    def get_price_history(self, game_id: int, turns_back: int = 10) -> List[Dict]:
        """Get price history for the most recent ``turns_back`` processed turns."""
        game = self.db.query(Game).filter(Game.id == game_id).first()
        if not game:
            return []

        current_turn = int(game.current_turn or 0)
        if game.last_processed_turn is not None:
            last_processed = int(game.last_processed_turn)
        elif game.status == "completed":
            last_processed = current_turn
        else:
            last_processed = max(0, current_turn - 1)

        if last_processed <= 0 or turns_back <= 0:
            return []

        start_turn = max(1, last_processed - turns_back + 1)
        results = (
            self.db.query(MarketResult)
            .filter(
                and_(
                    MarketResult.game_id == game_id,
                    MarketResult.turn >= start_turn,
                    MarketResult.turn <= last_processed,
                    MarketResult.market_type == "day_ahead",
                )
            )
            .order_by(MarketResult.turn.asc(), MarketResult.hour.asc())
            .all()
        )
        return [
            {
                "turn": result.turn,
                "hour": result.hour,
                "mcp": result.clearing_price,
                "demand_forecast": result.demand_forecast,
                "demand_actual": result.demand_actual,
                "generation_accepted": result.total_accepted_generation,
            }
            for result in results
        ]

    # ------------------------------------------------------------------
    # Player performance
    # ------------------------------------------------------------------
    def get_player_performance(self, game_id: int, player_id: int) -> Optional[Dict]:
        """Calculate player performance metrics (accepted + partially filled)."""
        player = (
            self.db.query(Player)
            .filter(and_(Player.id == player_id, Player.game_id == game_id))
            .first()
        )
        if not player:
            return None

        transactions = (
            self.db.query(Transaction)
            .filter(
                and_(
                    Transaction.player_id == player_id,
                    Transaction.game_id == game_id,
                )
            )
            .all()
        )
        total_revenue = sum(
            t.amount for t in transactions if t.transaction_type == "market_revenue"
        )
        total_costs = sum(
            abs(t.amount)
            for t in transactions
            if t.transaction_type in ("variable_cost", "fixed_cost", "startup_cost")
        )

        all_bids = (
            self.db.query(Bid)
            .filter(and_(Bid.player_id == player_id, Bid.game_id == game_id))
            .all()
        )
        total_bids = len(all_bids)
        accepted_bids = [b for b in all_bids if b.status in ACCEPTED_STATUSES]
        acceptance_rate = (len(accepted_bids) / total_bids * 100.0) if total_bids > 0 else 0.0

        player_generation = sum(float(b.accepted_quantity or 0.0) for b in accepted_bids)
        all_bids_game = self.db.query(Bid).filter(Bid.game_id == game_id).all()
        total_generation = sum(
            float(b.accepted_quantity or 0.0)
            for b in all_bids_game
            if b.status in ACCEPTED_STATUSES
        )
        market_share_pct = (
            (player_generation / total_generation * 100.0) if total_generation > 0 else 0.0
        )

        return {
            "player_id": player_id,
            "player_name": player.company_name,
            "cash_balance": float(player.cash_balance or 0.0),
            "cumulative_profit": float(player.cumulative_profit or 0.0),
            "total_revenue": float(total_revenue),
            "total_costs": float(total_costs),
            "net_profit": float(total_revenue - total_costs),
            "bids_submitted": total_bids,
            "bids_accepted": len(accepted_bids),
            "acceptance_rate": acceptance_rate,
            "market_share_pct": market_share_pct,
            "total_generation_mwh": player_generation,
        }

    def get_leaderboard(self, game_id: int, sort_by: str = "cash_balance") -> List[Dict]:
        """Get player leaderboard ranked by metric."""
        valid_sorts = ("cash_balance", "cumulative_profit", "market_share")
        if sort_by not in valid_sorts:
            sort_by = "cash_balance"

        players = self.db.query(Player).filter(Player.game_id == game_id).all()
        leaderboard = []
        for player in players:
            perf = self.get_player_performance(game_id, player.id)
            if perf:
                leaderboard.append(perf)

        sort_keys = {
            "cash_balance": lambda x: x["cash_balance"],
            "cumulative_profit": lambda x: x["cumulative_profit"],
            "market_share": lambda x: x["market_share_pct"],
        }
        leaderboard.sort(key=sort_keys[sort_by], reverse=True)

        for rank, entry in enumerate(leaderboard, 1):
            entry["rank"] = rank
            entry["metric"] = sort_by

        return leaderboard

    # ------------------------------------------------------------------
    # System stats
    # ------------------------------------------------------------------
    def get_system_statistics(self, game_id: int) -> Dict:
        """Calculate system-wide statistics for a game."""
        results = (
            self.db.query(MarketResult)
            .filter(
                and_(
                    MarketResult.game_id == game_id,
                    MarketResult.market_type == "day_ahead",
                )
            )
            .all()
        )
        if not results:
            return {
                "total_energy_traded_mwh": 0.0,
                "average_mcp": 0.0,
                "min_mcp": 0.0,
                "max_mcp": 0.0,
                "total_market_clears": 0,
                "total_turns_cleared": 0,
                "demand_met_pct": 0.0,
            }

        total_energy = sum(float(r.total_accepted_generation or 0.0) for r in results)
        prices = [
            float(r.clearing_price)
            for r in results
            if r.clearing_price is not None
        ]
        average_mcp = sum(prices) / len(prices) if prices else 0.0
        min_mcp = min(prices) if prices else 0.0
        max_mcp = max(prices) if prices else 0.0

        demand_met_count = sum(
            1
            for r in results
            if float(r.total_accepted_generation or 0.0) + 1e-6
            >= float(r.demand_actual or 0.0)
        )
        demand_met_pct = (demand_met_count / len(results) * 100.0) if results else 0.0

        return {
            "total_energy_traded_mwh": total_energy,
            "average_mcp": average_mcp,
            "min_mcp": min_mcp,
            "max_mcp": max_mcp,
            "total_market_clears": len(results),
            "total_turns_cleared": len(set(r.turn for r in results)),
            "demand_met_pct": demand_met_pct,
        }
