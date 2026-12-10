import uuid
from datetime import datetime, timezone
from typing import Optional
from enum import Enum

from pydantic import EmailStr
from sqlmodel import Field, SQLModel, Relationship
from sqlalchemy import DateTime


def get_datetime_utc() -> datetime:
    return datetime.now(timezone.utc)


# User roles
class UserRole(str, Enum):
    ADMIN = "admin"
    VETERINARIAN = "veterinarian"
    PHARMACY = "pharmacy"


# Shared properties of user models
class UserBase(SQLModel):
    email: EmailStr = Field(unique=True, index=True, max_length=255)
    full_name: str = Field(max_length=255)
    role: UserRole = Field()
    is_active: bool = True


# Properties for user registration
class UserRegister(SQLModel):
    email: EmailStr = Field(max_length=255)
    password: str = Field(min_length=8, max_length=128)
    full_name: str = Field(default=None, max_length=255)
    role: UserRole
    crmv: Optional[str] = None
    crf: Optional[str] = None


# Representation of a user
class User(UserBase, table=True):
    __tablename__ = "users"

    id: str = Field(
        default_factory=lambda: str(uuid.uuid4()),
        primary_key=True,
    )
    hashed_password: str
    created_at: datetime | None = Field(
        default_factory=get_datetime_utc,
        sa_type=DateTime(timezone=True),
    )

    veterinarian: Optional["Veterinarian"] = Relationship(back_populates="user")
    pharmacy: Optional["Pharmacy"] = Relationship(back_populates="user")


# Properties of veterinarians to return via API
class VeterinarianPublic(SQLModel):
    crmv: str


# Properties of pharmacies to return via API
class PharmacyPublic(SQLModel):
    crf: str


# Properties of users to return via API
class UserPublic(UserBase):
    id: uuid.UUID
    created_at: datetime | None = None

    veterinarian: Optional[VeterinarianPublic] = None
    pharmacy: Optional[PharmacyPublic] = None


# Representation of a veterinarian
class Veterinarian(SQLModel, table=True):
    __tablename__ = "veterinarians"

    id: str = Field(
        default_factory=lambda: str(uuid.uuid4()),
        primary_key=True,
    )
    user_id: str = Field(foreign_key="users.id", unique=True, nullable=False)
    crmv: str = Field(unique=True, index=True, max_length=50)

    user: Optional["User"] = Relationship(back_populates="veterinarian")


# Representation of a pharmacy
class Pharmacy(SQLModel, table=True):
    __tablename__ = "pharmacies"

    id: str = Field(
        default_factory=lambda: str(uuid.uuid4()),
        primary_key=True,
    )
    user_id: str = Field(foreign_key="users.id", unique=True, nullable=False)
    crf: str = Field(unique=True, index=True, max_length=50)

    user: Optional["User"] = Relationship(back_populates="pharmacy")
