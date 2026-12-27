"""Service-level tests for settlement, partial fills, turn costs, AI and provisioning."""

from types import SimpleNamespace

import pytest
from sqlalchemy.orm import Session

from app.models import (
    Bid,
    Bus,
    Game,
    Generator,
    Line,
    Load,
    MarketResult,
    Player,
    Transaction,
    User,
)
from app.services.ai_service import AIService
from app.services.analytics_service import AnalyticsService
from app.services.bid_service import BidService, bid_blocks
from app.services.demand_service import DemandService
from app.services.game_service import (
    DEFAULT_DEMAND_CURVE,
    GameService,
)
from app.services.market_clearing_service import MarketClearingService
from app.services.settlement_service import SettlementService
from app.services.turn_service import TurnService


def _user(db: Session, username: str) -> User:
    user = User(
        username=username,
        email=f"{username}@example.com",
        hashed_password="hash",
        role="genco",
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def _partial_game(db: Session):
    u1 = _user(db, "partial_u1")
    u2 = _user(db, "partial_u2")
    game = Game(
        name="Partial Game",
        max_turns=1,
        status="in_progress",
        current_turn=1,
        created_by=u1.id,
    )
    db.add(game)
    db.flush()
    p1 = Player(
        game_id=game.id, user_id=u1.id, company_name="Gen One", role="genco",
        cash_balance=1000000.0, cumulative_profit=0.0,
    )
    p2 = Player(
        game_id=game.id, user_id=u2.id, company_name="Gen Two", role="genco",
        cash_balance=1000000.0, cumulative_profit=0.0,
    )
    db.add_all([p1, p2])
    db.flush()
    bus = Bus(game_id=game.id, name="Bus 1", zone="Center", voltage_kv=380.0)
    db.add(bus)
    db.flush()
    gen1 = Generator(
        game_id=game.id, player_id=p1.id, bus_id=bus.id, name="Gas One",
        gen_type="Gas", capacity_mw=100.0, marginal_cost=30.0, startup_cost=0.0,
    )
    gen2 = Generator(
        game_id=game.id, player_id=p2.id, bus_id=bus.id, name="Wind Two",
        gen_type="Wind", capacity_mw=100.0, marginal_cost=25.0, startup_cost=0.0,
    )
    db.add_all([gen1, gen2])
    db.add(
        Load(
            game_id=game.id, bus_id=bus.id, hour=1, turn=1,
            demand_mw=0.0, demand_forecast_mw=60.0,
        )
    )
    db.commit()
    for obj in (game, p1, p2, gen1, gen2):
        db.refresh(obj)
    return game, p1, p2, gen1, gen2


def test_partial_fill_settlement_and_analytics(test_db: Session):
    game, p1, p2, gen1, gen2 = _partial_game(test_db)
    bids = BidService(test_db)

    # p2 cheaper (25) at 50 MW, p1 pricier (35) at 50 MW; demand is 60 MW.
    bid2 = bids.submit_bid(p2.id, gen2.id, "day_ahead", [{"quantity_mw": 50, "price_eur_per_mwh": 25}], 1)
    bid1 = bids.submit_bid(p1.id, gen1.id, "day_ahead", [{"quantity_mw": 50, "price_eur_per_mwh": 35}], 1)
    assert bid1.turn == 1 and bid2.turn == 1

    clearing = MarketClearingService(test_db, DemandService(test_db))
    result = clearing.clear_day_ahead_market(game.id, 1, 1, actual_demand=60.0)
    assert result.clearing_price == 35.0
    assert result.total_accepted_generation == 60.0
    assert result.demand_forecast == 60.0
    assert result.demand_actual == 60.0
    test_db.refresh(bid1)
    test_db.refresh(bid2)
    assert bid2.status == "accepted" and bid2.accepted_quantity == 50.0
    assert bid1.status == "partially_filled" and bid1.accepted_quantity == 10.0

    settlement = SettlementService(test_db)
    summary = settlement.settle_market(game.id, 1, 1)
    assert summary[p2.id]["revenue"] == 50.0 * 35.0
    assert summary[p2.id]["variable_cost"] == 50.0 * 25.0
    assert summary[p2.id]["net_settlement"] == 1750.0 - 1250.0
    assert summary[p1.id]["revenue"] == 10.0 * 35.0
    assert summary[p1.id]["variable_cost"] == 10.0 * 30.0
    assert summary[p1.id]["net_settlement"] == 350.0 - 300.0
    assert summary[p1.id]["fixed_cost"] == 0.0  # fixed costs are per-turn in TurnService

    test_db.refresh(p1)
    test_db.refresh(p2)
    assert p2.cash_balance == 1000500.0 and p2.cumulative_profit == 500.0
    assert p1.cash_balance == 1000050.0 and p1.cumulative_profit == 50.0

    # Transaction totals match cumulative profit; both partial and full fills counted.
    txns_p1 = test_db.query(Transaction).filter(Transaction.player_id == p1.id).all()
    txns_p2 = test_db.query(Transaction).filter(Transaction.player_id == p2.id).all()
    assert {t.transaction_type for t in txns_p1} == {"market_revenue", "variable_cost"}
    assert abs(sum(t.amount for t in txns_p1) - p1.cumulative_profit) < 1e-9
    assert abs(sum(t.amount for t in txns_p2) - p2.cumulative_profit) < 1e-9
    assert len(txns_p1) == 2 and len(txns_p2) == 2

    # Idempotency guard: settling the same hour again does nothing.
    assert settlement.settle_market(game.id, 1, 1) == {}
    test_db.refresh(p1)
    test_db.refresh(p2)
    assert p1.cash_balance == 1000050.0 and p2.cash_balance == 1000500.0
    assert test_db.query(Transaction).filter(Transaction.player_id == p1.id).count() == 2
    assert test_db.query(Transaction).filter(Transaction.player_id == p2.id).count() == 2

    # Analytics: partially_filled counts as accepted for bids/generation/share.
    analytics = AnalyticsService(test_db)
    perf1 = analytics.get_player_performance(game.id, p1.id)
    perf2 = analytics.get_player_performance(game.id, p2.id)
    assert perf1["bids_submitted"] == 1 and perf1["bids_accepted"] == 1
    assert perf1["acceptance_rate"] == 100.0
    assert perf1["total_generation_mwh"] == 10.0
    assert abs(perf1["market_share_pct"] - (10.0 / 60.0 * 100.0)) < 1e-9
    assert perf1["total_revenue"] == 350.0 and perf1["total_costs"] == 300.0
    assert perf1["net_profit"] == 50.0
    assert perf1["cumulative_profit"] == 50.0
    assert perf2["total_generation_mwh"] == 50.0
    assert abs(perf2["market_share_pct"] - (50.0 / 60.0 * 100.0)) < 1e-9

    lb = analytics.get_leaderboard(game.id, "cash_balance")
    assert [e["player_id"] for e in lb] == [p2.id, p1.id]
    assert [e["rank"] for e in lb] == [1, 2]
    assert all(e["metric"] == "cash_balance" for e in lb)
    assert [e["player_id"] for e in analytics.get_leaderboard(game.id, "market_share")] == [p2.id, p1.id]
    assert [e["player_id"] for e in analytics.get_leaderboard(game.id, "cumulative_profit")] == [p2.id, p1.id]
    fallback = analytics.get_leaderboard(game.id, "not_a_metric")
    assert all(e["metric"] == "cash_balance" for e in fallback)

    stats = analytics.get_system_statistics(game.id)
    assert stats["total_energy_traded_mwh"] == 60.0
    assert stats["average_mcp"] == 35.0
    assert stats["min_mcp"] == 35.0 and stats["max_mcp"] == 35.0
    assert stats["total_market_clears"] == 1 and stats["total_turns_cleared"] == 1
    assert stats["demand_met_pct"] == 100.0

    turn_results = analytics.get_turn_results(game.id, 1)
    assert len(turn_results) == 1 and turn_results[0]["hour"] == 1
    assert analytics.get_market_clearing_results(game.id, 1, 1)["market_type"] == "day_ahead"
    assert analytics.get_market_clearing_results(game.id, 1, 2) is None

    merit = analytics.get_merit_order_curve(game.id, 1, 1)
    assert [b["price"] for b in merit["bids"]] == [25.0, 35.0]
    assert [b["generator"] for b in merit["bids"]] == ["Wind Two", "Gas One"]
    assert [b["accepted_quantity"] for b in merit["bids"]] == [50.0, 10.0]
    assert [b["cumulative_quantity"] for b in merit["bids"]] == [50.0, 100.0]
    assert merit["mcp"] == 35.0 and merit["clearing_quantity"] == 60.0
    assert merit["demand_forecast"] == 60.0 and merit["demand_actual"] == 60.0
    assert merit["bids"][0]["status"] == "accepted"
    assert merit["bids"][1]["status"] == "partially_filled"

    # Price history: empty before a processed turn marker, then returns the turn.
    assert analytics.get_price_history(game.id, turns_back=10) == []
    game.last_processed_turn = 1
    test_db.commit()
    history = analytics.get_price_history(game.id, turns_back=10)
    assert len(history) == 1
    assert history[0]["turn"] == 1 and history[0]["hour"] == 1
    assert history[0]["mcp"] == 35.0 and history[0]["generation_accepted"] == 60.0
    assert analytics.get_price_history(99999) == []

    # Missing games / players behave cleanly
    assert analytics.get_system_statistics(99999) == {
        "total_energy_traded_mwh": 0.0,
        "average_mcp": 0.0,
        "min_mcp": 0.0,
        "max_mcp": 0.0,
        "total_market_clears": 0,
        "total_turns_cleared": 0,
        "demand_met_pct": 0.0,
    }
    assert analytics.get_leaderboard(99999) == []
    assert analytics.get_player_performance(game.id, 99999) is None
    assert analytics.get_merit_order_curve(game.id, 1, 9) is None


def test_startup_cost_only_at_hour_one_once_per_generator(test_db: Session):
    user = _user(test_db, "startup_user")
    game = Game(
        name="Startup Game", max_turns=2, status="in_progress",
        current_turn=2, created_by=user.id,
    )
    test_db.add(game)
    test_db.flush()
    player = Player(
        game_id=game.id, user_id=user.id, company_name="Startup Co", role="genco",
        cash_balance=1000000.0, cumulative_profit=0.0,
    )
    test_db.add(player)
    test_db.flush()
    bus = Bus(game_id=game.id, name="Bus 1", zone="Center", voltage_kv=380.0)
    test_db.add(bus)
    test_db.flush()
    gen = Generator(
        game_id=game.id, player_id=player.id, bus_id=bus.id, name="Peaker",
        gen_type="Gas", capacity_mw=100.0, marginal_cost=30.0, startup_cost=500.0,
    )
    test_db.add(gen)
    for hour in (1, 2):
        test_db.add(
            Load(
                game_id=game.id, bus_id=bus.id, hour=hour, turn=2,
                demand_mw=0.0, demand_forecast_mw=10.0,
            )
        )
    test_db.commit()
    test_db.refresh(game)
    test_db.refresh(player)
    test_db.refresh(gen)

    bids = BidService(test_db)
    clearing = MarketClearingService(test_db, DemandService(test_db))
    settlement = SettlementService(test_db)

    # Hour 1: accepted 10 MW @ 40 -> revenue 400, var 300, startup 500 => net -400
    bids.submit_bid(player.id, gen.id, "day_ahead", [{"quantity_mw": 10, "price_eur_per_mwh": 40}], 1)
    clearing.clear_day_ahead_market(game.id, 2, 1, actual_demand=10.0)
    settlement.settle_market(game.id, 2, 1)
    test_db.refresh(player)
    assert player.cash_balance == 999600.0
    assert player.cumulative_profit == -400.0

    # Hour 2: startup cost must NOT be charged again.
    bids.submit_bid(player.id, gen.id, "day_ahead", [{"quantity_mw": 10, "price_eur_per_mwh": 40}], 2)
    clearing.clear_day_ahead_market(game.id, 2, 2, actual_demand=10.0)
    settlement.settle_market(game.id, 2, 2)
    test_db.refresh(player)
    assert player.cash_balance == 999700.0
    assert player.cumulative_profit == -300.0
    startup_txns = (
        test_db.query(Transaction)
        .filter(Transaction.player_id == player.id, Transaction.transaction_type == "startup_cost")
        .all()
    )
    assert len(startup_txns) == 1
    assert startup_txns[0].amount == -500.0 and startup_txns[0].hour == 1


def test_turn_service_fixed_costs_once_completion_and_demand_updates(test_db: Session, monkeypatch):
    # No random maintenance so costs are deterministic.
    monkeypatch.setattr("app.services.turn_service.random.random", lambda: 0.99)
    u1 = _user(test_db, "turn_u1")
    u2 = _user(test_db, "turn_u2")
    service = GameService(test_db)
    game = service.create_game(
        u1.id, SimpleNamespace(name="Turn Game", max_turns=2, network_config=None)
    )
    p1 = service.add_human_player(game, u1.id, "Gen A", "genco")
    p2 = service.add_human_player(game, u2.id, "Gen B", "genco")

    game = test_db.query(Game).filter(Game.id == game.id).first()
    game.status = "in_progress"
    game.current_turn = 1
    test_db.commit()

    turn_service = TurnService(test_db)
    result1 = turn_service.advance_turn(game.id)
    assert result1["processed_turn"] == 1
    assert result1["turn"] == 2
    assert result1["status"] == "in_progress"
    assert result1["market_results_count"] == 0
    assert any(e["event_type"] == "turn_completed" for e in result1["events"])
    assert result1["game"].status == "in_progress"
    assert result1["game"].last_processed_turn == 1

    # Fixed costs charged once per online generator: 2 gens * €100 = €200/player.
    for player in (p1, p2):
        test_db.refresh(player)
        assert player.cash_balance == 999800.0
        assert player.cumulative_profit == -200.0
        fixed = (
            test_db.query(Transaction)
            .filter(
                Transaction.player_id == player.id,
                Transaction.transaction_type == "fixed_cost",
            )
            .all()
        )
        assert len(fixed) == 1
        assert fixed[0].amount == -200.0 and fixed[0].hour == 24
        assert fixed[0].turn == 1
        all_txns = test_db.query(Transaction).filter(Transaction.player_id == player.id).all()
        assert sum(t.amount for t in all_txns) == player.cumulative_profit
        # no hourly fixed cost transactions at hours 1..24 from settlement
        assert all(t.transaction_type != "fixed_cost" or t.hour == 24 for t in all_txns)

    # Demand actuals were generated for all 24 hours and all load buses.
    loads = test_db.query(Load).filter(Load.game_id == game.id, Load.turn == 1).all()
    assert len(loads) == 48
    assert all(load.demand_mw > 0 for load in loads)
    for load in loads:
        lower = load.demand_forecast_mw * 0.8 - 1e-6
        upper = load.demand_forecast_mw * 1.2 + 1e-6
        assert lower <= load.demand_mw <= upper
    for hour in range(1, 25):
        hour_forecast = sum(load.demand_forecast_mw for load in loads if load.hour == hour)
        assert abs(hour_forecast - DEFAULT_DEMAND_CURVE[hour - 1]) < 1e-6

    # Second turn completes the game at max_turns.
    result2 = turn_service.advance_turn(game.id)
    assert result2["processed_turn"] == 2
    assert result2["turn"] == 2
    assert result2["status"] == "completed"
    assert result2["game"].status == "completed"
    assert result2["game"].last_processed_turn == 2
    assert any("Turn 2" in e["description"] for e in result2["events"])
    for player in (p1, p2):
        test_db.refresh(player)
        assert player.cash_balance == 999600.0
        assert player.cumulative_profit == -400.0
        assert (
            test_db.query(Transaction)
            .filter(
                Transaction.player_id == player.id,
                Transaction.transaction_type == "fixed_cost",
            )
            .count()
            == 2
        )

    # A completed game cannot be advanced again.
    with pytest.raises(ValueError, match="cannot advance"):
        turn_service.advance_turn(game.id)
    with pytest.raises(ValueError, match="not found"):
        turn_service.advance_turn(99999)


def test_turn_service_handles_missing_world_gracefully(test_db: Session):
    game = Game(
        name="No World", max_turns=1, status="in_progress",
        current_turn=1, created_by=1,
    )
    test_db.add(game)
    test_db.commit()
    test_db.refresh(game)
    result = TurnService(test_db).advance_turn(game.id)
    assert result["processed_turn"] == 1
    assert result["status"] == "completed"
    assert result["market_results_count"] == 0
    assert result["events"][-1]["event_type"] == "turn_completed"


def test_ai_players_unique_and_starter_portfolios_cycle(test_db: Session):
    users = [_user(test_db, f"cyc_{i}") for i in range(3)]
    service = GameService(test_db)
    game = service.create_game(
        users[0].id, SimpleNamespace(name="Cycle Game", max_turns=1, network_config=None)
    )
    p0 = service.add_human_player(game, users[0].id, "H0", "genco")
    p1 = service.add_human_player(game, users[1].id, "H1", "retailer")
    p2 = service.add_human_player(game, users[2].id, "H2", "trader")

    def names(player):
        return [
            g.name
            for g in test_db.query(Generator)
            .filter(Generator.player_id == player.id)
            .order_by(Generator.id)
            .all()
        ]

    assert names(p0) == ["Gas CCGT", "Wind Farm"]
    assert names(p1) == ["Coal Steam", "Solar Farm"]
    assert names(p2) == ["Gas CCGT", "Wind Farm"]  # cycles back to set 0

    ai_service = AIService(test_db)
    ai1 = ai_service.create_ai_player(
        game.id, role="genco", strategy="balanced", company_name="AI Balanced"
    )
    ai2 = ai_service.create_ai_player(
        game.id, role="genco", strategy="balanced", company_name="AI Balanced 2"
    )
    assert ai1.id != ai2.id
    assert ai1.user_id != ai2.user_id  # unique AI user per player avoids constraint clash
    assert ai1.company_name == "AI Balanced" and ai2.company_name == "AI Balanced 2"
    assert ai1.strategy == "balanced" and ai1.is_ai is True
    assert names(ai1) == ["Gas Peaker", "Wind Farm"]
    assert names(ai2) == ["Gas Peaker", "Wind Farm"]
    assert ai1.username.startswith("ai_system_")
    assert len(ai_service.get_ai_players_in_game(game.id)) == 2
    with pytest.raises(ValueError, match="not found"):
        ai_service.create_ai_player(99999, role="genco", strategy="balanced")


def test_provisioning_legacy_world_and_bid_block_parsing(test_db: Session):
    user = _user(test_db, "legacy_user")
    legacy = Game(name="Legacy", max_turns=1, status="setup", current_turn=0, created_by=user.id)
    test_db.add(legacy)
    test_db.commit()
    test_db.refresh(legacy)

    service = GameService(test_db)
    buses = service.ensure_world(legacy)
    assert len(buses) == 4
    assert test_db.query(Line).filter(Line.game_id == legacy.id).count() == 3
    assert test_db.query(Load).filter(Load.game_id == legacy.id).count() == 48
    # Idempotent: calling again does not duplicate world rows.
    service.ensure_world(legacy)
    assert test_db.query(Bus).filter(Bus.game_id == legacy.id).count() == 4
    assert test_db.query(Load).filter(Load.game_id == legacy.id).count() == 48

    # Existing buses but no loads -> loads are provisioned for them.
    legacy2 = Game(name="Legacy2", max_turns=1, status="setup", current_turn=0, created_by=user.id)
    test_db.add(legacy2)
    test_db.flush()
    bus = Bus(game_id=legacy2.id, name="Only Bus", zone="North", voltage_kv=380.0)
    test_db.add(bus)
    test_db.commit()
    test_db.refresh(legacy2)
    buses2 = service.ensure_world(legacy2)
    assert len(buses2) == 1
    assert test_db.query(Load).filter(Load.game_id == legacy2.id).count() == 48

    # Malformed bid_blocks JSON never crashes serializers.
    player = Player(
        game_id=legacy.id, user_id=user.id, company_name="Legacy Co", role="genco",
        cash_balance=1000000.0,
    )
    test_db.add(player)
    test_db.flush()
    bad_bid = Bid(
        game_id=legacy.id, player_id=player.id, market_type="day_ahead",
        delivery_start=1, delivery_end=1, bid_blocks="not-json",
        status="active", accepted_quantity=0.0,
    )
    list_bid = Bid(
        game_id=legacy.id, player_id=player.id, market_type="day_ahead",
        delivery_start=2, delivery_end=2, bid_blocks='[1, 2, 3]',
        status="active", accepted_quantity=0.0,
    )
    mixed_bid = Bid(
        game_id=legacy.id, player_id=player.id, market_type="day_ahead",
        delivery_start=3, delivery_end=3,
        bid_blocks='[{"quantity_mw": 10, "price_eur_per_mwh": 20}, "bad"]',
        status="active", accepted_quantity=0.0,
    )
    test_db.add_all([bad_bid, list_bid, mixed_bid])
    test_db.commit()
    assert bid_blocks(bad_bid) == []
    assert bid_blocks(list_bid) == []
    assert bid_blocks(mixed_bid) == [{"quantity_mw": 10.0, "price_eur_per_mwh": 20.0}]
