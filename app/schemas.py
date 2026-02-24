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
    players: Optional[List['PlayerResponse']] = []
    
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

