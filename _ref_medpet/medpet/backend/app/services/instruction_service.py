from sqlmodel import Session, select
from fastapi import HTTPException, status

from app.models.instruction import Instruction, InstructionBase
from app.models.user import Veterinarian


# Create a new instruction
def create_instruction_service(
    session: Session,
    instruction_in: InstructionBase,
    current_veterinarian: Veterinarian,
):
    try:
        instruction = Instruction.model_validate(
            instruction_in, update={"user_id": current_veterinarian.id}
        )

        session.add(instruction)
        session.commit()
        session.refresh(instruction)

        return instruction
    except Exception as e:
        session.rollback()
        print(e)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Error creating instruction",
        )


def list_instructions_service(
    session: Session,
    current_veterinarian: Veterinarian,
):
    statement = select(Instruction).filter(
        Instruction.user_id == current_veterinarian.id
    )

    instructions = session.exec(statement).all()
    return instructions


def get_instruction_service(
    session: Session,
    instruction_id: str,
    current_veterinarian: Veterinarian,
):
    instruction = session.get(Instruction, instruction_id)
    if not instruction:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Instruction not found",
        )
    if instruction.user_id != current_veterinarian.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Instruction not found",
        )
    return instruction


def update_instruction_service(
    session: Session,
    instruction_id: str,
    instruction_data: InstructionBase,
    current_veterinarian: Veterinarian,
):
    instruction = session.get(Instruction, instruction_id)
    if not instruction:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Instruction not found",
        )
    if instruction.user_id != current_veterinarian.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Instruction not found",
        )
    instruction_data = instruction_data.model_dump(exclude_unset=True)
    for key, value in instruction_data.items():
        setattr(instruction, key, value)
    session.add(instruction)
    session.commit()
    session.refresh(instruction)
    return instruction


def delete_instruction_service(
    session: Session,
    instruction_id: str,
    current_veterinarian: Veterinarian,
):
    instruction = session.get(Instruction, instruction_id)
    if not instruction:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Instruction not found",
        )
    if instruction.user_id != current_veterinarian.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Instruction not found",
        )
    session.delete(instruction)
    session.commit()
    return instruction
