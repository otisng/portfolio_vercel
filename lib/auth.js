'use strict';
// Xác thực quản trị: 1 tài khoản cấu hình bằng biến môi trường,
// phiên lưu trong cookie HttpOnly ký HMAC (không cần bảng session).
const crypto = require('crypto');

const COOKIE = 'portfolio_session';
const SESSION_SECONDS = 60 * 60 * 8; // 8 giờ

function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) {
    throw new Error('SESSION_SECRET phải có ít nhất 32 ký tự');
  }
  return s;
}

const b64 = (buf) => Buffer.from(buf).toString('base64url');
const hmac = (data) => crypto.createHmac('sha256', secret()).update(data).digest('base64url');

function safeEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

/** Kiểm tra mật khẩu: hỗ trợ ADMIN_PASSWORD_HASH (scrypt$salt$hash) hoặc ADMIN_PASSWORD. */
function checkPassword(input) {
  const hash = process.env.ADMIN_PASSWORD_HASH;
  if (hash) {
    const [scheme, salt, expected] = hash.split('$');
    if (scheme !== 'scrypt' || !salt || !expected) return false;
    const actual = crypto.scryptSync(String(input), salt, 64).toString('hex');
    return safeEqual(actual, expected);
  }
  const plain = process.env.ADMIN_PASSWORD;
  if (!plain) return false;
  return safeEqual(input, plain);
}

function checkCredentials(username, password) {
  const user = process.env.ADMIN_USER || 'admin';
  const okUser = safeEqual(username, user);
  const okPass = checkPassword(password); // luôn chạy để thời gian không lộ thông tin
  return okUser && okPass;
}

function createToken(username) {
  const payload = b64(JSON.stringify({ u: username, exp: Math.floor(Date.now() / 1000) + SESSION_SECONDS }));
  return `${payload}.${hmac(payload)}`;
}

function verifyToken(token) {
  if (!token || typeof token !== 'string') return null;
  const [payload, sig] = token.split('.');
  if (!payload || !sig || !safeEqual(sig, hmac(payload))) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!data.exp || data.exp < Math.floor(Date.now() / 1000)) return null;
    return data;
  } catch {
    return null;
  }
}

function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function isSecure(req) {
  return req.headers['x-forwarded-proto'] === 'https' || !!process.env.VERCEL;
}

function sessionCookie(req, token, maxAge = SESSION_SECONDS) {
  const flags = [`${COOKIE}=${token}`, 'Path=/', 'HttpOnly', 'SameSite=Strict', `Max-Age=${maxAge}`];
  if (isSecure(req)) flags.push('Secure');
  return flags.join('; ');
}

function getSession(req) {
  return verifyToken(parseCookies(req.headers.cookie)[COOKIE]);
}

/** Chặn request chéo nguồn: yêu cầu JSON + Origin (nếu có) trùng Host. */
function sameOriginJson(req) {
  if (['GET', 'HEAD'].includes(req.method)) return true;
  const ct = String(req.headers['content-type'] || '');
  if (!ct.includes('application/json') && req.method !== 'DELETE') return false;
  const origin = req.headers.origin;
  if (origin) {
    try {
      if (new URL(origin).host !== req.headers.host) return false;
    } catch {
      return false;
    }
  }
  return true;
}

// Giới hạn đăng nhập sai theo IP (best-effort: bộ nhớ của từng instance serverless).
const attempts = new Map();
const MAX_ATTEMPTS = 5;
const WINDOW_MS = 15 * 60 * 1000;

function clientIp(req) {
  return String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown').split(',')[0].trim();
}
function isLocked(req) {
  const rec = attempts.get(clientIp(req));
  if (!rec) return false;
  if (Date.now() - rec.first > WINDOW_MS) {
    attempts.delete(clientIp(req));
    return false;
  }
  return rec.count >= MAX_ATTEMPTS;
}
function recordFailure(req) {
  const ip = clientIp(req);
  const rec = attempts.get(ip);
  if (!rec || Date.now() - rec.first > WINDOW_MS) attempts.set(ip, { count: 1, first: Date.now() });
  else rec.count++;
}
function clearFailures(req) {
  attempts.delete(clientIp(req));
}

module.exports = {
  COOKIE, checkCredentials, createToken, verifyToken, getSession,
  sessionCookie, sameOriginJson, isLocked, recordFailure, clearFailures,
};
