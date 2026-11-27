"""Anatomle game: organ catalogue, daily/practice puzzles, and distance-scored guesses."""

import hashlib
import json
import math
import random
import uuid
from datetime import date, datetime, timezone
from pathlib import Path

from fastapi import APIRouter, HTTPException

from lib.dates import today_iso
from lib.db import db
from models.game import GuessIn, GuessResult, Organ, Puzzle, Reveal

router = APIRouter()

ORGANS: list[dict] = json.loads((Path(__file__).parent.parent / "data" / "organs.json").read_text())
BY_KEY = {o["key"]: o for o in ORGANS}
EPOCH = date(2026, 1, 1)


def _norm(s: str) -> str:
    return " ".join(s.lower().replace("(", " ").replace(")", " ").replace("&", " and ").split())


LOOKUP: dict[str, str] = {}
for _o in ORGANS:
    for _name in [_o["key"], _o["key"].replace("_", " "), _o["label"], *_o["aliases"]]:
        LOOKUP.setdefault(_norm(_name), _o["key"])


def _dist(a: str, b: str) -> float:
    return math.dist(BY_KEY[a]["center"], BY_KEY[b]["center"])


MAX_DIST = max(_dist(a["key"], b["key"]) for a in ORGANS for b in ORGANS)


def _daily_target(day: str) -> str:
    h = int(hashlib.sha256(f"anatomle-{day}".encode()).hexdigest(), 16)
    return ORGANS[h % len(ORGANS)]["key"]


async def _target_for(puzzle_id: str) -> str:
    if puzzle_id.startswith("daily-"):
        day = puzzle_id[len("daily-"):]
        try:
            date.fromisoformat(day)
        except ValueError:
            raise HTTPException(status_code=404, detail="Puzzle not found")
        return _daily_target(day)
    doc = await db.practice_puzzles.find_one({"id": puzzle_id})
    if not doc:
        raise HTTPException(status_code=404, detail="Puzzle not found")
    return doc["target"]


@router.get("/organs", response_model=list[Organ])
async def list_organs():
    return [Organ(**o) for o in sorted(ORGANS, key=lambda o: o["label"])]


@router.get("/puzzles/daily", response_model=Puzzle)
async def daily_puzzle():
    day = today_iso()
    number = (date.fromisoformat(day) - EPOCH).days + 1
    return Puzzle(id=f"daily-{day}", mode="daily", number=number, date=day, organ_count=len(ORGANS))


@router.post("/puzzles/practice", response_model=Puzzle)
async def new_practice_puzzle():
    pid = str(uuid.uuid4())
    await db.practice_puzzles.insert_one(
        {"id": pid, "target": random.choice(ORGANS)["key"], "created_at": datetime.now(timezone.utc)}
    )
    return Puzzle(id=pid, mode="practice", organ_count=len(ORGANS))


@router.post("/puzzles/{puzzle_id}/guess", response_model=GuessResult)
async def guess(puzzle_id: str, body: GuessIn):
    target = await _target_for(puzzle_id)
    key = LOOKUP.get(_norm(body.guess))
    if not key:
        raise HTTPException(status_code=404, detail=f"'{body.guess}' is not an organ in this atlas")
    d = _dist(key, target)
    o = BY_KEY[key]
    return GuessResult(
        key=key,
        label=o["label"],
        category=o["category"],
        distance_cm=round(d * 100, 1),
        proximity=round((1 - d / MAX_DIST) * 100),
        correct=key == target,
    )


@router.get("/puzzles/{puzzle_id}/reveal", response_model=Reveal)
async def reveal(puzzle_id: str):
    o = BY_KEY[await _target_for(puzzle_id)]
    return Reveal(key=o["key"], label=o["label"], category=o["category"])