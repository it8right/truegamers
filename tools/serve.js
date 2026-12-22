// Мини-сервер для локальной разработки TrueGamers.
// Запуск: node tools/serve.js [port]   (по умолчанию 8123)
const http = require("http");
const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const port = Number(process.argv[2] || 8123);

const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".mp4": "video/mp4",
};

http.createServer((req, res) => {
  let urlPath = decodeURIComponent(req.url.split("?")[0]);

  // Корень и «/site» ведём на реальный файл /site/index.html. Это нужно, потому
  // что <base href="./"> в index.html разрешает относительные пути от адреса
  // документа: у «/site» (без слэша) базой оказался бы корень домена.
  if (urlPath === "/" || urlPath === "/site" || urlPath === "/site/") {
    res.writeHead(302, { Location: "/site/index.html" });
    res.end();
    return;
  }

  const filePath = path.join(root, path.normalize(urlPath).replace(/^(\.\.[/\\])+/, ""));
  if (!filePath.startsWith(root)) {
    res.writeHead(403).end("Forbidden");
    return;
  }

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("404 Not Found: " + urlPath);
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      "Content-Type": types[ext] || "application/octet-stream",
      "Content-Length": data.length,
      "Cache-Control": "no-cache",
      // Явно закрываем соединение: некоторые туннели (например, tunnelmole)
      // буферизуют keep-alive-ответы и не отдают их, пока origin не закроется.
      "Connection": "close",
    });
    res.end(data);
  });
}).listen(port, () => {
  console.log("TrueGamers dev server: http://localhost:" + port + "/site/index.html");
});
