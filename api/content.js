'use strict';
// GET /api/content - dữ liệu công khai cho trang chủ (chỉ mục đang hiển thị).
const { send } = require('../lib/http');
const { publicContent } = require('../lib/resources');

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed' }, { Allow: 'GET' });
  try {
    const content = await publicContent();
    return send(res, 200, content, {
      // CDN giữ 10 giây: sửa trong admin sẽ lên trang chủ gần như ngay lập tức
      'Cache-Control': 'public, s-maxage=10, stale-while-revalidate=60',
    });
  } catch (err) {
    console.error('[content]', err);
    return send(res, 500, { error: 'Không tải được dữ liệu' }, { 'Cache-Control': 'no-store' });
  }
};
