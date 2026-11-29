'use strict';

/* ============================================================
   Tiện ích DOM (không dùng innerHTML với dữ liệu từ DB -> chống XSS)
   ============================================================ */
function el(tag, props = {}, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
        if (v == null || v === false) continue;
        if (k === 'class') node.className = v;
        else if (k === 'text') node.textContent = v;
        else node.setAttribute(k, v === true ? '' : v);
    }
    for (const c of children.flat()) if (c != null) node.append(c);
    return node;
}
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const safeUrl = (u) => (/^(https?:\/\/|\.\/|\/)/i.test(u || '') ? u : '');
const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ============================================================
   Nạp dữ liệu: API (Neon) -> nếu lỗi/chậm thì dùng content.default.json
   ============================================================ */
let content = null;
let aboutLang = (navigator.language || 'vi').toLowerCase().startsWith('en') ? 'en' : 'vi';

async function fetchJson(url, timeoutMs) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
        const res = await fetch(url, { signal: ctrl.signal, headers: { Accept: 'application/json' } });
        if (!res.ok) throw new Error(`${url} -> ${res.status}`);
        return await res.json();
    } finally {
        clearTimeout(timer);
    }
}

async function loadContent() {
    try {
        const data = await fetchJson('./api/content', 4000);
        // DB trống (chưa chạy db:setup) thì dùng dữ liệu mặc định
        if (data && data.settings && data.settings.name) return data;
    } catch (err) {
        console.info('Dùng nội dung mặc định:', err.message);
    }
    return fetchJson('./content.default.json', 8000);
}

/* ============================================================
   Hiển thị
   ============================================================ */
function renderSettings(s) {
    $$('[data-bind]').forEach((node) => {
        const v = s[node.dataset.bind];
        if (v != null && v !== '') node.textContent = v;
    });
    if (s.avatar_url && safeUrl(s.avatar_url)) {
        $('#hero-avatar').src = s.avatar_url;
        $('#about-avatar').src = s.avatar_url;
    }

    const socials = [
        ['github', 'fab fa-github', 'GitHub'],
        ['linkedin', 'fab fa-linkedin-in', 'LinkedIn'],
        ['facebook', 'fab fa-facebook', 'Facebook'],
        ['instagram', 'fab fa-instagram', 'Instagram'],
    ];
    $$('[data-social]').forEach((box) => {
        box.replaceChildren(
            ...socials
                .filter(([key]) => safeUrl(s[key]))
                .map(([key, icon, label]) =>
                    el('a', { href: s[key], target: '_blank', rel: 'noopener noreferrer', 'aria-label': label },
                        el('i', { class: icon, 'aria-hidden': 'true' }))),
        );
    });
    renderAbout();
}

function renderAbout() {
    const text = (content.settings[`about_${aboutLang}`] || '').trim();
    const box = $('#about-text');
    box.replaceChildren(...text.split(/\n{2,}/).filter(Boolean).map((p) => el('p', { text: p.trim() })));
    box.setAttribute('lang', aboutLang);
    $$('.lang-tabs [role="tab"]').forEach((tab) => {
        const on = tab.dataset.lang === aboutLang;
        tab.setAttribute('aria-selected', on);
        tab.tabIndex = on ? 0 : -1;
        if (on) box.setAttribute('aria-labelledby', tab.id);
    });
}

function renderSkills(skills) {
    $('#skills-list').replaceChildren(
        ...skills.map((g) =>
            el('article', { class: 'skill' },
                el('div', { class: 'skill-icon' }, el('i', { class: g.icon, 'aria-hidden': 'true' })),
                el('h3', { text: g.title }),
                el('ul', {}, (g.items || []).map((i) => el('li', { text: i }))))),
    );
}

