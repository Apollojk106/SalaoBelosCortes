const http = require("http");
const fs = require("fs");
const path = require("path");
const url = require("url");
const crypto = require("crypto");
const { parse } = require("cookie");
const { IncomingForm } = require("formidable");
const bcrypt = require("bcryptjs");

// Carrega .env ANTES de require auth.js (que valida SESSION_SECRET no top-level)
function loadEnv() {
  const envPath = path.join(__dirname, ".env");
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const idx = trimmed.indexOf("=");
    if (idx === -1) continue;
    const key = trimmed.slice(0, idx).trim();
    const val = trimmed.slice(idx + 1).trim();
    if (!(key in process.env)) process.env[key] = val;
  }
}
loadEnv();

const auth = require("./auth.js");
const database = require("./src/database.js");
const images = require("./src/images.js");

const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.join(__dirname, "site");
const ADMIN_PATH = "";

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webp": "image/webp",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

// Valida a URL do estático e devolve só caminho seguro dentro de site/ (sem '..', '\\' ou ':').
function sanitizeStaticPath(url) {
  if (url === '/') return url;
  if (!/^\/[\w./-]*$/.test(url) || /(^|\/)\.\.(\/|$)/.test(url)) return null;
  return url;
}

function send(res, status, body, headers = {}) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", ...headers });
  res.end(typeof body === "string" ? body : JSON.stringify(body));
}

function sendHtml(res, filePath, status = 200) {
  fs.readFile(filePath, "utf8", (err, content) => {
    if (err) return send(res, 404, { error: "Não encontrado" });
    res.writeHead(status, { "Content-Type": "text/html; charset=utf-8" });
    res.end(content);
  });
}

function serveFile(req, res, filePath) {
  // filePath vem de rotas internas controladas; o prefixo é conferido depois do normalize.
  const resolved = path.normalize(filePath);
  if (resolved !== PUBLIC_DIR && !resolved.startsWith(PUBLIC_DIR + path.sep)) {
    return send(res, 403, { error: "Acesso negado" });
  }
  if (!fs.existsSync(resolved)) return send(res, 404, { error: "Não encontrado" });
  const ext = path.extname(resolved).toLowerCase();
  const type = MIME_TYPES[ext] || "application/octet-stream";
  fs.readFile(resolved, (err, data) => {
    if (err) return send(res, 500, { error: "Erro interno do servidor" });
    res.writeHead(200, { "Content-Type": type });
    res.end(data);
  });
}

function parseJsonBody(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    let size = 0;
    const MAX = 1 * 1024 * 1024; // 1 MB
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX) { reject(new Error("Corpo muito grande")); req.destroy(); return; }
      data += chunk;
    });
    req.on("end", () => {
      try {
        resolve(data ? JSON.parse(data) : {});
      } catch {
        reject(new Error("JSON inválido"));
      }
    });
    req.on("error", reject);
  });
}

