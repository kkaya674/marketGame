"""User model for authentication and authorization."""
from datetime import datetime
from sqlalchemy import Column, Integer, String, DateTime
from sqlalchemy.orm import relationship

from app.db.database import Base


class User(Base):
    """User model - represents players and administrators."""
    
    __tablename__ = "users"
    
    id = Column(Integer, primary_key=True, index=True)
    username = Column(String(50), unique=True, nullable=False, index=True)
    email = Column(String(100), unique=True, nullable=False, index=True)
    hashed_password = Column(String(255), nullable=False)
    role = Column(String(20), nullable=False, default="genco")
    # Roles: admin, gm, genco, retailer, trader, tso, observer
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    
    # Relationships
    created_games = relationship("Game", back_populates="creator", foreign_keys="[Game.created_by]")
    players = relationship("Player", back_populates="user")
    
    def __repr__(self):
        return f"<User(id={self.id}, username='{self.username}', role='{self.role}')>"
