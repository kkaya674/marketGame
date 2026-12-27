"""Tests for bid submission service."""

import pytest
from decimal import Decimal
from sqlalchemy.orm import Session

from app.models import Bid, Player, Generator, Game, User, Bus
from app.schemas import BidBlockSchema, BidSubmitSchema
from app.services.bid_service import BidService
from app.db.database import Base, engine


@pytest.fixture
def bid_service(test_db: Session) -> BidService:
    """Create BidService instance with test database."""
    return BidService(db=test_db)


class TestBidValidation:
    """Test bid validation logic."""

    def test_bid_blocks_total_quantity_exceeds_capacity(self, test_db: Session, bid_service: BidService):
        """Bid blocks total quantity should not exceed generator capacity."""
        # Setup: Create game, player, generator
        game = Game(name="Test Game", max_turns=5, status="in_progress", current_turn=1, created_by=1)
        test_db.add(game)
        test_db.flush()

        player = Player(game_id=game.id, user_id=1, company_name="Test Co", role="genco", cash_balance=1000000)
        test_db.add(player)
        test_db.flush()

        bus = Bus(game_id=game.id, name="Bus 1", zone="Zone A", voltage_kv=110)
        test_db.add(bus)
        test_db.flush()

        generator = Generator(game_id=game.id, bus_id=bus.id, player_id=player.id, name="TestGen", gen_type="Coal", capacity_mw=100, marginal_cost=30)
        test_db.add(generator)
        test_db.commit()

        # Act: Try to submit bid with total quantity > capacity
        bid_blocks = [
            {"quantity_mw": 80, "price_eur_per_mwh": 30},
            {"quantity_mw": 50, "price_eur_per_mwh": 35},  # Total = 130 MW > 100 capacity
        ]

        # Assert: Should raise validation error
        with pytest.raises(ValueError, match="Total bid quantity.*exceeds generator capacity"):
            bid_service.submit_bid(
                player_id=player.id,
                generator_id=generator.id,
                market_type="day_ahead",
                blocks=bid_blocks,
                delivery_hour=1,
            )

    def test_bid_blocks_in_ascending_price_order(self, test_db: Session, bid_service: BidService):
        """Bid blocks must be in ascending price order (merit order requirement)."""
        # Setup
        game = Game(name="Test Game", max_turns=5, status="in_progress", current_turn=1, created_by=1)
        test_db.add(game)
        test_db.flush()

        player = Player(game_id=game.id, user_id=1, company_name="Test Co", role="genco", cash_balance=1000000)
        test_db.add(player)
        test_db.flush()

        bus = Bus(game_id=game.id, name="Bus 1", zone="Zone A", voltage_kv=110)
        test_db.add(bus)
        test_db.flush()

        generator = Generator(game_id=game.id, bus_id=bus.id, player_id=player.id, name="TestGen", gen_type="Coal", capacity_mw=100, marginal_cost=30)
        test_db.add(generator)
        test_db.commit()

        # Act: Submit bid blocks NOT in ascending order
        bid_blocks = [
            {"quantity_mw": 50, "price_eur_per_mwh": 40},  # First block at 40
            {"quantity_mw": 50, "price_eur_per_mwh": 30},  # Second block at 30 - WRONG ORDER
        ]

        # Assert: Should raise validation error
        with pytest.raises(ValueError, match="Blocks must be in ascending price order"):
            bid_service.submit_bid(
                player_id=player.id,
                generator_id=generator.id,
                market_type="day_ahead",
                blocks=bid_blocks,
                delivery_hour=1,
            )

    def test_bid_price_range_validation(self, test_db: Session, bid_service: BidService):
        """Bid prices must be within valid range (€0 to €500/MWh)."""
        # Setup
        game = Game(name="Test Game", max_turns=5, status="in_progress", current_turn=1, created_by=1)
        test_db.add(game)
        test_db.flush()

        player = Player(game_id=game.id, user_id=1, company_name="Test Co", role="genco", cash_balance=1000000)
        test_db.add(player)
        test_db.flush()

        bus = Bus(game_id=game.id, name="Bus 1", zone="Zone A", voltage_kv=110)
        test_db.add(bus)
        test_db.flush()

        generator = Generator(game_id=game.id, bus_id=bus.id, player_id=player.id, name="TestGen", gen_type="Coal", capacity_mw=100, marginal_cost=30)
        test_db.add(generator)
        test_db.commit()

        # Act: Submit bid with price > €500/MWh
        bid_blocks = [{"quantity_mw": 50, "price_eur_per_mwh": 600}]

        # Assert: Should raise validation error
        with pytest.raises(ValueError, match="Price.*exceeds maximum"):
            bid_service.submit_bid(
                player_id=player.id,
                generator_id=generator.id,
                market_type="day_ahead",
                blocks=bid_blocks,
                delivery_hour=1,
            )

    def test_bid_minimum_block_size(self, test_db: Session, bid_service: BidService):
        """Each bid block must be at least 1 MW."""
        # Setup
        game = Game(name="Test Game", max_turns=5, status="in_progress", current_turn=1, created_by=1)
        test_db.add(game)
        test_db.flush()

        player = Player(game_id=game.id, user_id=1, company_name="Test Co", role="genco", cash_balance=1000000)
        test_db.add(player)
        test_db.flush()

        bus = Bus(game_id=game.id, name="Bus 1", zone="Zone A", voltage_kv=110)
        test_db.add(bus)
        test_db.flush()

        generator = Generator(game_id=game.id, bus_id=bus.id, player_id=player.id, name="TestGen", gen_type="Coal", capacity_mw=100, marginal_cost=30)
        test_db.add(generator)
        test_db.commit()

        # Act: Submit bid with block < 1 MW
        bid_blocks = [{"quantity_mw": 0.5, "price_eur_per_mwh": 30}]

        # Assert: Should raise validation error
        with pytest.raises(ValueError, match="Quantity must be at least 1 MW"):
            bid_service.submit_bid(
                player_id=player.id,
                generator_id=generator.id,
                market_type="day_ahead",
                blocks=bid_blocks,
                delivery_hour=1,
            )

    def test_bid_maximum_blocks_per_bid(self, test_db: Session, bid_service: BidService):
        """Maximum 10 blocks per bid to prevent complexity."""
        # Setup
        game = Game(name="Test Game", max_turns=5, status="in_progress", current_turn=1, created_by=1)
        test_db.add(game)
        test_db.flush()

        player = Player(game_id=game.id, user_id=1, company_name="Test Co", role="genco", cash_balance=1000000)
        test_db.add(player)
        test_db.flush()

        bus = Bus(game_id=game.id, name="Bus 1", zone="Zone A", voltage_kv=110)
        test_db.add(bus)
        test_db.flush()

        generator = Generator(game_id=game.id, bus_id=bus.id, player_id=player.id, name="TestGen", gen_type="Coal", capacity_mw=100, marginal_cost=30)
        test_db.add(generator)
        test_db.commit()

        # Act: Submit bid with 11 blocks
        bid_blocks = [
            {"quantity_mw": 1, "price_eur_per_mwh": 20 + i}
            for i in range(11)
        ]

        # Assert: Should raise validation error
        with pytest.raises(ValueError, match="maximum.*10 blocks"):
            bid_service.submit_bid(
                player_id=player.id,
                generator_id=generator.id,
                market_type="day_ahead",
                blocks=bid_blocks,
                delivery_hour=1,
            )


