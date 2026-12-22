from __future__ import annotations

import secrets
from dataclasses import dataclass
from datetime import datetime, timezone

from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from shared.club import get_ledger
from shared.config import Settings
from shared.db.models import Activation, ActivationStatus, DeviceLog, Promocode, User
from shared.redis_client import PromoLock
from shared.security.antifraud import AntifraudError, check_device_ip, check_fake_signals
from shared.security.init_data import InitDataUser


@dataclass
class ActivateResult:
    ok: bool
    code: str
    message: str
    ticket: str | None = None
    reward_points: int | None = None
    status: str | None = None


def _ticket() -> str:
    return secrets.token_hex(4).upper()


async def activate_promo(
    session: AsyncSession,
    *,
    settings: Settings,
    user: InitDataUser,
    code: str,
    phone: str,
    device_hash: str | None,
    ip: str | None,
    user_agent: str | None,
    channel_member_ok: bool,
) -> ActivateResult:
    code_norm = code.strip().upper()

    promo = (
        await session.execute(select(Promocode).where(Promocode.code == code_norm))
    ).scalar_one_or_none()
    if promo is None:
        return ActivateResult(False, "not_found", "Промокод не найден")
    if not promo.active:
        return ActivateResult(False, "inactive", "Промокод отключён")
    if promo.expires_at and promo.expires_at < datetime.now(timezone.utc):
        return ActivateResult(False, "expired", "Срок действия истёк")
    if promo.used_count >= promo.max_uses:
        return ActivateResult(False, "full", "Активации закончились")
    if promo.require_channel and not channel_member_ok:
        return ActivateResult(False, "no_channel", "Подпишись на канал клуба и попробуй снова")

    from shared.services.account import is_phone_banned

    if await is_phone_banned(session, phone):
        return ActivateResult(False, "phone_banned", "Этот номер заблокирован. Обратись к администратору клуба")

    try:
        check_fake_signals(user, settings, strict=promo.strict_accounts)
    except AntifraudError as e:
        return ActivateResult(False, e.code, e.message)

    if promo.campaign_id:
        camp = (
            await session.execute(
                select(Activation.id)
                .where(
                    Activation.campaign_id == promo.campaign_id,
                    Activation.phone == phone,
                    Activation.status != ActivationStatus.rejected,
                )
                .limit(1)
            )
        ).scalar_one_or_none()
        if camp is not None:
            return ActivateResult(False, "campaign_used", "Ты уже участвовал в этой акции")

    try:
        await check_device_ip(
            session,
            promo_id=promo.id,
            tg_id=user.id,
            device_hash=device_hash,
            ip=ip,
            settings=settings,
        )
    except AntifraudError as e:
        return ActivateResult(False, e.code, e.message)

    ledger = get_ledger()
    guest = await ledger.lookup_by_phone(phone)
    if guest is None:
        return ActivateResult(False, "no_club_account", "Аккаунт клуба по этому номеру не найден")

    try:
        async with PromoLock(promo.id):
            locked = (
                await session.execute(
                    select(Promocode).where(Promocode.id == promo.id).with_for_update()
                )
            ).scalar_one()
            if not locked.active or locked.used_count >= locked.max_uses:
                await session.rollback()
                return ActivateResult(False, "full", "Активации закончились")

            dup = (
                await session.execute(
                    select(Activation.id)
                    .where(
                        Activation.promo_id == locked.id,
                        or_(Activation.phone == phone, Activation.tg_id == user.id),
                    )
                    .limit(1)
                )
            ).scalar_one_or_none()
            if dup is not None:
                await session.rollback()
                return ActivateResult(False, "duplicate", "Этот промокод уже активирован")

            db_user = await session.get(User, user.id)
            if db_user is None or not db_user.phone:
                await session.rollback()
                return ActivateResult(False, "need_register", "Сначала пройди регистрацию в Mini App")
            if db_user.phone != phone:
                await session.rollback()
                return ActivateResult(False, "phone_mismatch", "Номер не совпадает с регистрацией")
            db_user.username = user.username
            db_user.has_photo = bool(user.photo_url)

            if locked.only_new:
                prior = (
                    await session.execute(
                        select(Activation.id)
                        .where(
                            Activation.tg_id == user.id,
                            Activation.status != ActivationStatus.rejected,
                        )
                        .limit(1)
                    )
                ).scalar_one_or_none()
                if prior is not None:
                    await session.rollback()
                    return ActivateResult(False, "not_new", "Акция только для новых гостей")

            ticket = _ticket()
            session.add(
                Activation(
                    ticket=ticket,
                    promo_id=locked.id,
                    campaign_id=locked.campaign_id,
                    tg_id=user.id,
                    phone=phone,
                    device_hash=device_hash,
                    ip=ip,
                    status=ActivationStatus.pending,
                    reward_points=locked.reward_points,
                )
            )
            session.add(
                DeviceLog(
                    promo_id=locked.id,
                    tg_id=user.id,
                    device_hash=device_hash,
                    ip=ip,
                    user_agent=(user_agent or "")[:512] or None,
                )
            )
            locked.used_count += 1
            reward = locked.reward_points
            await ledger.credit(guest, reward, reason=f"promo:{locked.code}")
            await session.commit()
    except RuntimeError:
        return ActivateResult(False, "busy", "Слишком много попыток, подожди секунду")
    except IntegrityError:
        await session.rollback()
        return ActivateResult(False, "duplicate", "Этот промокод уже активирован")

    return ActivateResult(
        True,
        "ok",
        "Заявка принята — покажи номер заявки админу на стойке, он начислит баллы в LANGAME",
        ticket=ticket,
        reward_points=reward,
        status=ActivationStatus.pending.value,
    )