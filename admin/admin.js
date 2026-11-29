'use strict';

/* ---------- Tiện ích ---------- */
const $ = (s, r = document) => r.querySelector(s);
function el(tag, props = {}, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
        if (v == null || v === false) continue;
        if (k === 'class') n.className = v;
        else if (k === 'text') n.textContent = v;
        else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
        else n.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat()) if (c != null) n.append(c);
    return n;
}
const safeUrl = (u) => (/^(https?:\/\/|\.\/|\/)/i.test(u || '') ? u : '');

function toast(msg, type = 'ok') {
    const region = $('#toast-region');
    region.replaceChildren();
    const t = el('div', { class: `toast${type === 'err' ? ' err' : ''}`, text: msg });
    region.append(t);
    setTimeout(() => t.classList.add('out'), 2800);
    setTimeout(() => t.remove(), 3200);
}

/* ---------- API ---------- */
class ApiError extends Error {
    constructor(message, status) { super(message); this.status = status; }
}
async function api(path, method = 'GET', body) {
    const res = await fetch(path, {
        method,
        credentials: 'same-origin',
        headers: body !== undefined ? { 'Content-Type': 'application/json' } : {},
        body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    let data = null;
    try { data = await res.json(); } catch { /* không có thân JSON */ }
    if (res.status === 401 && !path.startsWith('/api/auth')) {
        showLogin();
        throw new ApiError('Phiên đã hết hạn, vui lòng đăng nhập lại', 401);
    }
    if (!res.ok) throw new ApiError(friendly(data?.error) || `Lỗi ${res.status}`, res.status);
    return data;
}
// Đổi tên trường kỹ thuật trong thông báo lỗi của server sang nhãn tiếng Việt
const LABELS = {
    title: 'Tên', name: 'Tên', description: 'Mô tả', year: 'Năm', tags: 'Công nghệ', image_url: 'Ảnh minh hoạ',
    link_url: 'Liên kết', accent: 'Màu nhấn', icon: 'Biểu tượng', items: 'Kỹ năng', color: 'Màu', email: 'Email',
    avatar_url: 'Ảnh đại diện', about_vi: 'Giới thiệu tiếng Việt', about_en: 'Giới thiệu tiếng Anh', intro: 'Giới thiệu ngắn',
    terminal_lines: 'Nội dung terminal', github: 'GitHub', linkedin: 'LinkedIn', facebook: 'Facebook', instagram: 'Instagram',
    phone_display: 'Số điện thoại hiển thị', phone_copy: 'Số điện thoại sao chép', location: 'Địa chỉ', role: 'Vai trò',
};
const friendly = (msg) => msg && msg.replace(/"([a-z_]+)"/g, (m, k) => (LABELS[k] ? `"${LABELS[k]}"` : m));
const admin = (r, extra = '') => `/api/admin?r=${r}${extra}`;

/* ---------- Đăng nhập / đăng xuất ---------- */
const loginView = $('#login-view');
const appView = $('#app-view');

function showLogin() {
    appView.hidden = true;
    loginView.hidden = false;
    $('#password').value = '';
    $('#username').focus();
}
function showApp() {
    loginView.hidden = true;
    appView.hidden = false;
    openTab(currentTab);
}

$('#pw-toggle').addEventListener('click', (e) => {
    const input = $('#password');
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    e.currentTarget.textContent = show ? 'Ẩn' : 'Hiện';
    e.currentTarget.setAttribute('aria-pressed', show);
    e.currentTarget.setAttribute('aria-label', show ? 'Ẩn mật khẩu' : 'Hiện mật khẩu');
});

$('#login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('#login-submit');
    const err = $('#login-error');
    err.hidden = true;
    btn.disabled = true;
    btn.textContent = 'Đang đăng nhập...';
    try {
        await api('/api/auth', 'POST', { username: $('#username').value.trim(), password: $('#password').value });
        showApp();
    } catch (ex) {
        err.textContent = ex.message;
        err.hidden = false;
        $('#password').select();
    } finally {
        btn.disabled = false;
        btn.textContent = 'Đăng nhập';
    }
});

$('#logout-btn').addEventListener('click', async () => {
    try { await api('/api/auth', 'DELETE'); } catch { /* bỏ qua */ }
    dirty = false;
    showLogin();
});

/* ---------- Tab ---------- */
let currentTab = 'settings';
let dirty = false;
const tabs = $('#tabs');

tabs.addEventListener('click', (e) => {
    const b = e.target.closest('[data-tab]');
    if (!b || b.dataset.tab === currentTab) return;
    if (dirty && !confirm('Bạn có thay đổi chưa lưu. Rời khỏi mục này?')) return;
    dirty = false;
    openTab(b.dataset.tab);
});
tabs.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const list = [...tabs.querySelectorAll('[role="tab"]')];
    const i = list.findIndex((t) => t.dataset.tab === currentTab);
    list[(i + (e.key === 'ArrowRight' ? 1 : -1) + list.length) % list.length].click();
    tabs.querySelector('[aria-selected="true"]').focus();
});
window.addEventListener('beforeunload', (e) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

async function openTab(name) {
    currentTab = name;
    tabs.querySelectorAll('[role="tab"]').forEach((t) => t.setAttribute('aria-selected', t.dataset.tab === name));
    const panel = $('#panel');
    panel.replaceChildren(el('p', { class: 'muted', text: 'Đang tải...' }));
    try {
        if (name === 'settings') await renderSettings(panel);
        else await renderCollection(panel, name);
    } catch (ex) {
        if (ex.status !== 401) panel.replaceChildren(el('p', { class: 'form-error', text: ex.message }));
    }
}

/* ---------- Trường nhập liệu ---------- */
function field({ key, label, type = 'text', value = '', hint, required, options, rows, placeholder, span2, list }) {
    const id = `f-${key}-${Math.random().toString(36).slice(2, 7)}`;
    let input;
    if (type === 'textarea') input = el('textarea', { id, name: key, rows: rows || 4, placeholder });
    else if (type === 'select') input = el('select', { id, name: key }, options.map(([v, t]) => el('option', { value: v, text: t })));
    else input = el('input', { id, name: key, type, placeholder, list });
    if (required) input.required = true;
    input.value = value ?? '';
    return el('div', { class: `field${span2 ? ' span-2' : ''}` },
        el('label', { for: id, text: label }),
        input,
        hint && el('span', { class: 'hint', text: hint }));
}
const val = (root, key) => root.querySelector(`[name="${key}"]`).value;

/* ---------- Hồ sơ ---------- */
const SETTINGS_GROUPS = [
    ['Giới thiệu đầu trang', [
        { key: 'greeting', label: 'Lời chào', hint: 'Dòng nhỏ phía trên tên' },
        { key: 'name', label: 'Họ tên', required: true },
        { key: 'nickname', label: 'Biệt danh' },
        { key: 'role', label: 'Vai trò' },
        { key: 'intro', label: 'Giới thiệu ngắn', type: 'textarea', rows: 3, span2: true, hint: 'Tối đa 400 ký tự' },
        { key: 'avatar_url', label: 'Ảnh đại diện (đường dẫn)', span2: true, hint: 'Ví dụ ./img/avatar.webp hoặc https://...' },
        { key: 'terminal_lines', label: 'Nội dung khung terminal', type: 'textarea', rows: 7, span2: true, hint: 'Mỗi dòng một câu. Dòng bắt đầu bằng "-" sẽ thụt vào như danh sách.' },
    ]],
    ['Giới thiệu bản thân (About)', [
        { key: 'about_vi', label: 'Tiếng Việt', type: 'textarea', rows: 9, span2: true, hint: 'Dòng trống để tách đoạn' },
        { key: 'about_en', label: 'English', type: 'textarea', rows: 9, span2: true },
        { key: 'education_title', label: 'Ngành học' },
        { key: 'education_school', label: 'Trường và năm' },
    ]],
    ['Thông tin liên hệ', [
        { key: 'email', label: 'Email', type: 'email' },
        { key: 'location', label: 'Địa chỉ' },
        { key: 'phone_display', label: 'Số điện thoại hiển thị', hint: 'Có thể che bớt số, ví dụ +84 97-690-5xxx' },
        { key: 'phone_copy', label: 'Số điện thoại khi bấm sao chép', hint: 'Số đầy đủ sẽ được chép vào clipboard' },
    ]],
    ['Mạng xã hội', [
        { key: 'github', label: 'GitHub', type: 'url' },
        { key: 'linkedin', label: 'LinkedIn', type: 'url' },
        { key: 'facebook', label: 'Facebook', type: 'url' },
        { key: 'instagram', label: 'Instagram', type: 'url' },
    ]],
];

async function renderSettings(panel) {
    const data = await api(admin('settings'));
    const form = el('form', { id: 'settings-form', novalidate: false });
    for (const [title, fields] of SETTINGS_GROUPS) {
        form.append(el('section', { class: 'group' },
            el('h2', { text: title }),
            el('div', { class: 'grid-2' }, fields.map((f) => {
                const v = f.key === 'terminal_lines' ? (data[f.key] || []).join('\n') : data[f.key];
                return field({ ...f, value: v });
            }))));
    }
    const msg = el('span', { class: 'dirty', hidden: true, text: 'Có thay đổi chưa lưu' });
    const save = el('button', { type: 'submit', class: 'btn btn-primary', text: 'Lưu thay đổi' });
    form.append(el('div', { class: 'savebar' }, msg, save));
    form.addEventListener('input', () => { dirty = true; msg.hidden = false; });
    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const body = {};
        for (const [, fields] of SETTINGS_GROUPS) {
            for (const f of fields) {
                const v = val(form, f.key);
                body[f.key] = f.key === 'terminal_lines' ? v.split('\n').map((l) => l.trimEnd()).filter(Boolean) : v;
            }
        }
        save.disabled = true; save.textContent = 'Đang lưu...';
        try {
            await api(admin('settings'), 'PUT', body);
            dirty = false; msg.hidden = true;
            toast('Đã lưu hồ sơ');
        } catch (ex) { toast(ex.message, 'err'); }
        finally { save.disabled = false; save.textContent = 'Lưu thay đổi'; }
    });
    panel.replaceChildren(
        el('div', { class: 'panel-head' }, el('div', {}, el('h1', { text: 'Hồ sơ' }), el('p', { text: 'Thông tin chung hiển thị trên trang chủ.' }))),
        form);
}

