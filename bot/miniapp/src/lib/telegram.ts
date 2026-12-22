export function getWebApp() {
  return window.Telegram?.WebApp;
}

export function getStartParam(): string {
  const wa = getWebApp();
  const fromUnsafe = wa?.initDataUnsafe?.start_param || "";
  if (fromUnsafe) return fromUnsafe.replace(/^code_/, "").toUpperCase();
  const q = new URLSearchParams(window.location.search);
  return (q.get("tgWebAppStartParam") || q.get("code") || "").replace(/^code_/, "").toUpperCase();
}

export type SharedContact = {
  phone_number: string;
  user_id: number;
  hash: string;
};

export function requestVerifiedContact(): Promise<SharedContact> {
  const wa = getWebApp();
  if (!wa?.requestContact) {
    return Promise.reject(new Error("Открой приложение внутри Telegram"));
  }

  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error("Таймаут запроса контакта")), 60_000);
    wa.requestContact((shared, response) => {
      window.clearTimeout(timer);
      if (!shared || !response) {
        reject(new Error("Нужно поделиться номером через Telegram"));
        return;
      }
      const phone = response.contact?.phone_number || response.responseUnsafe?.contact?.phone_number;
      const userId =
        response.contact?.user_id ||
        response.responseUnsafe?.contact?.user_id ||
        wa.initDataUnsafe?.user?.id;
      const hash = response.responseUnsafe?.hash;
      if (!phone || !userId || !hash) {
        reject(new Error("Контакт без подписи — попробуй ещё раз"));
        return;
      }
      resolve({ phone_number: phone, user_id: Number(userId), hash });
    });
  });
}