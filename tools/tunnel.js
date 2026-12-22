// ============================================================
//  TrueGamers — публичная ссылка через Cloudflare Quick Tunnel.
//  Запуск: node tools/tunnel.js [port]   (по умолчанию 8123)
//
//  Что делает:
//   1) ждёт, пока локальный сервер (tools/serve.js) ответит;
//   2) при первом запуске качает официальный cloudflared.exe в tools/bin;
//   3) поднимает бесплатный туннель https://<...>.trycloudflare.com;
//   4) печатает ссылку (для отправки людям), кладёт её в буфер обмена
//      и в public-url.txt, а в браузере открывает локальный предпросмотр.
// ============================================================
const fs = require("fs");
const path = require("path");
const https = require("https");
const http = require("http");
const { spawn, spawnSync, execFile } = require("child_process");

const ROOT = path.resolve(__dirname, "..");
const PORT = Number(process.argv[2] || 8123);
const LOCAL_URL = "http://localhost:" + PORT + "/site/index.html";
const BIN_DIR = path.join(__dirname, "bin");
const BIN = path.join(BIN_DIR, "cloudflared.exe");
const URL_FILE = path.join(ROOT, "public-url.txt");
const DOWNLOAD =
  "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe";
const MAX_ATTEMPTS = 5;

// Тихий режим: из логов cloudflared показываем только важное (ошибки и статус).
const SHOW = /(\b(ERR|WRN|FTL)\b|error|failed|Your quick Tunnel|trycloudflare\.com|Registered tunnel connection)/i;

function log(msg) { process.stdout.write("[TrueGamers] " + msg + "\n"); }
function delay(ms) { return new Promise((r) => setTimeout(r, ms)); }
function isFile(p) { try { return fs.statSync(p).isFile(); } catch { return false; } }

// cloudflared: сначала рядом с проектом, потом в PATH.
function findCloudflared() {
  if (isFile(BIN)) return BIN;
  try {
    const r = spawnSync("where", ["cloudflared"], { encoding: "utf8", windowsHide: true });
    const first = (r.stdout || "").split(/\r?\n/).map((s) => s.trim()).filter(Boolean)[0] || "";
    if (first && isFile(first)) return first;
  } catch {}
  return null;
}

function download(url, dest, redirects) {
  redirects = redirects || 0;
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { "User-Agent": "TrueGamers-setup" } }, (res) => {
      const code = res.statusCode;
      if (code >= 300 && code < 400 && res.headers.location) {
        res.resume();
        if (redirects > 5) { reject(new Error("Too many redirects")); return; }
        resolve(download(res.headers.location, dest, redirects + 1));
        return;
      }
      if (code !== 200) { res.resume(); reject(new Error("HTTP " + code)); return; }

      fs.mkdirSync(path.dirname(dest), { recursive: true });
      const tmp = dest + ".part";
      const total = Number(res.headers["content-length"] || 0);
      let got = 0, last = 0;
      const file = fs.createWriteStream(tmp);

      res.on("data", (c) => {
        got += c.length;
        const now = Date.now();
        if (now - last > 400) {
          last = now;
          const pct = total ? " (" + Math.round((got / total) * 100) + "%)" : "";
          process.stdout.write("\r[TrueGamers] Downloading cloudflared " +
            (got / 1048576).toFixed(1) + " MB" + pct + "   ");
        }
      });
      res.pipe(file);
      file.on("finish", () => file.close(() => {
        try { fs.renameSync(tmp, dest); } catch (e) { reject(e); return; }
        process.stdout.write("\n");
        resolve(dest);
      }));
      file.on("error", reject);
    }).on("error", reject);
  });
}

function waitForServer(timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  return new Promise((resolve, reject) => {
    const ping = () => {
      const req = http.get(LOCAL_URL, (res) => { res.resume(); resolve(true); });
      req.on("error", () => {
        if (Date.now() > deadline) { reject(new Error("Local server did not start on port " + PORT)); return; }
        setTimeout(ping, 400);
      });
      req.setTimeout(2000, () => req.destroy());
    };
    ping();
  });
}

