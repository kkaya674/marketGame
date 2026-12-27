"""Integration tests for the bulk bid endpoint (POST /api/v1/market/bids/bulk).

Covers the frozen TES-80 contract: happy path, upsert, explicit cancellations,
atomic rollback, all bulk-only and reused single-bid validation messages,
auth/ownership/role rules, turn isolation and response schema conformance.
"""

import json
from datetime import datetime

import pytest

from app.models import Bid, Bus, Game, Generator
from app.schemas import BidInfo, BulkBidResultSchema

BULK_URL = "/api/v1/market/bids/bulk"
SUBMIT_URL = "/api/v1/market/bids/submit"

BID_INFO_FIELDS = set(BidInfo.model_fields)


# ---------------------------------------------------------------------------
# Helpers (same patterns as test_contract_flow.py)
# ---------------------------------------------------------------------------
def bearer(token):
    return {"Authorization": f"Bearer {token}"}


def new_user(client, username, role="genco"):
    response = client.post(
        "/api/v1/auth/register",
        json={
            "username": username,
            "email": f"{username}@example.com",
            "password": "secret123",
            "role": role,
        },
    )
    assert response.status_code == 201, response.text
    data = response.json()
    return data["user"], bearer(data["access_token"])


def create_game(client, headers, name="Bulk Game", max_turns=3):
    response = client.post(
        "/api/v1/games/create",
        json={"name": name, "max_turns": max_turns},
        headers=headers,
    )
    assert response.status_code == 201, response.text
    return response.json()


def join_game(client, game_id, headers, company="Test Co", role=None):
    payload = {"company_name": company}
    if role is not None:
        payload["role"] = role
    response = client.post(f"/api/v1/games/{game_id}/join", json=payload, headers=headers)
    assert response.status_code == 201, response.text
    return response.json()


def start_game(client, game_id, headers):
    response = client.post(f"/api/v1/games/{game_id}/start", headers=headers)
    assert response.status_code == 200, response.text
    return response.json()


def advance(client, game_id, headers):
    response = client.post(f"/api/v1/games/{game_id}/advance_turn", headers=headers)
    assert response.status_code == 200, response.text
    return response.json()


def generators_for(client, game_id, headers):
    response = client.get(f"/api/v1/portfolio/generators?game_id={game_id}", headers=headers)
    assert response.status_code == 200, response.text
    return {gen["name"]: gen for gen in response.json()}


def bid_row(hour, qty=100.0, price=50.0, blocks=None):
    if blocks is None:
        blocks = [{"quantity_mw": qty, "price_eur_per_mwh": price}]
    return {"delivery_hour": hour, "blocks": blocks}


def bulk_payload(game_id, generator_id, rows=None, cancel_hours=None, **extra):
    payload = {
        "game_id": game_id,
        "generator_id": generator_id,
        "rows": rows if rows is not None else [],
        "cancel_hours": cancel_hours if cancel_hours is not None else [],
    }
    payload.update(extra)
    return payload


def bulk(client, headers, game_id, generator_id, *, rows=None, cancel_hours=None, **extra):
    return client.post(
        BULK_URL,
        headers=headers,
        json=bulk_payload(game_id, generator_id, rows=rows, cancel_hours=cancel_hours, **extra),
    )


def submit_single(client, headers, game_id, generator_id, hour, qty=100.0, price=50.0, blocks=None):
    return client.post(
        SUBMIT_URL,
        headers=headers,
        json={
            "game_id": game_id,
            "generator_id": generator_id,
            "market_type": "day_ahead",
            "delivery_hour": hour,
            "blocks": (
                blocks if blocks is not None else [{"quantity_mw": qty, "price_eur_per_mwh": price}]
            ),
        },
    )


def add_bid(
    db,
    *,
    game_id,
    player_id,
    generator_id,
    hour,
    status="active",
    turn=1,
    market_type="day_ahead",
    qty=10.0,
    price=20.0,
):
    """Insert a bid row directly (for legacy NULL-turn, other-turn or other-market cases)."""
    bid = Bid(
        game_id=game_id,
        player_id=player_id,
        generator_id=generator_id,
        turn=turn,
        market_type=market_type,
        delivery_start=hour,
        delivery_end=hour,
        bid_blocks=json.dumps([{"quantity_mw": qty, "price_eur_per_mwh": price}]),
        quantity_mw=qty,
        price_eur_per_mwh=price,
        status=status,
        accepted_quantity=0.0,
        submitted_at=datetime.utcnow(),
    )
    db.add(bid)
    db.commit()
    db.refresh(bid)
    return bid.id


def active_bids(db, player_id, *, generator_id=None):
    db.expire_all()
    query = db.query(Bid).filter(Bid.player_id == player_id, Bid.status == "active")
    if generator_id is not None:
        query = query.filter(Bid.generator_id == generator_id)
    return query.order_by(Bid.delivery_end.asc(), Bid.id.asc()).all()


def bid_snapshot(db):
    """Full comparable snapshot of every bid row in the test database."""
    db.expire_all()
    bids = db.query(Bid).order_by(Bid.id.asc()).all()
    return [
        (
            b.id,
            b.game_id,
            b.player_id,
            b.generator_id,
            b.turn,
            b.market_type,
            b.delivery_start,
            b.delivery_end,
            b.quantity_mw,
            b.price_eur_per_mwh,
            b.bid_blocks,
            b.status,
            b.accepted_quantity,
        )
        for b in bids
    ]


