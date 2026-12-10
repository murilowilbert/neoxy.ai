from fastapi import APIRouter

from app.api.routes import login, users, instruction, prescription

api_router = APIRouter()
api_router.include_router(login.router)
api_router.include_router(users.router)
api_router.include_router(instruction.router)
api_router.include_router(prescription.router)