function renderStack(stack) {
    $('#stack-list').replaceChildren(
        ...stack.map((t) => {
            const icon = el('i', { class: t.icon, 'aria-hidden': 'true' });
            if (/^#[0-9a-f]{6}$/i.test(t.color || '')) icon.style.color = t.color;
            return el('li', {}, icon, el('span', { text: t.name }));
        }),
    );
}

function renderProjects(projects) {
    const box = $('#projects-list');
    if (!projects.length) {
        box.replaceChildren(el('p', { class: 'empty', text: 'Các dự án sẽ sớm được cập nhật tại đây.' }));
        return;
    }
    box.replaceChildren(
        ...projects.map((p) => {
            const img = safeUrl(p.image_url);
            const link = safeUrl(p.link_url);
            return el('article', { class: 'project', 'data-accent': p.accent || 'cobalt' },
                img && el('div', { class: 'project-media' },
                    el('img', { src: img, alt: `Ảnh chụp màn hình dự án ${p.title}`, loading: 'lazy', width: 640, height: 360 })),
                el('div', { class: 'project-body' },
                    el('div', { class: 'project-top' },
                        el('h3', { text: p.title }),
                        p.year && el('span', { class: 'year', text: p.year })),
                    p.description && el('p', { text: p.description }),
                    (p.tags || []).length > 0 && el('ul', { class: 'tags', 'aria-label': 'Công nghệ sử dụng' },
                        p.tags.map((t) => el('li', { text: t }))),
                    link && el('div', { class: 'project-link' },
                        el('a', { href: link, target: '_blank', rel: 'noopener noreferrer' },
                            'Xem dự án', el('i', { class: 'fas fa-external-link-alt', 'aria-hidden': 'true' }),
                            el('span', { class: 'sr-only', text: ` ${p.title} (mở tab mới)` })))));
        }),
    );
}

/* Terminal: gõ từng dòng, giữ hiệu ứng cũ nhưng đọc nội dung từ hồ sơ */
let typingToken = 0;
function runTerminal(lines) {
    const body = $('#terminal-body');
    const token = ++typingToken;
    body.replaceChildren();
    const cursor = el('span', { class: 'cursor', text: ' ' });

    const make = (line) => el('p', { class: line.startsWith('-') ? 'out' : 'cmd' });
    if (prefersReducedMotion) {
        lines.forEach((l) => body.append(Object.assign(make(l), { textContent: l })));
        body.lastChild?.append(cursor);
        return;
    }

    let li = 0, ci = 0, current = null;
    (function step() {
        if (token !== typingToken) return;
        if (li >= lines.length) return;
        if (!current) { current = make(lines[li]); body.append(current); }
        current.textContent = lines[li].slice(0, ++ci);
        current.append(cursor);
        if (ci >= lines[li].length) {
            li++; ci = 0; current = null;
            setTimeout(step, 380);
        } else {
            setTimeout(step, 28 + Math.random() * 32);
        }
    })();
}

function render(data) {
    content = data;
    renderSettings(data.settings);
    renderSkills(data.skills || []);
    renderStack(data.stack || []);
    renderProjects(data.projects || []);
    runTerminal((data.settings.terminal_lines || []).filter(Boolean));
}

loadContent().then(render).catch((err) => {
    console.error(err);
    $('#projects-list').replaceChildren(el('p', { class: 'empty', text: 'Không tải được nội dung. Vui lòng tải lại trang.' }));
});

/* ============================================================
   Menu mobile
   ============================================================ */
const menuToggle = $('#menu-toggle');
const mobileMenu = $('#mobile-menu');
function setMenu(open) {
    mobileMenu.hidden = !open;
    menuToggle.setAttribute('aria-expanded', open);
    menuToggle.setAttribute('aria-label', open ? 'Đóng menu' : 'Mở menu');
    menuToggle.firstElementChild.className = open ? 'fas fa-xmark' : 'fas fa-bars';
}
menuToggle.addEventListener('click', () => setMenu(mobileMenu.hidden));
mobileMenu.addEventListener('click', (e) => { if (e.target.closest('a')) setMenu(false); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !mobileMenu.hidden) { setMenu(false); menuToggle.focus(); } });
window.matchMedia('(min-width: 820px)').addEventListener('change', (e) => { if (e.matches) setMenu(false); });

/* Cuộn mượt đã do CSS xử lý (scroll-behavior + scroll-padding-top); đánh dấu mục menu đang xem */
const navLinks = $$('.nav-desktop a');
if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
        entries.forEach((en) => {
            if (en.isIntersecting) navLinks.forEach((a) => a.classList.toggle('active', a.getAttribute('href') === `#${en.target.id}`));
        });
    }, { rootMargin: '-45% 0px -50% 0px' });
    $$('main section[id]').forEach((s) => io.observe(s));
}

/* Tab ngôn ngữ phần About */
$('.lang-tabs').addEventListener('click', (e) => {
    const tab = e.target.closest('[data-lang]');
    if (tab && content) { aboutLang = tab.dataset.lang; renderAbout(); }
});
$('.lang-tabs').addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    aboutLang = aboutLang === 'vi' ? 'en' : 'vi';
    if (content) renderAbout();
    $(`#tab-${aboutLang}`).focus();
});

/* Nút lên đầu trang */
const backToTop = $('#back-to-top');
window.addEventListener('scroll', () => backToTop.classList.toggle('show', window.scrollY > 300), { passive: true });
backToTop.addEventListener('click', () => window.scrollTo({ top: 0, behavior: prefersReducedMotion ? 'auto' : 'smooth' }));

