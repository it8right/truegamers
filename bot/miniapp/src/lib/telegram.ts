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
