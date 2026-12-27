"""Tests for game management API endpoints."""

import json
import pytest
from fastapi import status


class TestGameCreate:
    """Tests for POST /api/v1/games/create endpoint."""

    def test_create_game_success(self, test_client, auth_headers_admin):
        """Test creating a new game with admin credentials."""
        payload = {"name": "Test Game", "max_turns": 24, "network_config": {"zones": 4}}
        response = test_client.post(
            "/api/v1/games/create", json=payload, headers=auth_headers_admin
        )
        assert response.status_code == status.HTTP_201_CREATED
        data = response.json()
        assert data["name"] == "Test Game"
        assert data["max_turns"] == 24
        assert data["status"] == "setup"
        assert data["id"] is not None

    def test_create_game_missing_name(self, test_client, auth_headers_admin):
        """Test that missing name returns 422 validation error."""
        payload = {"max_turns": 24}
        response = test_client.post(
            "/api/v1/games/create", json=payload, headers=auth_headers_admin
        )
        assert response.status_code == status.HTTP_422_UNPROCESSABLE_ENTITY

    def test_create_game_no_token(self, test_client):
        """Test that unauthenticated request returns 403."""
        payload = {"name": "Test", "max_turns": 24}
        response = test_client.post("/api/v1/games/create", json=payload)
        assert response.status_code == status.HTTP_403_FORBIDDEN

    def test_create_game_any_authenticated_user_becomes_gm(self, test_client, auth_headers_player):
        """Any authenticated user may create a game and becomes its game master."""
        payload = {"name": "Player Created Game", "max_turns": 24}
        response = test_client.post(
            "/api/v1/games/create", json=payload, headers=auth_headers_player
        )
        assert response.status_code == status.HTTP_201_CREATED
        data = response.json()
        assert data["max_turns"] == 24
        assert data["current_turn"] == 0
        assert data["last_processed_turn"] is None
        # Provisioned world: creator can start the game even without global gm/admin role.
        created_id = data["id"]
        join = test_client.post(
            f"/api/v1/games/{created_id}/join",
            json={"company_name": "Solo GenCo", "role": "genco"},
            headers=auth_headers_player,
        )
        assert join.status_code == status.HTTP_201_CREATED
        start = test_client.post(
            f"/api/v1/games/{created_id}/start", headers=auth_headers_player
        )
        assert start.status_code == status.HTTP_200_OK
        assert start.json()["ai_players_added"] == 1


class TestGameGet:
    """Tests for GET /api/v1/games/{game_id} endpoint."""

    def test_get_game_success(self, test_client, auth_headers_admin, game_id):
        """Test retrieving game details."""
        response = test_client.get(f"/api/v1/games/{game_id}", headers=auth_headers_admin)
        assert response.status_code == status.HTTP_200_OK
        data = response.json()
        assert data["id"] == game_id
        assert "status" in data
        assert "players" in data

    def test_get_game_not_found(self, test_client, auth_headers_admin):
        """Test that invalid game_id returns 404."""
        response = test_client.get("/api/v1/games/99999", headers=auth_headers_admin)
        assert response.status_code == status.HTTP_404_NOT_FOUND

    def test_get_game_no_token(self, test_client, game_id):
        """Test that unauthenticated request returns 403."""
        response = test_client.get(f"/api/v1/games/{game_id}")
        assert response.status_code == status.HTTP_403_FORBIDDEN


class TestGameJoin:
    """Tests for POST /api/v1/games/{game_id}/join endpoint."""

    def test_join_game_success(self, test_client, auth_headers_player, game_id):
        """Test joining a game as a player."""
        payload = {"company_name": "Test Energy Co", "role": "genco"}
        response = test_client.post(
            f"/api/v1/games/{game_id}/join", json=payload, headers=auth_headers_player
        )
        assert response.status_code == status.HTTP_201_CREATED
        data = response.json()
        assert data["company_name"] == "Test Energy Co"
        assert data["role"] == "genco"
        assert data["is_ai"] is False
        assert data["cash_balance"] == 1000000.0

    def test_join_game_already_joined(self, test_client, auth_headers_player, game_id):
        """Test that joining twice returns error."""
        payload = {"company_name": "Test Energy Co", "role": "genco"}
        # First join succeeds
        test_client.post(f"/api/v1/games/{game_id}/join", json=payload, headers=auth_headers_player)
        # Second join fails
        response = test_client.post(
            f"/api/v1/games/{game_id}/join", json=payload, headers=auth_headers_player
        )
        assert response.status_code == status.HTTP_400_BAD_REQUEST

    def test_join_game_not_found(self, test_client, auth_headers_player):
        """Test joining non-existent game returns 404."""
        payload = {"company_name": "Test Energy Co", "role": "genco"}
        response = test_client.post(
            "/api/v1/games/99999/join", json=payload, headers=auth_headers_player
        )
        assert response.status_code == status.HTTP_404_NOT_FOUND

    def test_join_game_no_token(self, test_client, game_id):
        """Test unauthenticated join returns 403."""
        payload = {"company_name": "Test Energy Co", "role": "genco"}
        response = test_client.post(f"/api/v1/games/{game_id}/join", json=payload)
        assert response.status_code == status.HTTP_403_FORBIDDEN