async function handleApi(req, res, parsedUrl) {
  let pathname = parsedUrl.pathname;
  const method = req.method;

  // Vercel rewrites adicionam prefixo /api; remover para compatibilidade com rotas internas
  if (pathname.startsWith("/api/")) {
    pathname = pathname.slice(4); // remove "/api"
  } else if (pathname === "/api") {
    pathname = "/";
  }

  // Helpers de cache
  function cacheHeaders(res, etag, isPublic = true) {
    if (etag) res.setHeader("ETag", etag);
    if (isPublic) {
      res.setHeader("Cache-Control", "public, max-age=60, s-maxage=60, stale-while-revalidate=300");
    } else {
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("CDN-Cache-Control", "no-store");
    }
  }

  // 304
  function checkETag(req, etag) {
    const inm = req.headers["if-none-match"];
    return inm && inm === etag;
  }

  // ROTAS PÚBLICAS
  if (pathname === "/health") {
    return send(res, 200, { ok: true, ts: Date.now() });
  }

  if (pathname === "/conteudo" && method === "GET") {
    try {
      const { data, etag } = await database.getConteudo();
      if (checkETag(req, etag)) {
        cacheHeaders(res, etag, false);
        return res.writeHead(304).end();
      }
      cacheHeaders(res, etag, false);
      return send(res, 200, data || {}, { ETag: etag });
    } catch {
      return send(res, 500, { error: "Erro interno do servidor" });
    }
  }

  if (pathname === "/cardapio" && method === "GET") {
    try {
      const { data, etag } = await database.getCardapio();
      if (checkETag(req, etag)) {
        cacheHeaders(res, etag, false);
        return res.writeHead(304).end();
      }
      cacheHeaders(res, etag, false);
      return send(res, 200, data || {}, { ETag: etag });
    } catch {
      return send(res, 500, { error: "Erro interno do servidor" });
    }
  }

  // ROTAS DE AUTENTICAÇÃO
  if (pathname === "/login" && method === "GET") {
    const loginPath = path.join(PUBLIC_DIR, "admin", "login.html");
    return sendHtml(res, loginPath);
  }

  if (pathname === "/login" && method === "POST") {
    const global = auth.checkGlobal();
    if (!global.allowed) {
      return send(res, 429, { error: "Muitas tentativas globais", retryAfter: global.retryAfter });
    }
    const ip = req.headers["x-forwarded-for"]?.split(",")[0]?.trim() || req.socket.remoteAddress;
    const ipCheck = auth.checkIp(ip);
    if (!ipCheck.allowed) {
      return send(res, 429, { error: "Muitas tentativas deste IP", retryAfter: ipCheck.retryAfter });
    }

    try {
      const body = await parseJsonBody(req);
      const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
      const password = typeof body.password === "string" ? body.password : "";
      const code = typeof body.code === "string" ? body.code.slice(0, 10) : "";
      const metodo = body.metodo === "senha" ? "senha" : "totp";

      let valid = false;
      if (metodo === "totp") {
        if (!code) return send(res, 400, { error: "Digite o código de 6 dígitos" });
        valid = auth.checkTotpLogin(code);
      } else {
        if (!email || !password || password.length > 200) {
          return send(res, 400, { error: "Informe usuário e senha" });
        }
        valid = await auth.checkAdminLogin(email, password);
      }

      if (valid) {
        const token = auth.createToken({ email: auth.ADMIN_EMAIL || "admin" });
        auth.setCookie(res, "admin_token", token);
        auth.recordIpSuccess(ip);
        auth.recordGlobalSuccess();
        return send(res, 200, { ok: true, redirect: "/admin" });
      }
      auth.recordIpFailure(ip);
      auth.recordGlobalFailure();
      return send(res, 401, { error: "Usuário, senha ou código inválidos" });
    } catch {
      auth.recordIpFailure(ip);
      auth.recordGlobalFailure();
      return send(res, 500, { error: "Erro interno do servidor" });
    }
  }

  if (pathname === "/logout" && method === "POST") {
    const token = auth.getCookie(req, "admin_token");
    if (token) auth.revokeToken(token);
    auth.clearCookie(res, "admin_token");
    return send(res, 200, { ok: true, redirect: "/login" });
  }

  // ROTAS ADMIN PROTEGIDAS
  if (pathname === "/admin" && method === "GET") {
    const authResult = auth.requireAuth(req, res);
    if (!authResult) {
      res.writeHead(302, { Location: "/login" });
      return res.end();
    }
    const adminPath = path.join(PUBLIC_DIR, "admin", "index.html");
    return sendHtml(res, adminPath);
  }

  // API admin: conteúdo
  if (pathname === "/conteudo" && method === "PUT") {
    const check = auth.requireAuthWithOrigin(req, res);
    if (!check.ok) return send(res, check.status, { error: check.error });

    try {
      const body = await parseJsonBody(req);

      // Validação genérica de conteúdo (sem schema fixo)
      const validation = validateConteudo(body);
      if (!validation.ok) return send(res, 400, { error: validation.error });

      // 1. Buscar conteúdo atual antes de salvar (para comparação de limpeza de imagens órfãs)
      var oldContent = null;
      try {
        var curr = await database.getConteudo();
        oldContent = curr.data || null;
      } catch (e) {
        // fallback: arquivo local de admin
        try {
          var oldFile = path.join(__dirname, "site", "admin", "conteudo.json");
          if (fs.existsSync(oldFile)) {
            oldContent = JSON.parse(fs.readFileSync(oldFile, "utf8"));
          }
        } catch (e2) {}
      }

      const { etag } = await database.setConteudo(body);

      // invalidateCache removido - cache em memória expira naturalmente
      return send(res, 200, { ok: true, etag });
    } catch (e) {
      return send(res, 500, { error: "Erro interno do servidor" });
    }
  }

  // API admin: cardápio
  if (pathname === "/cardapio" && method === "PUT") {
    const check = auth.requireAuthWithOrigin(req, res);
    if (!check.ok) return send(res, check.status, { error: check.error });

    try {
      const body = await parseJsonBody(req);
      const { etag } = await database.setCardapio(body);
      return send(res, 200, { ok: true, etag });
    } catch {
      return send(res, 500, { error: "Erro interno do servidor" });
    }
  }

  // API admin: upload imagem
  if (pathname === "/upload" && method === "POST") {
    const check = auth.requireAuthWithOrigin(req, res);
    if (!check.ok) return send(res, check.status, { error: check.error });

    const form = new IncomingForm({ maxFileSize: 2 * 1024 * 1024 + 64 * 1024, maxFields: 10 });
    form.parse(req, async (err, fields, files) => {
      if (err) return send(res, 413, { error: "Arquivo ou campos muito grandes" });

      const slot = Array.isArray(fields.slot) ? fields.slot[0] : fields.slot;
      const oldUrl = Array.isArray(fields.oldUrl) ? fields.oldUrl[0] : fields.oldUrl;
      const file = Array.isArray(files.file) ? files.file[0] : files.file;

      if (!slot || !file) return send(res, 400, { error: "Slot e arquivo obrigatórios" });

      // Ler buffer
      let buffer;
      try {
        buffer = fs.readFileSync(file.filepath);
      } catch {
        return send(res, 500, { error: "Erro ao ler arquivo" });
      }

      try {
        const result = await images.processAndUpload(buffer, slot, oldUrl);
        return send(res, 200, { ok: true, ...result });
      } catch (e) {
        return send(res, 400, { error: e.message });
      }
    });
    return;
  }

  // API admin: delete imagem
  if (pathname === "/delete-image" && method === "POST") {
    const check = auth.requireAuthWithOrigin(req, res);
    if (!check.ok) return send(res, check.status, { error: check.error });

    try {
      const body = await parseJsonBody(req);
      const { url } = body;
      if (!url) return send(res, 400, { error: "URL obrigatória" });
      await images.deleteImage(url);
      return send(res, 200, { ok: true });
    } catch {
      return send(res, 500, { error: "Erro interno do servidor" });
    }
  }

  return send(res, 404, { error: "Rota não encontrada" });
}

