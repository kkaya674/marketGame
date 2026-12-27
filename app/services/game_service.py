"""Game creation and playable-world provisioning services."""

import json
from typing import List, Optional

from sqlalchemy.orm import Session

from app.config.settings import settings
from app.models import Bus, Game, Generator, Line, Load, Player


# Frozen 24-hour demand forecast curve (MW) for delivery hours 1..24.
DEFAULT_DEMAND_CURVE: List[float] = [
    420.0,
    400.0,
    390.0,
    385.0,
    400.0,
    430.0,
    500.0,
    560.0,
    620.0,
    650.0,
    670.0,
    680.0,
    660.0,
    640.0,
    630.0,
    640.0,
    680.0,
    730.0,
    760.0,
    740.0,
    690.0,
    620.0,
    550.0,
    480.0,
]

# Default network: 4 buses / 3 lines. Buses at index 1 and 2 are load buses.
DEFAULT_BUSES = [
    {"name": "North 380kV", "zone": "North", "voltage_kv": 380.0, "voltage_base_pu": 1.0},
    {"name": "Center 380kV", "zone": "Center", "voltage_kv": 380.0, "voltage_base_pu": 1.0},
    {"name": "South 380kV", "zone": "South", "voltage_kv": 380.0, "voltage_base_pu": 1.0},
    {"name": "East 380kV", "zone": "East", "voltage_kv": 380.0, "voltage_base_pu": 1.0},
]

DEFAULT_LINES = [
    {
        "name": "North-Center 380kV",
        "from_index": 0,
        "to_index": 1,
        "length_km": 150.0,
        "r_ohm_per_km": 0.06,
        "x_ohm_per_km": 0.30,
        "max_capacity_mva": 1500.0,
        "max_current_ka": 2.5,
    },
    {
        "name": "Center-South 380kV",
        "from_index": 1,
        "to_index": 2,
        "length_km": 120.0,
        "r_ohm_per_km": 0.06,
        "x_ohm_per_km": 0.30,
        "max_capacity_mva": 1200.0,
        "max_current_ka": 2.0,
    },
    {
        "name": "South-East 380kV",
        "from_index": 2,
        "to_index": 3,
        "length_km": 100.0,
        "r_ohm_per_km": 0.06,
        "x_ohm_per_km": 0.30,
        "max_capacity_mva": 1000.0,
        "max_current_ka": 1.7,
    },
]

# Demand is split across the two load buses: 55% / 45%.
LOAD_BUS_SPLITS = (0.55, 0.45)

# Starter portfolios, assigned on join (cycling 0,1,0,1) and to the AI (set 2).
STARTER_PORTFOLIOS = [
    [
        {
            "name": "Gas CCGT",
            "gen_type": "Gas",
            "capacity_mw": 300.0,
            "marginal_cost": 45.0,
            "startup_cost": 0.0,
            "co2_ton_per_mwh": 0.42,
            "availability": 1.0,
            "status": "online",
        },
        {
            "name": "Wind Farm",
            "gen_type": "Wind",
            "capacity_mw": 150.0,
            "marginal_cost": 0.0,
            "startup_cost": 0.0,
            "co2_ton_per_mwh": 0.0,
            "availability": 0.35,
            "status": "online",
        },
    ],
    [
        {
            "name": "Coal Steam",
            "gen_type": "Coal",
            "capacity_mw": 400.0,
            "marginal_cost": 35.0,
            "startup_cost": 0.0,
            "co2_ton_per_mwh": 0.95,
            "availability": 1.0,
            "status": "online",
        },
        {
            "name": "Solar Farm",
            "gen_type": "Solar",
            "capacity_mw": 150.0,
            "marginal_cost": 0.0,
            "startup_cost": 0.0,
            "co2_ton_per_mwh": 0.0,
            "availability": 0.25,
            "status": "online",
        },
    ],
    [
        {
            "name": "Gas Peaker",
            "gen_type": "Gas",
            "capacity_mw": 350.0,
            "marginal_cost": 42.0,
            "startup_cost": 0.0,
            "co2_ton_per_mwh": 0.42,
            "availability": 1.0,
            "status": "online",
        },
        {
            "name": "Wind Farm",
            "gen_type": "Wind",
            "capacity_mw": 120.0,
            "marginal_cost": 0.0,
            "startup_cost": 0.0,
            "co2_ton_per_mwh": 0.0,
            "availability": 0.35,
            "status": "online",
        },
    ],
]


