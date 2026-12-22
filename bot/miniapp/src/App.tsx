import { useEffect, useMemo, useState } from "react";
import { activatePromo } from "./lib/api";
import { buildDeviceHash } from "./lib/device";
import { getStartParam, getWebApp, requestVerifiedContact } from "./lib/telegram";

type Screen = "claim" | "done";

export default function App() {
  const wa = getWebApp();
  const startCode = useMemo(() => getStartParam(), []);
  const [code, setCode] = useState(startCode);
  const [screen, setScreen] = useState<Screen>("claim");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [ticket, setTicket] = useState("");
  const [points, setPoints] = useState<number | null>(null);
  const [deviceHash, setDeviceHash] = useState<string>("");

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
    if (!wa?.MainButton || screen !== "claim") {
      wa?.MainButton?.hide();
      return;
    }
    const mb = wa.MainButton;
    mb.setText("Забрать бонус");
    mb.show();
    mb.enable();
    const onClick = () => void onActivate();
    mb.onClick(onClick);
    return () => {
      mb.offClick(onClick);
      mb.hide();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wa, screen, code, deviceHash, busy]);

  async function onActivate() {
    if (busy) return;
    setError("");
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

    setBusy(true);
    wa.MainButton?.showProgress(false);
    try {
      const contact = await requestVerifiedContact();
      const res = await activatePromo({
        initData: wa.initData,
        code: normalized,
        phone_number: contact.phone_number,
        contact_user_id: contact.user_id,
        contact_hash: contact.hash,
        device_hash: deviceHash || undefined,
      });
      if (!res.ok) {
        setError(res.message || "Не удалось активировать");
        wa.HapticFeedback?.notificationOccurred("error");
        return;
      }
      setTicket(res.ticket || "");
      setPoints(res.reward_points ?? null);
      setScreen("done");
      wa.HapticFeedback?.notificationOccurred("success");
      wa.MainButton?.hide();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка");
      wa.HapticFeedback?.notificationOccurred("error");
    } finally {
      setBusy(false);
      wa.MainButton?.hideProgress();
    }
  }

  if (screen === "done") {
    return (
      <div className="mx-auto flex min-h-[100dvh] max-w-md flex-col px-5 pb-10 pt-8">
        <Brand />
        <div className="mt-10 flex flex-1 flex-col items-center text-center">
          <p className="font-display text-sm tracking-[0.2em] text-soft">ЗАЯВКА ПРИНЯТА</p>
          {points != null && (
            <p className="mt-3 font-display text-5xl font-bold text-white">{points}</p>
          )}
          <p className="mt-1 text-mist">баллов · начислит админ в LANGAME</p>
          <div className="mt-8 w-full rounded-2xl border border-white/10 bg-white/5 px-4 py-5">
            <p className="text-xs uppercase tracking-wider text-mist">Покажи на стойке</p>
            <p className="mt-2 font-display text-3xl tracking-widest text-soft">{ticket}</p>
          </div>
          <p className="mt-6 text-sm text-mist">Тюмень, Заречный проезд, 14</p>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto flex min-h-[100dvh] max-w-md flex-col px-5 pb-28 pt-8">
      <Brand />
      <main className="mt-12 flex flex-1 flex-col">
        <h1 className="font-display text-3xl font-bold leading-tight">Забрать бонус</h1>
        <p className="mt-2 text-mist">Один тап · номер только через Telegram · выдача на стойке</p>

        <label className="mt-10 text-xs uppercase tracking-wider text-mist">Промокод</label>
        <input
          className="mt-2 w-full rounded-xl border border-white/10 bg-white/5 px-4 py-4 font-display text-xl tracking-wider outline-none ring-soft focus:ring-2"
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          readOnly={Boolean(startCode)}
          placeholder="CYBER2026"
          autoCapitalize="characters"
          spellCheck={false}
        />

        {error && <p className="mt-4 text-sm text-warn">{error}</p>}

        <button
          type="button"
          disabled={busy}
          onClick={() => void onActivate()}
          className="mt-8 hidden w-full rounded-xl bg-accent py-4 text-center text-lg font-bold text-white disabled:opacity-60 sm:block"
        >
          {busy ? "Проверяем…" : "Забрать бонус"}
        </button>
      </main>
    </div>
  );
}

function Brand() {
  return (
    <header className="flex items-center justify-between">
      <div className="flex items-center gap-2">
        <span className="grid h-8 w-8 place-items-center rounded-full border border-soft/40 text-xs font-bold text-soft">
          TG
        </span>
        <span className="font-display text-sm tracking-[0.18em]">TRUEGAMERS</span>
      </div>
      <span className="rounded-full border border-accent/40 px-2.5 py-1 text-[10px] tracking-wider text-soft">
        PROMO
      </span>
    </header>
  );
}