class TestBidSubmission:
    """Test successful bid submission."""

    def test_submit_valid_bid(self, test_db: Session, bid_service: BidService):
        """Submit a valid multi-block bid successfully."""
        # Setup
        game = Game(name="Test Game", max_turns=5, status="in_progress", current_turn=1, created_by=1)
        test_db.add(game)
        test_db.flush()

        player = Player(game_id=game.id, user_id=1, company_name="Test Co", role="genco", cash_balance=1000000)
        test_db.add(player)
        test_db.flush()

        bus = Bus(game_id=game.id, name="Bus 1", zone="Zone A", voltage_kv=110)
        test_db.add(bus)
        test_db.flush()

        generator = Generator(game_id=game.id, bus_id=bus.id, player_id=player.id, name="TestGen", gen_type="Coal", capacity_mw=100, marginal_cost=30)
        test_db.add(generator)
        test_db.commit()

        # Act: Submit valid bid
        bid_blocks = [
            {"quantity_mw": 50, "price_eur_per_mwh": 30},
            {"quantity_mw": 50, "price_eur_per_mwh": 35},
        ]

        bid = bid_service.submit_bid(
            player_id=player.id,
            generator_id=generator.id,
            market_type="day_ahead",
            blocks=bid_blocks,
            delivery_hour=1,
        )

        # Assert: Bid created with correct properties
        assert bid is not None
        assert bid.generator_id == generator.id
        assert bid.player_id == player.id
        assert bid.status == "active"
        assert bid.delivery_end == 1
        assert len(bid.bid_blocks_list) == 2
        assert bid.bid_blocks_list[0]["quantity_mw"] == 50
        assert bid.bid_blocks_list[0]["price_eur_per_mwh"] == 30

    def test_submit_bid_replaces_existing(self, test_db: Session, bid_service: BidService):
        """Submitting new bid for same generator/hour replaces previous bid."""
        # Setup
        game = Game(name="Test Game", max_turns=5, status="in_progress", current_turn=1, created_by=1)
        test_db.add(game)
        test_db.flush()

        player = Player(game_id=game.id, user_id=1, company_name="Test Co", role="genco", cash_balance=1000000)
        test_db.add(player)
        test_db.flush()

        bus = Bus(game_id=game.id, name="Bus 1", zone="Zone A", voltage_kv=110)
        test_db.add(bus)
        test_db.flush()

        generator = Generator(game_id=game.id, bus_id=bus.id, player_id=player.id, name="TestGen", gen_type="Coal", capacity_mw=100, marginal_cost=30)
        test_db.add(generator)
        test_db.commit()

        # Act: Submit first bid
        bid1_blocks = [{"quantity_mw": 50, "price_eur_per_mwh": 30}]
        bid1 = bid_service.submit_bid(
            player_id=player.id,
            generator_id=generator.id,
            market_type="day_ahead",
            blocks=bid1_blocks,
            delivery_hour=1,
        )
        bid1_id = bid1.id

        # Submit second bid for same generator/hour
        bid2_blocks = [{"quantity_mw": 75, "price_eur_per_mwh": 35}]
        bid2 = bid_service.submit_bid(
            player_id=player.id,
            generator_id=generator.id,
            market_type="day_ahead",
            blocks=bid2_blocks,
            delivery_hour=1,
        )

        # Assert: New bid replaces old one
        assert bid2.id != bid1_id
        assert bid2.bid_blocks_list[0]["quantity_mw"] == 75
        old_bid = test_db.query(Bid).filter(Bid.id == bid1_id).first()
        assert old_bid.status == "cancelled"