// Validação genérica de conteúdo
function hasDangerousKeys(obj) {
  if (!obj || typeof obj !== "object") return false;
  for (const key of Object.keys(obj)) {
    if (key === "__proto__" || key === "constructor" || key === "prototype") return true;
    if (typeof obj[key] === "object" && hasDangerousKeys(obj[key])) return true;
  }
  return false;
}

function checkDepthAndLimits(obj, depth = 0) {
  if (depth > 6) return { ok: false, error: "Profundidade máxima excedida (6)" };
  if (obj === null || typeof obj !== "object") return { ok: true };
  if (Array.isArray(obj)) {
    if (obj.length > 50) return { ok: false, error: "Array muito longo (máx 50)" };
    for (const item of obj) {
      const r = checkDepthAndLimits(item, depth + 1);
      if (!r.ok) return r;
    }
  } else {
    const keys = Object.keys(obj);
    if (keys.length > 100) return { ok: false, error: "Muitas chaves no objeto (máx 100)" };
    for (const [k, v] of Object.entries(obj)) {
      if (typeof v === "string" && v.length > 5000) return { ok: false, error: "String muito longa (máx 5000)" };
      const r = checkDepthAndLimits(v, depth + 1);
      if (!r.ok) return r;
    }
  }
  return { ok: true };
}

