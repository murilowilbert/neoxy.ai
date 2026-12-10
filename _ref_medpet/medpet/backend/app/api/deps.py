from typing import Annotated

import jwt
from fastapi.security import OAuth2PasswordBearer
from fastapi import status, Depends, HTTPException
from jwt.exceptions import InvalidTokenError
from pydantic import ValidationError
from sqlmodel import Session

from app.models.user import User, UserRole
from app.models.token import TokenPayload
from app.core.db import engine
from app.core.config import settings


ALGORITHM = "HS256"

oauth2_scheme = OAuth2PasswordBearer(
    tokenUrl=f"{settings.API_V1_STR}/login/access-token"
)


def get_db():
    with Session(engine) as session:
        yield session


TokenDep = Annotated[str, Depends(oauth2_scheme)]
SessionDep = Annotated[Session, Depends(get_db)]


async def get_current_user(session: SessionDep, token: TokenDep):
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        payload = jwt.decode(token, settings.SECRET_KEY, algorithms=[ALGORITHM])
        token_data = TokenPayload(**payload)
    except (InvalidTokenError, ValidationError):
        raise credentials_exception
    user = session.get(User, token_data.sub)
    if user is None:
        raise credentials_exception
    return user


async def get_current_veterinarian(session: SessionDep, token: TokenDep):
    user = await get_current_user(session, token)
    if user.role != UserRole.VETERINARIAN and user.role != UserRole.ADMIN:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="Unauthorized"
        )
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]
CurrentVeterinarian = Annotated[User, Depends(get_current_veterinarian)]
