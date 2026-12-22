from __future__ import annotations

from shared.club.base import ClubGuest, ClubLedger, CreditResult


class AdminManualLedger(ClubLedger):
    """v1: начисление делает админ в LANGAME; API только фиксирует намерение."""

    async def lookup_by_phone(self, phone: str) -> ClubGuest | None:
        return ClubGuest(phone=phone, login=None, external_id=None)

    async def credit(self, guest: ClubGuest, points: int, reason: str) -> CreditResult:
        return CreditResult(
            ok=True,
            message="queued_for_admin",
            external_ref=f"manual:{guest.phone}:{points}",
        )