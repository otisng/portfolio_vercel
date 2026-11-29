'use strict';
// /api/auth
//   GET    -> kiểm tra phiên hiện tại
//   POST   -> đăng nhập { username, password }
//   DELETE -> đăng xuất
const auth = require('../lib/auth');
const { send, readJson } = require('../lib/http');

const NO_STORE = { 'Cache-Control': 'no-store' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

module.exports = async function handler(req, res) {
  try {
    if (!auth.sameOriginJson(req)) return send(res, 403, { error: 'Yêu cầu không hợp lệ' }, NO_STORE);

    if (req.method === 'GET') {
      const s = auth.getSession(req);
      return s ? send(res, 200, { user: s.u }, NO_STORE) : send(res, 401, { error: 'Chưa đăng nhập' }, NO_STORE);
    }

    if (req.method === 'DELETE') {
      return send(res, 200, { ok: true }, { ...NO_STORE, 'Set-Cookie': auth.sessionCookie(req, '', 0) });
    }

    if (req.method === 'POST') {
      if (auth.isLocked(req)) {
        return send(res, 429, { error: 'Đăng nhập sai quá nhiều lần. Thử lại sau 15 phút.' }, NO_STORE);
      }
      const { username = '', password = '' } = await readJson(req);
      if (auth.checkCredentials(String(username), String(password))) {
        auth.clearFailures(req);
        return send(res, 200, { user: String(username) }, {
          ...NO_STORE,
          'Set-Cookie': auth.sessionCookie(req, auth.createToken(String(username))),
        });
      }
      auth.recordFailure(req);
      await sleep(500);
      return send(res, 401, { error: 'Sai tên đăng nhập hoặc mật khẩu' }, NO_STORE);
    }

    return send(res, 405, { error: 'Method not allowed' }, { Allow: 'GET, POST, DELETE' });
  } catch (err) {
    console.error('[auth]', err);
    const msg = /SESSION_SECRET/.test(err.message) ? 'Máy chủ chưa cấu hình SESSION_SECRET' : 'Lỗi máy chủ';
    return send(res, err.status || 500, { error: msg }, NO_STORE);
  }
};
