from __future__ import annotations

import enum
from datetime import datetime

from sqlalchemy import (
    BigInteger,
    Boolean,
    DateTime,
    Enum,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


class Base(DeclarativeBase):
    pass


class ActivationStatus(str, enum.Enum):
    pending = "pending"
    credited = "credited"
    rejected = "rejected"


class RecoveryStatus(str, enum.Enum):
    pending = "pending"
    approved = "approved"
    rejected = "rejected"


class User(Base):
    __tablename__ = "users"

    tg_id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    phone: Mapped[str | None] = mapped_column(String(32), unique=True, index=True)
    username: Mapped[str | None] = mapped_column(String(64))
    has_photo: Mapped[bool] = mapped_column(Boolean, default=False)
    club_login: Mapped[str | None] = mapped_column(String(128))
    first_seen_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    activations: Mapped[list[Activation]] = relationship(back_populates="user")


class Promocode(Base):
    __tablename__ = "promocodes"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    code: Mapped[str] = mapped_column(String(32), unique=True, index=True)
    campaign_id: Mapped[str | None] = mapped_column(String(64), index=True)
    reward_points: Mapped[int] = mapped_column(Integer, nullable=False)
    max_uses: Mapped[int] = mapped_column(Integer, nullable=False)
    used_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    require_channel: Mapped[bool] = mapped_column(Boolean, default=True)
    only_new: Mapped[bool] = mapped_column(Boolean, default=False)
    strict_accounts: Mapped[bool] = mapped_column(Boolean, default=False)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    description: Mapped[str | None] = mapped_column(Text)
    channel_message_id: Mapped[int | None] = mapped_column(BigInteger)
    created_by: Mapped[int | None] = mapped_column(BigInteger)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    activations: Mapped[list[Activation]] = relationship(back_populates="promo")


class Activation(Base):
    __tablename__ = "activations"
    __table_args__ = (
        UniqueConstraint("promo_id", "phone", name="uq_activation_promo_phone"),
        UniqueConstraint("promo_id", "tg_id", name="uq_activation_promo_tg"),
        Index("ix_activations_status", "status"),
        Index("ix_activations_campaign_phone", "campaign_id", "phone"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    ticket: Mapped[str] = mapped_column(String(16), unique=True, index=True)
    promo_id: Mapped[int] = mapped_column(ForeignKey("promocodes.id"), nullable=False)
    campaign_id: Mapped[str | None] = mapped_column(String(64))
    tg_id: Mapped[int] = mapped_column(ForeignKey("users.tg_id"), nullable=False)
    phone: Mapped[str] = mapped_column(String(32), nullable=False)
    device_hash: Mapped[str | None] = mapped_column(String(128))
    ip: Mapped[str | None] = mapped_column(String(64))
    status: Mapped[ActivationStatus] = mapped_column(
        Enum(ActivationStatus, name="activation_status"),
        default=ActivationStatus.pending,
        nullable=False,
    )
    reward_points: Mapped[int] = mapped_column(Integer, nullable=False)
    credited_by: Mapped[int | None] = mapped_column(BigInteger)
    credited_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    reject_reason: Mapped[str | None] = mapped_column(String(256))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    promo: Mapped[Promocode] = relationship(back_populates="activations")
    user: Mapped[User] = relationship(back_populates="activations")


class DeviceLog(Base):
    __tablename__ = "device_logs"
    __table_args__ = (
        Index("ix_device_promo_hash", "promo_id", "device_hash"),
        Index("ix_device_promo_ip", "promo_id", "ip"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    promo_id: Mapped[int] = mapped_column(ForeignKey("promocodes.id"), nullable=False)
    tg_id: Mapped[int] = mapped_column(BigInteger, nullable=False)
    device_hash: Mapped[str | None] = mapped_column(String(128))
    ip: Mapped[str | None] = mapped_column(String(64))
    user_agent: Mapped[str | None] = mapped_column(String(512))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class RecoveryRequest(Base):
    __tablename__ = "recovery_requests"
    __table_args__ = (Index("ix_recovery_status", "status"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    tg_id: Mapped[int] = mapped_column(BigInteger, nullable=False, index=True)
    phone: Mapped[str | None] = mapped_column(String(32))
    username: Mapped[str | None] = mapped_column(String(64))
    status: Mapped[RecoveryStatus] = mapped_column(
        Enum(RecoveryStatus, name="recovery_status"),
        default=RecoveryStatus.pending,
        nullable=False,
    )
    resolved_by: Mapped[int | None] = mapped_column(BigInteger)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class PhoneBan(Base):
    __tablename__ = "phone_bans"

    phone: Mapped[str] = mapped_column(String(32), primary_key=True)
    reason: Mapped[str | None] = mapped_column(String(256))
    banned_by: Mapped[int | None] = mapped_column(BigInteger)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class AdminAction(Base):
    __tablename__ = "admin_actions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    admin_tg_id: Mapped[int] = mapped_column(BigInteger, nullable=False)
    action: Mapped[str] = mapped_column(String(64), nullable=False)
    payload: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())