class TestBulkBidService:
    """Service-level tests for BidService.bulk_submit transaction handling."""

    @staticmethod
    def _make_world(test_db: Session):
        game = Game(
            name="Bulk Service Game",
            max_turns=3,
            status="in_progress",
            current_turn=1,
            created_by=1,
        )
        test_db.add(game)
        test_db.flush()

        player = Player(
            game_id=game.id,
            user_id=1,
            company_name="Bulk Co",
            role="genco",
            cash_balance=1000000,
        )
        test_db.add(player)
        test_db.flush()

        bus = Bus(game_id=game.id, name="Bus 1", zone="Zone A", voltage_kv=110)
        test_db.add(bus)
        test_db.flush()

        generator = Generator(
            game_id=game.id,
            bus_id=bus.id,
            player_id=player.id,
            name="BulkGen",
            gen_type="Gas",
            capacity_mw=100,
            marginal_cost=30,
        )
        test_db.add(generator)
        test_db.commit()
        return game, player, generator

    def test_bulk_submit_commit_false_flushes_and_can_be_rolled_back(
        self, test_db: Session, bid_service: BidService
    ):
        _game, player, generator = self._make_world(test_db)

        result = bid_service.bulk_submit(
            player_id=player.id,
            generator_id=generator.id,
            market_type="day_ahead",
            rows=[
                {
                    "delivery_hour": 1,
                    "blocks": [{"quantity_mw": 50, "price_eur_per_mwh": 30}],
                }
            ],
            commit=False,
        )

        assert result["cancelled"] == []
        assert [bid.delivery_end for bid in result["saved"]] == [1]
        assert result["saved"][0].id is not None  # flushed, not committed
        assert test_db.query(Bid).filter(Bid.player_id == player.id).count() == 1

        test_db.rollback()
        assert test_db.query(Bid).count() == 0

    def test_bulk_submit_rolls_back_all_mutations_when_a_later_row_fails(
        self, test_db: Session, bid_service: BidService, monkeypatch
    ):
        _game, player, generator = self._make_world(test_db)
        existing = bid_service.submit_bid(
            player_id=player.id,
            generator_id=generator.id,
            market_type="day_ahead",
            blocks=[{"quantity_mw": 40, "price_eur_per_mwh": 20}],
            delivery_hour=3,
        )
        existing_id = existing.id
        original_submit = BidService.submit_bid

        def flaky_submit(self, *args, **kwargs):
            flaky_submit.calls += 1
            if flaky_submit.calls == 2:
                raise RuntimeError("simulated database failure")
            return original_submit(self, *args, **kwargs)

        flaky_submit.calls = 0
        monkeypatch.setattr(BidService, "submit_bid", flaky_submit)

        with pytest.raises(RuntimeError, match="simulated database failure"):
            bid_service.bulk_submit(
                player_id=player.id,
                generator_id=generator.id,
                market_type="day_ahead",
                rows=[
                    {
                        "delivery_hour": 1,
                        "blocks": [{"quantity_mw": 50, "price_eur_per_mwh": 30}],
                    },
                    {
                        "delivery_hour": 2,
                        "blocks": [{"quantity_mw": 50, "price_eur_per_mwh": 35}],
                    },
                ],
                cancel_hours=[3],  # would cancel the existing bid before rows are saved
                commit=True,
            )

        test_db.expire_all()
        remaining = test_db.query(Bid).all()
        # The first saved row and the explicit cancellation were both rolled back.
        assert [bid.id for bid in remaining] == [existing_id]
        assert remaining[0].status == "active"
