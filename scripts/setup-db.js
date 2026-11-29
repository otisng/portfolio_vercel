'use strict';
// Tạo bảng và nạp dữ liệu ban đầu (từ content.default.json) vào Neon.
// Dùng:  npm run db:setup   (cần DATABASE_URL trong .env)
// Bảng nào đã có dữ liệu sẽ KHÔNG bị ghi đè.
const fs = require('fs');
const path = require('path');
const { query } = require('../lib/db');

const root = path.join(__dirname, '..');

async function main() {
  const schema = fs.readFileSync(path.join(root, 'db', 'schema.sql'), 'utf8');
  for (const stmt of schema.split(/^-- ---$/m).map((s) => s.trim()).filter(Boolean)) {
    await query(stmt);
  }
  console.log('✔ Đã tạo bảng');

  const seed = JSON.parse(fs.readFileSync(path.join(root, 'content.default.json'), 'utf8'));

  const existing = await query('select 1 from site_settings where id = 1');
  if (!existing.length) {
    await query('insert into site_settings (id, data) values (1, $1::jsonb)', [JSON.stringify(seed.settings)]);
    console.log('✔ Nạp hồ sơ');
  } else console.log('• Hồ sơ đã có, bỏ qua');

  const tables = {
    projects: ['title', 'description', 'year', 'tags', 'image_url', 'link_url', 'accent', 'sort_order', 'visible'],
    skill_groups: ['title', 'icon', 'items', 'sort_order', 'visible'],
    tech_stack: ['name', 'icon', 'color', 'sort_order', 'visible'],
  };
  const source = { projects: seed.projects, skill_groups: seed.skills, tech_stack: seed.stack };

  for (const [table, cols] of Object.entries(tables)) {
    const [{ n }] = await query(`select count(*)::int as n from ${table}`);
    if (n > 0) { console.log(`• ${table} đã có ${n} dòng, bỏ qua`); continue; }
    for (const row of source[table]) {
      await query(
        `insert into ${table} (${cols.join(', ')}) values (${cols.map((_, i) => `$${i + 1}`).join(', ')})`,
        cols.map((c) => row[c]),
      );
    }
    console.log(`✔ Nạp ${source[table].length} dòng vào ${table}`);
  }
}

module.exports = main;

if (require.main === module) {
  main().then(() => console.log('Xong.')).catch((e) => { console.error('Lỗi:', e.message); process.exit(1); });
}
