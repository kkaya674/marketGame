"""Contract-level API tests for the playable MVP game loop (API_CONTRACT.md v1)."""

import json

from app.models import Bid, Bus, Game, Generator, Line, Load, Player

DEMAND_CURVE = [
    420, 400, 390, 385, 400, 430, 500, 560, 620, 650, 670, 680,
    660, 640, 630, 640, 680, 730, 760, 740, 690, 620, 550, 480,
]


def register(client, username, role=None, password="secret123"):
    payload = {"username": username, "email": f"{username}@example.com", "password": password}
    if role is not None:
        payload["role"] = role
    return client.post("/api/v1/auth/register", json=payload)


def bearer(token):
    return {"Authorization": f"Bearer {token}"}


def new_user(client, username, role="genco"):
    response = register(client, username, role=role)
    assert response.status_code == 201, response.text
    data = response.json()
    return data["user"], bearer(data["access_token"])


def create_game(client, headers, name="Test Game", max_turns=None, network_config=None):
    payload = {"name": name}
    if max_turns is not None:
        payload["max_turns"] = max_turns
    if network_config is not None:
        payload["network_config"] = network_config
    return client.post("/api/v1/games/create", json=payload, headers=headers)


def join_game(client, game_id, headers, company="Test Co", role="genco"):
    payload = {"company_name": company}
    if role is not None:
        payload["role"] = role
    return client.post(f"/api/v1/games/{game_id}/join", json=payload, headers=headers)


def start_game(client, game_id, headers):
    return client.post(f"/api/v1/games/{game_id}/start", headers=headers)


def advance(client, game_id, headers):
    return client.post(f"/api/v1/games/{game_id}/advance_turn", headers=headers)


