"""Pydantic schemas for API request/response validation.

The shapes in this module implement the frozen frontend/backend contract
(API_CONTRACT.md v1). Delivery hours are always 1..24 in API payloads.
"""

from datetime import datetime
from typing import Any, List, Optional

from pydantic import BaseModel, EmailStr, Field, field_validator


# ---------------------------------------------------------------------------
# Roles / constants
# ---------------------------------------------------------------------------
SELF_REGISTER_ROLES = ("genco", "retailer", "trader", "tso", "observer")
PLAYER_ROLES = ("genco", "retailer", "trader", "tso")
ADMIN_ROLES = ("admin", "gm")


# ---------------------------------------------------------------------------
# User / auth schemas
# ---------------------------------------------------------------------------
class UserBase(BaseModel):
    username: str
    email: EmailStr
    role: str = "genco"


class UserCreate(UserBase):
    password: str = Field(min_length=1, max_length=72)


class UserResponse(UserBase):
    id: int
    created_at: datetime

    model_config = {"from_attributes": True}


class LoginRequest(BaseModel):
    username: str
    password: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserResponse


class RegisterResponse(TokenResponse):
    pass


# ---------------------------------------------------------------------------
# Game / player schemas
# ---------------------------------------------------------------------------
class GameCreate(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    max_turns: int = 24
    network_config: Optional[dict[str, Any]] = None

    @field_validator("name")
    @classmethod
    def _clean_name(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Game name must not be empty")
        return cleaned

    @field_validator("max_turns", mode="before")
    @classmethod
    def _clamp_max_turns(cls, value: Any) -> Any:
        """Default to 24, clamp valid integers to 1..100."""
        if value is None:
            return 24
        if isinstance(value, bool):
            raise ValueError("max_turns must be an integer")
        try:
            numeric = int(value)
        except (TypeError, ValueError):
            return value  # let pydantic produce the validation error
        return max(1, min(100, numeric))


class PlayerJoin(BaseModel):
    company_name: str = Field(min_length=1, max_length=100)
    role: str = "genco"

    @field_validator("company_name")
    @classmethod
    def _clean_company_name(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("company_name must not be empty")
        return cleaned


# Backwards-compatible names used by older imports/tests
PlayerCreate = PlayerJoin
PlayerBase = PlayerJoin


class PlayerInfo(BaseModel):
    id: int
    game_id: int
    user_id: int
    username: str = ""
    company_name: str
    role: str
    cash_balance: float
    cumulative_profit: float = 0.0
    is_ai: bool = False

    model_config = {"from_attributes": True}


PlayerResponse = PlayerInfo


class GameDetail(BaseModel):
    id: int
    name: str
    status: str
    current_turn: int
    max_turns: int
    last_processed_turn: Optional[int] = None
    created_by: int
    created_at: datetime
    player_count: int = 0
    players: List[PlayerInfo] = Field(default_factory=list)

    model_config = {"from_attributes": True}


GameResponse = GameDetail


class StartGameResponse(BaseModel):
    game: GameDetail
    ai_players_added: int = 0


class AdvanceTurnEvent(BaseModel):
    event_type: str
    severity: str
    description: str


class AdvanceTurnResponse(BaseModel):
    turn: int
    processed_turn: int
    status: str
    market_results_count: int
    events: List[AdvanceTurnEvent] = Field(default_factory=list)
    game: GameDetail


class EventInfo(BaseModel):
    id: int
    turn: int
    event_type: str
    severity: str
    description: str
    affected_asset_id: Optional[int] = None

    model_config = {"from_attributes": True}


# ---------------------------------------------------------------------------
# Generator / portfolio schemas
# ---------------------------------------------------------------------------
class GeneratorInfo(BaseModel):
    id: int
    game_id: int
    player_id: int
    name: str
    gen_type: str
    capacity_mw: float
    bus_id: int
    marginal_cost: float
    startup_cost: float = 0.0
    co2_ton_per_mwh: float = 0.0
    availability: float = 1.0
    status: str
    maintenance_end_turn: Optional[int] = None

    model_config = {"from_attributes": True}


class MyPlayerResponse(BaseModel):
    player: PlayerInfo
    generators: List[GeneratorInfo] = Field(default_factory=list)


# ---------------------------------------------------------------------------
# Bid schemas
# ---------------------------------------------------------------------------
class BidBlockSchema(BaseModel):
    """Single price block in a multi-block bid."""

    quantity_mw: float
    price_eur_per_mwh: float


class BidSubmitSchema(BaseModel):
    """Submit a new bid or modify an existing bid."""

    game_id: int
    generator_id: int
    market_type: str = "day_ahead"
    delivery_hour: int
    blocks: List[BidBlockSchema]


class BulkBidRowSchema(BaseModel):
    """One delivery hour row in a bulk bid submission (1..10 price blocks)."""

    delivery_hour: int
    blocks: List[BidBlockSchema]


class BulkBidSubmitSchema(BaseModel):
    """Bulk submission of day-ahead bids for up to 24 delivery hours at once."""

    game_id: int
    generator_id: int
    market_type: str = "day_ahead"
    rows: List[BulkBidRowSchema] = Field(default_factory=list)
    cancel_hours: List[int] = Field(default_factory=list)


class BidInfo(BaseModel):
    """Bid representation returned by the market API."""

    id: int
    game_id: int
    player_id: int
    generator_id: Optional[int] = None
    generator_name: str = ""
    market_type: str
    delivery_hour: int
    delivery_start: int
    delivery_end: int
    blocks: List[BidBlockSchema] = Field(default_factory=list)
    accepted_quantity: float = 0.0
    status: str
    submitted_at: datetime


class BulkBidResultSchema(BaseModel):
    """Result of a bulk bid submission: newly saved and explicitly cancelled bids."""

    saved: List[BidInfo] = Field(default_factory=list)
    cancelled: List[BidInfo] = Field(default_factory=list)
    saved_count: int = 0
    cancelled_count: int = 0


# Backwards-compatible alias
BidResponse = BidInfo


# ---------------------------------------------------------------------------
# Market result schemas
# ---------------------------------------------------------------------------
class ClearingResultSchema(BaseModel):
    turn: int
    hour: int
    clearing_price: float
    demand_forecast: float
    demand_actual: Optional[float] = None
    total_accepted_generation: float
    market_type: str = "day_ahead"


class MarketHourResult(BaseModel):
    hour: int
    clearing_price: float
    demand_forecast: float
    demand_actual: Optional[float] = None
    total_accepted_generation: float


class MarketResultsResponse(BaseModel):
    game_id: int
    turn: int
    hours: List[MarketHourResult] = Field(default_factory=list)


class MeritOrderBid(BaseModel):
    price: float
    quantity: float
    generator: str
    status: str
    accepted_quantity: float
    cumulative_quantity: float


class MeritOrderResponse(BaseModel):
    turn: int
    hour: int
    bids: List[MeritOrderBid] = Field(default_factory=list)
    mcp: float = 0.0
    demand_forecast: float = 0.0
    demand_actual: float = 0.0
    clearing_quantity: float = 0.0


# ---------------------------------------------------------------------------
# Analytics schemas
# ---------------------------------------------------------------------------
class SystemStatsResponse(BaseModel):
    total_energy_traded_mwh: float
    average_mcp: float
    min_mcp: float
    max_mcp: float
    total_market_clears: int
    total_turns_cleared: int
    demand_met_pct: float


class PlayerPerformance(BaseModel):
    player_id: int
    player_name: str
    cash_balance: float
    cumulative_profit: float
    total_revenue: float
    total_costs: float
    net_profit: float
    bids_submitted: int
    bids_accepted: int
    acceptance_rate: float
    market_share_pct: float
    total_generation_mwh: float


class LeaderboardEntry(PlayerPerformance):
    rank: int
    metric: str


class LeaderboardResponse(BaseModel):
    data: List[LeaderboardEntry] = Field(default_factory=list)
    sort_by: str


class PriceHistoryEntry(BaseModel):
    turn: int
    hour: int
    mcp: float
    demand_forecast: float
    demand_actual: Optional[float] = None
    generation_accepted: float


class PriceHistoryResponse(BaseModel):
    data: List[PriceHistoryEntry] = Field(default_factory=list)
    turns_requested: int


# ---------------------------------------------------------------------------
# Health / info schemas
# ---------------------------------------------------------------------------
class HealthResponse(BaseModel):
    status: str
    service: str
    version: str
