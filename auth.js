const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const crypto = require("crypto");

const SESSION_SECRET = process.env.SESSION_SECRET;
if (!SESSION_SECRET || SESSION_SECRET === "dev-secret" || SESSION_SECRET.length < 32) {
  console.error("❌ ERRO: SESSION_SECRET deve ter 32+ caracteres e não pode ser 'dev-secret'");
  process.exit(1);
}

const JWT_EXPIRES = process.env.JWT_EXPIRES || "12h";
const ADMIN_PATH = process.env.ADMIN_PATH || "jk";
const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
const ADMIN_PASSWORD_HASH = process.env.ADMIN_PASSWORD_HASH;

// Rate limit por IP
const ipFailures = new Map();
const IP_MAX = parseInt(process.env.LOGIN_MAX_ATTEMPTS || "5", 10);
const IP_BLOCK_MS = (parseInt(process.env.LOGIN_BLOCK_MINUTES || "15", 10)) * 60 * 1000;

// Rate limit global
let globalFailures = 0;
let globalWindowStart = Date.now();
const GLOBAL_MAX = 20; // 20 falhas/min
const GLOBAL_BLOCK_MS = 15 * 60 * 1000; // 15 min

let globalBlockedUntil = 0;

function checkIp(ip) {
  const now = Date.now();
  const rec = ipFailures.get(ip);
  if (!rec || now - rec.windowStart > IP_BLOCK_MS) {
    ipFailures.set(ip, { count: 0, windowStart: now, blockedUntil: 0 });
    return { allowed: true };
  }
  if (now < rec.blockedUntil) return { allowed: false, retryAfter: Math.ceil((rec.blockedUntil - now) / 1000) };
  return { allowed: true, count: rec.count };
}

function recordIpFailure(ip) {
  const now = Date.now();
  const rec = ipFailures.get(ip) || { count: 0, windowStart: now, blockedUntil: 0 };
  rec.count++;
  if (rec.count >= IP_MAX) {
    rec.blockedUntil = now + IP_BLOCK_MS;
  }
  ipFailures.set(ip, rec);
}

function recordIpSuccess(ip) {
  ipFailures.delete(ip);
}

function checkGlobal() {
  const now = Date.now();
  if (now > globalBlockedUntil) {
    globalFailures = 0;
    globalWindowStart = now;
    globalBlockedUntil = 0;
    return { allowed: true };
  }
  return { allowed: false, retryAfter: Math.ceil((globalBlockedUntil - now) / 1000) };
}

function recordGlobalFailure() {
  const now = Date.now();
  if (now - globalWindowStart > 60 * 1000) {
    globalFailures = 1;
    globalWindowStart = now;
  } else {
    globalFailures++;
  }
  if (globalFailures >= GLOBAL_MAX) {
    globalBlockedUntil = now + GLOBAL_BLOCK_MS;
  }
}

function recordGlobalSuccess() {
  globalFailures = 0;
}

const revokedTokens = new Set();

function createToken(user) {
  return jwt.sign({ user }, SESSION_SECRET, { expiresIn: JWT_EXPIRES });
}

function revokeToken(token) {
  revokedTokens.add(token);
}

function verifyToken(token) {
  if (revokedTokens.has(token)) return null;
  try {
    const payload = jwt.verify(token, SESSION_SECRET);
    if (typeof payload !== 'object' || !payload.user) return null;
    return { user: payload.user };
  } catch {
    return null;
  }
}

function getCookie(req, name) {
  const h = req.headers.cookie || "";
  for (const part of h.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) {
      try {
        return decodeURIComponent(v.join("="));
      } catch {
        return v.join("="); // fallback se decode falhar
      }
    }
  }
  return null;
}