# ---------------------------------------------------------------------------
# Full single-human + AI loop
# ---------------------------------------------------------------------------
def test_full_playable_solo_flow_with_ai(test_client, test_db):
    alice, alice_headers = new_user(test_client, "alice")

    # Login + me
    login = test_client.post(
        "/api/v1/auth/login", data={"username": "alice", "password": "secret123"}
    )
    assert login.status_code == 200
    assert login.json()["token_type"] == "bearer"
    assert login.json()["user"]["username"] == "alice"
    me = test_client.get("/api/v1/auth/me", headers=alice_headers)
    assert me.status_code == 200
    assert me.json()["role"] == "genco"

    # Create game -> 201 GameDetail + provisioned world
    created = create_game(
        test_client, alice_headers, name="Contract Demo", max_turns=2,
        network_config={"zones": 4},
    )
    assert created.status_code == 201, created.text
    game = created.json()
    game_id = game["id"]
    assert game["name"] == "Contract Demo"
    assert game["status"] == "setup"
    assert game["current_turn"] == 0
    assert game["max_turns"] == 2
    assert game["last_processed_turn"] is None
    assert game["created_by"] == alice["id"]
    assert game["player_count"] == 0
    assert game["players"] == []

    # World provisioning: 4 buses, 3 lines, 24h demand for each turn 1..max_turns
    assert test_db.query(Bus).filter(Bus.game_id == game_id).count() == 4
    assert test_db.query(Line).filter(Line.game_id == game_id).count() == 3
    loads = test_db.query(Load).filter(Load.game_id == game_id).all()
    assert len(loads) == 2 * 24 * 2  # 2 load buses * 24h * 2 turns
    assert {load.turn for load in loads} == {1, 2}
    assert {load.hour for load in loads} == set(range(1, 25))
    for turn in (1, 2):
        for hour in range(1, 25):
            total = sum(
                load.demand_forecast_mw for load in loads if load.turn == turn and load.hour == hour
            )
            assert abs(total - DEMAND_CURVE[hour - 1]) < 1e-6
            split = sorted(
                load.demand_forecast_mw for load in loads if load.turn == turn and load.hour == hour
            )
            assert abs(split[0] / total - 0.45) < 1e-5
            assert abs(split[1] / total - 0.55) < 1e-5
    stored_game = test_db.query(Game).filter(Game.id == game_id).first()
    assert json.loads(stored_game.network_config) == {"zones": 4}

    # Games list newest first, detail, players
    listed = test_client.get("/api/v1/games", headers=alice_headers)
    assert listed.status_code == 200
    assert [g["id"] for g in listed.json()] == [game_id]
    detail = test_client.get(f"/api/v1/games/{game_id}", headers=alice_headers)
    assert detail.status_code == 200
    assert detail.json()["id"] == game_id

    # Join (role default genco) -> starter portfolio set 0
    joined = join_game(test_client, game_id, alice_headers, company="Alice Power", role=None)
    assert joined.status_code == 201, joined.text
    alice_player = joined.json()
    assert alice_player["company_name"] == "Alice Power"
    assert alice_player["role"] == "genco"
    assert alice_player["username"] == "alice"
    assert alice_player["is_ai"] is False
    assert alice_player["cash_balance"] == 1000000.0
    assert alice_player["cumulative_profit"] == 0.0
    assert join_game(test_client, game_id, alice_headers).status_code == 400

    players = test_client.get(f"/api/v1/games/{game_id}/players", headers=alice_headers)
    assert players.status_code == 200
    assert [p["id"] for p in players.json()] == [alice_player["id"]]

    my_player = test_client.get(
        f"/api/v1/games/{game_id}/my-player", headers=alice_headers
    )
    assert my_player.status_code == 200
    my = my_player.json()
    assert my["player"]["id"] == alice_player["id"]
    assert [g["name"] for g in my["generators"]] == ["Gas CCGT", "Wind Farm"]
    gas = my["generators"][0]
    wind = my["generators"][1]
    assert gas["gen_type"] == "Gas" and gas["capacity_mw"] == 300.0
    assert gas["marginal_cost"] == 45.0 and gas["availability"] == 1.0
    assert wind["gen_type"] == "Wind" and wind["capacity_mw"] == 150.0
    assert wind["marginal_cost"] == 0.0 and wind["availability"] == 0.35

    # Start solo game -> 1 AI opponent added with starter set 2
    started = start_game(test_client, game_id, alice_headers)
    assert started.status_code == 200, started.text
    start_data = started.json()
    assert start_data["ai_players_added"] == 1
    assert start_data["game"]["status"] == "in_progress"
    assert start_data["game"]["current_turn"] == 1
    assert start_data["game"]["last_processed_turn"] is None
    assert start_data["game"]["player_count"] == 2
    ai_info = [p for p in start_data["game"]["players"] if p["is_ai"]]
    assert len(ai_info) == 1
    assert ai_info[0]["company_name"] == "AI Balanced"
    assert ai_info[0]["role"] == "genco"

    ai_db_player = test_db.query(Player).filter(Player.id == ai_info[0]["id"]).first()
    assert ai_db_player.strategy == "balanced"
    ai_gens = (
        test_db.query(Generator)
        .filter(Generator.player_id == ai_db_player.id)
        .order_by(Generator.id)
        .all()
    )
    assert [g.name for g in ai_gens] == ["Gas Peaker", "Wind Farm"]
    assert ai_gens[0].capacity_mw == 350.0 and ai_gens[0].marginal_cost == 42.0
    assert ai_gens[1].capacity_mw == 120.0 and ai_gens[1].availability == 0.35

    # Portfolio generators endpoint + authorization
    _bob, bob_headers = new_user(test_client, "bob")
    gens_mine = test_client.get(
        f"/api/v1/portfolio/generators?game_id={game_id}", headers=alice_headers
    )
    assert gens_mine.status_code == 200
    assert [g["name"] for g in gens_mine.json()] == ["Gas CCGT", "Wind Farm"]
    gens_ai = test_client.get(
        f"/api/v1/portfolio/generators?game_id={game_id}&player_id={ai_info[0]['id']}",
        headers=alice_headers,  # creator may query any player
    )
    assert gens_ai.status_code == 200
    assert len(gens_ai.json()) == 2
    assert test_client.get(
        f"/api/v1/portfolio/generators?game_id={game_id}&player_id={alice_player['id']}",
        headers=bob_headers,
    ).status_code == 403
    assert test_client.get(
        f"/api/v1/portfolio/generators?game_id={game_id}", headers=bob_headers
    ).status_code == 404
    assert test_client.get(
        "/api/v1/portfolio/generators?game_id=99999", headers=alice_headers
    ).status_code == 404
    assert test_client.get(
        f"/api/v1/portfolio/generators?game_id={game_id}&player_id=99999",
        headers=alice_headers,
    ).status_code == 404

    # --- Bids ---
    # Submit multi-block bid hour 7
    submit = test_client.post(
        "/api/v1/market/bids/submit",
        headers=alice_headers,
        json={
            "game_id": game_id,
            "generator_id": gas["id"],
            "market_type": "day_ahead",
            "delivery_hour": 7,
            "blocks": [
                {"quantity_mw": 200, "price_eur_per_mwh": 45},
                {"quantity_mw": 50, "price_eur_per_mwh": 60},
            ],
        },
    )
    assert submit.status_code == 200, submit.text
    bid1 = submit.json()
    assert bid1["game_id"] == game_id
    assert bid1["player_id"] == alice_player["id"]
    assert bid1["generator_id"] == gas["id"]
    assert bid1["generator_name"] == "Gas CCGT"
    assert bid1["market_type"] == "day_ahead"
    assert bid1["delivery_hour"] == 7
    assert bid1["delivery_start"] == 7 and bid1["delivery_end"] == 7
    assert bid1["blocks"] == [
        {"quantity_mw": 200.0, "price_eur_per_mwh": 45.0},
        {"quantity_mw": 50.0, "price_eur_per_mwh": 60.0},
    ]
    assert bid1["accepted_quantity"] == 0.0
    assert bid1["status"] == "active"

    # Re-submit same generator/hour replaces old (old becomes cancelled)
    submit2 = test_client.post(
        "/api/v1/market/bids/submit",
        headers=alice_headers,
        json={
            "game_id": game_id,
            "generator_id": gas["id"],
            "market_type": "day_ahead",
            "delivery_hour": 7,
            "blocks": [{"quantity_mw": 220, "price_eur_per_mwh": 50}],
        },
    )
    assert submit2.status_code == 200
    bid2 = submit2.json()
    assert bid2["id"] != bid1["id"]

    bids_all = test_client.get(
        f"/api/v1/market/bids?game_id={game_id}&status=all", headers=alice_headers
    )
    assert bids_all.status_code == 200
    by_id = {b["id"]: b for b in bids_all.json()}
    assert by_id[bid1["id"]]["status"] == "cancelled"
    assert by_id[bid2["id"]]["status"] == "active"
    bids_active = test_client.get(
        f"/api/v1/market/bids?game_id={game_id}", headers=alice_headers
    )
    assert [b["id"] for b in bids_active.json()] == [bid2["id"]]
    assert test_client.get(
        f"/api/v1/market/bids?game_id={game_id}&status=bogus", headers=alice_headers
    ).status_code == 400

    # PATCH modify blocks -> new active bid, old cancelled
    patched = test_client.patch(
        f"/api/v1/market/bids/{bid2['id']}",
        headers=alice_headers,
        json={
            "game_id": game_id,
            "generator_id": gas["id"],
            "market_type": "day_ahead",
            "delivery_hour": 7,
            "blocks": [{"quantity_mw": 300, "price_eur_per_mwh": 48}],
        },
    )
    assert patched.status_code == 200, patched.text
    bid3 = patched.json()
    assert bid3["id"] != bid2["id"]
    assert bid3["blocks"] == [{"quantity_mw": 300.0, "price_eur_per_mwh": 48.0}]
    assert test_db.query(Bid).filter(Bid.id == bid2["id"]).first().status == "cancelled"
    # patching a non-active bid -> 400
    assert test_client.patch(
        f"/api/v1/market/bids/{bid2['id']}",
        headers=alice_headers,
        json={
            "game_id": game_id,
            "generator_id": gas["id"],
            "market_type": "day_ahead",
            "delivery_hour": 7,
            "blocks": [{"quantity_mw": 10, "price_eur_per_mwh": 10}],
        },
    ).status_code == 400
    # PATCH with invalid blocks leaves old active (validation before cancel)
    bad_patch = test_client.patch(
        f"/api/v1/market/bids/{bid3['id']}",
        headers=alice_headers,
        json={
            "game_id": game_id,
            "generator_id": gas["id"],
            "market_type": "day_ahead",
            "delivery_hour": 7,
            "blocks": [{"quantity_mw": 9999, "price_eur_per_mwh": 48}],
        },
    )
    assert bad_patch.status_code == 400
    assert test_db.query(Bid).filter(Bid.id == bid3["id"]).first().status == "active"
    # PATCH moving to another generator/hour replaces atomically
    moved = test_client.patch(
        f"/api/v1/market/bids/{bid3['id']}",
        headers=alice_headers,
        json={
            "game_id": game_id,
            "generator_id": gas["id"],
            "market_type": "day_ahead",
            "delivery_hour": 8,
            "blocks": [{"quantity_mw": 250, "price_eur_per_mwh": 48}],
        },
    )
    assert moved.status_code == 200
    bid4 = moved.json()
    assert bid4["delivery_hour"] == 8
    assert test_db.query(Bid).filter(Bid.id == bid3["id"]).first().status == "cancelled"
    # Move back to hour 7 for market clearing
    moved_back = test_client.patch(
        f"/api/v1/market/bids/{bid4['id']}",
        headers=alice_headers,
        json={
            "game_id": game_id,
            "generator_id": gas["id"],
            "market_type": "day_ahead",
            "delivery_hour": 7,
            "blocks": [{"quantity_mw": 250, "price_eur_per_mwh": 48}],
        },
    )
    assert moved_back.status_code == 200
    bid5 = moved_back.json()
    # PATCH to a different game -> 400
    assert test_client.patch(
        f"/api/v1/market/bids/{bid5['id']}",
        headers=alice_headers,
        json={
            "game_id": 99999,
            "generator_id": gas["id"],
            "market_type": "day_ahead",
            "delivery_hour": 7,
            "blocks": [{"quantity_mw": 10, "price_eur_per_mwh": 10}],
        },
    ).status_code == 400

    # Hour 24 bid + cancel flow (owned bid cancel, not-owner 403, re-cancel 400)
    hour24 = test_client.post(
        "/api/v1/market/bids/submit",
        headers=alice_headers,
        json={
            "game_id": game_id,
            "generator_id": wind["id"],
            "market_type": "day_ahead",
            "delivery_hour": 24,
            "blocks": [{"quantity_mw": 100, "price_eur_per_mwh": 0}],
        },
    )
    assert hour24.status_code == 200
    bid24 = hour24.json()
    assert bid24["delivery_hour"] == 24 and bid24["status"] == "active"
    extra = test_client.post(
        "/api/v1/market/bids/submit",
        headers=alice_headers,
        json={
            "game_id": game_id,
            "generator_id": wind["id"],
            "market_type": "day_ahead",
            "delivery_hour": 23,
            "blocks": [{"quantity_mw": 100, "price_eur_per_mwh": 0}],
        },
    ).json()
    assert test_client.delete(
        f"/api/v1/market/bids/{extra['id']}", headers=bob_headers
    ).status_code == 403
    cancelled = test_client.delete(
        f"/api/v1/market/bids/{extra['id']}", headers=alice_headers
    )
    assert cancelled.status_code == 200
    assert cancelled.json()["status"] == "cancelled"
    assert test_client.delete(
        f"/api/v1/market/bids/{extra['id']}", headers=alice_headers
    ).status_code == 400
    assert test_client.delete(
        "/api/v1/market/bids/999999", headers=alice_headers
    ).status_code == 404
    assert test_client.patch(
        "/api/v1/market/bids/999999",
        headers=alice_headers,
        json={
            "game_id": game_id,
            "generator_id": gas["id"],
            "market_type": "day_ahead",
            "delivery_hour": 7,
            "blocks": [{"quantity_mw": 10, "price_eur_per_mwh": 10}],
        },
    ).status_code == 404

    # Non-genco/trader role cannot bid (observer)
    _, observer_headers = new_user(test_client, "observer1", role="observer")
    observer_bid = test_client.post(
        "/api/v1/market/bids/submit",
        headers=observer_headers,
        json={
            "game_id": game_id,
            "generator_id": gas["id"],
            "market_type": "day_ahead",
            "delivery_hour": 7,
            "blocks": [{"quantity_mw": 10, "price_eur_per_mwh": 10}],
        },
    )
    assert observer_bid.status_code == 403

    # Other user cannot cancel/modify alice's bid
    assert test_client.delete(
        f"/api/v1/market/bids/{bid5['id']}", headers=observer_headers
    ).status_code == 403

    # --- Advance turn 1 ---
    adv1 = advance(test_client, game_id, alice_headers)
    assert adv1.status_code == 200, adv1.text
    adv1_data = adv1.json()
    assert adv1_data["processed_turn"] == 1
    assert adv1_data["turn"] == 2
    assert adv1_data["status"] == "in_progress"
    assert adv1_data["market_results_count"] == 24
    assert adv1_data["game"]["current_turn"] == 2
    assert adv1_data["game"]["last_processed_turn"] == 1
    assert adv1_data["game"]["status"] == "in_progress"
    event_types = [e["event_type"] for e in adv1_data["events"]]
    assert "turn_completed" in event_types
    for event in adv1_data["events"]:
        assert set(event.keys()) == {"event_type", "severity", "description"}

    # Market results all 24 hours, including hour 24; hours 1..24
    results = test_client.get(
        f"/api/v1/market/results?game_id={game_id}&turn=1", headers=alice_headers
    )
    assert results.status_code == 200
    results_data = results.json()
    assert results_data["game_id"] == game_id
    assert results_data["turn"] == 1
    hours = results_data["hours"]
    assert [h["hour"] for h in hours] == list(range(1, 25))
    for entry in hours:
        assert set(entry.keys()) == {
            "hour", "clearing_price", "demand_forecast", "demand_actual",
            "total_accepted_generation",
        }
        assert entry["clearing_price"] >= 0
        assert entry["total_accepted_generation"] >= 0
        forecast = DEMAND_CURVE[entry["hour"] - 1]
        assert abs(entry["demand_forecast"] - forecast) < 1e-6
        assert forecast * 0.8 - 1e-6 <= entry["demand_actual"] <= forecast * 1.2 + 1e-6
    hour24_result = hours[23]
    assert hour24_result["hour"] == 24
    assert hour24_result["total_accepted_generation"] > 0

    # Clearing result hour 7 / hour 24; hour validation 1..24; missing -> 404
    clearing7 = test_client.get(
        f"/api/v1/market/clearing_results?game_id={game_id}&turn=1&hour=7",
        headers=alice_headers,
    )
    assert clearing7.status_code == 200
    c7 = clearing7.json()
    assert c7 == {
        "turn": 1,
        "hour": 7,
        "clearing_price": hours[6]["clearing_price"],
        "demand_forecast": hours[6]["demand_forecast"],
        "demand_actual": hours[6]["demand_actual"],
        "total_accepted_generation": hours[6]["total_accepted_generation"],
        "market_type": "day_ahead",
    }
    clearing24 = test_client.get(
        f"/api/v1/market/clearing_results?game_id={game_id}&turn=1&hour=24",
        headers=alice_headers,
    )
    assert clearing24.status_code == 200
    assert clearing24.json()["hour"] == 24
    for bad_hour in (0, 25, -1):
        assert test_client.get(
            f"/api/v1/market/clearing_results?game_id={game_id}&turn=1&hour={bad_hour}",
            headers=alice_headers,
        ).status_code == 422
    assert test_client.get(
        f"/api/v1/market/clearing_results?game_id={game_id}&turn=99&hour=7",
        headers=alice_headers,
    ).status_code == 404
    assert test_client.get(
        f"/api/v1/market/results?game_id={game_id}&turn=99", headers=alice_headers
    ).json()["hours"] == []

    # Merit order hour 7 / hour 24
    merit = test_client.get(
        f"/api/v1/market/merit_order?game_id={game_id}&turn=1&hour=7",
        headers=alice_headers,
    )
    assert merit.status_code == 200
    merit_data = merit.json()
    assert set(merit_data.keys()) == {
        "turn", "hour", "bids", "mcp", "demand_forecast", "demand_actual",
        "clearing_quantity",
    }
    assert merit_data["mcp"] == c7["clearing_price"]
    assert merit_data["clearing_quantity"] == c7["total_accepted_generation"]
    assert merit_data["demand_actual"] == c7["demand_actual"]
    assert len(merit_data["bids"]) > 0
    prices = [b["price"] for b in merit_data["bids"]]
    assert prices == sorted(prices)
    cumulatives = [b["cumulative_quantity"] for b in merit_data["bids"]]
    assert cumulatives == sorted(cumulatives)
    for entry in merit_data["bids"]:
        assert set(entry.keys()) == {
            "price", "quantity", "generator", "status", "accepted_quantity",
            "cumulative_quantity",
        }
    assert any(b["generator"] == "Gas CCGT" for b in merit_data["bids"])
    assert test_client.get(
        f"/api/v1/market/merit_order?game_id={game_id}&turn=1&hour=24",
        headers=alice_headers,
    ).status_code == 200
    assert test_client.get(
        f"/api/v1/market/merit_order?game_id={game_id}&turn=1&hour=0",
        headers=alice_headers,
    ).status_code == 422
    assert test_client.get(
        f"/api/v1/market/merit_order?game_id={game_id}&turn=99&hour=7",
        headers=alice_headers,
    ).status_code == 404

    # Events newest first + turn filter
    events = test_client.get(
        f"/api/v1/games/{game_id}/events?turn=1", headers=alice_headers
    )
    assert events.status_code == 200
    events_data = events.json()
    assert len(events_data) > 0
    assert all(e["turn"] == 1 for e in events_data)
    for event in events_data:
        assert set(event.keys()) == {
            "id", "turn", "event_type", "severity", "description", "affected_asset_id",
        }
    assert events_data[0]["event_type"] == "turn_completed"  # newest first
    assert test_client.get(
        f"/api/v1/games/{game_id}/events?turn=99", headers=alice_headers
    ).json() == []

    # Analytics after turn 1
    stats = test_client.get(
        f"/api/v1/analytics/system_stats?game_id={game_id}", headers=alice_headers
    )
    assert stats.status_code == 200
    stats_data = stats.json()
    assert set(stats_data.keys()) == {
        "total_energy_traded_mwh", "average_mcp", "min_mcp", "max_mcp",
        "total_market_clears", "total_turns_cleared", "demand_met_pct",
    }
    assert stats_data["total_market_clears"] == 24
    assert stats_data["total_turns_cleared"] == 1
    assert stats_data["total_energy_traded_mwh"] > 0
    assert stats_data["min_mcp"] <= stats_data["average_mcp"] + 1e-9
    assert stats_data["average_mcp"] <= stats_data["max_mcp"] + 1e-9
    assert 0 <= stats_data["demand_met_pct"] <= 100

    for sort_by in ("cash_balance", "cumulative_profit", "market_share", "bogus"):
        lb = test_client.get(
            f"/api/v1/analytics/leaderboard?game_id={game_id}&sort_by={sort_by}",
            headers=alice_headers,
        )
        assert lb.status_code == 200
        lb_data = lb.json()
        expected_sort = sort_by if sort_by != "bogus" else "cash_balance"
        assert lb_data["sort_by"] == expected_sort
        assert len(lb_data["data"]) == 2
        assert [e["rank"] for e in lb_data["data"]] == [1, 2]
        assert all(e["metric"] == expected_sort for e in lb_data["data"])
        for entry in lb_data["data"]:
            assert set(entry.keys()) == {
                "player_id", "player_name", "cash_balance", "cumulative_profit",
                "total_revenue", "total_costs", "net_profit", "bids_submitted",
                "bids_accepted", "acceptance_rate", "market_share_pct",
                "total_generation_mwh", "rank", "metric",
            }
        if expected_sort == "cash_balance":
            balances = [e["cash_balance"] for e in lb_data["data"]]
            assert balances == sorted(balances, reverse=True)

    perf_me = test_client.get(
        f"/api/v1/analytics/player_performance?game_id={game_id}",
        headers=alice_headers,
    )
    assert perf_me.status_code == 200
    perf = perf_me.json()
    assert perf["player_id"] == alice_player["id"]
    assert perf["player_name"] == "Alice Power"
    assert "rank" not in perf and "metric" not in perf
    assert perf["bids_submitted"] >= 4
    assert perf["bids_accepted"] >= 1
    assert perf["total_generation_mwh"] > 0
    assert perf["market_share_pct"] > 0
    # AI performance by explicit player_id
    perf_ai = test_client.get(
        f"/api/v1/analytics/player_performance?game_id={game_id}&player_id={ai_info[0]['id']}",
        headers=alice_headers,
    )
    assert perf_ai.status_code == 200
    assert perf_ai.json()["player_name"] == "AI Balanced"
    # Not joined user, no player_id -> 404; unknown player -> 404
    assert test_client.get(
        f"/api/v1/analytics/player_performance?game_id={game_id}", headers=bob_headers
    ).status_code == 404
    assert test_client.get(
        f"/api/v1/analytics/player_performance?game_id={game_id}&player_id=99999",
        headers=alice_headers,
    ).status_code == 404

    history = test_client.get(
        f"/api/v1/analytics/price_history?game_id={game_id}&turns_back=10",
        headers=alice_headers,
    )
    assert history.status_code == 200
    h_data = history.json()
    assert h_data["turns_requested"] == 10
    assert len(h_data["data"]) == 24
    for entry in h_data["data"]:
        assert set(entry.keys()) == {
            "turn", "hour", "mcp", "demand_forecast", "demand_actual",
            "generation_accepted",
        }
    assert [e["hour"] for e in h_data["data"]] == list(range(1, 25))

    # Join closed after start
    assert join_game(test_client, game_id, bob_headers).status_code == 400
    assert test_client.get(
        f"/api/v1/games/{game_id}/my-player", headers=bob_headers
    ).status_code == 404

    # --- Advance turn 2 -> completed at max_turns ---
    adv2 = advance(test_client, game_id, alice_headers)
    assert adv2.status_code == 200, adv2.text
    adv2_data = adv2.json()
    assert adv2_data["processed_turn"] == 2
    assert adv2_data["turn"] == 2
    assert adv2_data["status"] == "completed"
    assert adv2_data["market_results_count"] == 24
    assert adv2_data["game"]["status"] == "completed"
    assert adv2_data["game"]["current_turn"] == 2
    assert adv2_data["game"]["last_processed_turn"] == 2
    # Further advance rejected
    assert advance(test_client, game_id, alice_headers).status_code == 400

    # Price history now covers both turns, last 1 turn filter works
    hist2 = test_client.get(
        f"/api/v1/analytics/price_history?game_id={game_id}&turns_back=10",
        headers=alice_headers,
    ).json()
    assert len(hist2["data"]) == 48
    assert {e["turn"] for e in hist2["data"]} == {1, 2}
    hist_last = test_client.get(
        f"/api/v1/analytics/price_history?game_id={game_id}&turns_back=1",
        headers=alice_headers,
    ).json()
    assert {e["turn"] for e in hist_last["data"]} == {2}


