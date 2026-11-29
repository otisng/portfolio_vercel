'use strict';
// Server chạy thử trên máy: phục vụ file tĩnh + các hàm trong /api (giống Vercel).
// Dùng:  npm run dev   ->  http://localhost:3000   (admin: /admin)
const http = require('http');
const fs = require('fs');
const path = require('path');

const root = __dirname;
const port = process.env.PORT || 3000;
const types = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml',
};

module.exports = http.createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');

  const apiMatch = pathname.match(/^\/api\/([a-z-]+)$/);
  if (apiMatch) {
    const file = path.join(root, 'api', `${apiMatch[1]}.js`);
    if (!fs.existsSync(file)) { res.statusCode = 404; return res.end('Not found'); }
    return require(file)(req, res);
  }

  let rel = decodeURIComponent(pathname);
  if (rel === '/admin' || rel === '/admin/') rel = '/admin/index.html';
  if (rel.endsWith('/')) rel += 'index.html';
  const file = path.join(root, rel);
  const blocked = /^\/(lib|api|scripts|db|test|node_modules)\//.test(rel) || /^\/(\.env|package|dev-server)/.test(rel);
  if (!file.startsWith(root) || blocked || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.statusCode = 404; return res.end('Not found');
  }
  res.setHeader('Content-Type', types[path.extname(file).toLowerCase()] || 'application/octet-stream');
  fs.createReadStream(file).pipe(res);
});

if (require.main === module) {
  module.exports.listen(port, () => console.log(`http://localhost:${port}   (admin: /admin)`));
}
