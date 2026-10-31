from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator


class ItemCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120, description="Trimmed before validation; 1 to 120 characters.")
    description: str | None = Field(default=None, max_length=1000)

    @field_validator("name", mode="before")
    @classmethod
    def trim_name(cls, value):
        return value.strip() if isinstance(value, str) else value


class Item(BaseModel):
    id: str = Field(description="Opaque")
    name: str = Field(min_length=1, max_length=120)
    description: str | None = Field(max_length=1000)
    createdAt: datetime


class ItemPage(BaseModel):
    items: list[Item]
    total: int = Field(description="Items after the q filter")
    page: int
    pageSize: int


class Error(BaseModel):
    error: Literal["invalid", "not_found", "unsupported_media_type", "internal"]
    message: str
    fields: dict[str, str] | None = Field(default=None, description="Only on 422: the problem of each invalid field (name, description, body, page, pageSize).")