# ---------------------------------------------------------------------------
# Two humans: no AI, permissions, no-bid hour handling, completion at turn 1
# ---------------------------------------------------------------------------
def test_two_humans_no_ai_creator_permissions_and_no_bids(test_client):
    _creator, creator_headers = new_user(test_client, "creator")
    _human2, human2_headers = new_user(test_client, "human2")
    _outsider, outsider_headers = new_user(test_client, "outsider")

    # Empty game cannot be started and has 400 for advance
    empty = create_game(test_client, creator_headers, name="Empty", max_turns=1).json()
    assert start_game(test_client, empty["id"], creator_headers).status_code == 400
    assert advance(test_client, empty["id"], creator_headers).status_code == 400

    game = create_game(test_client, creator_headers, name="Duo", max_turns=1).json()
    game_id = game["id"]

    # Both humans join; starter sets cycle 0 then 1
    p1 = join_game(test_client, game_id, creator_headers, company="Creator Genco").json()
    p2 = join_game(test_client, game_id, human2_headers, company="Human Two").json()
    assert p1["role"] == "genco" and p2["role"] == "genco"
    g1 = test_client.get(
        f"/api/v1/portfolio/generators?game_id={game_id}", headers=creator_headers
    ).json()
    g2 = test_client.get(
        f"/api/v1/portfolio/generators?game_id={game_id}", headers=human2_headers
    ).json()
    assert [g["name"] for g in g1] == ["Gas CCGT", "Wind Farm"]
    assert [g["name"] for g in g2] == ["Coal Steam", "Solar Farm"]
    assert g2[0]["capacity_mw"] == 400.0 and g2[0]["marginal_cost"] == 35.0
    assert g2[1]["availability"] == 0.25

    # Only creator or admin/gm may start/advance
    assert start_game(test_client, game_id, human2_headers).status_code == 403
    assert start_game(test_client, game_id, outsider_headers).status_code == 403
    started = start_game(test_client, game_id, creator_headers)
    assert started.status_code == 200
    assert started.json()["ai_players_added"] == 0
    assert started.json()["game"]["player_count"] == 2
    assert all(not p["is_ai"] for p in started.json()["game"]["players"])

    assert advance(test_client, game_id, human2_headers).status_code == 403
    assert advance(test_client, game_id, outsider_headers).status_code == 403

    # No bids at all -> no market results, but turn still completes gracefully
    adv = advance(test_client, game_id, creator_headers)
    assert adv.status_code == 200, adv.text
    adv_data = adv.json()
    assert adv_data["processed_turn"] == 1
    assert adv_data["market_results_count"] == 0
    assert adv_data["status"] == "completed"
    assert adv_data["turn"] == 1
    assert adv_data["game"]["status"] == "completed"
    assert adv_data["game"]["current_turn"] == 1
    assert adv_data["game"]["last_processed_turn"] == 1
    assert any(e["event_type"] == "turn_completed" for e in adv_data["events"])

    assert test_client.get(
        f"/api/v1/market/results?game_id={game_id}&turn=1", headers=creator_headers
    ).json()["hours"] == []
    assert test_client.get(
        f"/api/v1/market/clearing_results?game_id={game_id}&turn=1&hour=1",
        headers=creator_headers,
    ).status_code == 404
    assert test_client.get(
        f"/api/v1/market/merit_order?game_id={game_id}&turn=1&hour=1",
        headers=creator_headers,
    ).status_code == 404

    # Fixed costs applied once per player per online generator (2 gens * €100)
    # Analytics reflects fixed costs via transactions and reduced cash balance
    for headers, player_id in ((creator_headers, p1["id"]), (human2_headers, p2["id"])):
        perf = test_client.get(
            f"/api/v1/analytics/player_performance?game_id={game_id}&player_id={player_id}",
            headers=headers,
        ).json()
        assert perf["cash_balance"] == 1000000.0 - 200.0
        assert perf["cumulative_profit"] == -200.0
        assert perf["total_costs"] == 200.0
        assert perf["net_profit"] == -200.0
        assert perf["bids_submitted"] == 0
        assert perf["total_generation_mwh"] == 0

    # No-token checks
    for path in (
        f"/api/v1/games/{game_id}",
        f"/api/v1/games/{game_id}/players",
        f"/api/v1/games/{game_id}/events",
        f"/api/v1/games/{game_id}/my-player",
        f"/api/v1/portfolio/generators?game_id={game_id}",
        f"/api/v1/analytics/system_stats?game_id={game_id}",
        f"/api/v1/market/results?game_id={game_id}&turn=1",
    ):
        assert test_client.get(path).status_code == 403