class TestGameStart:
    """Tests for POST /api/v1/games/{game_id}/start endpoint."""

    def test_start_game_success(self, test_client, auth_headers_gm, auth_headers_player, game_id):
        """Test starting a game with GM credentials."""
        # First join 2 players (get a second player from fixtures)
        payload_join = {"company_name": "Test Company 1", "role": "genco"}
        test_client.post(
            f"/api/v1/games/{game_id}/join", json=payload_join, headers=auth_headers_gm
        )

        # Add second player
        payload_join_2 = {"company_name": "Test Company 2", "role": "retailer"}
        test_client.post(
            f"/api/v1/games/{game_id}/join", json=payload_join_2, headers=auth_headers_player
        )

        # Then start game
        response = test_client.post(f"/api/v1/games/{game_id}/start", headers=auth_headers_gm)
        assert response.status_code == status.HTTP_200_OK
        data = response.json()
        assert data["game"]["status"] == "in_progress"
        assert data["game"]["current_turn"] == 1
        assert data["ai_players_added"] == 0

    def test_start_game_insufficient_players(self, test_client, auth_headers_gm, game_id):
        """Test that starting with <2 players returns error."""
        response = test_client.post(f"/api/v1/games/{game_id}/start", headers=auth_headers_gm)
        assert response.status_code == status.HTTP_400_BAD_REQUEST

    def test_start_game_non_gm(self, test_client, auth_headers_player, game_id):
        """Test that non-GM cannot start game."""
        response = test_client.post(f"/api/v1/games/{game_id}/start", headers=auth_headers_player)
        assert response.status_code == status.HTTP_403_FORBIDDEN

    def test_start_game_not_found(self, test_client, auth_headers_gm):
        """Test starting non-existent game returns 404."""
        response = test_client.post("/api/v1/games/99999/start", headers=auth_headers_gm)
        assert response.status_code == status.HTTP_404_NOT_FOUND


class TestGameAdvanceTurn:
    """Tests for POST /api/v1/games/{game_id}/advance_turn endpoint."""

    def test_advance_turn_success(self, test_client, auth_headers_gm, auth_headers_player, game_id):
        """Test advancing game turn by GM."""
        # Join first player (GM)
        payload_join_1 = {"company_name": "Test Company 1", "role": "genco"}
        test_client.post(
            f"/api/v1/games/{game_id}/join", json=payload_join_1, headers=auth_headers_gm
        )

        # Join second player
        payload_join_2 = {"company_name": "Test Company 2", "role": "retailer"}
        test_client.post(
            f"/api/v1/games/{game_id}/join", json=payload_join_2, headers=auth_headers_player
        )

        # Start game
        test_client.post(f"/api/v1/games/{game_id}/start", headers=auth_headers_gm)

        # Then advance turn
        response = test_client.post(
            f"/api/v1/games/{game_id}/advance_turn", headers=auth_headers_gm
        )
        assert response.status_code == status.HTTP_200_OK
        data = response.json()
        assert data["processed_turn"] == 1
        assert data["turn"] == 2
        assert data["status"] == "in_progress"
        assert data["game"]["current_turn"] == 2
        assert data["game"]["last_processed_turn"] == 1

    def test_advance_turn_not_started(self, test_client, auth_headers_gm, game_id):
        """Test that advancing turn before starting game returns error."""
        response = test_client.post(
            f"/api/v1/games/{game_id}/advance_turn", headers=auth_headers_gm
        )
        assert response.status_code == status.HTTP_400_BAD_REQUEST

    def test_advance_turn_non_gm(self, test_client, auth_headers_player, game_id):
        """Test that non-GM cannot advance turn."""
        response = test_client.post(
            f"/api/v1/games/{game_id}/advance_turn", headers=auth_headers_player
        )
        assert response.status_code == status.HTTP_403_FORBIDDEN

    def test_advance_turn_not_found(self, test_client, auth_headers_gm):
        """Test advancing turn in non-existent game returns 404."""
        response = test_client.post("/api/v1/games/99999/advance_turn", headers=auth_headers_gm)
        assert response.status_code == status.HTTP_404_NOT_FOUND
