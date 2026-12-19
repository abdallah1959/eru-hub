/* ERU Hub — shared core (loaded by every page) */
(() => {
  'use strict';
  const CFG = window.ERU_VOICE || {};
  const API = String(CFG.api || '').replace(/\/+$/, '');
  const LS = {
    get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (_) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} },
    del(k) { try { localStorage.removeItem(k); } catch (_) {} }
  };
  const L = () => { try { if (typeof lang === 'string') return lang === 'en' ? 'en' : 'ar'; } catch (_) {} try { return localStorage.getItem('eru_lang') === 'en' ? 'en' : 'ar'; } catch (_) { return 'ar'; } };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const RM = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const TX = {
    ar: { brand: 'ERU Hub', login: 'دخول', account: 'حسابي', admin: 'لوحة الإدارة', logout: 'تسجيل خروج', news: 'آخر الأخبار', newsEmpty: 'لسه مفيش أخبار 🌱', notif: 'فعّل الإشعارات',
      pTitle: 'فعّل الإشعارات', pDesc: 'خلّي الأخبار المهمة وملفات الدرايف الجديدة توصلك فوراً، من غير ما تفتح الموقع.', pOn: 'تفعيل', pLater: 'مش دلوقتي',
      pIos: 'على الآيفون: ثبّت الموقع كتطبيق الأول (من الكارت اللي فوق)، وبعدها افتحه من الأيقونة وفعّل الإشعارات.', pDenied: 'الإشعارات مقفولة من إعدادات المتصفح. افتح إعدادات الموقع واسمح بالإشعارات، وبعدين اعمل ريفريش.', ok: 'تمام',
      pDone: 'تمام! الإشعارات اتفعّلت 🔔', pFail: 'مقدرناش نفعّل الإشعارات.', joined: 'عضو منذ', posts: 'رسالة', student: 'طالب', noBio: 'لسه ماكتبش نبذة.', close: 'إغلاق', adminB: 'الإدارة', ownerB: 'المالك',
      e_net: 'مشكلة في الاتصال، جرّب تاني.', e_server: 'حصلت مشكلة عندنا، جرّب بعد شوية.', e_notfound: 'مش موجود.', now: 'الآن', ago: (n, u) => `منذ ${n} ${u}`, m: 'د', h: 'س', d: 'يوم' },
    en: { brand: 'ERU Hub', login: 'Sign in', account: 'My account', admin: 'Admin panel', logout: 'Sign out', news: 'Latest news', newsEmpty: 'No news yet 🌱', notif: 'Turn on notifications',
      pTitle: 'Turn on notifications', pDesc: 'Get important news and new Drive files instantly, without opening the site.', pOn: 'Turn on', pLater: 'Not now',
      pIos: 'On iPhone: install the site as an app first (use the card above), then open it from the icon and turn notifications on.', pDenied: 'Notifications are blocked in your browser settings. Allow them for this site, then refresh.', ok: 'Got it',
      pDone: 'Done! Notifications are on 🔔', pFail: 'Could not turn notifications on.', joined: 'Member since', posts: 'messages', student: 'Student', noBio: 'No bio yet.', close: 'Close', adminB: 'Admin', ownerB: 'Owner',
      e_net: 'Connection problem, try again.', e_server: 'Something went wrong, try again later.', e_notfound: 'Not found.', now: 'now', ago: (n, u) => `${n}${u} ago`, m: 'm', h: 'h', d: 'd' }
  };
  const t = k => TX[L()][k];
  const ago = ts => { const s = Math.max(0, (Date.now() - ts) / 1000 | 0); if (s < 60) return t('now'); const m = s / 60 | 0; if (m < 60) return t('ago')(m, t('m')); const h = m / 60 | 0; if (h < 24) return t('ago')(h, t('h')); return t('ago')(h / 24 | 0, t('d')); };
  const starSvg = (id = '') => { const pts = []; for (let i = 0; i < 16; i++) { const r = i % 2 ? 6.2 : 14.5, a = Math.PI * i / 8 - Math.PI / 2; pts.push((16 + r * Math.cos(a)).toFixed(2) + ',' + (16 + r * Math.sin(a)).toFixed(2)); }
    return `<svg class="e-star" viewBox="0 0 32 32" aria-hidden="true"><defs><linearGradient id="sg${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff6b78"/><stop offset="1" stop-color="#c4121f"/></linearGradient></defs><polygon points="${pts.join(' ')}" fill="url(#sg${id})"/><circle cx="16" cy="16" r="3" fill="#fff" opacity=".85"/></svg>`; };

  /* ---------- session ---------- */
  const token = () => LS.get('eru_token', '');
  const user = () => (token() ? LS.get('eru_user', null) : null);
  let authRevision = 0;
  const authChanged = () => { authRevision++; document.dispatchEvent(new CustomEvent('eru:auth')); };
  function setSession(tok, u) { authRevision++; LS.set('eru_token', tok); LS.set('eru_user', u); document.dispatchEvent(new CustomEvent('eru:auth')); }
  function clearSession() { authRevision++; LS.del('eru_token'); LS.del('eru_user'); document.dispatchEvent(new CustomEvent('eru:auth')); }
  function setUser(u) { LS.set('eru_user', u); document.dispatchEvent(new CustomEvent('eru:auth')); }
  // Keep other tabs in sync without treating language/config storage as authentication changes.
  window.addEventListener('storage', e => {
    if (e.key === 'eru_token' && e.oldValue !== e.newValue) {
      authChanged();
      // Page-level private state (DM threads, profile forms, admin panels) is not reusable across accounts.
      location.reload();
      return;
    }
    if (e.key === 'eru_user') authChanged();
  });
  const staleAuthError = () => { const e = new Error('stale_session'); e.code = 'stale_session'; e.status = 409; return e; };

  async function api(path, body) {
    if (!API) { const e = new Error('noapi'); e.code = 'noapi'; throw e; }
    const requestToken = token(), requestRevision = authRevision;
    let res;
    try { res = await fetch(API + path, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=UTF-8' }, body: JSON.stringify({ ...(body || {}), t: requestToken || undefined }) }); }
    catch (_) { const e = new Error('net'); e.code = 'net'; throw e; }
    let j = null; try { j = await res.json(); } catch (_) {}
    // Never let an old account's response update current UI/cache or clear a newer session.
    if (requestRevision !== authRevision || requestToken !== token()) throw staleAuthError();
    if (!res.ok) {
      const e = new Error((j && j.error) || 'server'); e.code = e.message; e.data = j || {}; e.status = res.status;
      if (res.status === 401 && requestToken && path !== '/api/auth/login' && token() === requestToken && requestRevision === authRevision) { clearSession(); location.reload(); }
      throw e;
    }
    return j;
  }
  async function refreshMe() {
    if (!token()) return null;
    try { const r = await api('/api/me'); LS.set('eru_user', r.user); document.dispatchEvent(new CustomEvent('eru:auth')); return r.user; } catch (_) { return user(); }
  }
  async function config() {
    const c = LS.get('eru_cfg', null);
    if (c && Date.now() - c.at < 300000 && c.v) return c.v;
    try { const v = await api('/api/config'); LS.set('eru_cfg', { at: Date.now(), v }); return v; } catch (_) { return c ? c.v : {}; }
  }
  const errMsg = (e, extra) => (extra && extra[e.code]) || t('e_' + e.code) || t('e_server');
  const nextParam = () => { const n = new URLSearchParams(location.search).get('next') || ''; return /^[A-Za-z0-9_\-./?=&%]{0,200}$/.test(n) && !n.startsWith('//') && !n.includes('..') ? n : ''; };
  const goLogin = next => { location.href = 'account.html?next=' + encodeURIComponent(next || (location.pathname.split('/').pop() || 'index.html') + location.search); };

  /* ---------- toast ---------- */
  let toastEl, toastT;
  function toast(msg, bad) {
    if (!toastEl) { toastEl = document.createElement('div'); toastEl.className = 'e-toast'; toastEl.setAttribute('role', 'status'); document.body.appendChild(toastEl); }
    toastEl.textContent = msg; toastEl.classList.toggle('bad', !!bad); toastEl.classList.add('on');
    clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.remove('on'), 3400);
  }

  /* Only allow same-origin relative links or explicit HTTPS destinations. */
  function safeHref(value) {
    const raw = String(value == null ? '' : value).trim();
    if (!raw || raw.startsWith('//') || /[\u0000-\u001f\u007f]/.test(raw)) return '';
    try {
      const absoluteHttps = /^https:\/\//i.test(raw);
      if (/^[a-z][a-z0-9+.-]*:/i.test(raw) && !absoluteHttps) return '';
      const url = new URL(raw, location.href);
      if (url.username || url.password) return '';
      if (absoluteHttps) return url.protocol === 'https:' ? url.href : '';
      return url.origin === location.origin ? url.pathname + url.search + url.hash : '';
    } catch (_) { return ''; }
  }

  /* ---------- avatars ---------- */
  const hueOf = s => { let h = 0; for (const ch of String(s)) h = (h * 31 + ch.codePointAt(0)) % 360; return h; };
  function avatar(u, size = 40, extra = '') {
    const adm = u && (u.role === 'admin' || u.role === 'owner' || u.admin);
    const avatarHref = u && u.avatar ? safeHref(u.avatar) : '';
    const img = avatarHref ? `<img src="${esc(avatarHref)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : '';
    const init = (u && u.name ? [...String(u.name).trim()][0] : '?') || '?';
    return `<span class="e-av${adm ? ' adm' : ''} ${extra}" style="--s:${size}px;--h:${hueOf((u && (u.username || u.name)) || 'x')}">${esc(init)}${img}</span>`;
  }
  const badge = u => (u && (u.owner || u.role === 'owner')) ? `<span class="e-badge owner">👑 ${t('ownerB')}</span>` : (u && (u.admin || u.role === 'admin')) ? `<span class="e-badge admin">🛡️ ${t('adminB')}</span>` : '';

  /* ---------- popovers ---------- */
  let openPop = null;
  function closePop() { if (openPop) { openPop.remove(); openPop = null; } }
  function popover(anchor, html, cls = '') {
    closePop();
    const p = document.createElement('div'); p.className = 'e-pop ' + cls; p.innerHTML = html; document.body.appendChild(p);
    const r = anchor.getBoundingClientRect(), pw = p.offsetWidth, rtl = document.documentElement.dir === 'rtl';
    let left = rtl ? r.right - pw : r.left; left = Math.min(Math.max(8, left), innerWidth - pw - 8);
    p.style.top = (r.bottom + scrollY + 8) + 'px'; p.style.left = (left + scrollX) + 'px'; openPop = p; return p;
  }
  document.addEventListener('click', e => { if (openPop && !openPop.contains(e.target) && !e.target.closest('[data-pop]')) closePop(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closePop(); });

  /* ---------- push notifications ---------- */
  const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = () => (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
  const u8 = b64 => { const s = atob(b64.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64.length + 3) % 4)); return Uint8Array.from(s, c => c.charCodeAt(0)); };
  async function swReg() {
    if (!('serviceWorker' in navigator)) return null;
    try { await navigator.serviceWorker.register('sw.js'); } catch (_) {}
    return navigator.serviceWorker.ready;
  }
  const push = {
    supported: () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window,
    async state() {
      const c = await config();
      if (!c.push || !API) return 'off';
      if (isIOS() && !standalone()) return 'needs-install';
      if (!this.supported()) return 'unsupported';
      if (Notification.permission === 'denied') return 'denied';
      if (Notification.permission === 'granted') { const r = await swReg(); const s = r && await r.pushManager.getSubscription(); return s ? 'on' : 'granted'; }
      return 'default';
    },
    async subscribeNow(topics) {
      const c = await config(), reg = await swReg();
      let sub = await reg.pushManager.getSubscription();
      const subscribe = () => reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: u8(c.vapid) });
      if (!sub) { try { sub = await subscribe(); } catch (e) { const old = await reg.pushManager.getSubscription(); if (old) await old.unsubscribe(); sub = await subscribe(); } }
      await api('/api/push/subscribe', { sub: sub.toJSON(), topics });
      LS.set('eru_push_on', 1); return sub;
    },
    async enable(topics) {
      if (Notification.permission !== 'granted') { const p = await Notification.requestPermission(); if (p !== 'granted') throw Object.assign(new Error('denied'), { code: 'denied' }); }
      return this.subscribeNow(topics);
    },
    async disable() {
      const r = await swReg(), s = r && await r.pushManager.getSubscription();
      if (s) { try { await api('/api/push/unsubscribe', { endpoint: s.endpoint }); } catch (_) {} await s.unsubscribe(); }
      LS.del('eru_push_on');
    },
    async endpoint() { const r = await swReg(), s = r && await r.pushManager.getSubscription(); return s ? s.endpoint : null; },
    /* when permission was already granted, keep the server in sync (and link the device to the logged-in user) */
    async sync() { try { if ((await this.state()) === 'on' || (await this.state()) === 'granted') await this.subscribeNow(); } catch (_) {} }
  };

  /* ---------- profile ID-card ---------- */
  function photoViewer(url) {
    const safeUrl = safeHref(url);
    if (!safeUrl) return;
    const ov = document.createElement('div'); ov.className = 'e-photo'; ov.innerHTML = `<img src="${esc(safeUrl)}" alt="" referrerpolicy="no-referrer">`;
    const kill = () => { ov.remove(); document.removeEventListener('keydown', onKey, true); };
    const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); kill(); } };
    ov.onclick = kill; document.addEventListener('keydown', onKey, true); document.body.appendChild(ov);
  }
  function idCardHTML(u) {
    const adm = u.role === 'admin' || u.role === 'owner';
    const avatarUrl = u.avatar ? safeHref(u.avatar) : '';
    const d = new Date(u.joined || Date.now()), jm = d.toLocaleDateString(L() === 'ar' ? 'ar-EG' : 'en-GB', { month: 'long', year: 'numeric' });
    return `<div class="e-idcard${adm ? ' adm' : ''}"><button class="e-x" aria-label="${esc(t('close'))}">✕</button>
      <div class="banner"><i></i></div>
      <button type="button" class="av" data-photo="${esc(avatarUrl)}" style="--h:${hueOf(u.username || u.name)}" aria-label="${esc(u.name)}"><span>${esc([...u.name][0] || '?')}${avatarUrl ? `<img src="${esc(avatarUrl)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}</span></button>
      <div class="body"><h4>${esc(u.name)}</h4><div class="un">@${esc(u.username)}</div>
        <div style="margin-top:8px">${badge(u) || `<span class="e-badge me">🎓 ${t('student')}</span>`}</div>
        <p class="bio${u.bio ? '' : ' none'}">${u.bio ? esc(u.bio) : t('noBio')}</p>
        <div class="meta"><div><b>${u.posts == null ? '—' : u.posts}</b>${t('posts')}</div><div><b>${esc(jm)}</b>${t('joined')}</div></div></div>
      <div class="strip">★ ERU STUDENT HUB ★</div></div>`;
  }
  function showCard(u, anchor) {
    const ov = document.createElement('div'); ov.className = 'e-ov'; ov.innerHTML = idCardHTML(u); document.body.appendChild(ov);
    const card = ov.firstElementChild, kill = () => { ov.remove(); document.removeEventListener('keydown', onKey); };
    const onKey = e => { if (e.key === 'Escape' && !document.querySelector('.e-photo')) kill(); };
    document.addEventListener('keydown', onKey);
    ov.addEventListener('click', e => { if (e.target === ov || e.target.closest('.e-x')) kill(); const p = e.target.closest('[data-photo]'); if (p && p.dataset.photo) photoViewer(p.dataset.photo); });
    if (anchor && !RM && card.animate) {
      const r = anchor.getBoundingClientRect(), c = card.getBoundingClientRect();
      card.animate([{ transform: `translate(${r.left + r.width / 2 - (c.left + c.width / 2)}px,${r.top + r.height / 2 - (c.top + c.height / 2)}px) scale(.15)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 520, easing: 'cubic-bezier(.3,1.35,.4,1)' });
    }
    if (!RM) ov.addEventListener('pointermove', e => { const r = card.getBoundingClientRect(), nx = ((e.clientX - r.left) / r.width - .5) * 2, ny = ((e.clientY - r.top) / r.height - .5) * 2; card.style.transform = `perspective(900px) rotateY(${Math.max(-1, Math.min(1, nx)) * 8}deg) rotateX(${-Math.max(-1, Math.min(1, ny)) * 8}deg)`; });
    return card;
  }
  async function openProfile(id, anchor) {
    try { const r = await api('/api/user', { id }); showCard(r.user, anchor); } catch (e) { toast(errMsg(e), true); }
  }

  /* ---------- header bar ---------- */
  let bar = null, bellBtn = null;
  const NEWS_SEEN = 'eru_news_seen';
  async function paintBell() {
    if (!bellBtn) return;
    try {
      const r = await api('/api/news'), seen = LS.get(NEWS_SEEN, 0);
      let nr = { items: [] };
      if (token()) { try { nr = await api('/api/notifications'); } catch (_) {} }
      const items = Array.isArray(r.items) ? r.items : [];
      const notices = Array.isArray(nr.items) ? nr.items : [];
      bellBtn._items = items; bellBtn._notices = notices;
      const unreadNews = items.filter(i => i.id > seen).length;
      const unreadNotices = notices.filter(i => !i.readAt).length;
      bellBtn.querySelector('.e-dot') && bellBtn.querySelector('.e-dot').remove();
      const n = unreadNews + unreadNotices;
      if (n) bellBtn.insertAdjacentHTML('beforeend', '<span class="e-dot">' + (n > 9 ? '9+' : n) + '</span>');
    } catch (_) {}
  }
  function openNews() {
    const items = bellBtn._items || [], notices = bellBtn._notices || [], seen = LS.get(NEWS_SEEN, 0);
    const noticeTitle = L() === 'ar' ? 'إشعاراتك' : 'Your notifications';
    const allLabel = L() === 'ar' ? 'تحديد الكل كمقروء' : 'Mark all as read';
    const noticeHtml = notices.length
      ? notices.map(i => { const href = safeHref(i.url) || '#'; return '<a class="item' + (!i.readAt ? ' new' : '') + '" data-notice="' + Number(i.id) + '" href="' + esc(href) + '"><b>' + esc(i.title) + '</b>' + (i.body ? '<p>' + esc(i.body) + '</p>' : '') + '<small>' + ago(i.createdAt) + '</small></a>'; }).join('')
      : '<div class="empty">' + (L() === 'ar' ? 'لا توجد إشعارات.' : 'No notifications.') + '</div>';
    const newsHtml = items.length
      ? items.map(i => { const href = safeHref(i.url); return '<a class="item' + (i.id > seen ? ' new' : '') + '" ' + (href ? 'href="' + esc(href) + '" target="_blank" rel="noopener noreferrer"' : 'href="#" onclick="return false"') + '><b>' + esc(i.title) + '</b><p>' + esc(i.body) + '</p><small>' + ago(i.ts) + '</small></a>'; }).join('')
      : '<div class="empty">' + t('newsEmpty') + '</div>';
    const html = '<div class="e-news"><b style="display:block;padding:8px 12px 6px">' + noticeTitle + '</b>' +
      (notices.some(i => !i.readAt) ? '<button type="button" class="e-mi" id="e-notice-all">' + allLabel + '</button>' : '') +
      noticeHtml + '<hr><b style="display:block;padding:8px 12px 6px">' + t('news') + '</b>' + newsHtml + '</div>';
    const p = popover(bellBtn, html, 'news');
    p.querySelectorAll('[data-notice]').forEach(a => {
      a.onclick = async e => {
        e.preventDefault();
        const id = Number(a.getAttribute('data-notice')), href = a.getAttribute('href');
        try { await api('/api/notifications/read', { id }); } catch (_) {}
        if (href && href !== '#') location.href = href;
        else { await paintBell(); openNews(); }
      };
    });
    const markAll = p.querySelector('#e-notice-all');
    if (markAll) markAll.onclick = async () => {
      try { await api('/api/notifications/read', { all: true }); } catch (_) {}
      await paintBell(); openNews();
    };
    if (items.length) { LS.set(NEWS_SEEN, items[0].id); }
    paintBell();
  }
  function paintBar() {
    if (!bar) return;
    const u = user(), slot = bar.querySelector('#e-slot'); if (!slot) return;
    const isAdm = u && (u.role === 'admin' || u.role === 'owner');
    slot.innerHTML =
      (u ? `<a class="e-iconbtn" href="chat.html" title="${L() === 'ar' ? 'الرسائل الخاصة' : 'Private messages'}" aria-label="${L() === 'ar' ? 'الرسائل الخاصة' : 'Private messages'}">💬</a>` : '') +
      (isAdm ? `<a class="e-iconbtn shield" href="admin.html" title="${esc(t('admin'))}" aria-label="${esc(t('admin'))}">🛡️</a>` : '') +
      (u ? `<button type="button" class="e-chip" data-pop id="e-user" aria-haspopup="true">${avatar(u, 34)}<span class="n">${esc(u.name)}</span></button>`
         : `<a class="e-login" href="account.html?next=${encodeURIComponent((location.pathname.split('/').pop() || 'index.html') + location.search)}">🔑 ${t('login')}</a>`);
    const ub = slot.querySelector('#e-user');
    if (ub) ub.onclick = () => {
      const p = popover(ub, `<div class="who">${avatar(u, 44)}<div><b>${esc(u.name)}</b>${badge(u)}<small>@${esc(u.username)}</small></div></div><hr>
        <a href="me.html">👤 ${t('account')}</a>${isAdm ? `<a href="admin.html">🛡️ ${t('admin')}</a>` : ''}<hr><button class="e-mi" id="e-out">🚪 ${t('logout')}</button>`);
      p.querySelector('#e-out').onclick = async () => { closePop(); await push.disable().catch(() => {}); try { await api('/api/auth/logout'); } catch (_) {} clearSession(); location.replace('account.html'); };
    };
  }
  function mountBar(opts = {}) {
    bar = document.querySelector('.bar, .e-bar');
    const lg = document.getElementById('lang');
    if (!bar) { bar = document.createElement('div'); (document.querySelector('.wrap, .e-wrap') || document.body).prepend(bar); }
    bar.className = 'e-bar bar'; bar.style.justifyContent = 'initial';
    const brand = `<a class="e-brand" href="index.html" aria-label="ERU Hub">${starSvg('b')}<b>${t('brand')}</b></a>`;
    bar.innerHTML = brand + '<span class="e-sp"></span><button type="button" class="e-iconbtn" id="e-bell" data-pop aria-label="' + esc(t('news')) + '">🔔</button><span id="e-slot" style="display:contents"></span>';
    if (lg) bar.appendChild(lg);                  // the home page already owns the language button: move it in, keep its behaviour
    bellBtn = bar.querySelector('#e-bell'); bellBtn.onclick = () => (openPop ? closePop() : openNews());
    const staff = document.getElementById('staffLink'); const paintStaff = () => { if (staff) staff.textContent = '🛡️ ' + (L() === 'ar' ? 'الإدارة' : 'Staff'); };
    paintStaff(); if (lg) lg.addEventListener('click', () => setTimeout(() => { paintStaff(); paintBar(); }, 0));
    paintBar(); paintBell();
    document.addEventListener('eru:auth', paintBar);
    setInterval(() => { if (document.visibilityState === 'visible') paintBell(); }, 120000);
    if (token()) refreshMe();
  }

  /* ---------- notification prompt (home page) ---------- */
  let promptClosed = false;
  async function paintPrompt(box) {
    const st = await push.state();
    if (promptClosed || st === 'off' || st === 'on' || st === 'unsupported') { box.innerHTML = ''; if (st === 'granted') await push.sync(); return; }
    if (st === 'granted') { await push.sync(); box.innerHTML = ''; return; }
    const actions = st === 'default' ? `<button type="button" class="e-btn" id="e-pon">${t('pOn')}</button><button type="button" class="no" id="e-plater">${t('pLater')}</button>` : `<button type="button" class="no" id="e-plater">${t('ok')}</button>`;
    box.innerHTML = `<section class="e-prompt bell" aria-live="polite"><h3><span class="ico">🔔</span>${t('pTitle')}</h3><p>${st === 'needs-install' ? t('pIos') : st === 'denied' ? t('pDenied') : t('pDesc')}</p><div class="row">${actions}</div></section>`;
    const later = box.querySelector('#e-plater'); if (later) later.onclick = () => { promptClosed = true; box.innerHTML = ''; };
    const on = box.querySelector('#e-pon');
    if (on) on.onclick = async () => {
      on.classList.add('load'); on.disabled = true;
      try { await push.enable(); box.innerHTML = ''; toast(t('pDone')); try { await api('/api/push/test'); } catch (_) {} }
      catch (e) { on.classList.remove('load'); on.disabled = false; if (e.code === 'denied') { box.querySelector('p').textContent = t('pDenied'); on.remove(); } else toast(errMsg(e) || t('pFail'), true); }
    };
  }
  function mountPrompts(box) {
    paintPrompt(box);
    document.addEventListener('eru:auth', () => { if (token()) push.sync(); });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') paintPrompt(box); });
    const lg = document.getElementById('lang'); if (lg) lg.addEventListener('click', () => setTimeout(() => paintPrompt(box), 0));
  }

  window.ERU = { idCardHTML, api, config, user, token, setSession, setUser, clearSession, refreshMe, toast, esc, t, L, ago, avatar, badge, hueOf, starSvg, popover, closePop, push, openProfile, showCard, photoViewer, mountBar, mountPrompts, goLogin, nextParam, errMsg, LS, API, isIOS, standalone };
  if (document.body && document.body.classList.contains('e-page')) document.documentElement.classList.add('e-html');
  if (token()) setTimeout(() => push.sync(), 1500);
})();