function setCookie(res, name, value, options = {}) {
  const isSecure = process.env.VERCEL || (options.req && options.req.headers["x-forwarded-proto"] === "https");
  const cookie = [
    `${name}=${value}`,
    `Path=${options.path || "/"}`,
    `Max-Age=${options.maxAge || 12 * 60 * 60}`,
    "HttpOnly",
    "SameSite=Strict",
    isSecure ? "Secure" : "",
  ].filter(Boolean).join("; ");
  res.setHeader("Set-Cookie", cookie);
}

function clearCookie(res, name) {
  const cookie = `${name}=; Path=/; Max-Age=0; HttpOnly; SameSite=Strict`;
  res.setHeader("Set-Cookie", cookie);
}

function requireAuth(req, res) {
  const token = getCookie(req, "admin_token");
  if (!token) return null;
  const payload = verifyToken(token);
  return payload;
}

// Código TOTP (RFC 6238): 6 dígitos, 30 s, aceita a janela anterior e a seguinte
function base32Decode(s) {
  const alpha = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = 0, value = 0;
  const out = [];
  for (const c of String(s).toUpperCase().replace(/[\s=]/g, "")) {
    const i = alpha.indexOf(c);
    if (i < 0) continue;
    value = ((value << 5) | i) & 0xffff;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

function totpAt(secret, counter) {
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter));
  const h = crypto.createHmac("sha1", base32Decode(secret)).update(buf).digest();
  const o = h[h.length - 1] & 15;
  const code = ((h[o] & 127) << 24 | h[o + 1] << 16 | h[o + 2] << 8 | h[o + 3]) % 1000000;
  return String(code).padStart(6, "0");
}

function checkTotp(code) {
  const secret = process.env.ADMIN_TOTP_SECRET;
  const c = String(code || "").replace(/\s/g, "");
  if (!secret || !/^\d{6}$/.test(c)) return false;
  const counter = Math.floor(Date.now() / 30000);
  for (let d = -1; d <= 1; d++) {
    const esperado = totpAt(secret, counter + d);
    if (crypto.timingSafeEqual(Buffer.from(esperado), Buffer.from(c))) return true;
  }
  return false;
}

// Usuário (ou e-mail) + senha (hash bcrypt)
async function checkAdminLogin(identificador, password) {
  if (!ADMIN_PASSWORD_HASH) return false;
  const id = String(identificador || "").trim().toLowerCase();
  const usuario = (process.env.ADMIN_USER || "").trim().toLowerCase();
  const idOk = (!!usuario && id === usuario) || (!!ADMIN_EMAIL && id === ADMIN_EMAIL);
  const passOk = await bcrypt.compare(String(password || ""), ADMIN_PASSWORD_HASH);
  return idOk && passOk;
}

// Só o código TOTP do aplicativo autenticador (forma padrão de entrada)
function checkTotpLogin(code) {
  return checkTotp(code);
}

function checkOrigin(req) {
  const origin = req.headers.origin || req.headers.referer;
  if (!origin) return false;
  try {
    const o = new URL(origin);
    const host = req.headers.host;
    // Allow if origin host matches request host
    if (o.host === host) return true;
    // Also allow known production domain (Vercel may use different internal host)
    const allowedOrigin = process.env.ALLOWED_ORIGIN;
    if (allowedOrigin && o.host === new URL(allowedOrigin).host) return true;
    return false;
  } catch {
    return false;
  }
}

function requireAuthWithOrigin(req, res) {
  const payload = requireAuth(req, res);
  if (!payload) return { ok: false, status: 401, error: "Não autenticado" };
  if (!checkOrigin(req)) return { ok: false, status: 403, error: "Origem inválida" };
  return { ok: true, payload };
}

module.exports = {
  ADMIN_PATH,
  ADMIN_EMAIL,
  checkAdminLogin,
  checkTotpLogin,
  createToken,
  verifyToken,
  revokeToken,
  getCookie,
  setCookie,
  clearCookie,
  requireAuth,
  requireAuthWithOrigin,
  checkIp,
  recordIpFailure,
  recordIpSuccess,
  checkGlobal,
  recordGlobalFailure,
  recordGlobalSuccess,
};
