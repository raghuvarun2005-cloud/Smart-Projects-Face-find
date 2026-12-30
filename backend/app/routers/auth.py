"""Authentication routes: single fixed admin login (public registration disabled)."""

import secrets

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.config import get_settings
from app.core.security import (
    create_access_token,
    get_current_user,
    hash_password,
)
from app.database import get_db
from app.models import User
from app.schemas import TokenResponse, UserLoginRequest, UserRegisterRequest, UserResponse

router = APIRouter(prefix="/api/auth", tags=["Authentication"])
settings = get_settings()


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_403_FORBIDDEN)
def register(_payload: UserRegisterRequest):
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="Public registration is disabled. Only the configured administrator account can sign in.",
    )


@router.post("/login", response_model=TokenResponse)
def login(payload: UserLoginRequest, db: Session = Depends(get_db)):
    email = payload.email.lower().strip()
    fixed_email = settings.ADMIN_EMAIL.lower().strip()
    fixed_password = settings.ADMIN_PASSWORD

    email_ok = secrets.compare_digest(email.encode("utf-8"), fixed_email.encode("utf-8"))
    password_ok = secrets.compare_digest(
        payload.password.encode("utf-8"), fixed_password.encode("utf-8")
    )
    if not (email_ok and password_ok):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    user = db.query(User).filter(User.email == fixed_email).first()
    if not user:
        user = User(
            email=fixed_email,
            hashed_password=hash_password(fixed_password),
            full_name=settings.ADMIN_FULL_NAME,
            studio_name="AI Wedding Moments HQ",
            role="admin",
            is_active=True,
        )
        db.add(user)
        db.commit()
        db.refresh(user)
    elif not user.is_active or user.role != "admin":
        user.is_active = True
        user.role = "admin"
        db.commit()
        db.refresh(user)

    token = create_access_token(user.id, user.role)
    return TokenResponse(
        access_token=token,
        expires_in=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        user=UserResponse.model_validate(user),
    )


@router.get("/me", response_model=UserResponse)
def get_me(current_user: User = Depends(get_current_user)):
    return UserResponse.model_validate(current_user)
