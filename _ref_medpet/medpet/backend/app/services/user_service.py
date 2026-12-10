from sqlmodel import Session, select
from fastapi import HTTPException

from app.models.user import (
    User,
    UserRole,
    Veterinarian,
    Pharmacy,
    UserRegister,
)
from app.core.security import get_password_hash, verify_password


# Dummy hash used for prevent timing attacks
DUMMY_HASH = "$argon2id$v=19$m=65536,t=3,p=4$MjQyZWE1MzBjYjJlZTI0Yw$YTU4NGM5ZTZmYjE2NzZlZjY0ZWY3ZGRkY2U2OWFjNjk"


# Returns a user by their email
def get_user_by_email(*, session: Session, email: str) -> User | None:
    statement = select(User).where(User.email == email)
    session_user = session.exec(statement).first()
    return session_user


# Registers a new user
def register_user_service(session: Session, user_in: UserRegister) -> User:
    user = get_user_by_email(session=session, email=user_in.email)
    if user:
        raise HTTPException(
            status_code=400,
            detail="Já existe uma conta com este e-mail cadastrado no sistema.",
        )

    if user_in.role == UserRole.ADMIN:
        raise HTTPException(
            status_code=400,
            detail="Usuários administradores não podem ser criados por este endpoint.",
        )

    if user_in.role == UserRole.VETERINARIAN:
        if not user_in.crmv:
            raise HTTPException(status_code=400, detail="CRMV é obrigatório para veterinários.")
        
        # Check if CRMV already exists
        statement = select(Veterinarian).where(Veterinarian.crmv == user_in.crmv)
        if session.exec(statement).first():
            raise HTTPException(
                status_code=400,
                detail="O CRMV informado já está cadastrado no sistema.",
            )

    if user_in.role == UserRole.PHARMACY:
        if not user_in.crf:
            raise HTTPException(status_code=400, detail="CRF é obrigatório para farmácias.")
            
        # Check if CRF already exists
        statement = select(Pharmacy).where(Pharmacy.crf == user_in.crf)
        if session.exec(statement).first():
            raise HTTPException(
                status_code=400,
                detail="O CRF informado já está cadastrado no sistema.",
            )

    return create_user(session=session, user_in=user_in)


# Creates a new user within a transaction
def create_user(*, session: Session, user_in: UserRegister) -> User:
    try:
        user = User.model_validate(
            user_in, update={"hashed_password": get_password_hash(user_in.password)}
        )

        session.add(user)
        session.flush()

        if user.role == UserRole.VETERINARIAN:
            vet = Veterinarian(user_id=user.id, crmv=user_in.crmv)
            session.add(vet)

        elif user.role == UserRole.PHARMACY:
            pharmacy = Pharmacy(user_id=user.id, crf=user_in.crf)
            session.add(pharmacy)

        session.commit()
        session.refresh(user)

        return user

    except Exception:
        session.rollback()
        raise


# Authenticates a user
def authenticate(*, session: Session, email: str, password: str) -> User | None:
    db_user = get_user_by_email(session=session, email=email)
    if not db_user:
        verify_password(password, DUMMY_HASH)
        return None
    verified, updated_password_hash = verify_password(password, db_user.hashed_password)
    if not verified:
        return None
    if updated_password_hash:
        db_user.hashed_password = updated_password_hash
        session.add(db_user)
        session.commit()
        session.refresh(db_user)
    return db_user
