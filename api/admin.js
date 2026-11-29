'use strict';
// /api/admin?r=<settings|projects|skills|stack>[&id=<số>]
//   GET            danh sách (hoặc hồ sơ với r=settings), gồm cả mục đang ẩn
//   POST           tạo mới
//   PUT  (&id)     cập nhật (r=settings: không cần id)
//   DELETE (&id)   xoá
// Mọi request đều yêu cầu phiên đăng nhập hợp lệ.
const auth = require('../lib/auth');
const { send, readJson, queryParam } = require('../lib/http');
const R = require('../lib/resources');

const NO_STORE = { 'Cache-Control': 'no-store' };

module.exports = async function handler(req, res) {
  try {
    if (!auth.getSession(req)) return send(res, 401, { error: 'Chưa đăng nhập' }, NO_STORE);
    if (!auth.sameOriginJson(req)) return send(res, 403, { error: 'Yêu cầu không hợp lệ' }, NO_STORE);

    const resource = queryParam(req, 'r');
    const rawId = queryParam(req, 'id');
    if (rawId !== null && !/^\d{1,9}$/.test(rawId)) return send(res, 400, { error: 'id không hợp lệ' }, NO_STORE);
    const id = rawId === null ? null : Number(rawId);

    if (resource === 'settings') {
      if (req.method === 'GET') return send(res, 200, await R.getSettings(), NO_STORE);
      if (req.method === 'PUT') return send(res, 200, await R.saveSettings(await readJson(req)), NO_STORE);
      return send(res, 405, { error: 'Method not allowed' }, { ...NO_STORE, Allow: 'GET, PUT' });
    }

    if (!R.COLLECTIONS[resource]) return send(res, 404, { error: 'Không có tài nguyên này' }, NO_STORE);

    switch (req.method) {
      case 'GET':
        return send(res, 200, await R.listAll(resource), NO_STORE);
      case 'POST':
        return send(res, 201, await R.create(resource, await readJson(req)), NO_STORE);
      case 'PUT': {
        if (id === null) return send(res, 400, { error: 'Thiếu id' }, NO_STORE);
        const row = await R.update(resource, id, await readJson(req));
        return row ? send(res, 200, row, NO_STORE) : send(res, 404, { error: 'Không tìm thấy' }, NO_STORE);
      }
      case 'DELETE': {
        if (id === null) return send(res, 400, { error: 'Thiếu id' }, NO_STORE);
        return (await R.remove(resource, id))
          ? send(res, 200, { ok: true }, NO_STORE)
          : send(res, 404, { error: 'Không tìm thấy' }, NO_STORE);
      }
      default:
        return send(res, 405, { error: 'Method not allowed' }, { ...NO_STORE, Allow: 'GET, POST, PUT, DELETE' });
    }
  } catch (err) {
    if (err instanceof R.ValidationError) return send(res, 400, { error: err.message }, NO_STORE);
    if (err instanceof SyntaxError) return send(res, 400, { error: 'JSON không hợp lệ' }, NO_STORE);
    console.error('[admin]', err);
    return send(res, err.status || 500, { error: 'Lỗi máy chủ' }, NO_STORE);
  }
};