/* ---------- Danh sách (dự án / kỹ năng / công nghệ) ---------- */
const ACCENT_OPTIONS = [['cobalt', 'Xanh cobalt'], ['teal', 'Xanh ngọc'], ['violet', 'Tím'], ['amber', 'Hổ phách'], ['rose', 'Hồng đậm']];
const ICON_HINT = 'Class Font Awesome, ví dụ "fas fa-server", "fab fa-python". Tra cứu tại fontawesome.com/icons';

const COLLECTIONS = {
    projects: {
        heading: 'Dự án', sub: 'Các dự án nổi bật trong mục Projects.', addLabel: 'Thêm dự án', noun: 'dự án',
        empty: 'Chưa có dự án nào. Bấm "Thêm dự án" để bắt đầu.',
        fields: (it) => [
            { key: 'title', label: 'Tên dự án', required: true, value: it.title },
            { key: 'description', label: 'Mô tả', type: 'textarea', rows: 3, value: it.description },
            { key: 'year', label: 'Năm', value: it.year, placeholder: '2025' },
            { key: 'accent', label: 'Màu nhấn', type: 'select', options: ACCENT_OPTIONS, value: it.accent || 'cobalt' },
            { key: 'tags', label: 'Công nghệ', value: (it.tags || []).join(', '), hint: 'Cách nhau bằng dấu phẩy' },
            { key: 'image_url', label: 'Ảnh minh hoạ (đường dẫn)', value: it.image_url, hint: 'Ví dụ ./img/ten-anh.webp hoặc https://...' },
            { key: 'link_url', label: 'Liên kết dự án', type: 'url', value: it.link_url, placeholder: 'https://' },
        ],
        row: (it) => ({
            lead: safeUrl(it.image_url) ? el('img', { class: 'thumb', src: it.image_url, alt: '', loading: 'lazy' }) : el('div', { class: 'item-icon', text: '🖼' }),
            title: it.title, pill: it.year,
            sub: [it.description, (it.tags || []).join(', ')].filter(Boolean).join(' - '),
        }),
        defaults: { accent: 'cobalt', visible: true },
    },
    skills: {
        heading: 'Kỹ năng', sub: 'Các nhóm kỹ năng trong mục Skills.', addLabel: 'Thêm nhóm kỹ năng', noun: 'nhóm kỹ năng',
        empty: 'Chưa có nhóm kỹ năng nào.',
        fields: (it) => [
            { key: 'title', label: 'Tên nhóm', required: true, value: it.title },
            { key: 'icon', label: 'Biểu tượng', value: it.icon || 'fas fa-code', hint: ICON_HINT },
            { key: 'items', label: 'Kỹ năng', type: 'textarea', rows: 5, value: (it.items || []).join('\n'), hint: 'Mỗi dòng một kỹ năng' },
        ],
        row: (it) => ({ lead: el('div', { class: 'item-icon' }, el('i', { class: safeIcon(it.icon), 'aria-hidden': 'true' })), title: it.title, sub: (it.items || []).join(', ') }),
        defaults: { icon: 'fas fa-code', visible: true },
    },
    stack: {
        heading: 'Công nghệ', sub: 'Các thẻ trong "My Tech Stack".', addLabel: 'Thêm công nghệ', noun: 'công nghệ',
        empty: 'Chưa có công nghệ nào.',
        fields: (it) => [
            { key: 'name', label: 'Tên', required: true, value: it.name },
            { key: 'icon', label: 'Biểu tượng', value: it.icon || 'fas fa-code', hint: ICON_HINT },
            { key: 'color', label: 'Màu biểu tượng', value: it.color, placeholder: '#3776AB', hint: 'Dạng #RRGGBB, để trống nếu dùng màu mặc định' },
        ],
        row: (it) => {
            const i = el('i', { class: safeIcon(it.icon), 'aria-hidden': 'true' });
            if (/^#[0-9a-f]{6}$/i.test(it.color || '')) i.style.color = it.color;
            return { lead: el('div', { class: 'item-icon' }, i), title: it.name, sub: it.color || '' };
        },
        defaults: { icon: 'fas fa-code', visible: true },
    },
};
const safeIcon = (c) => (/^fa[srbl]?( fa-[a-z0-9-]+)+$/.test(c || '') ? c : 'fas fa-code');

let rows = [];

async function renderCollection(panel, name) {
    const cfg = COLLECTIONS[name];
    rows = await api(admin(name));
    const list = el('div', { class: 'items' });

    const draw = () => {
        if (!rows.length) { list.replaceChildren(el('div', { class: 'empty-state', text: cfg.empty })); return; }
        list.replaceChildren(...rows.map((it, idx) => {
            const r = cfg.row(it);
            return el('article', { class: `item${it.visible ? '' : ' is-hidden'}` },
                el('div', { class: 'item-main' }, r.lead,
                    el('div', { class: 'item-text' },
                        el('h3', {}, r.title, r.pill && el('span', { class: 'pill', text: r.pill })),
                        r.sub && el('p', { text: r.sub }))),
                el('div', { class: 'item-actions' },
                    el('label', { class: 'switch' },
                        el('input', { type: 'checkbox', checked: it.visible, onchange: (e) => patch(it, { visible: e.target.checked }) }),
                        el('span', { class: 'track' }),
                        el('span', { text: it.visible ? 'Đang hiện' : 'Đang ẩn' })),
                    el('span', { class: 'spacer' }),
                    el('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Chuyển lên', title: 'Chuyển lên', disabled: idx === 0, onclick: () => move(idx, -1), text: '↑' }),
                    el('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Chuyển xuống', title: 'Chuyển xuống', disabled: idx === rows.length - 1, onclick: () => move(idx, 1), text: '↓' }),
                    el('button', { type: 'button', class: 'btn btn-ghost btn-sm', onclick: () => edit(it), text: 'Sửa' }),
                    el('button', { type: 'button', class: 'btn btn-danger btn-sm', onclick: () => del(it), text: 'Xoá' })));
        }));
    };

    async function patch(it, changes) {
        try {
            Object.assign(it, await api(admin(name, `&id=${it.id}`), 'PUT', changes));
            toast(changes.visible === false ? 'Đã ẩn khỏi trang chủ' : 'Đã cập nhật');
        } catch (ex) { toast(ex.message, 'err'); }
        draw();
    }
    async function move(idx, dir) {
        const j = idx + dir;
        [rows[idx], rows[j]] = [rows[j], rows[idx]];
        try {
            // Đánh lại thứ tự 10, 20, 30... và chỉ gửi những dòng có thay đổi
            await Promise.all(rows.map((r, k) => {
                const order = (k + 1) * 10;
                if (r.sort_order === order) return null;
                r.sort_order = order;
                return api(admin(name, `&id=${r.id}`), 'PUT', { sort_order: order });
            }));
            toast('Đã đổi thứ tự');
        } catch (ex) { toast(ex.message, 'err'); rows = await api(admin(name)); }
        draw();
    }
    async function del(it) {
        const label = it.title || it.name;
        if (!confirm(`Xoá ${cfg.noun} "${label}"? Thao tác này không hoàn tác được.`)) return;
        try {
            await api(admin(name, `&id=${it.id}`), 'DELETE');
            rows = rows.filter((r) => r.id !== it.id);
            toast('Đã xoá');
        } catch (ex) { toast(ex.message, 'err'); }
        draw();
    }
    function edit(it) {
        const isNew = !it;
        openEditor({
            title: isNew ? cfg.addLabel : `Sửa ${cfg.noun}`,
            fields: cfg.fields(it || {}),
            async onSave(form) {
                const body = {};
                for (const f of cfg.fields(it || {})) body[f.key] = val(form, f.key);
                if (body.items !== undefined) body.items = body.items.split('\n');
                if (isNew) {
                    body.visible = true;
                    body.sort_order = rows.reduce((m, r) => Math.max(m, r.sort_order), 0) + 10;
                    rows.push(await api(admin(name), 'POST', body));
                } else {
                    Object.assign(it, await api(admin(name, `&id=${it.id}`), 'PUT', body));
                }
                toast(isNew ? 'Đã thêm' : 'Đã lưu');
                draw();
            },
        });
    }

    draw();
    panel.replaceChildren(
        el('div', { class: 'panel-head' },
            el('div', {}, el('h1', { text: cfg.heading }), el('p', { text: cfg.sub })),
            el('button', { type: 'button', class: 'btn btn-primary', onclick: () => edit(null), text: cfg.addLabel })),
        list);
}

