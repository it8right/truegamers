import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  activatePromo,
  adminBanAdd,
  adminBanRemove,
  adminBans,
  adminClaims,
  adminCredit,
  adminPromos,
  adminPromoCreate,
  adminPromoPost,
  adminPromoToggle,
  adminRecoveries,
  adminRecoveryResolve,
  adminReject,
  adminSearch,
  loadClaims,
  loadGuard,
  loadOffer,
  loadSession,
  registerPhone,
  requestRecovery,
  type AdminClaim,
  type AdminPromo,
  type AdminRecovery,
  type AdminSearch,
  type ClaimItem,
} from "./lib/api";
import { buildDeviceHash } from "./lib/device";
import { getStartParam, getWebApp } from "./lib/telegram";

type Screen = "boot" | "register" | "cabinet" | "done" | "away" | "admin";
type AdminTab = "claims" | "search" | "bans" | "promos" | "recover";

const STATUS_LABEL: Record<string, string> = {
  pending: "ждёт стойку",
  credited: "начислено",
  rejected: "отклонено",
};

export default function App() {
  const wa = getWebApp();
  const startCode = useMemo(() => getStartParam(), []);
  const [screen, setScreen] = useState<Screen>("boot");
  const [code, setCode] = useState(startCode);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [ticket, setTicket] = useState("");
  const [points, setPoints] = useState<number | null>(null);
  const [deviceHash, setDeviceHash] = useState("");
  const [phoneMasked, setPhoneMasked] = useState("");
  const [phone, setPhone] = useState("+7");
  const [claims, setClaims] = useState<ClaimItem[]>([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [offerPoints, setOfferPoints] = useState<number | null>(null);
  const [offerReady, setOfferReady] = useState(false);
  const [openTicket, setOpenTicket] = useState("");
  const [adminTab, setAdminTab] = useState<AdminTab>("claims");
  const [adminClaimsList, setAdminClaimsList] = useState<AdminClaim[]>([]);
  const [adminPromoList, setAdminPromoList] = useState<AdminPromo[]>([]);
  const [adminBanList, setAdminBanList] = useState<{ phone: string; reason?: string | null }[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResult, setSearchResult] = useState<AdminSearch | null>(null);
  const [banPhone, setBanPhone] = useState("+7");
  const [acceptedRules, setAcceptedRules] = useState(false);
  const [banDraftPhone, setBanDraftPhone] = useState("");
  const [banReason, setBanReason] = useState("");
  const [banModalOpen, setBanModalOpen] = useState(false);
  const [guardToken, setGuardToken] = useState("");
  const [guardSvg, setGuardSvg] = useState("");
  const [guardAnswer, setGuardAnswer] = useState("");
  const [honeypot, setHoneypot] = useState("");
  const [adminRecoverList, setAdminRecoverList] = useState<AdminRecovery[]>([]);
  const [newPromoCode, setNewPromoCode] = useState("");
  const [newPromoPoints, setNewPromoPoints] = useState("300");
  const [newPromoUses, setNewPromoUses] = useState("50");
  const [newPromoTtl, setNewPromoTtl] = useState("");

  useEffect(() => {
    wa?.ready();
    wa?.expand();
    if (wa?.MainButton) {
      wa.MainButton.color = "#2f7bff";
      wa.MainButton.textColor = "#ffffff";
    }
    buildDeviceHash().then(setDeviceHash).catch(() => setDeviceHash(""));
  }, [wa]);

  useEffect(() => {
    void boot();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const mb = wa?.MainButton;
    if (!mb) return;
    if (screen === "register") {
      mb.setText("Зарегистрироваться");
      mb.show();
      mb.enable();
      const onClick = () => void onRegister();
      mb.onClick(onClick);
      return () => {
        mb.offClick(onClick);
        mb.hide();
      };
    }
    if (screen === "cabinet" && code && offerReady) {
      mb.setText("Забрать бонус");
      mb.show();
      mb.enable();
      const onClick = () => void onActivate();
      mb.onClick(onClick);
      return () => {
        mb.offClick(onClick);
        mb.hide();
      };
    }
    mb.hide();
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wa, screen, code, deviceHash, busy, phone, offerReady]);

  async function boot() {
    if (!wa?.initData) {
      setNotice("Открой Mini App из Telegram");
      setScreen("register");
      return;
    }
    try {
      const session = await loadSession(wa.initData);
      setIsAdmin(Boolean(session.is_admin));
      const incoming = (session.start_param || startCode || "").replace(/^code_/, "").toUpperCase();
      if (incoming) setCode(incoming);
      if (session.registered) {
        setPhoneMasked(session.phone_masked || "");
        await refreshClaims();
        if (incoming) await refreshOffer(incoming);
        await refreshGuard();
        setScreen("cabinet");
        return;
      }
      await refreshGuard();
      setScreen("register");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось открыть сессию");
      setScreen("register");
    }
  }

  async function refreshClaims() {
    if (!wa?.initData) return;
    try {
      const res = await loadClaims(wa.initData);
      setClaims(res.items || []);
    } catch {
      setClaims([]);
    }
  }

  async function refreshGuard() {
    if (!wa?.initData) return;
    try {
      const guard = await loadGuard(wa.initData);
      setGuardToken(guard.token);
      setGuardSvg(guard.svg);
      setGuardAnswer("");
    } catch (e) {
      setGuardToken("");
      setGuardSvg("");
      setError(e instanceof Error ? e.message : "Не удалось загрузить проверку");
    }
  }

  function guardPayload() {
    return { guardToken, guardAnswer, honeypot };
  }

  async function refreshOffer(nextCode: string) {
    if (!wa?.initData || !nextCode) {
      setOfferReady(false);
      setOfferPoints(null);
      return;
    }
    try {
      const offer = await loadOffer(wa.initData, nextCode);
      setOfferPoints(offer.reward_points ?? null);
      setOfferReady(Boolean(offer.available));
      if (!offer.available && offer.message) setError(offer.message);
    } catch (e) {
      setOfferReady(false);
      setError(e instanceof Error ? e.message : "Не удалось открыть акцию");
    }
  }

  async function onRegister() {
    if (busy) return;
    setError("");
    setNotice("");
    const digits = phone.replace(/\D/g, "");
    if (digits.length !== 11) {
      setError("Введи номер полностью");
      wa?.HapticFeedback?.notificationOccurred("error");
      return;
    }
    if (!acceptedRules) {
      setError("Прими правила: любые виды абуза строго запрещены и ведут к бану");
      wa?.HapticFeedback?.notificationOccurred("error");
      return;
    }
    if (guardAnswer.trim().length !== 4) {
      setError("Введи 4 цифры с картинки");
      wa?.HapticFeedback?.notificationOccurred("error");
      return;
    }
    if (!wa?.initData) {
      setError("Запрос не ушёл: регистрация работает только внутри Telegram");
      return;
    }
    setBusy(true);
    wa.MainButton?.showProgress(false);
    try {
      const session = await registerPhone(wa.initData, phone, acceptedRules, deviceHash, guardPayload());
      setPhoneMasked(session.phone_masked || "");
      setIsAdmin(Boolean(session.is_admin));
      await refreshClaims();
      if (code) await refreshOffer(code);
      await refreshGuard();
      setScreen("cabinet");
      wa.HapticFeedback?.notificationOccurred("success");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка регистрации");
      wa.HapticFeedback?.notificationOccurred("error");
      await refreshGuard();
    } finally {
      setBusy(false);
      wa.MainButton?.hideProgress();
    }
  }

  async function onActivate() {
    if (busy) return;
    setError("");
    setNotice("");
    const normalized = code.trim().toUpperCase();
    if (!normalized) {
      setError("Нет промокода");
      wa?.HapticFeedback?.notificationOccurred("error");
      return;
    }
    if (!wa?.initData) {
      setError("Открой Mini App из Telegram");
      return;
    }
    if (guardAnswer.trim().length !== 4) {
      setError("Введи 4 цифры с картинки");
      wa?.HapticFeedback?.notificationOccurred("error");
      return;
    }
    setBusy(true);
    wa.MainButton?.showProgress(false);
    try {
      const res = await activatePromo({
        initData: wa.initData,
        code: normalized,
        device_hash: deviceHash || undefined,
        ...guardPayload(),
      });
      if (!res.ok) {
        setError(res.message || "Не удалось активировать");
        wa.HapticFeedback?.notificationOccurred("error");
        return;
      }
      setTicket(res.ticket || "");
      setPoints(res.reward_points ?? null);
      await refreshClaims();
      setScreen("done");
      wa.HapticFeedback?.notificationOccurred("success");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка");
      wa.HapticFeedback?.notificationOccurred("error");
      await refreshGuard();
    } finally {
      setBusy(false);
      wa.MainButton?.hideProgress();
    }
  }

  async function onRecover() {
    if (busy || !wa?.initData) return;
    if (guardAnswer.trim().length !== 4) {
      setError("Введи 4 цифры с картинки");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const res = await requestRecovery(wa.initData, guardPayload());
      setNotice(res.message);
      wa.HapticFeedback?.notificationOccurred("success");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось отправить заявку");
      await refreshGuard();
    } finally {
      setBusy(false);
    }
  }

  function onLogout() {
    setScreen("away");
    setError("");
    setNotice("");
    wa?.MainButton?.hide();
  }

  async function openAdmin() {
    if (!wa?.initData || !isAdmin) return;
    setError("");
    setNotice("");
    setAdminTab("claims");
    setScreen("admin");
    await loadAdminTab("claims");
  }

  async function loadAdminTab(tab: AdminTab) {
    if (!wa?.initData) return;
    setBusy(true);
    setError("");
    try {
      if (tab === "claims") {
        const res = await adminClaims(wa.initData);
        setAdminClaimsList(res.items || []);
      } else if (tab === "bans") {
        const res = await adminBans(wa.initData);
        setAdminBanList(res.items || []);
      } else if (tab === "promos") {
        const res = await adminPromos(wa.initData);
        setAdminPromoList(res.items || []);
      } else if (tab === "recover") {
        const res = await adminRecoveries(wa.initData);
        setAdminRecoverList(res.items || []);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось открыть админку");
    } finally {
      setBusy(false);
    }
  }

  async function onAdminCredit(ticket: string) {
    if (!wa?.initData || busy) return;
    setBusy(true);
    setError("");
    try {
      await adminCredit(wa.initData, ticket);
      await loadAdminTab("claims");
      wa.HapticFeedback?.notificationOccurred("success");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось отметить начисление");
    } finally {
      setBusy(false);
    }
  }

  async function onAdminReject(ticket: string) {
    if (!wa?.initData || busy) return;
    setBusy(true);
    setError("");
    try {
      await adminReject(wa.initData, ticket);
      await loadAdminTab("claims");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось отклонить заявку");
    } finally {
      setBusy(false);
    }
  }

  async function onAdminSearch() {
    if (!wa?.initData || busy) return;
    setBusy(true);
    setError("");
    setSearchResult(null);
    try {
      const res = await adminSearch(wa.initData, searchQuery);
      setSearchResult(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Гость не найден");
    } finally {
      setBusy(false);
    }
  }

  function openBanModal(phoneValue: string) {
    const digits = phoneValue.replace(/\D/g, "");
    if (digits.length !== 11) {
      setError("Введи номер полностью");
      return;
    }
    setError("");
    setBanDraftPhone(phoneValue);
    setBanReason("");
    setBanModalOpen(true);
  }

  async function onAdminBan(phoneValue: string, reason: string) {
    if (!wa?.initData || busy) return;
    const trimmed = reason.trim();
    if (trimmed.length < 3) {
      setError("Напиши причину бана");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await adminBanAdd(wa.initData, phoneValue, trimmed);
      setBanPhone("+7");
      setBanModalOpen(false);
      setBanReason("");
      setBanDraftPhone("");
      await loadAdminTab("bans");
      if (searchResult?.phone === phoneValue || searchQuery) {
        try {
          setSearchResult(await adminSearch(wa.initData, searchQuery || phoneValue));
        } catch {
          /* поиск после бана не обязателен */
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось заблокировать номер");
    } finally {
      setBusy(false);
    }
  }

  async function onAdminUnban(phoneValue: string) {
    if (!wa?.initData || busy) return;
    setBusy(true);
    setError("");
    try {
      await adminBanRemove(wa.initData, phoneValue);
      await loadAdminTab("bans");
      if (searchResult) {
        try {
          setSearchResult(await adminSearch(wa.initData, searchQuery || phoneValue));
        } catch {
          setSearchResult({ ...searchResult, banned: false });
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось снять бан");
    } finally {
      setBusy(false);
    }
  }

  async function onAdminCreatePromo() {
    if (!wa?.initData || busy) return;
    setBusy(true);
    setError("");
    try {
      const ttl = newPromoTtl.trim() ? Number(newPromoTtl) : null;
      await adminPromoCreate(wa.initData, {
        code: newPromoCode.trim() || undefined,
        max_uses: Number(newPromoUses) || 50,
        reward_points: Number(newPromoPoints) || 300,
        ttl_hours: ttl && ttl > 0 ? ttl : null,
        require_channel: true,
        only_new: false,
        strict_accounts: false,
      });
      setNewPromoCode("");
      await loadAdminTab("promos");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось создать акцию");
    } finally {
      setBusy(false);
    }
  }

  async function onAdminPostPromo(codeValue: string) {
    if (!wa?.initData || busy) return;
    setBusy(true);
    setError("");
    try {
      await adminPromoPost(wa.initData, codeValue);
      setNotice("Пост ушёл в канал");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось опубликовать пост");
    } finally {
      setBusy(false);
    }
  }

  async function onAdminRecover(id: number, approve: boolean) {
    if (!wa?.initData || busy) return;
    setBusy(true);
    setError("");
    try {
      await adminRecoveryResolve(wa.initData, id, approve);
      await loadAdminTab("recover");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось обработать восстановление");
    } finally {
      setBusy(false);
    }
  }

  async function onAdminToggle(codeValue: string, active: boolean) {
    if (!wa?.initData || busy) return;
    setBusy(true);
    setError("");
    try {
      await adminPromoToggle(wa.initData, codeValue, active);
      await loadAdminTab("promos");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось переключить акцию");
    } finally {
      setBusy(false);
    }
  }

  if (screen === "boot") {
    return (
      <Shell>
        <Brand />
        <p className="mt-16 text-center text-mist">Открываем кабинет…</p>
      </Shell>
    );
  }

  if (screen === "away") {
    return (
      <Shell>
        <Brand />
        <div className="mt-16 flex flex-1 flex-col items-center text-center">
          <Icon name="logout" className="h-10 w-10 text-soft" />
          <h1 className="mt-5 text-3xl font-extrabold">Кабинет закрыт</h1>
          <p className="mt-3 max-w-xs text-mist">
            Номер остаётся привязан к этому Telegram. Войди снова — регистрация не нужна.
          </p>
          <button
            type="button"
            onClick={() => setScreen("cabinet")}
            className="mt-8 w-full rounded-xl bg-accent py-4 text-lg font-bold"
          >
            Войти в кабинет
          </button>
        </div>
      </Shell>
    );
  }

  if (screen === "done") {
    return (
      <Shell>
        <Brand />
        <div className="mt-10 flex flex-1 flex-col items-center text-center">
          <p className="text-sm tracking-[0.2em] text-soft">ЗАЯВКА ПРИНЯТА</p>
          {points != null && <p className="mt-3 text-5xl font-bold text-white">{points}</p>}
          <p className="mt-1 text-mist">баллов · начислит админ в LANGAME</p>
          <div className="mt-8 w-full rounded-2xl border border-white/10 bg-white/5 px-4 py-5">
            <p className="text-xs uppercase tracking-wider text-mist">Покажи на стойке</p>
            <p className="mt-2 text-3xl tracking-widest text-soft">{ticket}</p>
          </div>
          <button
            type="button"
            onClick={() => setScreen("cabinet")}
            className="mt-8 w-full rounded-xl border border-white/10 py-4 font-bold"
          >
            В кабинет
          </button>
        </div>
      </Shell>
    );
  }

  if (screen === "register") {
    return (
      <Shell padBottom>
        <Brand />
        <main className="mt-10 flex flex-1 flex-col">
          <h1 className="text-3xl font-extrabold leading-tight">Регистрация</h1>
          <p className="mt-2 text-mist">Введи номер аккаунта LANGAME.</p>
          <LangameNote />
          <label className="mt-8 text-xs uppercase tracking-wider text-mist">Номер телефона</label>
          <input
            className="mt-2 w-full rounded-xl border border-white/10 bg-white/5 px-4 py-4 text-xl tracking-wider outline-none ring-soft focus:ring-2"
            value={phone}
            onChange={(e) => setPhone(formatPhoneInput(e.target.value))}
            inputMode="tel"
            autoComplete="tel"
            placeholder="+7 900 000-00-00"
          />
          <label className="mt-6 flex items-start gap-3 rounded-2xl border border-white/10 bg-white/5 px-4 py-4 text-sm text-mist">
            <input
              type="checkbox"
              className="mt-1 h-4 w-4 accent-[#2f7bff]"
              checked={acceptedRules}
              onChange={(e) => setAcceptedRules(e.target.checked)}
            />
            <span>
              Принимаю правила клуба: любые виды абуза строго запрещены и ведут к бану номера и
              Telegram-аккаунта.
            </span>
          </label>
          <GuardBox svg={guardSvg} answer={guardAnswer} onAnswer={setGuardAnswer} onRefresh={() => void refreshGuard()} />
          <input
            className="hidden"
            tabIndex={-1}
            autoComplete="off"
            value={honeypot}
            onChange={(e) => setHoneypot(e.target.value)}
            aria-hidden="true"
          />
          {error && <p className="mt-4 text-sm text-warn">{error}</p>}
          {notice && <p className="mt-4 text-sm text-soft">{notice}</p>}
          <button
            type="button"
            disabled={busy}
            onClick={() => void onRegister()}
            className="mt-8 flex w-full items-center justify-center gap-2 rounded-xl bg-accent py-4 text-lg font-bold disabled:opacity-60"
          >
            <Icon name="phone" className="h-5 w-5" />
            {busy ? "Проверяем…" : "Зарегистрироваться"}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void onRecover()}
            className="mt-4 flex items-center justify-center gap-2 text-sm text-mist"
          >
            <Icon name="help" className="h-4 w-4" />
            Нет доступа к номеру телефона?
          </button>
        </main>
      </Shell>
    );
  }

  if (screen === "admin") {
    const tabs: { id: AdminTab; label: string }[] = [
      { id: "claims", label: "Заявки" },
      { id: "search", label: "Поиск" },
      { id: "bans", label: "Баны" },
      { id: "promos", label: "Акции" },
      { id: "recover", label: "Вход" },
    ];
    return (
      <Shell>
        <Brand />
        <main className="mt-8 flex flex-1 flex-col">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h1 className="text-3xl font-extrabold leading-tight">Админка</h1>
              <p className="mt-2 text-mist">Стойка: начисление, поиск и защита от абуза</p>
            </div>
            <button
              type="button"
              onClick={() => setScreen("cabinet")}
              className="rounded-full border border-white/10 px-3 py-2 text-sm text-mist"
            >
              Кабинет
            </button>
          </div>

          <div className="mt-6 grid grid-cols-5 gap-1.5">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setAdminTab(tab.id);
                  setError("");
                  void loadAdminTab(tab.id);
                }}
                className={`rounded-xl py-2 text-sm font-bold ${
                  adminTab === tab.id ? "bg-accent text-white" : "border border-white/10 text-mist"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {error && <p className="mt-4 text-sm text-warn">{error}</p>}

          {adminTab === "claims" && (
            <section className="mt-6 space-y-3">
              {adminClaimsList.length === 0 ? (
                <p className="text-sm text-mist">{busy ? "Загружаем…" : "Очередь пуста"}</p>
              ) : (
                adminClaimsList.map((item) => (
                  <article key={item.ticket} className="rounded-2xl border border-white/10 bg-white/5 px-4 py-4">
                    <p className="text-2xl tracking-widest text-soft">{item.ticket}</p>
                    <p className="mt-2 text-sm text-mist">
                      {item.phone} · {item.reward_points} б · {item.code}
                    </p>
                    <p className="mt-1 text-xs text-mist">tg {item.tg_id}</p>
                    <div className="mt-4 grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void onAdminCredit(item.ticket)}
                        className="rounded-xl bg-accent py-3 font-bold disabled:opacity-60"
                      >
                        Начислено
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void onAdminReject(item.ticket)}
                        className="rounded-xl border border-white/10 py-3 font-bold disabled:opacity-60"
                      >
                        Отклонить
                      </button>
                    </div>
                  </article>
                ))
              )}
            </section>
          )}

          {adminTab === "search" && (
            <section className="mt-6">
              <label className="text-xs uppercase tracking-wider text-mist">Телефон или Telegram ID</label>
              <input
                className="mt-2 w-full rounded-xl border border-white/10 bg-white/5 px-4 py-4 text-lg outline-none ring-soft focus:ring-2"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="+7 900 000-00-00"
              />
              <button
                type="button"
                disabled={busy}
                onClick={() => void onAdminSearch()}
                className="mt-3 w-full rounded-xl bg-accent py-3 font-bold disabled:opacity-60"
              >
                Найти
              </button>
              {searchResult && (
                <div className="mt-4 rounded-2xl border border-white/10 bg-white/5 px-4 py-4">
                  <p className="font-bold">{searchResult.found ? "Гость найден" : "Аккаунт не найден"}</p>
                  <p className="mt-2 text-sm text-mist">
                    {searchResult.phone || "номер неизвестен"}
                    {searchResult.tg_id ? ` · tg ${searchResult.tg_id}` : ""}
                  </p>
                  {searchResult.username && <p className="mt-1 text-sm text-mist">@{searchResult.username}</p>}
                  <p className="mt-2 text-sm text-soft">{searchResult.banned ? "Номер в бане" : "Номер не в бане"}</p>
                  {searchResult.claims.length > 0 && (
                    <ul className="mt-3 space-y-1 text-sm text-mist">
                      {searchResult.claims.map((claim) => (
                        <li key={claim.ticket}>
                          {claim.ticket} · {claim.reward_points} б · {STATUS_LABEL[claim.status] || claim.status}
                        </li>
                      ))}
                    </ul>
                  )}
                  {searchResult.phone && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        searchResult.banned
                          ? void onAdminUnban(searchResult.phone as string)
                          : openBanModal(searchResult.phone as string)
                      }
                      className="mt-4 w-full rounded-xl border border-white/10 py-3 font-bold disabled:opacity-60"
                    >
                      {searchResult.banned ? "Снять бан" : "Забанить номер"}
                    </button>
                  )}
                </div>
              )}
            </section>
          )}

          {adminTab === "bans" && (
            <section className="mt-6">
              <label className="text-xs uppercase tracking-wider text-mist">Забанить номер</label>
              <input
                className="mt-2 w-full rounded-xl border border-white/10 bg-white/5 px-4 py-4 text-lg outline-none ring-soft focus:ring-2"
                value={banPhone}
                onChange={(e) => setBanPhone(formatPhoneInput(e.target.value))}
                inputMode="tel"
              />
              <button
                type="button"
                disabled={busy}
                onClick={() => openBanModal(banPhone)}
                className="mt-3 w-full rounded-xl bg-accent py-3 font-bold disabled:opacity-60"
              >
                Заблокировать
              </button>
              <ul className="mt-6 space-y-2">
                {adminBanList.length === 0 ? (
                  <li className="text-sm text-mist">{busy ? "Загружаем…" : "Банов нет"}</li>
                ) : (
                  adminBanList.map((item) => (
                    <li
                      key={item.phone}
                      className="flex items-center justify-between rounded-xl border border-white/10 bg-white/5 px-4 py-3"
                    >
                      <div>
                        <p>{item.phone}</p>
                        {item.reason && <p className="mt-1 text-xs text-mist">{item.reason}</p>}
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void onAdminUnban(item.phone)}
                        className="text-sm text-soft"
                      >
                        Снять
                      </button>
                    </li>
                  ))
                )}
              </ul>
            </section>
          )}

          {adminTab === "promos" && (
            <section className="mt-6 space-y-3">
              <div className="rounded-2xl border border-white/10 bg-white/5 px-4 py-4">
                <p className="font-bold">Новая акция</p>
                <input
                  className="mt-3 w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 outline-none"
                  value={newPromoCode}
                  onChange={(e) => setNewPromoCode(e.target.value.toUpperCase())}
                  placeholder="Код или пусто для авто"
                />
                <div className="mt-2 grid grid-cols-3 gap-2">
                  <input
                    className="rounded-xl border border-white/10 bg-white/5 px-3 py-3 outline-none"
                    value={newPromoPoints}
                    onChange={(e) => setNewPromoPoints(e.target.value)}
                    inputMode="numeric"
                    placeholder="Баллы"
                  />
                  <input
                    className="rounded-xl border border-white/10 bg-white/5 px-3 py-3 outline-none"
                    value={newPromoUses}
                    onChange={(e) => setNewPromoUses(e.target.value)}
                    inputMode="numeric"
                    placeholder="Лимит"
                  />
                  <input
                    className="rounded-xl border border-white/10 bg-white/5 px-3 py-3 outline-none"
                    value={newPromoTtl}
                    onChange={(e) => setNewPromoTtl(e.target.value)}
                    inputMode="numeric"
                    placeholder="TTL ч"
                  />
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void onAdminCreatePromo()}
                  className="mt-3 w-full rounded-xl bg-accent py-3 font-bold disabled:opacity-60"
                >
                  Создать акцию
                </button>
              </div>
              {adminPromoList.length === 0 ? (
                <p className="text-sm text-mist">{busy ? "Загружаем…" : "Акций пока нет"}</p>
              ) : (
                adminPromoList.map((item) => (
                  <article key={item.code} className="rounded-2xl border border-white/10 bg-white/5 px-4 py-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="font-bold tracking-wider">{item.code}</p>
                        <p className="mt-1 text-sm text-mist">
                          {item.reward_points} б · {item.used_count}/{item.max_uses}
                        </p>
                      </div>
                      <span className="text-xs text-soft">{item.active ? "включена" : "выключена"}</span>
                    </div>
                    <div className="mt-4 grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void onAdminToggle(item.code, !item.active)}
                        className="rounded-xl border border-white/10 py-3 font-bold disabled:opacity-60"
                      >
                        {item.active ? "Выключить" : "Включить"}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void onAdminPostPromo(item.code)}
                        className="rounded-xl bg-accent py-3 font-bold disabled:opacity-60"
                      >
                        В канал
                      </button>
                    </div>
                  </article>
                ))
              )}
            </section>
          )}

          {adminTab === "recover" && (
            <section className="mt-6 space-y-3">
              {adminRecoverList.length === 0 ? (
                <p className="text-sm text-mist">{busy ? "Загружаем…" : "Заявок на вход нет"}</p>
              ) : (
                adminRecoverList.map((item) => (
                  <article key={item.id} className="rounded-2xl border border-white/10 bg-white/5 px-4 py-4">
                    <p className="font-bold">Заявка {item.id}</p>
                    <p className="mt-2 text-sm text-mist">
                      tg {item.tg_id}
                      {item.username ? ` · @${item.username}` : ""}
                    </p>
                    <p className="mt-1 text-sm text-mist">{item.phone || "номер ещё не привязан"}</p>
                    <div className="mt-4 grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void onAdminRecover(item.id, true)}
                        className="rounded-xl bg-accent py-3 font-bold disabled:opacity-60"
                      >
                        Подтвердить
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void onAdminRecover(item.id, false)}
                        className="rounded-xl border border-white/10 py-3 font-bold disabled:opacity-60"
                      >
                        Отклонить
                      </button>
                    </div>
                  </article>
                ))
              )}
            </section>
          )}
        </main>
        {banModalOpen && (
          <BanReasonModal
            phone={banDraftPhone}
            reason={banReason}
            busy={busy}
            error={error}
            onReason={setBanReason}
            onCancel={() => {
              setBanModalOpen(false);
              setBanReason("");
              setError("");
            }}
            onConfirm={() => void onAdminBan(banDraftPhone, banReason)}
          />
        )}
      </Shell>
    );
  }

  return (
    <Shell padBottom>
      <Brand />
      <main className="mt-8 flex flex-1 flex-col">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="text-3xl font-extrabold leading-tight">Кабинет</h1>
            <p className="mt-2 flex items-center gap-2 text-mist">
              <Icon name="phone" className="h-4 w-4 text-soft" />
              {phoneMasked || "номер скрыт"}
            </p>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="flex items-center gap-1.5 rounded-full border border-white/10 px-3 py-2 text-sm text-mist"
          >
            <Icon name="logout" className="h-4 w-4" />
            Выйти
          </button>
        </div>

        <LangameNote />

        {code ? (
          <button
            type="button"
            disabled={busy || !offerReady}
            onClick={() => void onActivate()}
            className="mt-8 w-full rounded-2xl border border-accent/30 bg-accent/10 px-4 py-5 text-left disabled:opacity-60"
          >
            <p className="text-sm text-soft">Бонус из акции</p>
            <p className="mt-1 text-2xl font-extrabold">
              {offerPoints != null ? `Бонус на ${offerPoints} баллов` : "Бонус клуба"}
            </p>
            <p className="mt-2 text-sm text-mist">
              {offerReady ? "Нажми, чтобы закрепить заявку за этим аккаунтом" : "Акция сейчас недоступна"}
            </p>
          </button>
        ) : (
          <p className="mt-8 text-sm text-mist">Открой акцию кнопкой из канала — код вводить не нужно.</p>
        )}

        {offerReady && (
          <GuardBox svg={guardSvg} answer={guardAnswer} onAnswer={setGuardAnswer} onRefresh={() => void refreshGuard()} />
        )}
        <input
          className="hidden"
          tabIndex={-1}
          autoComplete="off"
          value={honeypot}
          onChange={(e) => setHoneypot(e.target.value)}
          aria-hidden="true"
        />

        {error && <p className="mt-4 text-sm text-warn">{error}</p>}
        {notice && <p className="mt-4 text-sm text-soft">{notice}</p>}

        <section className="mt-8">
          <p className="flex items-center gap-2 text-sm text-mist">
            <Icon name="ticket" className="h-4 w-4 text-soft" />
            Мои бонусы
          </p>
          {claims.length === 0 ? (
            <p className="mt-3 text-sm text-mist">Пока пусто — открой акцию из канала.</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {claims.map((item) => {
                const open = openTicket === item.ticket;
                return (
                  <li key={item.ticket}>
                    <button
                      type="button"
                      onClick={() => setOpenTicket(open ? "" : item.ticket)}
                      className="flex w-full items-center justify-between rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-left"
                    >
                      <div>
                        <p className="font-bold">Бонус на {item.reward_points} баллов</p>
                        <p className="text-xs text-mist">{STATUS_LABEL[item.status] || item.status}</p>
                      </div>
                      <span className="text-xs text-soft">{open ? "Скрыть" : "Открыть"}</span>
                    </button>
                    {open && (
                      <div className="mt-2 rounded-xl border border-white/10 px-4 py-3">
                        <p className="text-xs uppercase tracking-wider text-mist">Покажи на стойке</p>
                        <p className="mt-1 text-2xl tracking-widest text-soft">{item.ticket}</p>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {isAdmin && (
          <button
            type="button"
            onClick={() => void openAdmin()}
            className="mt-6 w-full rounded-xl border border-white/10 py-3 font-bold"
          >
            Админка
          </button>
        )}

        <button
          type="button"
          disabled={busy}
          onClick={() => void onRecover()}
          className="mt-8 flex items-center justify-center gap-2 text-sm text-mist"
        >
          <Icon name="help" className="h-4 w-4" />
          Нет доступа к номеру телефона?
        </button>
      </main>
    </Shell>
  );
}

function GuardBox({
  svg,
  answer,
  onAnswer,
  onRefresh,
}: {
  svg: string;
  answer: string;
  onAnswer: (value: string) => void;
  onRefresh: () => void;
}) {
  return (
    <div className="mt-6 rounded-2xl border border-white/10 bg-white/5 px-4 py-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs uppercase tracking-wider text-mist">Проверка, что ты не бот</p>
        <button type="button" onClick={onRefresh} className="text-xs text-soft">
          Обновить
        </button>
      </div>
      {svg ? (
        <div className="mt-3 overflow-hidden rounded-xl" dangerouslySetInnerHTML={{ __html: svg }} />
      ) : (
        <p className="mt-3 text-sm text-mist">Открой Mini App из Telegram, чтобы пройти проверку.</p>
      )}
      <input
        className="mt-3 w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-xl tracking-[0.4em] outline-none ring-soft focus:ring-2"
        value={answer}
        onChange={(e) => onAnswer(e.target.value.replace(/\D/g, "").slice(0, 4))}
        inputMode="numeric"
        placeholder="4 цифры"
      />
    </div>
  );
}

function BanReasonModal({
  phone,
  reason,
  busy,
  error,
  onReason,
  onCancel,
  onConfirm,
}: {
  phone: string;
  reason: string;
  busy: boolean;
  error: string;
  onReason: (value: string) => void;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 px-5 pb-8 pt-16 sm:items-center">
      <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#0d1220] px-5 py-5">
        <p className="text-xs uppercase tracking-wider text-mist">Бан номера</p>
        <h2 className="mt-2 text-2xl font-extrabold">{phone}</h2>
        <p className="mt-2 text-sm text-mist">Напиши причину. Без неё бан не сохранится.</p>
        <textarea
          className="mt-4 min-h-28 w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-base outline-none ring-soft focus:ring-2"
          value={reason}
          onChange={(e) => onReason(e.target.value)}
          placeholder="Например: повторная регистрация с другого Telegram"
          maxLength={256}
        />
        {error && <p className="mt-3 text-sm text-warn">{error}</p>}
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="rounded-xl border border-white/10 py-3 font-bold disabled:opacity-60"
          >
            Отмена
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className="rounded-xl bg-accent py-3 font-bold disabled:opacity-60"
          >
            Забанить
          </button>
        </div>
      </div>
    </div>
  );
}

function formatPhoneInput(raw: string): string {
  let digits = raw.replace(/\D/g, "");
  if (digits.startsWith("8")) digits = "7" + digits.slice(1);
  if (digits && !digits.startsWith("7")) digits = "7" + digits;
  digits = digits.slice(0, 11);
  const rest = digits.startsWith("7") ? digits.slice(1) : digits;
  let out = "+7";
  if (rest.length > 0) out += " " + rest.slice(0, 3);
  if (rest.length > 3) out += " " + rest.slice(3, 6);
  if (rest.length > 6) out += "-" + rest.slice(6, 8);
  if (rest.length > 8) out += "-" + rest.slice(8, 10);
  return out;
}

function Shell({ children, padBottom }: { children: ReactNode; padBottom?: boolean }) {
  return (
    <div className={`mx-auto flex min-h-[100dvh] max-w-md flex-col px-5 pt-8 ${padBottom ? "pb-28" : "pb-10"}`}>
      {children}
    </div>
  );
}

function Brand() {
  return (
    <header>
      <img src="./logo-truegamers.svg" alt="TrueGamers" className="h-[30px] w-auto" />
    </header>
  );
}

function LangameNote() {
  return (
    <div className="mt-6 rounded-2xl border border-accent/30 bg-accent/10 px-4 py-4 text-sm text-soft">
      Номер для бонусной программы должен совпадать с номером аккаунта LANGAME. Администратор
      начислит баллы именно на номер, указанный при регистрации.
    </div>
  );
}

function Icon({ name, className }: { name: "phone" | "logout" | "gift" | "ticket" | "help"; className?: string }) {
  const common = {
    className,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };
  if (name === "phone") {
    return (
      <svg {...common}>
        <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.79 19.79 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.9.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z" />
      </svg>
    );
  }
  if (name === "logout") {
    return (
      <svg {...common}>
        <path d="M10 7V5a2 2 0 0 1 2-2h7v18h-7a2 2 0 0 1-2-2v-2" />
        <path d="M15 12H3m0 0 3-3m-3 3 3 3" />
      </svg>
    );
  }
  if (name === "gift") {
    return (
      <svg {...common}>
        <rect x="3.5" y="10" width="17" height="10.5" rx="1.6" />
        <path d="M12 10v10.5M3.5 13.5h17M12 10c0-2.4-1.4-4.5-3.4-4.5S6 7.2 7.4 8.6 12 10 12 10Zm0 0c0-2.4 1.4-4.5 3.4-4.5S18 7.2 16.6 8.6 12 10 12 10Z" />
      </svg>
    );
  }
  if (name === "ticket") {
    return (
      <svg {...common}>
        <path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h11A2.5 2.5 0 0 1 20 8.5v1a2 2 0 0 0 0 5v1A2.5 2.5 0 0 1 17.5 18h-11A2.5 2.5 0 0 1 4 15.5v-1a2 2 0 0 0 0-5v-1Z" />
        <path d="M12 8v8" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M9.6 9.4a2.5 2.5 0 1 1 3.3 3.3c-.7.4-1.1.9-1.1 1.8" />
      <path d="M12 17.2h.01" />
    </svg>
  );
}