@pytest.fixture
def env(test_client, test_db):
    """Started game with two human gencos.

    alice owns Gas CCGT (300 MW) and Wind Farm (150 MW); bob owns Coal Steam and Solar Farm.
    """
    alice_user, alice_headers = new_user(test_client, "alice")
    bob_user, bob_headers = new_user(test_client, "bob")
    game = create_game(test_client, alice_headers, name="Bulk Demo", max_turns=1)
    game_id = game["id"]
    alice_player = join_game(test_client, game_id, alice_headers, company="Alice Power")
    bob_player = join_game(test_client, game_id, bob_headers, company="Bob Power")
    started = start_game(test_client, game_id, alice_headers)
    assert started["ai_players_added"] == 0
    alice_gens = generators_for(test_client, game_id, alice_headers)
    bob_gens = generators_for(test_client, game_id, bob_headers)
    return {
        "client": test_client,
        "db": test_db,
        "game_id": game_id,
        "alice": {
            "user": alice_user,
            "headers": alice_headers,
            "player": alice_player,
            "gas_id": alice_gens["Gas CCGT"]["id"],
            "wind_id": alice_gens["Wind Farm"]["id"],
        },
        "bob": {
            "user": bob_user,
            "headers": bob_headers,
            "player": bob_player,
            "coal_id": bob_gens["Coal Steam"]["id"],
            "solar_id": bob_gens["Solar Farm"]["id"],
        },
    }


# ---------------------------------------------------------------------------
# 1. Happy path + OpenAPI
# ---------------------------------------------------------------------------
def test_bulk_happy_path_saves_all_24_rows_atomically(env):
    client, db, gid = env["client"], env["db"], env["game_id"]
    alice = env["alice"]

    # Rows in reverse order, market_type omitted to verify the day_ahead default.
    rows = [bid_row(hour, qty=20.0 + hour, price=50.0 + hour * 0.5) for hour in range(24, 0, -1)]
    payload = {"game_id": gid, "generator_id": alice["gas_id"], "rows": rows}
    response = client.post(BULK_URL, headers=alice["headers"], json=payload)
    assert response.status_code == 200, response.text
    body = response.json()
    assert set(body.keys()) == {"saved", "cancelled", "saved_count", "cancelled_count"}
    assert body["saved_count"] == 24
    assert body["cancelled_count"] == 0
    assert body["cancelled"] == []

    saved = body["saved"]
    assert [b["delivery_hour"] for b in saved] == list(range(1, 25))
    assert [b["id"] for b in saved] == sorted(b["id"] for b in saved)
    for hour, bid in enumerate(saved, start=1):
        assert bid["game_id"] == gid
        assert bid["player_id"] == alice["player"]["id"]
        assert bid["generator_id"] == alice["gas_id"]
        assert bid["generator_name"] == "Gas CCGT"
        assert bid["market_type"] == "day_ahead"
        assert bid["delivery_hour"] == hour
        assert bid["delivery_start"] == hour
        assert bid["delivery_end"] == hour
        assert bid["blocks"] == [
            {"quantity_mw": 20.0 + hour, "price_eur_per_mwh": 50.0 + hour * 0.5}
        ]
        assert bid["accepted_quantity"] == 0.0
        assert bid["status"] == "active"
        assert bid["submitted_at"]

    db.expire_all()
    active = (
        db.query(Bid)
        .filter(
            Bid.player_id == alice["player"]["id"],
            Bid.generator_id == alice["gas_id"],
            Bid.status == "active",
        )
        .order_by(Bid.delivery_end.asc(), Bid.id.asc())
        .all()
    )
    assert len(active) == 24
    assert [b.delivery_end for b in active] == list(range(1, 25))
    assert all(b.turn == 1 for b in active)
    first = active[0]
    assert first.quantity_mw == 21.0
    assert first.price_eur_per_mwh == 50.5
    assert first.bid_blocks_list == [{"quantity_mw": 21.0, "price_eur_per_mwh": 50.5}]

    listed = client.get(
        f"/api/v1/market/bids?game_id={gid}&status=active", headers=alice["headers"]
    )
    assert listed.status_code == 200
    assert [b["delivery_hour"] for b in listed.json()] == list(range(1, 25))
    assert [b["id"] for b in listed.json()] == [b["id"] for b in saved]


def test_bulk_endpoint_exposed_in_openapi(test_client):
    response = test_client.get("/openapi.json")
    assert response.status_code == 200, response.text
    schema = response.json()
    operation = schema["paths"]["/api/v1/market/bids/bulk"]["post"]
    request_ref = operation["requestBody"]["content"]["application/json"]["schema"]["$ref"]
    response_ref = operation["responses"]["200"]["content"]["application/json"]["schema"]["$ref"]
    assert request_ref.endswith("/BulkBidSubmitSchema")
    assert response_ref.endswith("/BulkBidResultSchema")
    components = schema["components"]["schemas"]
    assert {"BulkBidRowSchema", "BulkBidSubmitSchema", "BulkBidResultSchema"} <= set(components)


