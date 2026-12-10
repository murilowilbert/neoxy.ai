from pydantic import BaseModel


# Representation of a token
class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"


# Contents of the JWT token
class TokenPayload(BaseModel):
    sub: str | None = None
