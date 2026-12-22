from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass


@dataclass(frozen=True)
class ClubGuest:
    phone: str
    login: str | None = None
    external_id: str | None = None


@dataclass(frozen=True)
class CreditResult:
    ok: bool
    message: str
    external_ref: str | None = None


class ClubLedger(ABC):
    @abstractmethod
    async def lookup_by_phone(self, phone: str) -> ClubGuest | None:
        ...

    @abstractmethod
    async def credit(self, guest: ClubGuest, points: int, reason: str) -> CreditResult:
        ...