# ---------------------------------------------------------------------------
# Clamping, validation, and auth/role rules
# ---------------------------------------------------------------------------
def test_create_game_defaults_and_max_turns_clamping(test_client):
    _, headers = new_user(test_client, "clamper")
    default = create_game(test_client, headers, name="Defaults")  # no max_turns key
    assert default.status_code == 201
    assert default.json()["max_turns"] == 24
    # default game provisioning: 24 turns * 24h * 2 buses loads
    assert test_client.get(
        f"/api/v1/games/{default.json()['id']}", headers=headers
    ).json()["max_turns"] == 24

    low = create_game(test_client, headers, name="Low", max_turns=0)
    assert low.status_code == 201 and low.json()["max_turns"] == 1
    high = create_game(test_client, headers, name="High", max_turns=1000)
    assert high.status_code == 201 and high.json()["max_turns"] == 100
    neg = create_game(test_client, headers, name="Neg", max_turns=-5)
    assert neg.status_code == 201 and neg.json()["max_turns"] == 1

    bad_name = test_client.post(
        "/api/v1/games/create", json={"name": "   "}, headers=headers
    )
    assert bad_name.status_code == 422
    bad_turns = test_client.post(
        "/api/v1/games/create", json={"name": "Bad", "max_turns": "abc"}, headers=headers
    )
    assert bad_turns.status_code == 422

    # Newest-first list ordering
    listed = test_client.get("/api/v1/games", headers=headers).json()
    assert [g["name"] for g in listed] == ["Neg", "High", "Low", "Defaults"]