/* ============================================================
   Form liên hệ (EmailJS) - giữ nguyên cấu hình cũ
   ============================================================ */
(function () {
    const form = $('#contact-form');
    const submitBtn = $('#submit-btn');
    const btnText = $('#btn-text');
    const successMessage = $('#success-message');
    const errorMessage = $('#error-message');
    const errorText = $('#error-text');
    let emailReady = false;

    form.addEventListener('submit', function (e) {
        e.preventDefault();
        if (typeof emailjs === 'undefined') {
            errorText.textContent = 'Dịch vụ gửi thư chưa tải xong. Vui lòng thử lại sau giây lát.';
            errorMessage.hidden = false;
            return;
        }
        if (!emailReady) { emailjs.init('jmmSexwT-WKPoQ7Oe'); emailReady = true; }

        submitBtn.disabled = true;
        btnText.textContent = 'Đang gửi...';
        successMessage.hidden = true;
        errorMessage.hidden = true;

        const formData = new FormData(form);
        const templateParams = {
            from_name: formData.get('from_name'),
            from_email: formData.get('from_email'),
            subject: formData.get('subject'),
            message: formData.get('message'),
            to_email: 'tinhnd.gigamall@gmail.com',
        };

        emailjs.send('service_qpt6io5', 'template_3kq1mcu', templateParams).then(
            function (response) {
                console.log('SUCCESS!', response.status, response.text);
                successMessage.hidden = false;
                form.reset();
                submitBtn.disabled = false;
                btnText.textContent = 'Send Message';
                successMessage.scrollIntoView({ behavior: prefersReducedMotion ? 'auto' : 'smooth', block: 'center' });
            },
            function (error) {
                console.log('FAILED...', error);
                errorText.textContent = 'Có lỗi xảy ra khi gửi tin nhắn. Vui lòng thử lại sau.';
                errorMessage.hidden = false;
                submitBtn.disabled = false;
                btnText.textContent = 'Send Message';
                errorMessage.scrollIntoView({ behavior: prefersReducedMotion ? 'auto' : 'smooth', block: 'center' });
            },
        );
    });
})();

/* ============================================================
   Sao chép email / điện thoại / địa chỉ
   ============================================================ */
function copyToClipboard(text, successMessage = 'Copied to clipboard!') {
    if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(text).then(
            () => showCopyNotification(successMessage),
            (err) => { console.error('Could not copy text: ', err); fallbackCopyTextToClipboard(text, successMessage); },
        );
    } else {
        fallbackCopyTextToClipboard(text, successMessage);
    }
}
function fallbackCopyTextToClipboard(text, successMessage = 'Copied to clipboard!') {
    const ta = el('textarea', { 'aria-hidden': 'true', tabindex: '-1' });
    ta.value = text;
    ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
    document.body.append(ta);
    ta.focus();
    ta.select();
    try {
        const ok = document.execCommand('copy');
        showCopyNotification(ok ? successMessage : 'Failed to copy', ok ? 'success' : 'error');
    } catch (err) {
        console.error('Fallback: Oops, unable to copy', err);
        showCopyNotification('Failed to copy', 'error');
    }
    ta.remove();
}
function showCopyNotification(message, type = 'success') {
    const region = $('#toast-region');
    region.replaceChildren();
    const toast = el('div', { class: `toast${type === 'success' ? '' : ' err'}` },
        el('i', { class: `fas ${type === 'success' ? 'fa-check-circle' : 'fa-exclamation-circle'}`, 'aria-hidden': 'true' }),
        el('span', { text: message }));
    region.append(toast);
    setTimeout(() => toast.classList.add('out'), 2700);
    setTimeout(() => toast.remove(), 3100);
}

const copyValue = {
    email: () => [content?.settings.email || 'tinhnd.gigamall@gmail.com', 'Email copied to clipboard!'],
    phone: () => [content?.settings.phone_copy || '0976905420', 'Phone number copied to clipboard!'],
    location: () => [content?.settings.location || 'Truong Thanh, HCMC', 'Location copied to clipboard!'],
};
document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-copy]');
    if (btn) copyToClipboard(...copyValue[btn.dataset.copy]());
});
// Giữ tên hàm cũ để code bên ngoài (nếu có) vẫn gọi được
window.copyEmail = () => copyToClipboard(...copyValue.email());
window.copyPhone = () => copyToClipboard(...copyValue.phone());
window.copyLocation = () => copyToClipboard(...copyValue.location());
