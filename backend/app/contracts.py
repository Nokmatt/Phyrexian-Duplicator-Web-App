"""Versioned transport models for selected printings and preparation jobs."""

from enum import StrEnum
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator


class Contract(BaseModel):
    model_config = ConfigDict(extra="forbid")


class ImageRef(Contract):
    """A printable original and an optional independent display thumbnail."""

    original_uri: str = Field(min_length=1)
    preview_uri: str | None = None
    width_px: int | None = Field(default=None, gt=0)
    height_px: int | None = Field(default=None, gt=0)


class Face(Contract):
    name: str = Field(min_length=1)
    image: ImageRef | None = None


class Printing(Contract):
    id: str = Field(min_length=1)
    source: str = Field(min_length=1)
    language: Literal["fr", "en"]
    set_code: str | None = None
    collector_number: str | None = None
    faces: list[Face] = Field(min_length=1)


class Selection(Contract):
    printing_id: str = Field(min_length=1)
    face_mode: Literal["both", "face1", "face2"] = "both"


class DeckEntry(Contract):
    name: str = Field(min_length=1)
    quantity: int = Field(ge=0)
    board: Literal["commander", "mainboard", "token"] = "mainboard"
    selections: list[Selection] = Field(default_factory=list[Selection])

    @model_validator(mode="after")
    def selections_match_quantity(self) -> "DeckEntry":
        if self.selections and len(self.selections) != self.quantity:
            raise ValueError("Les choix doivent correspondre au nombre d’exemplaires.")
        return self


class Deck(Contract):
    schema_version: Literal[1] = 1
    entries: list[DeckEntry] = Field(default_factory=list[DeckEntry])


class PreparationStatus(StrEnum):
    QUEUED = "queued"
    RUNNING = "running"
    CANCELLED = "cancelled"
    FAILED = "failed"
    COMPLETE = "complete"


class Problem(Contract):
    code: str = Field(min_length=1)
    message: str = Field(min_length=1)
    entry_name: str | None = None


class JobProgress(Contract):
    job_id: UUID
    status: PreparationStatus
    stage: str = Field(min_length=1)
    completed: int = Field(ge=0)
    total: int | None = Field(default=None, ge=0)
    problems: list[Problem] = Field(default_factory=list[Problem])

    @model_validator(mode="after")
    def total_covers_completed(self) -> "JobProgress":
        if self.total is not None and self.completed > self.total:
            raise ValueError("La progression dépasse le total.")
        return self


class ExportRequest(Contract):
    deck: Deck
    filename: str = Field(min_length=1)
    duplex: bool = False
    custom_back_uri: str | None = None


class PreparationRequest(Contract):
    kind: Literal["text", "url"]
    source: str = Field(min_length=1, max_length=1_000_000)
    languages: set[Literal["fr", "en"]] = Field(default_factory=lambda: {"fr", "en"})
    include_tokens: bool = True
    resume_from: UUID | None = None

    @model_validator(mode="after")
    def at_least_one_language(self) -> "PreparationRequest":
        if not self.languages:
            raise ValueError("Sélectionne au moins une langue.")
        return self