// Запускает cloudflared и ждёт появления публичного адреса.
function startTunnel(bin) {
  return new Promise((resolve) => {
    const child = spawn(bin, ["tunnel", "--url", "http://127.0.0.1:" + PORT, "--no-autoupdate"], { windowsHide: true });
    let buf = "", settled = false;

    const handleLine = (line) => {
      if (!line) return;
      if (SHOW.test(line)) process.stdout.write("[cloudflared] " + line + "\n");
      const m = line.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/i);
      if (m && !settled) { settled = true; resolve({ child, url: m[0] }); }
    };
    const onData = (b) => {
      buf += b.toString();
      let i;
      while ((i = buf.indexOf("\n")) >= 0) { handleLine(buf.slice(0, i)); buf = buf.slice(i + 1); }
    };
    child.stdout.on("data", onData);
    child.stderr.on("data", onData);
    child.on("error", (e) => { if (!settled) { settled = true; resolve({ child, error: e }); } });
    child.on("exit", (code) => {
      if (!settled) { settled = true; resolve({ child, error: new Error("cloudflared exited (" + code + ") before a URL appeared") }); }
    });
  });
}

function copyToClipboard(text) {
  try {
    const p = spawn("clip", { stdio: ["pipe", "ignore", "ignore"], windowsHide: true });
    p.stdin.end(text, "utf8");
    p.on("error", () => {});
  } catch {}
}

function openBrowser(url) {
  try {
    spawn("cmd", ["/c", "start", "", url], { detached: true, stdio: "ignore", windowsHide: true }).unref();
  } catch {}
}

function banner(url) {
  const line = "=".repeat(url.length + 4);
  process.stdout.write("\n" + line + "\n");
  process.stdout.write("  " + url + "\n");
  process.stdout.write(line + "\n");
  process.stdout.write("[TrueGamers] PUBLIC LINK is live - send it to anyone, they do NOT need your network.\n");
  process.stdout.write("[TrueGamers] Link copied to clipboard and saved to public-url.txt\n");
  process.stdout.write("[TrueGamers] Opened the public link in your browser.\n");
  process.stdout.write("[TrueGamers] Keep this window open; close it to stop the tunnel.\n");
  process.stdout.write("[TrueGamers] Note: the address changes every time you start the site.\n\n");
}

// Проверяет, что ссылка РЕАЛЬНО отдаёт сайт (а не просто «зарегистрирована»).
// Проверяем через curl, а НЕ через node https: крупные CDN (в т.ч. Cloudflare)
// отдают node-клиенту timeout (отсекают его TLS-отпечаток), из-за чего проверка
// ложно браковала полностью рабочие ссылки. curl же честно видит 200 (живой
// туннель) или 530 (мёртвый), отвечая за доли секунды. Берём лёгкий файл —
// его ответ маленький, поэтому проверка не путает реальный сбой с размером.
// Имя свежего туннеля роутер/провайдер резолвит не сразу (или вовсе нет),
// поэтому адрес узнаём через Cloudflare DoH, а system DNS не трогаем.
function resolveViaDoh(host) {
  return new Promise((resolve) => {
    const req = https.get(
      {
        host: "cloudflare-dns.com",
        path: "/dns-query?name=" + encodeURIComponent(host) + "&type=A",
        headers: { accept: "application/dns-json" },
        timeout: 5000,
      },
      (res) => {
        let d = "";
        res.on("data", (c) => (d += c));
        res.on("end", () => {
          try {
            const j = JSON.parse(d);
            const a = (j.Answer || []).filter((x) => x.type === 1).map((x) => x.data);
            resolve(a.length ? a : null);
          } catch { resolve(null); }
        });
      }
    );
    req.on("error", () => resolve(null));
    req.on("timeout", () => { req.destroy(); resolve(null); });
  });
}