/* ---------- Hộp thoại thêm/sửa ---------- */
const dlg = $('#editor');
let onSave = null;

function openEditor({ title, fields, onSave: handler }) {
    $('#editor-title').textContent = title;
    $('#editor-error').hidden = true;
    $('#editor-fields').replaceChildren(...fields.map(field));
    onSave = handler;
    dlg.showModal();
    dlg.querySelector('input, textarea, select')?.focus();
}
function closeEditor() { dlg.close(); }
$('#editor-close').addEventListener('click', closeEditor);
$('#editor-cancel').addEventListener('click', closeEditor);
dlg.addEventListener('click', (e) => { if (e.target === dlg) closeEditor(); }); // bấm ra ngoài để đóng

$('#editor-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('#editor-save');
    const err = $('#editor-error');
    err.hidden = true;
    btn.disabled = true; btn.textContent = 'Đang lưu...';
    try {
        await onSave(e.currentTarget);
        closeEditor();
    } catch (ex) {
        err.textContent = ex.message;
        err.hidden = false;
        if (ex.status === 401) closeEditor();
    } finally {
        btn.disabled = false; btn.textContent = 'Lưu';
    }
});

/* ---------- Khởi động ---------- */
(async function init() {
    try {
        await api('/api/auth');
        showApp();
    } catch {
        showLogin();
    }
})();