function validateConteudo(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return { ok: false, error: "Conteúdo deve ser um objeto" };
  }
  if (hasDangerousKeys(data)) {
    return { ok: false, error: "Chaves perigosas detectadas" };
  }
  const depthCheck = checkDepthAndLimits(data);
  if (!depthCheck.ok) return depthCheck;

  // Validar URLs nas imagens se houver
  if (data.imagens && typeof data.imagens === "object") {
    for (const [slot, url] of Object.entries(data.imagens)) {
      if (url && typeof url === "string" && !url.startsWith("http")) {
        return { ok: false, error: `URL inválida no slot ${slot}` };
      }
    }
  }
  return { ok: true };
}

async function handleRequest(req, res) {
  const parsedUrl = url.parse(req.url, true);
  // Vercel rewrites enviam o caminho original em ?route=
  if (parsedUrl.query.route) {
    parsedUrl.pathname = Array.isArray(parsedUrl.query.route)
      ? parsedUrl.query.route[0]
      : parsedUrl.query.route;
  }
  const pathname = parsedUrl.pathname;
  const method = req.method;

  // Rotas API (inclui /login, /logout, /admin)
  if (pathname.startsWith("/api") || pathname === "/login" || pathname === "/logout" || pathname === "/admin") {
    return handleApi(req, res, parsedUrl);
  }

  // Redirecionamentos de rotas antigas
  if (pathname.startsWith("/admin/")) {
    if (pathname.endsWith(".js") || pathname.endsWith(".css")) {
      // Permite assets de admin
    } else {
      res.writeHead(302, { Location: "/" });
      return res.end();
    }
  }

  // Arquivos estáticos
  const sanitized = sanitizeStaticPath(pathname);
  if (sanitized) {
    let filePath = path.join(PUBLIC_DIR, sanitized === "/" ? "index.html" : sanitized);
    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      return serveFile(req, res, filePath);
    }
  }

  // SPA fallback para admin (protegido pelo server.js)
  if (pathname.startsWith("/admin/admin")) {
    const authResult = auth.requireAuth(req, res);
    if (!authResult) {
      res.writeHead(302, { Location: "/login" });
      return res.end();
    }
    filePath = path.join(PUBLIC_DIR, "admin", "index.html");
    if (fs.existsSync(filePath)) return serveFile(req, res, filePath);
  }

  // 404
  send(res, 404, { error: "Não encontrado" });
}

const server = http.createServer(async (req, res) => {
  try {
    await handleRequest(req, res);
  } catch (e) {
    console.error("❌ Erro não tratado:", e);
    send(res, 500, { error: "Erro interno do servidor" });
  }
});

if (require.main === module) {
  const server = http.createServer(async (req, res) => {
    try {
      await handleRequest(req, res);
    } catch (e) {
      console.error("❌ Erro não tratado:", e);
      send(res, 500, { error: "Erro interno do servidor" });
    }
  });

  server.listen(PORT, () => {
    console.log(`🚀 Servidor rodando em http://localhost:${PORT}`);
  });
}

module.exports = (req, res) => {
  return handleRequest(req, res).catch((e) => {
    console.error("❌ Erro não tratado:", e);
    if (!res.headersSent) {
      send(res, 500, { error: "Erro interno do servidor" });
    }
  });
};