def test_register_role_restrictions_and_duplicates(test_client):
    for blocked in ("admin", "gm", "superuser"):
        response = register(test_client, f"bad_{blocked}", role=blocked)
        assert response.status_code == 400
        assert "not allowed" in response.json()["detail"].lower()

    for allowed in ("genco", "retailer", "trader", "tso", "observer"):
        response = register(test_client, f"ok_{allowed}", role=allowed)
        assert response.status_code == 201
        assert response.json()["user"]["role"] == allowed

    # Default role is genco
    default = register(test_client, "defaultrole")
    assert default.status_code == 201
    assert default.json()["user"]["role"] == "genco"

    # Duplicate username / duplicate email
    dup_user = test_client.post(
        "/api/v1/auth/register",
        json={"username": "ok_genco", "email": "other@example.com", "password": "secret123"},
    )
    assert dup_user.status_code == 400
    dup_email = test_client.post(
        "/api/v1/auth/register",
        json={"username": "otheruser", "email": "ok_genco@example.com", "password": "secret123"},
    )
    assert dup_email.status_code == 400

    # Bad login / unknown user
    assert test_client.post(
        "/api/v1/auth/login", data={"username": "ok_genco", "password": "wrong"}
    ).status_code == 401
    assert test_client.post(
        "/api/v1/auth/login", data={"username": "nobody", "password": "wrong"}
    ).status_code == 401

    # Invalid / forged bearer token
    assert test_client.get(
        "/api/v1/auth/me", headers={"Authorization": "Bearer not.a.token"}
    ).status_code == 401
    from app.utils.jwt_utils import create_access_token

    ghost = create_access_token({"user_id": 999999, "username": "ghost", "role": "genco"})
    assert test_client.get(
        "/api/v1/auth/me", headers={"Authorization": f"Bearer {ghost}"}
    ).status_code == 401
    no_user_id = create_access_token({"username": "ghost", "role": "genco"})
    assert test_client.get(
        "/api/v1/auth/me", headers={"Authorization": f"Bearer {no_user_id}"}
    ).status_code == 401


