from typing import Literal

from pydantic import BaseModel


class Organ(BaseModel):
    key: str
    label: str
    category: str
    aliases: list[str]


class Puzzle(BaseModel):
    id: str
    mode: Literal["daily", "practice"]
    number: int | None = None
    date: str | None = None
    organ_count: int


class GuessIn(BaseModel):
    guess: str


class GuessResult(BaseModel):
    key: str
    label: str
    category: str
    distance_cm: float
    proximity: int  # 0..100, 100 = the target
    correct: bool


