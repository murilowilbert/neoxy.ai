from sqlmodel import Session, select
from fastapi import HTTPException, status, Request
from fastapi.responses import FileResponse

from app.models.prescription import Prescription, PrescriptionBase
from app.models.user import Veterinarian
from app.core.pdf import generate_prescription_pdf
from app.services.email_service import send_prescription_email


# Create a new prescription
def create_prescription_service(
    session: Session,
    prescription_in: PrescriptionBase,
    current_veterinarian: Veterinarian,
):
    try:
        prescription = Prescription.model_validate(
            prescription_in, update={"user_id": current_veterinarian.id}
        )

        session.add(prescription)
        session.commit()
        session.refresh(prescription)

        return prescription
    except Exception as e:
        session.rollback()
        print(e)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Error creating prescription",
        )


def list_prescriptions_service(
    session: Session,
    current_veterinarian: Veterinarian,
):
    statement = select(Prescription).filter(
        Prescription.user_id == current_veterinarian.id
    )

    prescriptions = session.exec(statement).all()
    return prescriptions


def get_prescription_service(
    session: Session,
    prescription_id: str,
    current_veterinarian: Veterinarian,
):
    prescription = session.get(Prescription, prescription_id)
    if not prescription:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Prescription not found",
        )
    if prescription.user_id != current_veterinarian.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Prescription not found",
        )
    return prescription


def update_prescription_service(
    session: Session,
    prescription_id: str,
    prescription_data: PrescriptionBase,
    current_veterinarian: Veterinarian,
):
    prescription = session.get(Prescription, prescription_id)
    if not prescription:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Prescription not found",
        )
    if prescription.user_id != current_veterinarian.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Prescription not found",
        )
    prescription_data = prescription_data.model_dump(exclude_unset=True)
    for key, value in prescription_data.items():
        setattr(prescription, key, value)
    session.add(prescription)
    session.commit()
    session.refresh(prescription)
    return prescription


def delete_prescription_service(
    session: Session,
    prescription_id: str,
    current_veterinarian: Veterinarian,
):
    prescription = session.get(Prescription, prescription_id)
    if not prescription:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Prescription not found",
        )
    if prescription.user_id != current_veterinarian.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Prescription not found",
        )
    session.delete(prescription)
    session.commit()
    return prescription


def get_prescription_details_service(
    session: Session,
    prescription_id: str,
):
    prescription = session.get(Prescription, prescription_id)
    if not prescription:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Prescription not found",
        )
    return prescription


def validate_prescription_service(
    session: Session,
    prescription_id: str,
):
    prescription = session.get(Prescription, prescription_id)
    if not prescription:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Prescription not found",
        )
    prescription.is_active = False
    session.add(prescription)
    session.commit()
    session.refresh(prescription)
    return prescription


def get_prescription_pdf_service(
    request: Request,
    session: Session,
    prescription_id: str,
    current_veterinarian: Veterinarian,
):
    prescription = session.get(Prescription, prescription_id)
    if not prescription:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Prescription not found",
        )
    if prescription.user_id != current_veterinarian.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Prescription not found",
        )
    try:
        prescription_pdf = generate_prescription_pdf(
            request, prescription, current_veterinarian
        )
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Error generating prescription PDF",
        )

    filename = f"prescription-{prescription.id}.pdf"

    return FileResponse(
        prescription_pdf,
        media_type="application/pdf",
        filename=filename,
        headers={"Content-Disposition": f"attachment; filename={filename}"},
    )


def send_prescription_email_service(
    request: Request,
    session: Session,
    prescription_id: str,
    email: str,
    current_veterinarian: Veterinarian,
):
    prescription = session.get(Prescription, prescription_id)
    if not prescription:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Prescription not found",
        )
    if prescription.user_id != current_veterinarian.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Prescription not found",
        )

    try:
        prescription_pdf = generate_prescription_pdf(
            request, prescription, current_veterinarian
        )
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Error generating prescription PDF",
        )

    try:
        send_prescription_email(email, prescription_pdf)
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Error sending prescription PDF",
        )

    return {"detail": "Email enviado com sucesso"}