# ---------------------------------------------------------------------------
# 2. Upsert / supersede
# ---------------------------------------------------------------------------
def test_bulk_upsert_supersedes_same_hour_without_reporting_it_cancelled(env):
    client, db, gid = env["client"], env["db"], env["game_id"]
    alice, bob = env["alice"], env["bob"]

    old_gas = submit_single(
        client,
        alice["headers"],
        gid,
        alice["gas_id"],
        2,
        blocks=[
            {"quantity_mw": 150, "price_eur_per_mwh": 40},
            {"quantity_mw": 50, "price_eur_per_mwh": 60},
        ],
    )
    assert old_gas.status_code == 200, old_gas.text
    old_gas_id = old_gas.json()["id"]
    other_gen = submit_single(client, alice["headers"], gid, alice["wind_id"], 2, qty=40, price=10)
    other_player = submit_single(client, bob["headers"], gid, bob["coal_id"], 2, qty=100, price=30)
    assert other_gen.status_code == 200, other_gen.text
    assert other_player.status_code == 200, other_player.text

    response = bulk(
        client,
        alice["headers"],
        gid,
        alice["gas_id"],
        rows=[bid_row(2, qty=120.0, price=55.0), bid_row(3, qty=80.0, price=45.0)],
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["saved_count"] == 2 == len(body["saved"])
    assert body["cancelled"] == []
    assert body["cancelled_count"] == 0
    assert [b["delivery_hour"] for b in body["saved"]] == [2, 3]
    assert [b["blocks"] for b in body["saved"]] == [
        [{"quantity_mw": 120.0, "price_eur_per_mwh": 55.0}],
        [{"quantity_mw": 80.0, "price_eur_per_mwh": 45.0}],
    ]
    assert body["saved"][0]["id"] != old_gas_id

    db.expire_all()
    assert db.query(Bid).filter(Bid.id == old_gas_id).first().status == "cancelled"
    gas_active = active_bids(db, alice["player"]["id"], generator_id=alice["gas_id"])
    assert [b.delivery_end for b in gas_active] == [2, 3]
    assert gas_active[0].id == body["saved"][0]["id"]
    assert gas_active[0].quantity_mw == 120.0
    assert gas_active[0].price_eur_per_mwh == 55.0
    assert gas_active[0].bid_blocks_list == [{"quantity_mw": 120.0, "price_eur_per_mwh": 55.0}]
    # Same hour bids of another generator / another player stay untouched.
    assert db.query(Bid).filter(Bid.id == other_gen.json()["id"]).first().status == "active"
    assert db.query(Bid).filter(Bid.id == other_player.json()["id"]).first().status == "active"


# ---------------------------------------------------------------------------
# 3. rows + cancel_hours in one call
# ---------------------------------------------------------------------------
def test_bulk_rows_and_cancel_hours_combined(env):
    client, db, gid = env["client"], env["db"], env["game_id"]
    alice = env["alice"]
    old5 = submit_single(
        client, alice["headers"], gid, alice["gas_id"], 5, qty=100, price=50
    ).json()
    old6 = submit_single(
        client, alice["headers"], gid, alice["gas_id"], 6, qty=100, price=51
    ).json()
    old7 = submit_single(
        client, alice["headers"], gid, alice["gas_id"], 7, qty=100, price=52
    ).json()

    response = bulk(
        client,
        alice["headers"],
        gid,
        alice["gas_id"],
        rows=[bid_row(6, qty=150.0, price=61.0), bid_row(9, qty=90.0, price=40.0)],
        cancel_hours=[7],
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["saved_count"] == 2 == len(body["saved"])
    assert body["cancelled_count"] == 1 == len(body["cancelled"])
    assert [b["delivery_hour"] for b in body["saved"]] == [6, 9]
    assert [b["id"] for b in body["saved"]] == sorted(b["id"] for b in body["saved"])

    cancelled_bid = body["cancelled"][0]
    assert cancelled_bid["id"] == old7["id"]
    assert cancelled_bid["delivery_hour"] == 7
    assert cancelled_bid["status"] == "cancelled"
    assert cancelled_bid["generator_name"] == "Gas CCGT"
    assert cancelled_bid["blocks"] == [{"quantity_mw": 100.0, "price_eur_per_mwh": 52.0}]

    db.expire_all()
    statuses = {b.id: b.status for b in db.query(Bid).filter(Bid.game_id == gid).all()}
    assert statuses[old5["id"]] == "active"  # unrelated hour untouched
    assert statuses[old6["id"]] == "cancelled"  # superseded by new row, not reported
    assert statuses[old7["id"]] == "cancelled"  # explicitly cancelled
    assert statuses[body["saved"][0]["id"]] == "active"
    assert statuses[body["saved"][1]["id"]] == "active"
    active = active_bids(db, alice["player"]["id"], generator_id=alice["gas_id"])
    assert [(b.delivery_end, b.status) for b in active] == [
        (5, "active"),
        (6, "active"),
        (9, "active"),
    ]
    assert active[1].quantity_mw == 150.0 and active[1].price_eur_per_mwh == 61.0
    assert db.query(Bid).filter(Bid.game_id == gid).count() == 5


# ---------------------------------------------------------------------------
# 4. Cancel-only: idempotent, missing hour ignored, duplicates de-duplicated
# ---------------------------------------------------------------------------
def test_bulk_cancel_only_is_idempotent_and_deduplicates(env):
    client, db, gid = env["client"], env["db"], env["game_id"]
    alice = env["alice"]
    keep = submit_single(
        client, alice["headers"], gid, alice["gas_id"], 3, qty=100, price=50
    ).json()
    target = submit_single(
        client, alice["headers"], gid, alice["gas_id"], 4, qty=100, price=51
    ).json()

    response = bulk(
        client,
        alice["headers"],
        gid,
        alice["gas_id"],
        rows=[],
        cancel_hours=[4, 12, 4, 4],  # hour 12 has no active bid; duplicates are silent
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["saved"] == []
    assert body["saved_count"] == 0
    assert body["cancelled_count"] == 1 == len(body["cancelled"])
    assert body["cancelled"][0]["id"] == target["id"]
    assert body["cancelled"][0]["status"] == "cancelled"
    assert body["cancelled"][0]["delivery_hour"] == 4

    db.expire_all()
    assert db.query(Bid).filter(Bid.id == target["id"]).first().status == "cancelled"
    assert db.query(Bid).filter(Bid.id == keep["id"]).first().status == "active"
    assert db.query(Bid).filter(Bid.game_id == gid).count() == 2

    # Repeating the same request is a silent no-op.
    repeat = bulk(client, alice["headers"], gid, alice["gas_id"], cancel_hours=[4, 12])
    assert repeat.status_code == 200, repeat.text
    assert repeat.json() == {
        "saved": [],
        "cancelled": [],
        "saved_count": 0,
        "cancelled_count": 0,
    }
    assert db.query(Bid).filter(Bid.game_id == gid).count() == 2


# ---------------------------------------------------------------------------
# 5. Atomic rollback
# ---------------------------------------------------------------------------
def test_bulk_atomic_rollback_when_later_row_is_invalid(env):
    client, db, gid = env["client"], env["db"], env["game_id"]
    alice = env["alice"]
    old1 = submit_single(
        client, alice["headers"], gid, alice["gas_id"], 1, qty=100, price=50
    ).json()
    old7 = submit_single(
        client, alice["headers"], gid, alice["gas_id"], 7, qty=100, price=50
    ).json()
    before = bid_snapshot(db)

    response = bulk(
        client,
        alice["headers"],
        gid,
        alice["gas_id"],
        rows=[
            bid_row(2, qty=120.0, price=55.0),  # would be valid
            bid_row(1, qty=200.0, price=60.0),  # would supersede old1
            bid_row(9, qty=500.0, price=45.0),  # invalid: 500 MW > 300 MW capacity
        ],
        cancel_hours=[7],  # would cancel old7
    )
    assert response.status_code == 400, response.text
    assert (
        response.json()["detail"]
        == "Total bid quantity 500.0 MW exceeds generator capacity 300.0 MW"
    )
    assert bid_snapshot(db) == before

    db.expire_all()
    assert db.query(Bid).filter(Bid.id == old1["id"]).first().status == "active"
    assert db.query(Bid).filter(Bid.id == old7["id"]).first().status == "active"
    assert (
        db.query(Bid)
        .filter(
            Bid.generator_id == alice["gas_id"],
            Bid.player_id == alice["player"]["id"],
            Bid.delivery_end.in_([2, 9]),
        )
        .count()
        == 0
    )
    listed = client.get(
        f"/api/v1/market/bids?game_id={gid}&status=active", headers=alice["headers"]
    ).json()
    assert sorted(b["id"] for b in listed) == sorted([old1["id"], old7["id"]])


def test_bulk_overlap_between_rows_and_cancel_hours_rejected_atomically(env):
    client, db, gid = env["client"], env["db"], env["game_id"]
    alice = env["alice"]
    old3 = submit_single(
        client, alice["headers"], gid, alice["gas_id"], 3, qty=100, price=50
    ).json()
    before = bid_snapshot(db)

    response = bulk(
        client,
        alice["headers"],
        gid,
        alice["gas_id"],
        rows=[bid_row(1, qty=50.0, price=40.0), bid_row(3, qty=60.0, price=41.0)],
        cancel_hours=[3],
    )
    assert response.status_code == 400, response.text
    assert response.json()["detail"] == "delivery_hour 3 cannot be both submitted and cancelled"
    assert bid_snapshot(db) == before
    db.expire_all()
    assert db.query(Bid).filter(Bid.id == old3["id"]).first().status == "active"
    assert db.query(Bid).filter(Bid.game_id == gid).count() == 1


def test_bulk_duplicate_hour_in_rows_rejected_atomically(env):
    client, db, gid = env["client"], env["db"], env["game_id"]
    alice = env["alice"]
    old2 = submit_single(
        client, alice["headers"], gid, alice["gas_id"], 2, qty=100, price=50
    ).json()
    before = bid_snapshot(db)

    response = bulk(
        client,
        alice["headers"],
        gid,
        alice["gas_id"],
        rows=[
            bid_row(1, qty=50.0, price=40.0),
            bid_row(5, qty=60.0, price=41.0),
            bid_row(5, qty=70.0, price=42.0),
        ],
    )
    assert response.status_code == 400, response.text
    assert response.json()["detail"] == "Duplicate delivery_hour 5 in bulk rows"
    assert bid_snapshot(db) == before
    db.expire_all()
    assert db.query(Bid).filter(Bid.id == old2["id"]).first().status == "active"
    assert db.query(Bid).filter(Bid.game_id == gid).count() == 1


# ---------------------------------------------------------------------------
# 8-9. Empty request, hour range, market type
# ---------------------------------------------------------------------------
@pytest.mark.parametrize(
    "body_overrides",
    [
        {"rows": [], "cancel_hours": []},
        {},  # rows and cancel_hours omitted -> schema defaults []
    ],
)
def test_bulk_empty_request_rejected(env, body_overrides):
    client, db, gid = env["client"], env["db"], env["game_id"]
    alice = env["alice"]
    payload = {"game_id": gid, "generator_id": alice["gas_id"], **body_overrides}
    response = client.post(BULK_URL, headers=alice["headers"], json=payload)
    assert response.status_code == 400, response.text
    assert response.json()["detail"] == "Bulk request must include at least one row or cancel hour"
    assert db.query(Bid).filter(Bid.game_id == gid).count() == 0


@pytest.mark.parametrize(
    "overrides, expected_detail",
    [
        ({"rows": [bid_row(0)]}, "Delivery hour must be between 1 and 24"),
        ({"rows": [bid_row(25)]}, "Delivery hour must be between 1 and 24"),
        ({"cancel_hours": [0]}, "Delivery hour must be between 1 and 24"),
        ({"cancel_hours": [25]}, "Delivery hour must be between 1 and 24"),
        (
            {"rows": [bid_row(1)], "market_type": "intraday"},
            "Unsupported market_type 'intraday'; only day_ahead is supported in this MVP",
        ),
        (
            {"cancel_hours": [3], "market_type": "intraday"},
            "Unsupported market_type 'intraday'; only day_ahead is supported in this MVP",
        ),
        (
            {"rows": [bid_row(1)], "market_type": "fcr"},
            "Unsupported market_type 'fcr'; only day_ahead is supported in this MVP",
        ),
    ],
)
def test_bulk_out_of_range_hours_and_unsupported_market_type_rejected(
    env, overrides, expected_detail
):
    client, db, gid = env["client"], env["db"], env["game_id"]
    alice = env["alice"]
    # Seed an active bid at hour 3 so the intraday cancel case proves market_type is
    # rejected before any cancellation happens.
    submit_single(client, alice["headers"], gid, alice["gas_id"], 3, qty=100, price=50)
    before = bid_snapshot(db)

    response = bulk(client, alice["headers"], gid, alice["gas_id"], **overrides)
    assert response.status_code == 400, response.text
    assert response.json()["detail"] == expected_detail
    assert bid_snapshot(db) == before


# ---------------------------------------------------------------------------
# 10. Multi-block rows and reused single-bid block rules
# ---------------------------------------------------------------------------
def test_bulk_multi_block_rows_accepted_and_persisted(env):
    client, db, gid = env["client"], env["db"], env["game_id"]
    alice = env["alice"]
    response = bulk(
        client,
        alice["headers"],
        gid,
        alice["gas_id"],
        rows=[
            bid_row(
                2,
                blocks=[
                    {"quantity_mw": 200.0, "price_eur_per_mwh": 40.0},
                    {"quantity_mw": 80.0, "price_eur_per_mwh": 55.0},
                ],
            ),
            bid_row(4, qty=300.0, price=500.0),  # boundary: full capacity, max price
            bid_row(6, qty=1.0, price=0.0),  # boundary: min quantity, zero price
        ],
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["saved_count"] == 3
    assert body["cancelled_count"] == 0
    multi, full, zero = body["saved"]
    assert multi["delivery_hour"] == 2
    assert multi["blocks"] == [
        {"quantity_mw": 200.0, "price_eur_per_mwh": 40.0},
        {"quantity_mw": 80.0, "price_eur_per_mwh": 55.0},
    ]
    assert full["blocks"] == [{"quantity_mw": 300.0, "price_eur_per_mwh": 500.0}]
    assert zero["blocks"] == [{"quantity_mw": 1.0, "price_eur_per_mwh": 0.0}]

    db.expire_all()
    stored = db.query(Bid).filter(Bid.id == multi["id"]).first()
    assert stored.bid_blocks_list == [
        {"quantity_mw": 200.0, "price_eur_per_mwh": 40.0},
        {"quantity_mw": 80.0, "price_eur_per_mwh": 55.0},
    ]
    assert stored.quantity_mw == 280.0  # sum of blocks, same as single submit
    assert stored.price_eur_per_mwh == 40.0  # lowest block price, same as single submit
    assert stored.status == "active"
    assert stored.turn == 1


@pytest.mark.parametrize(
    "blocks, expected_detail",
    [
        ([], "Bid must contain at least one price block"),
        (
            [{"quantity_mw": 1, "price_eur_per_mwh": 10 + i} for i in range(11)],
            "Bid exceeds maximum of 10 blocks per bid",
        ),
        (
            [{"quantity_mw": 0.5, "price_eur_per_mwh": 10}],
            "Block 0: Quantity must be at least 1 MW",
        ),
        (
            [{"quantity_mw": 10, "price_eur_per_mwh": -1}],
            "Block 0: Price cannot be negative",
        ),
        (
            [{"quantity_mw": 10, "price_eur_per_mwh": 600}],
            "Block 0: Price 600.0 exceeds maximum of €500/MWh",
        ),
        (
            [
                {"quantity_mw": 100, "price_eur_per_mwh": 60},
                {"quantity_mw": 50, "price_eur_per_mwh": 50},
            ],
            "Blocks must be in ascending price order (block 1 violates this)",
        ),
        (
            [
                {"quantity_mw": 200, "price_eur_per_mwh": 30},
                {"quantity_mw": 150, "price_eur_per_mwh": 40},
            ],
            "Total bid quantity 350.0 MW exceeds generator capacity 300.0 MW",
        ),
        (
            [{"quantity_mw": 10, "price_eur_per_mwh": "nan"}],
            "Block quantity_mw and price_eur_per_mwh must be finite numbers",
        ),
    ],
)
def test_bulk_reuses_single_bid_block_rules(env, blocks, expected_detail):
    client, db, gid = env["client"], env["db"], env["game_id"]
    alice = env["alice"]
    before = bid_snapshot(db)
    # The invalid row comes last: earlier valid rows must not be persisted.
    response = bulk(
        client,
        alice["headers"],
        gid,
        alice["gas_id"],
        rows=[bid_row(1, qty=100.0, price=45.0), {"delivery_hour": 5, "blocks": blocks}],
    )
    assert response.status_code == 400, response.text
    assert response.json()["detail"] == expected_detail
    assert bid_snapshot(db) == before
    assert db.query(Bid).filter(Bid.game_id == gid).count() == 0


# ---------------------------------------------------------------------------
# 11. Auth, roles, ownership, game and generator status
# ---------------------------------------------------------------------------
def test_bulk_auth_and_role_checks(env):
    client, db, gid = env["client"], env["db"], env["game_id"]
    alice = env["alice"]
    payload = bulk_payload(gid, alice["gas_id"], rows=[bid_row(1, qty=100.0, price=50.0)])

    # Not authenticated -> same behavior as today (HTTPBearer 403, invalid token 401).
    assert client.post(BULK_URL, json=payload).status_code == 403
    assert client.post(BULK_URL, headers=bearer("not.a.token"), json=payload).status_code == 401

    # observer / retailer / tso are rejected by the same role gate as single submit.
    for username, role in (
        ("obs_user", "observer"),
        ("ret_user", "retailer"),
        ("tso_user", "tso"),
    ):
        _, headers = new_user(client, username, role=role)
        response = client.post(BULK_URL, headers=headers, json=payload)
        assert response.status_code == 403, (role, response.text)
        assert "Insufficient permissions" in response.json()["detail"]
    assert db.query(Bid).filter(Bid.game_id == gid).count() == 0


def test_bulk_player_generator_ownership_and_scope_errors(env):
    client, db, gid = env["client"], env["db"], env["game_id"]
    alice, bob = env["alice"], env["bob"]
    rows = [bid_row(1, qty=100.0, price=50.0)]

    # Another player's generator -> 400 (rows and cancel-only).
    other_gen = bulk(client, alice["headers"], gid, bob["coal_id"], rows=rows)
    assert other_gen.status_code == 400, other_gen.text
    assert other_gen.json()["detail"] == "Player does not own this generator"
    cancel_other = bulk(client, alice["headers"], gid, bob["coal_id"], cancel_hours=[1])
    assert cancel_other.status_code == 400, cancel_other.text
    assert cancel_other.json()["detail"] == "Player does not own this generator"

    # Unknown generator -> 400 (rows and cancel-only).
    unknown_gen = bulk(client, alice["headers"], gid, 999999, rows=rows)
    assert unknown_gen.status_code == 400, unknown_gen.text
    assert unknown_gen.json()["detail"] == "Generator 999999 not found"
    cancel_unknown = bulk(client, alice["headers"], gid, 999999, cancel_hours=[1])
    assert cancel_unknown.status_code == 400, cancel_unknown.text
    assert cancel_unknown.json()["detail"] == "Generator 999999 not found"

    # User without a player in this game -> 404 (existing player behavior kept).
    _, outsider_headers = new_user(client, "outsider")
    missing_player = bulk(client, outsider_headers, gid, alice["gas_id"], rows=rows)
    assert missing_player.status_code == 404, missing_player.text
    assert missing_player.json()["detail"] == "Player not found for this game"
    missing_cancel = bulk(client, outsider_headers, gid, alice["gas_id"], cancel_hours=[1])
    assert missing_cancel.status_code == 404, missing_cancel.text
    assert missing_cancel.json()["detail"] == "Player not found for this game"
    assert db.query(Bid).filter(Bid.game_id == gid).count() == 0


def test_bulk_rejects_generator_that_does_not_belong_to_players_game(env):
    client, db, gid = env["client"], env["db"], env["game_id"]
    alice = env["alice"]
    _, other_headers = new_user(client, "other_owner")
    other_game = create_game(client, other_headers, name="Other Game", max_turns=1)
    other_bus = db.query(Bus).filter(Bus.game_id == other_game["id"]).first()
    rogue_gen = Generator(
        game_id=other_game["id"],
        bus_id=other_bus.id,
        player_id=alice["player"]["id"],
        name="Rogue Gen",
        gen_type="Gas",
        capacity_mw=100.0,
        marginal_cost=20.0,
        status="online",
    )
    db.add(rogue_gen)
    db.commit()
    db.refresh(rogue_gen)
    rogue_id = rogue_gen.id

    response = bulk(client, alice["headers"], gid, rogue_id, rows=[bid_row(1)])
    assert response.status_code == 400, response.text
    assert response.json()["detail"] == "Generator does not belong to this game"
    cancel_response = bulk(client, alice["headers"], gid, rogue_id, cancel_hours=[1])
    assert cancel_response.status_code == 400, cancel_response.text
    assert cancel_response.json()["detail"] == "Generator does not belong to this game"
    assert db.query(Bid).count() == 0


def test_bulk_rejected_when_game_is_not_in_progress(env):
    client, db, gid = env["client"], env["db"], env["game_id"]
    alice = env["alice"]

    # Setup game (joined, not started) -> 400 "Game is not in progress".
    setup_game = create_game(client, alice["headers"], name="Setup Bulk", max_turns=1)
    setup_player = join_game(client, setup_game["id"], alice["headers"], company="Alice Setup")
    setup_gas = generators_for(client, setup_game["id"], alice["headers"])["Gas CCGT"]
    setup_resp = bulk(
        client, alice["headers"], setup_game["id"], setup_gas["id"], rows=[bid_row(1)]
    )
    assert setup_resp.status_code == 400, setup_resp.text
    assert setup_resp.json()["detail"] == "Game is not in progress"
    assert (
        db.query(Bid)
        .filter(Bid.player_id == setup_player["id"], Bid.game_id == setup_game["id"])
        .count()
        == 0
    )

    # Completed game -> 400 "Game is not in progress".
    wrap_game = create_game(client, alice["headers"], name="Wrap Up", max_turns=1)
    wrap_player = join_game(client, wrap_game["id"], alice["headers"], company="Alice Wrap")
    wrap_gas = generators_for(client, wrap_game["id"], alice["headers"])["Gas CCGT"]
    start_game(client, wrap_game["id"], alice["headers"])
    advance(client, wrap_game["id"], alice["headers"])
    db.expire_all()
    assert db.query(Game).filter(Game.id == wrap_game["id"]).first().status == "completed"

    completed_resp = bulk(
        client, alice["headers"], wrap_game["id"], wrap_gas["id"], rows=[bid_row(1)]
    )
    assert completed_resp.status_code == 400, completed_resp.text
    assert completed_resp.json()["detail"] == "Game is not in progress"
    # Only the solo game's AI opponent has bids; alice's bulk request saved nothing.
    assert (
        db.query(Bid)
        .filter(Bid.player_id == wrap_player["id"], Bid.game_id == wrap_game["id"])
        .count()
        == 0
    )

    # The original in-progress game is unaffected: rows still save.
    ok = bulk(client, alice["headers"], gid, alice["gas_id"], rows=[bid_row(1)])
    assert ok.status_code == 200, ok.text


def test_bulk_rejected_when_generator_is_not_online(env):
    client, db, gid = env["client"], env["db"], env["game_id"]
    alice = env["alice"]
    before = bid_snapshot(db)

    for status_value in ("offline", "maintenance"):
        gen = db.query(Generator).filter(Generator.id == alice["gas_id"]).first()
        gen.status = status_value
        db.commit()

        response = bulk(
            client,
            alice["headers"],
            gid,
            alice["gas_id"],
            rows=[bid_row(1, qty=100.0, price=50.0)],
        )
        assert response.status_code == 400, (status_value, response.text)
        assert response.json()["detail"] == (
            f"Generator Gas CCGT is not online (status: {status_value})"
        )
        assert bid_snapshot(db) == before

    gen = db.query(Generator).filter(Generator.id == alice["gas_id"]).first()
    gen.status = "online"
    db.commit()
    ok = bulk(client, alice["headers"], gid, alice["gas_id"], rows=[bid_row(1)])
    assert ok.status_code == 200, ok.text


def test_bulk_cancel_only_works_when_generator_offline_or_game_completed(env):
    client, db, gid = env["client"], env["db"], env["game_id"]
    alice = env["alice"]

    # Offline generator: rows rejected, cancel-only still allowed (mirrors DELETE semantics).
    offline_target = submit_single(
        client, alice["headers"], gid, alice["gas_id"], 2, qty=100, price=50
    ).json()
    gen = db.query(Generator).filter(Generator.id == alice["gas_id"]).first()
    gen.status = "offline"
    db.commit()

    response = bulk(client, alice["headers"], gid, alice["gas_id"], cancel_hours=[2])
    assert response.status_code == 200, response.text
    assert response.json()["cancelled_count"] == 1
    assert response.json()["cancelled"][0]["id"] == offline_target["id"]
    assert response.json()["cancelled"][0]["status"] == "cancelled"
    gen = db.query(Generator).filter(Generator.id == alice["gas_id"]).first()
    gen.status = "online"
    db.commit()

    # Completed game: rows rejected (see test above), cancel-only still cancels
    # an in-scope active bid without requiring game.status == in_progress.
    wrap_game = create_game(client, alice["headers"], name="Wrap Cancel", max_turns=1)
    wrap_player = join_game(client, wrap_game["id"], alice["headers"], company="Alice Wrap")
    wrap_gas = generators_for(client, wrap_game["id"], alice["headers"])["Gas CCGT"]
    start_game(client, wrap_game["id"], alice["headers"])
    advance(client, wrap_game["id"], alice["headers"])
    db.expire_all()
    wrap_row = db.query(Game).filter(Game.id == wrap_game["id"]).first()
    assert wrap_row.status == "completed"
    wrap_bid_id = add_bid(
        db,
        game_id=wrap_game["id"],
        player_id=wrap_player["id"],
        generator_id=wrap_gas["id"],
        hour=5,
        turn=wrap_row.current_turn,
    )

    completed_rows = bulk(
        client, alice["headers"], wrap_game["id"], wrap_gas["id"], rows=[bid_row(1)]
    )
    assert completed_rows.status_code == 400, completed_rows.text
    assert completed_rows.json()["detail"] == "Game is not in progress"

    completed_cancel = bulk(
        client, alice["headers"], wrap_game["id"], wrap_gas["id"], cancel_hours=[5]
    )
    assert completed_cancel.status_code == 200, completed_cancel.text
    assert completed_cancel.json()["saved_count"] == 0
    assert completed_cancel.json()["cancelled_count"] == 1
    assert completed_cancel.json()["cancelled"][0]["id"] == wrap_bid_id
    assert completed_cancel.json()["cancelled"][0]["status"] == "cancelled"


# ---------------------------------------------------------------------------
# 12. Turn / scope isolation for bulk cancellations
# ---------------------------------------------------------------------------
def test_bulk_cancel_isolation_by_generator_player_market_and_turn(env):
    client, db, gid = env["client"], env["db"], env["game_id"]
    alice, bob = env["alice"], env["bob"]

    # In-scope bids that MUST be cancelled by cancel_hours=[8, 5]:
    target_hour5 = submit_single(
        client, alice["headers"], gid, alice["gas_id"], 5, qty=100, price=50
    ).json()["id"]
    legacy_null_turn_hour8 = add_bid(
        db,
        game_id=gid,
        player_id=alice["player"]["id"],
        generator_id=alice["gas_id"],
        hour=8,
        turn=None,
    )

    # Out-of-scope bids that MUST stay active:
    same_gen_other_hour = submit_single(
        client, alice["headers"], gid, alice["gas_id"], 6, qty=100, price=50
    ).json()["id"]
    other_generator = submit_single(
        client, alice["headers"], gid, alice["wind_id"], 5, qty=40, price=10
    ).json()["id"]
    other_player = submit_single(
        client, bob["headers"], gid, bob["coal_id"], 5, qty=100, price=30
    ).json()["id"]
    other_market = add_bid(
        db,
        game_id=gid,
        player_id=alice["player"]["id"],
        generator_id=alice["gas_id"],
        hour=5,
        market_type="intraday",
    )
    other_turn = add_bid(
        db,
        game_id=gid,
        player_id=alice["player"]["id"],
        generator_id=alice["gas_id"],
        hour=5,
        turn=2,
    )
    # Synthetic row: same generator/hour as target but a different player_id; the
    # cancel filter must scope by player as well.
    same_gen_other_player = add_bid(
        db,
        game_id=gid,
        player_id=bob["player"]["id"],
        generator_id=alice["gas_id"],
        hour=5,
    )

    response = bulk(client, alice["headers"], gid, alice["gas_id"], cancel_hours=[8, 5])
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["saved"] == []
    assert body["saved_count"] == 0
    assert body["cancelled_count"] == 2 == len(body["cancelled"])
    # Ordered by delivery_hour asc, id asc regardless of request cancel order.
    assert [b["id"] for b in body["cancelled"]] == [target_hour5, legacy_null_turn_hour8]
    assert [b["delivery_hour"] for b in body["cancelled"]] == [5, 8]
    assert all(b["status"] == "cancelled" for b in body["cancelled"])

    db.expire_all()
    expected_statuses = {
        target_hour5: "cancelled",
        legacy_null_turn_hour8: "cancelled",
        same_gen_other_hour: "active",
        other_generator: "active",
        other_player: "active",
        other_market: "active",
        other_turn: "active",
        same_gen_other_player: "active",
    }
    for bid_id, expected_status in expected_statuses.items():
        stored = db.query(Bid).filter(Bid.id == bid_id).first()
        assert stored.status == expected_status, bid_id


# ---------------------------------------------------------------------------
# 13. Allowed roles: genco and trader
# ---------------------------------------------------------------------------
def test_bulk_trader_and_genco_roles_allowed(test_client):
    # genco
    _, genco_headers = new_user(test_client, "genco_role")
    genco_game = create_game(test_client, genco_headers, name="Genco Bulk", max_turns=1)
    join_game(test_client, genco_game["id"], genco_headers, company="Genco Co")
    genco_gas = generators_for(test_client, genco_game["id"], genco_headers)["Gas CCGT"]
    start_game(test_client, genco_game["id"], genco_headers)
    genco_resp = bulk(
        test_client,
        genco_headers,
        genco_game["id"],
        genco_gas["id"],
        rows=[bid_row(1, qty=110.0, price=42.0)],
    )
    assert genco_resp.status_code == 200, genco_resp.text
    assert genco_resp.json()["saved_count"] == 1
    assert genco_resp.json()["saved"][0]["status"] == "active"

    # trader
    _, trader_headers = new_user(test_client, "trader_role", role="trader")
    trader_game = create_game(test_client, trader_headers, name="Trader Bulk", max_turns=1)
    join_game(test_client, trader_game["id"], trader_headers, company="Trader Co", role="trader")
    trader_gas = generators_for(test_client, trader_game["id"], trader_headers)["Gas CCGT"]
    start_game(test_client, trader_game["id"], trader_headers)
    trader_resp = bulk(
        test_client,
        trader_headers,
        trader_game["id"],
        trader_gas["id"],
        rows=[bid_row(1, qty=110.0, price=42.0), bid_row(2, qty=90.0, price=45.0)],
        cancel_hours=[3],
    )
    assert trader_resp.status_code == 200, trader_resp.text
    body = trader_resp.json()
    assert body["saved_count"] == 2
    assert [b["delivery_hour"] for b in body["saved"]] == [1, 2]
    assert body["cancelled_count"] == 0


# ---------------------------------------------------------------------------
# 14. Response schema conformance
# ---------------------------------------------------------------------------
def test_bulk_response_conforms_to_contract_schema(env):
    client, gid = env["client"], env["game_id"]
    alice = env["alice"]
    existing = submit_single(
        client, alice["headers"], gid, alice["gas_id"], 4, qty=100, price=50
    ).json()
    response = bulk(
        client,
        alice["headers"],
        gid,
        alice["gas_id"],
        rows=[bid_row(1, qty=100.0, price=50.0), bid_row(2, qty=120.0, price=55.5)],
        cancel_hours=[4],
    )
    assert response.status_code == 200, response.text
    body = response.json()
    parsed = BulkBidResultSchema.model_validate(body)
    assert parsed.saved_count == len(parsed.saved) == 2
    assert parsed.cancelled_count == len(parsed.cancelled) == 1
    assert all(isinstance(item, BidInfo) for item in parsed.saved + parsed.cancelled)
    assert parsed.cancelled[0].id == existing["id"]
    assert parsed.cancelled[0].status == "cancelled"
    for item in body["saved"] + body["cancelled"]:
        assert set(item.keys()) == BID_INFO_FIELDS


# ---------------------------------------------------------------------------
# Defensive limits + Pydantic shape errors
# ---------------------------------------------------------------------------
def test_bulk_exceeding_max_rows_rejected(env):
    client, db, gid = env["client"], env["db"], env["game_id"]
    alice = env["alice"]
    before = bid_snapshot(db)
    rows = [bid_row(hour, qty=10.0, price=20.0) for hour in range(1, 25)]
    rows.append(bid_row(1, qty=10.0, price=20.0))  # 25 rows
    response = bulk(client, alice["headers"], gid, alice["gas_id"], rows=rows)
    assert response.status_code == 400, response.text
    assert response.json()["detail"] == "Bulk request exceeds maximum of 24 rows"
    assert bid_snapshot(db) == before


def test_bulk_shape_errors_use_existing_422_handler(env):
    client, db, gid = env["client"], env["db"], env["game_id"]
    alice = env["alice"]
    headers = alice["headers"]
    bad_payloads = [
        {"generator_id": alice["gas_id"], "rows": [bid_row(1)]},  # missing game_id
        {"game_id": gid, "rows": [bid_row(1)]},  # missing generator_id
        {"game_id": gid, "generator_id": alice["gas_id"], "rows": "not-a-list"},
        {"game_id": gid, "generator_id": alice["gas_id"], "cancel_hours": "not-a-list"},
        {
            "game_id": gid,
            "generator_id": alice["gas_id"],
            "rows": [{"delivery_hour": 1}],  # row missing blocks
        },
        {
            "game_id": gid,
            "generator_id": alice["gas_id"],
            "rows": [{"delivery_hour": "abc", "blocks": []}],
        },
        {"game_id": gid, "generator_id": alice["gas_id"], "cancel_hours": ["abc"]},
        {"game_id": gid, "generator_id": alice["gas_id"], "cancel_hours": [1.5]},
        {
            "game_id": gid,
            "generator_id": alice["gas_id"],
            "rows": [
                {
                    "delivery_hour": 1,
                    "blocks": [{"quantity_mw": "abc", "price_eur_per_mwh": 10}],
                }
            ],
        },
    ]
    for payload in bad_payloads:
        response = client.post(BULK_URL, headers=headers, json=payload)
        assert response.status_code == 422, (payload, response.text)
    assert db.query(Bid).filter(Bid.game_id == gid).count() == 0