def test_join_role_and_game_not_found_rules(test_client):
    _, headers = new_user(test_client, "joiner")
    game = create_game(test_client, headers, name="Join Rules", max_turns=1).json()
    gid = game["id"]

    for bad_role in ("admin", "gm", "observer", "hacker"):
        response = join_game(test_client, gid, headers, company="X", role=bad_role)
        assert response.status_code == 400
        assert "role" in response.json()["detail"].lower()

    # Invalid company name -> 422
    assert join_game(test_client, gid, headers, company="   ").status_code == 422

    # Missing game -> 404 for all game-scoped endpoints
    assert test_client.get("/api/v1/games/99999", headers=headers).status_code == 404
    assert test_client.get("/api/v1/games/99999/players", headers=headers).status_code == 404
    assert test_client.post(
        "/api/v1/games/99999/join", json={"company_name": "X"}, headers=headers
    ).status_code == 404
    assert test_client.post("/api/v1/games/99999/start", headers=headers).status_code == 404
    assert test_client.post(
        "/api/v1/games/99999/advance_turn", headers=headers
    ).status_code == 404
    assert test_client.get("/api/v1/games/99999/events", headers=headers).status_code == 404
    assert test_client.get(
        "/api/v1/games/99999/my-player", headers=headers
    ).status_code == 404

    # Valid join works for trader/tso etc; my-player works immediately after join
    joined = join_game(test_client, gid, headers, company="Trader Co", role="trader")
    assert joined.status_code == 201
    assert joined.json()["role"] == "trader"
    assert test_client.get(
        f"/api/v1/games/{gid}/my-player", headers=headers
    ).status_code == 200


