from fastapi.routing import APIRouter

from app.models.instruction import InstructionPublic, InstructionBase
from app.api.deps import CurrentVeterinarian, SessionDep
from app.services.instruction_service import (
    create_instruction_service,
    delete_instruction_service,
    list_instructions_service,
    get_instruction_service,
    update_instruction_service,
)


router = APIRouter(prefix="/instruction", tags=["instruction"])


@router.post("/", response_model=InstructionPublic)
def create_instruction(
    session: SessionDep,
    instruction_in: InstructionBase,
    current_veterinarian: CurrentVeterinarian,
):
    return create_instruction_service(
        session=session,
        instruction_in=instruction_in,
        current_veterinarian=current_veterinarian,
    )


@router.get("/", response_model=list[InstructionPublic])
def list_instructions(
    session: SessionDep,
    current_veterinarian: CurrentVeterinarian,
):
    return list_instructions_service(
        session=session,
        current_veterinarian=current_veterinarian,
    )


@router.get("/{instruction_id}", response_model=InstructionPublic)
def get_instruction(
    session: SessionDep,
    instruction_id: str,
    current_veterinarian: CurrentVeterinarian,
):
    return get_instruction_service(
        session=session,
        instruction_id=instruction_id,
        current_veterinarian=current_veterinarian,
    )


@router.put("/{instruction_id}", response_model=InstructionPublic)
def update_instruction(
    session: SessionDep,
    instruction_id: str,
    instruction_data: InstructionBase,
    current_veterinarian: CurrentVeterinarian,
):
    return update_instruction_service(
        session=session,
        instruction_id=instruction_id,
        instruction_data=instruction_data,
        current_veterinarian=current_veterinarian,
    )


@router.delete("/{instruction_id}", response_model=InstructionPublic)
def delete_instruction(
    session: SessionDep,
    instruction_id: str,
    current_veterinarian: CurrentVeterinarian,
):
    return delete_instruction_service(
        session=session,
        instruction_id=instruction_id,
        current_veterinarian=current_veterinarian,
    )
