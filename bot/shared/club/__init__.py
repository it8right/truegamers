from shared.club.admin_manual import AdminManualLedger
from shared.club.base import ClubGuest, ClubLedger, CreditResult

__all__ = ["ClubGuest", "ClubLedger", "CreditResult", "AdminManualLedger", "get_ledger"]


def get_ledger() -> ClubLedger:
    return AdminManualLedger()