from pydantic import BaseModel, Field


class Login(BaseModel):
    correo: str = Field(max_length=254)
    clave: str = Field(min_length=1, max_length=128)


class Register(Login):
    nombre: str = Field(min_length=2, max_length=100)


class PasswordChange(BaseModel):
    actual: str = Field(min_length=1, max_length=128)
    nueva: str = Field(min_length=12, max_length=128)
