import uuid

# pyrefly: ignore [missing-import]
from sqlmodel import SQLModel, Field


# Shared properties of prescription models
class PrescriptionBase(SQLModel):
    tutor_name: str = Field(max_length=255)
    pet_name: str = Field(max_length=255)
    species: str = Field(max_length=255)
    breed: str = Field(max_length=255)
    age: int = Field(gt=0)
    pet_weight: float | None = Field(default=None, gt=0)
    instruction: str = Field(max_length=1500)
    is_active: bool = Field(default=True)


# Representation of an prescription
class Prescription(PrescriptionBase, table=True):
    __tablename__ = "prescriptions"

    id: str = Field(
        default_factory=lambda: str(uuid.uuid4()),
        primary_key=True,
    )
    user_id: str = Field(foreign_key="veterinarians.user_id", nullable=False)


# Properties of prescriptions to return via API
class PrescriptionPublic(PrescriptionBase):
    id: uuid.UUID