def test_bid_validation_and_ownership_rules(test_client, test_db):
    _, alice_headers = new_user(test_client, "bidder_a")
    _, bob_headers = new_user(test_client, "bidder_b")

    game = create_game(test_client, alice_headers, name="Bid Validation", max_turns=1).json()
    gid = game["id"]
    alice_player = join_game(test_client, gid, alice_headers, company="Alice").json()
    gas_id = test_db.query(Generator).filter(Generator.player_id == alice_player["id"]).order_by(
        Generator.id
    ).first().id

    def submit(headers, **overrides):
        payload = {
            "game_id": gid,
            "generator_id": gas_id,
            "market_type": "day_ahead",
            "delivery_hour": 1,
            "blocks": [{"quantity_mw": 100, "price_eur_per_mwh": 45}],
        }
        payload.update(overrides)
        return test_client.post("/api/v1/market/bids/submit", headers=headers, json=payload)

    # Game still in setup -> bidding rejected
    setup_resp = submit(alice_headers)
    assert setup_resp.status_code == 400
    assert "not in progress" in setup_resp.json()["detail"].lower()
    # No bids, not joined player -> 404
    assert test_client.get(f"/api/v1/market/bids?game_id={gid}", headers=bob_headers).status_code == 404

    start_game(test_client, gid, alice_headers)

    # Not a player in game -> 404
    assert submit(bob_headers).status_code == 404

    invalid_cases = [
        ({"market_type": "intraday"}, "only day_ahead"),
        ({"delivery_hour": 0}, "between 1 and 24"),
        ({"delivery_hour": 25}, "between 1 and 24"),
        ({"blocks": []}, "at least one"),
        ({"blocks": [{"quantity_mw": 0.5, "price_eur_per_mwh": 10}]}, "at least 1 MW"),
        ({"blocks": [{"quantity_mw": 10, "price_eur_per_mwh": -1}]}, "negative"),
        ({"blocks": [{"quantity_mw": 10, "price_eur_per_mwh": 600}]}, "exceeds maximum"),
        (
            {
                "blocks": [
                    {"quantity_mw": 10, "price_eur_per_mwh": 50},
                    {"quantity_mw": 10, "price_eur_per_mwh": 40},
                ]
            },
            "ascending price order",
        ),
        (
            {
                "blocks": [
                    {"quantity_mw": 1, "price_eur_per_mwh": 10 + i} for i in range(11)
                ]
            },
            "maximum of 10 blocks",
        ),
        (
            {"blocks": [{"quantity_mw": 400, "price_eur_per_mwh": 45}]},
            "exceeds generator capacity",
        ),
        ({"blocks": [{"quantity_mw": 10, "price_eur_per_mwh": "nan"}]}, "finite"),
    ]
    for overrides, expected in invalid_cases:
        response = submit(alice_headers, **overrides)
        assert response.status_code in (400, 422), (overrides, response.text)
        if response.status_code == 400:
            assert expected.lower() in response.json()["detail"].lower(), (
                overrides,
                response.json(),
            )

    # Generator owned by another player / not in game
    bob_game = create_game(test_client, bob_headers, name="Bob Game", max_turns=1).json()
    bob_p = join_game(test_client, bob_game["id"], bob_headers, company="Bob").json()
    bob_gen = test_db.query(Generator).filter(Generator.player_id == bob_p["id"]).first()
    assert submit(alice_headers, generator_id=bob_gen.id).status_code == 400
    assert submit(alice_headers, generator_id=999999).status_code == 400

    # Offline generator cannot bid
    gen = test_db.query(Generator).filter(Generator.id == gas_id).first()
    gen.status = "offline"
    test_db.commit()
    offline = submit(alice_headers)
    assert offline.status_code == 400
    assert "not online" in offline.json()["detail"].lower()
    gen = test_db.query(Generator).filter(Generator.id == gas_id).first()
    gen.status = "online"
    test_db.commit()

    # Non-finite / malformed payload handled by schema validation
    nan_payload = {
        "game_id": gid,
        "generator_id": gas_id,
        "market_type": "day_ahead",
        "delivery_hour": 1,
        "blocks": [{"quantity_mw": 10, "price_eur_per_mwh": "abc"}],
    }
    assert test_client.post(
        "/api/v1/market/bids/submit", headers=alice_headers, json=nan_payload
    ).status_code == 422

    # Valid bid then delete by non-owner role (403) and non-genco role (403)
    ok = submit(alice_headers)
    assert ok.status_code == 200
    _, observer_headers = new_user(test_client, "bidder_obs", role="observer")
    assert test_client.delete(
        f"/api/v1/market/bids/{ok.json()['id']}", headers=observer_headers
    ).status_code == 403
    assert test_client.delete(
        f"/api/v1/market/bids/{ok.json()['id']}", headers=bob_headers
    ).status_code == 403
    assert test_client.patch(
        f"/api/v1/market/bids/{ok.json()['id']}",
        headers=observer_headers,
        json={
            "game_id": gid,
            "generator_id": gas_id,
            "market_type": "day_ahead",
            "delivery_hour": 1,
            "blocks": [{"quantity_mw": 10, "price_eur_per_mwh": 45}],
        },
    ).status_code == 403


def test_deferred_stub_routes_do_not_crash(test_client):
    """network/financial/portfolio placeholders remain callable for authenticated users."""
    _user, headers = new_user(test_client, "stub_user")
    get_paths = [
        "/api/v1/network/topology?game_id=1",
        "/api/v1/network/power_flow_results?game_id=1",
        "/api/v1/network/congestion_status?game_id=1",
        "/api/v1/financial/balance_sheet",
        "/api/v1/financial/cash_flow",
        "/api/v1/financial/p_and_l",
        "/api/v1/financial/contracts",
        "/api/v1/portfolio/maintenance_schedule",
    ]
    for path in get_paths:
        response = test_client.get(path, headers=headers)
        assert response.status_code == 200, path
        assert "message" in response.json()
    for path in ("/api/v1/portfolio/build_plant", "/api/v1/portfolio/retire_plant/1"):
        response = test_client.post(path, headers=headers)
        assert response.status_code == 200, path
        assert "message" in response.json()