class GameService:
    """Create games and provision the playable world (network, demand, assets)."""

    def __init__(self, db: Session):
        self.db = db

    # ------------------------------------------------------------------
    # Game creation
    # ------------------------------------------------------------------
    def create_game(self, user_id: int, payload) -> Game:
        """Create a setup-state game and provision its default playable world."""
        network_config: Optional[str] = None
        if getattr(payload, "network_config", None) is not None:
            network_config = json.dumps(payload.network_config)
        game = Game(
            name=payload.name,
            status="setup",
            current_turn=0,
            last_processed_turn=None,
            max_turns=payload.max_turns,
            created_by=user_id,
            network_config=network_config,
        )
        self.db.add(game)
        self.db.flush()
        self.provision_world(game)
        self.db.commit()
        self.db.refresh(game)
        return game

    # ------------------------------------------------------------------
    # World provisioning
    # ------------------------------------------------------------------
    def provision_world(self, game: Game) -> List[Bus]:
        """Provision default 4-bus/3-line network and 24h demand for all turns."""
        buses = [
            Bus(
                game_id=game.id,
                name=spec["name"],
                zone=spec["zone"],
                voltage_kv=spec["voltage_kv"],
                voltage_base_pu=spec["voltage_base_pu"],
            )
            for spec in DEFAULT_BUSES
        ]
        self.db.add_all(buses)
        self.db.flush()

        lines = [
            Line(
                game_id=game.id,
                name=spec["name"],
                from_bus_id=buses[spec["from_index"]].id,
                to_bus_id=buses[spec["to_index"]].id,
                length_km=spec["length_km"],
                r_ohm_per_km=spec["r_ohm_per_km"],
                x_ohm_per_km=spec["x_ohm_per_km"],
                max_capacity_mva=spec["max_capacity_mva"],
                max_current_ka=spec["max_current_ka"],
                status="online",
            )
            for spec in DEFAULT_LINES
        ]
        self.db.add_all(lines)

        self._provision_loads(game, buses)
        self.db.flush()
        return buses

    def _provision_loads(self, game: Game, buses: List[Bus]) -> None:
        """Create forecast Load rows for hours 1..24 for every turn 1..max_turns."""
        if len(buses) >= 3:
            load_buses = [buses[1], buses[2]]
        else:  # pragma: no cover - defensive for legacy partially provisioned games
            load_buses = [buses[0], buses[0]]

        loads = []
        for turn in range(1, game.max_turns + 1):
            for hour_index, total_mw in enumerate(DEFAULT_DEMAND_CURVE, start=1):
                first_mw = round(total_mw * LOAD_BUS_SPLITS[0], 6)
                second_mw = round(total_mw - first_mw, 6)
                loads.append(
                    Load(
                        game_id=game.id,
                        bus_id=load_buses[0].id,
                        hour=hour_index,
                        turn=turn,
                        demand_mw=0.0,
                        demand_forecast_mw=first_mw,
                    )
                )
                loads.append(
                    Load(
                        game_id=game.id,
                        bus_id=load_buses[1].id,
                        hour=hour_index,
                        turn=turn,
                        demand_mw=0.0,
                        demand_forecast_mw=second_mw,
                    )
                )
        self.db.add_all(loads)

    def ensure_world(self, game: Game) -> List[Bus]:
        """Ensure buses/lines/loads exist (covers games inserted outside the API)."""
        buses = (
            self.db.query(Bus)
            .filter(Bus.game_id == game.id)
            .order_by(Bus.id.asc())
            .all()
        )
        if not buses:
            return self.provision_world(game)

        has_loads = (
            self.db.query(Load.id).filter(Load.game_id == game.id).first() is not None
        )
        if not has_loads:
            self._provision_loads(game, buses)
            self.db.flush()
        return buses

    # ------------------------------------------------------------------
    # Starter portfolios
    # ------------------------------------------------------------------
    def assign_starter_portfolio(self, player: Player, portfolio_index: int) -> List[Generator]:
        """Assign a starter set of generators to a player.

        ``portfolio_index`` is 0 or 1 for humans (cycled by join order) and 2
        for the AI opponent.
        """
        game = self.db.query(Game).filter(Game.id == player.game_id).first()
        if game is None:  # pragma: no cover - defensive
            raise ValueError(f"Game {player.game_id} not found")
        buses = self.ensure_world(game)
        bus = buses[0]
        template = STARTER_PORTFOLIOS[portfolio_index % len(STARTER_PORTFOLIOS)]
        generators = [
            Generator(
                game_id=game.id,
                player_id=player.id,
                bus_id=bus.id,
                name=spec["name"],
                gen_type=spec["gen_type"],
                capacity_mw=spec["capacity_mw"],
                marginal_cost=spec["marginal_cost"],
                startup_cost=spec["startup_cost"],
                co2_ton_per_mwh=spec["co2_ton_per_mwh"],
                availability=spec["availability"],
                status=spec["status"],
            )
            for spec in template
        ]
        self.db.add_all(generators)
        self.db.flush()
        return generators

    def add_human_player(self, game: Game, user_id: int, company_name: str, role: str) -> Player:
        """Create a human player and assign a starter portfolio cycling 0/1."""
        self.ensure_world(game)
        existing_count = (
            self.db.query(Player)
            .filter(Player.game_id == game.id, Player.strategy.is_(None))
            .count()
        )
        player = Player(
            game_id=game.id,
            user_id=user_id,
            company_name=company_name,
            role=role,
            cash_balance=settings.default_starting_cash,
            cumulative_profit=0.0,
        )
        self.db.add(player)
        self.db.flush()
        self.assign_starter_portfolio(player, existing_count % 2)
        self.db.commit()
        self.db.refresh(player)
        return player
