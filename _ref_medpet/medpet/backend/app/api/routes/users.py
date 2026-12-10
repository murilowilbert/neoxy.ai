from typing import Any

from fastapi.routing import APIRouter

from app.services.user_service import register_user_service
from app.models.user import UserRegister, UserPublic
from app.api.deps import SessionDep, CurrentUser

router = APIRouter(prefix="/users", tags=["users"])


@router.post("/signup", response_model=UserPublic, response_model_exclude_none=True)
def register_user(session: SessionDep, user_in: UserRegister) -> Any:
    return register_user_service(session=session, user_in=user_in)


@router.get("/me", response_model=UserPublic, response_model_exclude_none=True)
def get_me(session: SessionDep, current_user: CurrentUser):
    return current_user
