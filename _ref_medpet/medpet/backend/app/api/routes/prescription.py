from fastapi.routing import APIRouter
from fastapi import Request

from app.models.prescription import PrescriptionPublic, PrescriptionBase
from app.api.deps import CurrentVeterinarian, SessionDep, CurrentUser
from app.services.prescription_service import (
    create_prescription_service,
    delete_prescription_service,
    list_prescriptions_service,
    get_prescription_service,
    get_prescription_details_service,
    update_prescription_service,
    get_prescription_pdf_service,
    validate_prescription_service,
    send_prescription_email_service,
)

router = APIRouter(prefix="/prescription", tags=["prescription"])


@router.post("/", response_model=PrescriptionPublic)
def create_prescription(
    session: SessionDep,
    prescription_in: PrescriptionBase,
    current_veterinarian: CurrentVeterinarian,
):
    return create_prescription_service(
        session=session,
        prescription_in=prescription_in,
        current_veterinarian=current_veterinarian,
    )


@router.get("/", response_model=list[PrescriptionPublic])
def list_prescriptions(
    session: SessionDep,
    current_veterinarian: CurrentVeterinarian,
):
    return list_prescriptions_service(
        session=session,
        current_veterinarian=current_veterinarian,
    )


@router.get("/{prescription_id}", response_model=PrescriptionPublic)
def get_prescription(
    session: SessionDep,
    prescription_id: str,
    current_veterinarian: CurrentVeterinarian,
):
    return get_prescription_service(
        session=session,
        prescription_id=prescription_id,
        current_veterinarian=current_veterinarian,
    )


@router.put("/{prescription_id}", response_model=PrescriptionPublic)
def update_prescription(
    session: SessionDep,
    prescription_id: str,
    prescription_data: PrescriptionBase,
    current_veterinarian: CurrentVeterinarian,
):
    return update_prescription_service(
        session=session,
        prescription_id=prescription_id,
        prescription_data=prescription_data,
        current_veterinarian=current_veterinarian,
    )


@router.delete("/{prescription_id}", response_model=PrescriptionPublic)
def delete_prescription(
    session: SessionDep,
    prescription_id: str,
    current_veterinarian: CurrentVeterinarian,
):
    return delete_prescription_service(
        session=session,
        prescription_id=prescription_id,
        current_veterinarian=current_veterinarian,
    )


@router.get("/{prescription_id}/details", response_model=PrescriptionPublic)
def get_prescription_details(
    session: SessionDep,
    prescription_id: str,
    _: CurrentUser,
):
    return get_prescription_details_service(
        session=session,
        prescription_id=prescription_id,
    )


@router.put("/{prescription_id}/validate")
def validate_prescription(session: SessionDep, prescription_id: str, _: CurrentUser):
    return validate_prescription_service(
        session=session,
        prescription_id=prescription_id,
    )


@router.get("/{prescription_id}/download")
def get_prescription_pdf(
    request: Request,
    session: SessionDep,
    prescription_id: str,
    current_veterinarian: CurrentVeterinarian,
):
    return get_prescription_pdf_service(
        request=request,
        session=session,
        prescription_id=prescription_id,
        current_veterinarian=current_veterinarian,
    )

@router.post("/{prescription_id}/email")
def send_prescription_email_route(
    request: Request,
    session: SessionDep,
    prescription_id: str,
    email: str,
    current_veterinarian: CurrentVeterinarian,
):
    return send_prescription_email_service(
        request=request,
        session=session,
        prescription_id=prescription_id,
        email=email,
        current_veterinarian=current_veterinarian,
    )