// curl с принудительным IP (--resolve), чтобы не зависеть от DNS роутера.
function curlStatus(url, host, ip, timeoutSec) {
  return new Promise((resolve) => {
    const nullSink = process.platform === "win32" ? "NUL" : "/dev/null";
    const args = ["-sS", "-o", nullSink, "-w", "%{http_code}"];
    if (host && ip) args.push("--resolve", host + ":443:" + ip);
    args.push("--max-time", String(timeoutSec || 12), url);
    execFile("curl", args, { windowsHide: true, timeout: (timeoutSec || 12) * 1000 + 3000 }, (_err, stdout) => {
      const code = parseInt(String(stdout || "").trim(), 10);
      resolve(Number.isFinite(code) ? code : 0);
    });
  });
}

async function verifyTunnel(url, tries) {
  const host = url.replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  const target = "https://" + host + "/site/config.js";
  for (let i = 0; i < (tries || 10); i++) {
    const addrs = await resolveViaDoh(host);
    if (addrs) {
      for (const ip of addrs) {
        if ((await curlStatus(target, host, ip, 12)) === 200) return true;
      }
    }
    await delay(4000);
  }
  return false;
}

async function main() {
  log("Waiting for the local server on port " + PORT + " ...");
  try {
    await waitForServer(15000);
  } catch (e) {
    log(e.message);
    log("Start the server first (tools/serve.js) or check the port.");
    process.exit(1);
    return;
  }
  log("Local site is up: " + LOCAL_URL);

  let bin = findCloudflared();
  if (bin) {
    log("Using cloudflared: " + bin);
  } else {
    log("cloudflared not found - downloading it once into tools/bin (about 55 MB) ...");
    try {
      bin = await download(DOWNLOAD, BIN);
    } catch (e) {
      log("Download failed: " + e.message);
      log("Install it manually: https://github.com/cloudflare/cloudflared/releases/latest");
      process.exit(1);
      return;
    }
    log("cloudflared ready.");
  }

  let tunnel = null;
  let lastLive = null;               // последний живой туннель: пригодится, если проверка не прошла
  for (let attempt = 1; attempt <= MAX_ATTEMPTS && !tunnel; attempt++) {
    log("Starting Cloudflare tunnel ... (attempt " + attempt + "/" + MAX_ATTEMPTS + ")");
    const res = await startTunnel(bin);
    if (!res.url) {
      log("Failed: " + (res.error && res.error.message));
      try { res.child.kill(); } catch {}
      if (attempt < MAX_ATTEMPTS) { log("Retrying in a moment ..."); await delay(2000); }
      continue;
    }
    log("Checking that the public link really opens the site ...");
    if (await verifyTunnel(res.url, 10)) { tunnel = res; break; }
    if (attempt < MAX_ATTEMPTS) {
      log("The link was created but did not serve the site. Recreating it ...");
      try { res.child.kill(); } catch {}
      await delay(2000);
    } else {
      log("Could not confirm the link, keeping this tunnel anyway (it may be unstable).");
      lastLive = res;
    }
  }
  if (!tunnel && lastLive) tunnel = lastLive;

  if (!tunnel) {
    log("Could not create a public link. Check your internet connection and try again.");
    process.exit(1);
    return;
  }

  const url = tunnel.url;
  try { fs.writeFileSync(URL_FILE, url + "\n", "utf8"); } catch {}
  copyToClipboard(url);
  banner(url);
  openBrowser(url);

  const stop = () => { try { tunnel.child.kill(); } catch {} };
  patchStdin();
  process.on("SIGINT", () => { stop(); process.exit(0); });
  process.on("SIGTERM", stop);
  process.on("exit", stop);

  tunnel.child.on("exit", (code) => {
    log("Tunnel closed (exit code " + code + ").");
    process.exit(0);
  });
}

function patchStdin() {
  // На Windows Ctrl+C в консоли не всегда доходит как SIGINT: держим процесс живым,
  // пока живёт cloudflared, и не даём node завершиться раньше времени.
  try { process.stdin.resume(); } catch {}
}

main();
