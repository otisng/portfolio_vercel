'use strict';
// Định nghĩa các bảng dữ liệu + kiểm tra đầu vào (whitelist cột, giới hạn độ dài).
const { query } = require('./db');

const ACCENTS = ['cobalt', 'teal', 'violet', 'amber', 'rose'];

class ValidationError extends Error {}

const str = (max, { required = false } = {}) => (v, name) => {
  const s = v == null ? '' : String(v).trim();
  if (required && !s) throw new ValidationError(`"${name}" không được để trống`);
  if (s.length > max) throw new ValidationError(`"${name}" tối đa ${max} ký tự`);
  return s;
};
const url = (max) => (v, name) => {
  const s = str(max)(v, name);
  if (s && !/^(https?:\/\/|\.\/|\/)[^\s]*$/i.test(s)) {
    throw new ValidationError(`"${name}" phải bắt đầu bằng https://, http://, ./ hoặc /`);
  }
  return s;
};
const mailto = (v, name) => {
  const s = str(120)(v, name);
  if (s && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) throw new ValidationError(`"${name}" không phải email hợp lệ`);
  return s;
};
const list = (maxItems, maxLen) => (v, name) => {
  const arr = Array.isArray(v) ? v : String(v ?? '').split(',');
  const out = arr.map((x) => String(x).trim()).filter(Boolean);
  if (out.length > maxItems) throw new ValidationError(`"${name}" tối đa ${maxItems} mục`);
  if (out.some((x) => x.length > maxLen)) throw new ValidationError(`Mỗi mục của "${name}" tối đa ${maxLen} ký tự`);
  return out;
};
const int = (v, name) => {
  const n = Number.parseInt(v, 10);
  if (!Number.isFinite(n) || Math.abs(n) > 1_000_000) throw new ValidationError(`"${name}" phải là số nguyên`);
  return n;
};
const bool = (v) => v === true || v === 'true' || v === 1 || v === '1';
const oneOf = (values) => (v, name) => {
  if (!values.includes(v)) throw new ValidationError(`"${name}" không hợp lệ`);
  return v;
};
const faIcon = (v, name) => {
  const s = str(60)(v, name);
  if (s && !/^fa[srbl]?( fa-[a-z0-9-]+)+$/.test(s)) throw new ValidationError(`"${name}" phải là class Font Awesome, ví dụ "fas fa-server"`);
  return s;
};
const hexColor = (v, name) => {
  const s = str(7)(v, name);
  if (s && !/^#[0-9a-f]{6}$/i.test(s)) throw new ValidationError(`"${name}" phải có dạng #RRGGBB`);
  return s;
};

// Bảng có nhiều dòng (CRUD)
const COLLECTIONS = {
  projects: {
    table: 'projects',
    fields: {
      title: str(120, { required: true }),
      description: str(600),
      year: str(10),
      tags: list(12, 30),
      image_url: url(500),
      link_url: url(500),
      accent: oneOf(ACCENTS),
      sort_order: int,
      visible: bool,
    },
    defaults: { accent: 'cobalt', sort_order: 0, visible: true, tags: [] },
  },
  skills: {
    table: 'skill_groups',
    fields: {
      title: str(80, { required: true }),
      icon: faIcon,
      items: list(20, 40),
      sort_order: int,
      visible: bool,
    },
    defaults: { icon: 'fas fa-code', sort_order: 0, visible: true, items: [] },
  },
  stack: {
    table: 'tech_stack',
    fields: {
      name: str(60, { required: true }),
      icon: faIcon,
      color: hexColor,
      sort_order: int,
      visible: bool,
    },
    defaults: { icon: 'fas fa-code', color: '', sort_order: 0, visible: true },
  },
};

// Hồ sơ/thông tin chung: lưu 1 dòng JSONB
const SETTINGS_FIELDS = {
  greeting: str(60),
  name: str(80, { required: true }),
  nickname: str(40),
  role: str(120),
  intro: str(400),
  terminal_lines: list(14, 80),
  avatar_url: url(500),
  about_en: str(6000),
  about_vi: str(6000),
  education_title: str(120),
  education_school: str(160),
  email: mailto,
  phone_display: str(40),
  phone_copy: str(30),
  location: str(120),
  github: url(300),
  linkedin: url(300),
  facebook: url(300),
  instagram: url(300),
};

function clean(fields, input, { partial = false, defaults = {} } = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new ValidationError('Dữ liệu không hợp lệ');
  const out = {};
  for (const [key, check] of Object.entries(fields)) {
    if (input[key] === undefined) {
      if (!partial && key in defaults) out[key] = defaults[key];
      else if (!partial) out[key] = check(undefined, key); // kích hoạt kiểm tra bắt buộc
      continue;
    }
    out[key] = check(input[key], key);
  }
  return out;
}

const orderBy = 'sort_order asc, id asc';

async function listAll(name) {
  return query(`select * from ${COLLECTIONS[name].table} order by ${orderBy}`);
}

async function create(name, input) {
  const def = COLLECTIONS[name];
  const data = clean(def.fields, input, { defaults: def.defaults });
  const cols = Object.keys(data);
  const sql = `insert into ${def.table} (${cols.join(', ')}) values (${cols.map((_, i) => `$${i + 1}`).join(', ')}) returning *`;
  const rows = await query(sql, cols.map((c) => data[c]));
  return rows[0];
}

async function update(name, id, input) {
  const def = COLLECTIONS[name];
  const data = clean(def.fields, input, { partial: true });
  const cols = Object.keys(data);
  if (!cols.length) throw new ValidationError('Không có trường nào để cập nhật');
  const sets = cols.map((c, i) => `${c} = $${i + 1}`).concat('updated_at = now()');
  const rows = await query(
    `update ${def.table} set ${sets.join(', ')} where id = $${cols.length + 1} returning *`,
    [...cols.map((c) => data[c]), id],
  );
  return rows[0] || null;
}

async function remove(name, id) {
  const rows = await query(`delete from ${COLLECTIONS[name].table} where id = $1 returning id`, [id]);
  return rows.length > 0;
}

async function getSettings() {
  const rows = await query('select data from site_settings where id = 1');
  return rows[0]?.data || {};
}

async function saveSettings(input) {
  const data = clean(SETTINGS_FIELDS, input, { partial: true });
  const rows = await query(
    `insert into site_settings (id, data) values (1, $1::jsonb)
     on conflict (id) do update set data = site_settings.data || excluded.data, updated_at = now()
     returning data`,
    [JSON.stringify(data)],
  );
  return rows[0].data;
}

async function publicContent() {
  const visible = (t) => query(`select * from ${t} where visible order by ${orderBy}`);
  const [settings, projects, skills, stack] = await Promise.all([
    getSettings(),
    visible('projects'),
    visible('skill_groups'),
    visible('tech_stack'),
  ]);
  return { settings, projects, skills, stack };
}

module.exports = {
  COLLECTIONS, ACCENTS, ValidationError, listAll, create, update, remove,
  getSettings, saveSettings, publicContent,
};
