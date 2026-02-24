"""Pydantic schemas for API request/response validation."""

from pydantic import BaseModel, EmailStr
from typing import Optional, List
from datetime import datetime


# User schemas
class UserBase(BaseModel):
    username: str
    email: EmailStr
    role: str = "genco"


class UserCreate(UserBase):
    password: str


class UserResponse(UserBase):
    id: int
    created_at: datetime

    model_config = {"from_attributes": True}


# Authentication schemas
class LoginRequest(BaseModel):
    username: str
    password: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserResponse


class RegisterResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserResponse


# Game schemas
class GameCreate(BaseModel):
    name: str
    max_turns: int = 24
    network_config: Optional[dict] = None


class GameResponse(BaseModel):
    id: int
    name: str
    max_turns: int
    current_turn: int
    status: str  # "setup", "in_progress", "completed"
    created_by: int
    created_at: datetime
    players: Optional[List["PlayerResponse"]] = []

    model_config = {"from_attributes": True}


# Player schemas
class PlayerBase(BaseModel):
    company_name: str
    role: str  # "genco", "retailer", "trader", "tso"


class PlayerCreate(PlayerBase):
    pass


class PlayerResponse(PlayerBase):
    id: int
    game_id: int
    user_id: int
    cash_balance: float
    created_at: datetime

    model_config = {"from_attributes": True}


# Bid schemas
class BidBlockSchema(BaseModel):
    """Single price block in a multi-block bid."""
    quantity_mw: float  # MW
    price_eur_per_mwh: float  # €/MWh


class BidSubmitSchema(BaseModel):
    """Submit a new bid or modify existing bid."""
    game_id: int
    generator_id: int
    market_type: str  # "day_ahead", "intraday" (future)
    delivery_hour: int  # 1-24
    blocks: List[BidBlockSchema]


class BidResponse(BaseModel):
    """Bid response with full details."""
    id: int
    game_id: int
    player_id: int
    generator_id: int
    market_type: str
    delivery_start: int
    delivery_end: int
    status: str  # "active", "cancelled", "accepted", "rejected", "partially_filled"
    accepted_quantity: Optional[float] = None
    submitted_at: datetime

    # Computed properties
    @property
    def bid_blocks_list(self) -> List[dict]:
        """Return deserialized bid blocks."""
        # This will be handled by the Bid model's bid_blocks_list property
        return []

    model_config = {"from_attributes": True}
