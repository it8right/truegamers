/** Лёгкий device hash без внешних SDK. */
export async function buildDeviceHash(): Promise<string> {
  const parts = [
    navigator.userAgent,
    `${screen.width}x${screen.height}x${screen.colorDepth}`,
    Intl.DateTimeFormat().resolvedOptions().timeZone,
    String(navigator.language),
    String(navigator.hardwareConcurrency || 0),
  ];

  try {
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 24;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.textBaseline = "top";
      ctx.font = "14px Arial";
      ctx.fillStyle = "#2f7bff";
      ctx.fillRect(0, 0, 64, 24);
      ctx.fillStyle = "#7fd4ff";
      ctx.fillText("TG", 4, 4);
      parts.push(canvas.toDataURL());
    }
  } catch {
    /* ignore */
  }

  const raw = parts.join("|");
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
    .slice(0, 32);
}