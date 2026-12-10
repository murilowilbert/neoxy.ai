import uuid

from sqlmodel import SQLModel, Field


# Shared properties of instruction models
class InstructionBase(SQLModel):
    name: str = Field(max_length=255)
    instruction: str = Field(max_length=1500)


# Representation of an instruction
class Instruction(InstructionBase, table=True):
    __tablename__ = "instructions"

    id: str = Field(
        default_factory=lambda: str(uuid.uuid4()),
        primary_key=True,
    )
    user_id: str = Field(
        foreign_key="veterinarians.user_id", nullable=False
    )


# Properties of instructions to return via API
class InstructionPublic(InstructionBase):
    id: uuid.UUID
