/* ERU Hub — Voice Wall (حيط الأفكار): رسالة واحدة لكل حاجة، ريأكشنز، ردود باقتباس، بلاغات، ورسايل خاصة للإدارة */
(() => {
  'use strict';
  const CFG = Object.assign({ API: '', TURNSTILE: '' }, window.VOICE_CONFIG || {});
  const root = document.getElementById('voice');
  if (!root || !CFG.API) return;                       // مفيش API متظبط = القسم مخفي
  const API = CFG.API.replace(/\/+$/, '');

  /* ───────── نصوص ───────── */
  const V = {
    ar: {
      title: 'صوت طلاب ERU', lead: 'اكتب اقتراح أو شكوى أو سؤال أو رأي. زمايلك بيتفاعلوا وبيردوا، والإدارة بتتابع كل حاجة.',
      ph: 'اكتب هنا… وانت مجهول تماماً', idea: '💡 اقتراح', complaint: '😤 شكوى', question: '❓ سؤال', opinion: '💭 رأي',
      priv: '🔒 خاصة: تتبعت للإدارة بس', send: 'إرسال', rules: 'كل رسالة بتتراجع قبل ما تظهر. ممنوع الإساءة والروابط وأرقام التليفونات، والمسؤولية على اللي بينشر.',
      sortNew: '🕒 الأحدث', sortTop: '🔥 الأكثر تفاعلاً', all: 'الكل', inbox: '📬 رسايلي', empty: 'لسه مفيش رسايل هنا. كن أول واحد يكتب ✨',
      reply: '💬 رد', replies: n => '💬 ' + n, report: '⚑ إبلاغ', react: '😊', official: 'الإدارة', adminReply: 'رد الإدارة', you: 'انت', pinned: '📌 مثبّتة',
      prog: { review: '👀 بيتدرس', done: '✅ اتنفّذ', rejected: '❌ مرفوض' }, replyPh: 'اكتب ردك…', replyTo: 'ترد على', newN: n => `↑ ${n} رسايل جديدة، اضغط للتحديث`,
      more: 'عرض المزيد', fail: 'تعذّر التحميل، اتأكد من النت', retry: 'حاول تاني', nickPh: 'اسمك المستعار', shuffle: 'غيّر الشكل والاسم',
      sentPending: '✅ وصلتنا! هتظهر بعد مراجعة الإدارة', sentPrivate: '🔒 اتبعتت للإدارة بس، هتلاقي الرد في «رسايلي»',
      replyOk: '✅ تم الرد', replyPending: '⏳ رديك محتاج مراجعة قبل ما يظهر', reportT: 'إبلاغ عن الرسالة', reportOk: '✅ وصلنا البلاغ، شكراً',
      reasons: { abuse: '🤬 إساءة', spam: '📢 سبام', personal: '🪪 بيانات شخصية', other: '❔ حاجة تانية' },
      inboxT: 'رسايلي', inboxEmpty: 'مبعتّش رسايل من الجهاز ده لسه.', st: { pending: '⏳ قيد المراجعة', approved: '✅ ظاهرة للكل', hidden: '🙈 مخفية' },
      privChip: '🔒 خاصة', del: '🗑 مسح', delSure: 'اضغط تاني للتأكيد', deleted: 'اتمسحت', close: 'إغلاق', now: 'دلوقتي',
      err: { slow: 'براحة شوية! استنى كام دقيقة وجرّب', dup: 'الرسالة دي اتبعتت قبل كده', short: 'الرسالة قصيرة أوي', long: 'الرسالة طويلة (الحد 600 حرف)', blocked: 'مش مسموح ليك بالكتابة', captcha: 'فشل التحقق، حدّث الصفحة وجرّب', net: 'مفيش اتصال، جرّب تاني', not_found: 'الرسالة دي مبقتش موجودة', server: 'في مشكلة عندنا، جرّب بعد شوية' },
      tags: { idea: 'اقتراح', complaint: 'شكوى', question: 'سؤال', opinion: 'رأي' }, loc: 'ar-EG',
    },
    en: {
      title: 'ERU Student Voice', lead: 'Write a suggestion, complaint, question or opinion. Classmates react and reply, and the admins read everything.',
      ph: 'Write here… you stay fully anonymous', idea: '💡 Suggestion', complaint: '😤 Complaint', question: '❓ Question', opinion: '💭 Opinion',
      priv: '🔒 Private: sent to the admins only', send: 'Send', rules: 'Every message is reviewed before it appears. No abuse, links or phone numbers. You are responsible for what you post.',
      sortNew: '🕒 Latest', sortTop: '🔥 Most active', all: 'All', inbox: '📬 My messages', empty: 'Nothing here yet. Be the first to write ✨',
      reply: '💬 Reply', replies: n => '💬 ' + n, report: '⚑ Report', react: '😊', official: 'Admin', adminReply: 'Admin reply', you: 'You', pinned: '📌 Pinned',
      prog: { review: '👀 Under review', done: '✅ Done', rejected: '❌ Declined' }, replyPh: 'Write your reply…', replyTo: 'Replying to', newN: n => `↑ ${n} new messages, tap to refresh`,
      more: 'Show more', fail: 'Couldn’t load, check your connection', retry: 'Try again', nickPh: 'Your nickname', shuffle: 'Shuffle look & name',
      sentPending: '✅ Received! It will show up after admin review', sentPrivate: '🔒 Sent to the admins only. Replies appear in “My messages”',
      replyOk: '✅ Reply posted', replyPending: '⏳ Your reply needs a quick review first', reportT: 'Report this message', reportOk: '✅ Report received, thank you',
      reasons: { abuse: '🤬 Abuse', spam: '📢 Spam', personal: '🪪 Personal info', other: '❔ Something else' },
      inboxT: 'My messages', inboxEmpty: 'You haven’t sent anything from this device yet.', st: { pending: '⏳ In review', approved: '✅ Public', hidden: '🙈 Hidden' },
      privChip: '🔒 Private', del: '🗑 Delete', delSure: 'Tap again to confirm', deleted: 'Deleted', close: 'Close', now: 'just now',
      err: { slow: 'Slow down a little, try again in a few minutes', dup: 'You already sent this message', short: 'Message is too short', long: 'Message is too long (600 max)', blocked: 'You can’t post here', captcha: 'Verification failed, refresh and retry', net: 'No connection, try again', not_found: 'That message no longer exists', server: 'Something went wrong, try later' },
      tags: { idea: 'Suggestion', complaint: 'Complaint', question: 'Question', opinion: 'Opinion' }, loc: 'en-GB',
    },
  };
  const REACTS = ['👍', '❤️', '😂', '😮', '😢', '🙏'], TAGS = ['idea', 'complaint', 'question', 'opinion'], REASONS = ['abuse', 'spam', 'personal', 'other'];
  const ANIMALS = [['🦊', 'ثعلب', 'm', 'Fox'], ['🐼', 'باندا', 'f', 'Panda'], ['🦁', 'أسد', 'm', 'Lion'], ['🐯', 'نمر', 'm', 'Tiger'], ['🐧', 'بطريق', 'm', 'Penguin'], ['🦉', 'بومة', 'f', 'Owl'], ['🐬', 'دولفين', 'm', 'Dolphin'], ['🐙', 'أخطبوط', 'm', 'Octopus'], ['🦋', 'فراشة', 'f', 'Butterfly'], ['🐢', 'سلحفاة', 'f', 'Turtle'], ['🦅', 'نسر', 'm', 'Eagle'], ['🐺', 'ذئب', 'm', 'Wolf'], ['🐨', 'كوالا', 'f', 'Koala'], ['🦄', 'يونيكورن', 'm', 'Unicorn'], ['🐸', 'ضفدع', 'm', 'Frog'], ['🦈', 'قرش', 'm', 'Shark']];
  const ADJ = [['هادي', 'هادية', 'Calm'], ['شاطر', 'شاطرة', 'Smart'], ['جريء', 'جريئة', 'Bold'], ['مرح', 'مرحة', 'Cheerful'], ['نشيط', 'نشيطة', 'Active'], ['ذكي', 'ذكية', 'Clever'], ['طيب', 'طيبة', 'Kind'], ['سريع', 'سريعة', 'Swift'], ['مبدع', 'مبدعة', 'Creative'], ['متفائل', 'متفائلة', 'Hopeful']];

  /* ───────── أدوات ───────── */
  const L = () => (typeof lang !== 'undefined' && lang === 'en') ? 'en' : 'ar';
  const T = () => V[L()];
  const store = { get(k) { try { return localStorage.getItem(k); } catch (_) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (_) {} } };
  const toast = m => (typeof window.say === 'function' ? window.say(m) : alert(m));
  const el = (tag, props, ...kids) => {
    const e = document.createElement(tag);
    if (props) for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v; else if (k === 'style') e.style.cssText = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(c));
    return e;
  };
  let DEV = store.get('eru_dev');
  if (!DEV || !/^[A-Za-z0-9_-]{16,64}$/.test(DEV)) {
    DEV = 'd' + (crypto.randomUUID ? crypto.randomUUID().replace(/-/g, '') : Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2) + Date.now().toString(36));
    store.set('eru_dev', DEV);
  }
  async function api(path, { method = 'GET', body } = {}) {
    let r, j = null;
    try {
      r = await fetch(API + path, { method, headers: { 'X-Device': DEV, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    } catch (_) { throw Object.assign(new Error('net'), { code: 'net' }); }
    try { j = await r.json(); } catch (_) {}
    if (!r.ok) throw Object.assign(new Error('api'), { code: (j && j.error) || 'server', status: r.status });
    return j;
  }
  const errMsg = e => T().err[e && e.code] || T().err.server;
  function ago(ts) {
    const s = Math.round((Date.now() - ts) / 1000), t = T();
    if (s < 45) return t.now;
    const rtf = new Intl.RelativeTimeFormat(t.loc, { numeric: 'auto' });
    if (s < 3600) return rtf.format(-Math.round(s / 60), 'minute');
    if (s < 86400) return rtf.format(-Math.round(s / 3600), 'hour');
    if (s < 2592000) return rtf.format(-Math.round(s / 86400), 'day');
    return new Date(ts).toLocaleDateString(t.loc, { day: 'numeric', month: 'short', year: 'numeric' });
  }

  /* ───────── الهوية المجهولة ───────── */
  let ident;
  try { ident = JSON.parse(store.get('eru_ident')); } catch (_) {}
  const rnd = n => Math.floor(Math.random() * n);
  if (!ident || !ANIMALS[ident.a] || !ADJ[ident.j]) ident = { a: rnd(ANIMALS.length), j: rnd(ADJ.length), hue: rnd(360), custom: '' };
  const saveIdent = () => store.set('eru_ident', JSON.stringify(ident));
  const autoNick = () => { const an = ANIMALS[ident.a], ad = ADJ[ident.j]; return L() === 'en' ? `${ad[2]} ${an[3]}` : `${an[1]} ${ad[an[2] === 'f' ? 1 : 0]}`; };
  const myNick = () => (ident.custom && ident.custom.trim()) || autoNick();

  /* ───────── كابتشا Turnstile (اختياري) ───────── */
  let tsId = null, tsTok = null;
  function initCaptcha(box) {
    if (!CFG.TURNSTILE) return;
    const go = () => { try { tsId = turnstile.render(box, { sitekey: CFG.TURNSTILE, appearance: 'interaction-only', callback: t => { tsTok = t; }, 'expired-callback': () => { tsTok = null; }, 'error-callback': () => { tsTok = null; } }); } catch (_) {} };
    if (window.turnstile) return go();
    const s = document.createElement('script'); s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'; s.async = true; s.onload = go; document.head.append(s);
  }
  async function getToken() {
    if (!CFG.TURNSTILE) return undefined;
    for (let i = 0; i < 50 && !tsTok; i++) await new Promise(r => setTimeout(r, 200));
    return tsTok || undefined;
  }
  const spendToken = () => { tsTok = null; try { if (tsId !== null) turnstile.reset(tsId); } catch (_) {} };

  /* ───────── الحالة ───────── */
  const S = { sort: 'new', tag: '', next: null, loading: false, latest: 0, polls: 0, newCount: 0, ctag: 'opinion', priv: false, mine: [] };
  const reg = new Map();   // id → { m, card }
  let ui = {};

  /* ───────── بناء الهيكل ───────── */
  function build() {
    const ta = el('textarea', { class: 'v-ta', maxlength: 600, rows: 4, id: 'v-ta' });
    const cnt = el('span', { class: 'v-cnt' }, '0/600');
    const nick = el('input', { class: 'v-nick', maxlength: 24, autocomplete: 'off' });
    const av = el('button', { type: 'button', class: 'v-av' });
    const tagBox = el('div', { class: 'v-tags', role: 'group' });
    const privBtn = el('button', { type: 'button', class: 'v-chip lock', 'aria-pressed': 'false' });
    const sendBtn = el('button', { type: 'button', class: 'btn open v-send' });
    const capBox = el('div', { class: 'v-cap' });
    const rules = el('p', { class: 'v-rules' });
    ui = { ta, cnt, nick, av, tagBox, privBtn, sendBtn, rules, capBox };

    ta.addEventListener('input', () => { cnt.textContent = `${ta.value.length}/600`; cnt.classList.toggle('warn', ta.value.length > 540); });
    ta.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') submit(); });
    nick.addEventListener('input', () => { ident.custom = nick.value; saveIdent(); });
    av.addEventListener('click', () => { ident = { a: rnd(ANIMALS.length), j: rnd(ADJ.length), hue: rnd(360), custom: '' }; saveIdent(); paintMe(); });
    privBtn.addEventListener('click', () => { S.priv = !S.priv; privBtn.setAttribute('aria-pressed', S.priv); });
    sendBtn.addEventListener('click', submit);
    for (const k of TAGS) tagBox.append(el('button', { type: 'button', class: 'v-chip', 'data-tag': k, 'aria-pressed': k === S.ctag, onclick: () => { S.ctag = k; paintTags(); } }));

    const box = el('div', { class: 'v-glass v-box' },
      el('div', { class: 'v-me' }, av, el('div', { style: 'flex:1;min-width:0' }, nick, el('div', { class: 'v-hint', id: 'v-hint' }))),
      ta, tagBox,
      el('div', { class: 'v-row' }, privBtn, el('div', { style: 'display:flex;gap:10px;align-items:center;flex:1;justify-content:flex-end' }, cnt, sendBtn)),
      capBox, rules);

    ui.sortNew = el('button', { type: 'button', class: 'v-chip on', onclick: () => setSort('new') });
    ui.sortTop = el('button', { type: 'button', class: 'v-chip', onclick: () => setSort('top') });
    ui.filters = el('div', { class: 'v-tools' }, ui.sortNew, ui.sortTop, el('span', { style: 'width:6px' }));
    ui.filterBtns = [''].concat(TAGS).map(k => { const b = el('button', { type: 'button', class: 'v-chip' + (k === '' ? ' on' : ''), 'data-f': k, onclick: () => setTag(k) }); ui.filters.append(b); return b; });
    ui.inboxBtn = el('button', { type: 'button', class: 'v-chip v-inbox', onclick: openInbox }, el('span', { id: 'v-inb' }), ui.badge = el('b', { class: 'v-badge', hidden: true }));
    ui.newBar = el('button', { type: 'button', class: 'v-new', hidden: true, onclick: () => { ui.newBar.hidden = true; loadFeed(true); } });
    ui.list = el('div', { class: 'v-list', 'aria-live': 'polite' });
    ui.more = el('button', { type: 'button', class: 'btn ghost v-more', hidden: true, onclick: () => loadFeed(false) });

    ui.h2 = el('h2');
    ui.lead = el('p', { class: 'v-lead' });
    root.replaceChildren(ui.h2, ui.lead, box, el('div', { class: 'v-bar' }, ui.filters, ui.inboxBtn), ui.newBar, ui.list, ui.more);
    initCaptcha(capBox);
    buildDialogs();
  }

  function paintTags() {
    const t = T();
    ui.tagBox.querySelectorAll('[data-tag]').forEach(b => { b.textContent = t[b.dataset.tag]; b.setAttribute('aria-pressed', b.dataset.tag === S.ctag); });
  }
  function paintMe() {
    const an = ANIMALS[ident.a];
    ui.av.textContent = an[0]; ui.av.style.setProperty('--h', ident.hue); ui.av.title = T().shuffle; ui.av.setAttribute('aria-label', T().shuffle);
    ui.nick.value = ident.custom || ''; ui.nick.placeholder = autoNick();
    document.getElementById('v-hint').textContent = '🎲 ' + T().shuffle;
  }
  function applyLang() {
    const t = T();
    root.dir = L() === 'ar' ? 'rtl' : 'ltr';
    ui.h2.textContent = '💬 ' + t.title; ui.lead.textContent = t.lead; ui.ta.placeholder = t.ph; ui.privBtn.textContent = t.priv; ui.sendBtn.textContent = t.send;
    ui.rules.textContent = t.rules; ui.sortNew.textContent = t.sortNew; ui.sortTop.textContent = t.sortTop;
    ui.filterBtns.forEach(b => { b.textContent = b.dataset.f ? t.tags[b.dataset.f] : t.all; });
    document.getElementById('v-inb').textContent = t.inbox; ui.more.textContent = t.more;
    ui.nick.setAttribute('aria-label', t.nickPh); paintTags(); paintMe(); paintDialogs();
  }

  /* ───────── الكروت ───────── */
  function paintReacts(m, card, popEmoji) {
    const box = card.querySelector(':scope > .v-act > .v-rx'); if (!box) return;
    const list = REACTS.filter(e => m.reactions[e] > 0).sort((a, b) => m.reactions[b] - m.reactions[a]);
    box.replaceChildren(...list.map(e => el('button', { type: 'button', class: 'v-r' + (m.my === e ? ' me' : '') + (e === popEmoji ? ' pop' : ''), 'aria-pressed': m.my === e, onclick: () => doReact(m, e) }, e, el('i', { text: m.reactions[e] }))));
    const total = REACTS.reduce((s, e) => s + m.reactions[e], 0);
    card.classList.toggle('hot', !m.parent && total >= 5);
  }
  function mkCard(m) {
    const t = T();
    const card = el('article', { class: 'v-glass v-card v-in' + (m.admin ? ' adm' : ''), id: 'vm-' + m.id, style: `--h:${m.hue}`, 'data-id': m.id });
    const av = el('span', { class: 'v-av sm', style: `--h:${m.hue}`, 'aria-hidden': 'true' }, m.avatar);
    const name = el('div', { class: 'v-name' }, el('span', { text: m.nick, style: 'overflow:hidden;text-overflow:ellipsis' }),
      m.admin ? el('span', { class: 'v-tag official', text: '✔ ' + (m.parent ? t.adminReply : t.official) }) : null,
      m.mine && !m.admin ? el('span', { class: 'v-tag', text: t.you }) : null,
      m.pinned ? el('span', { class: 'v-tag', text: t.pinned }) : null);
    const meta = el('div', { class: 'v-meta' }, (!m.parent && m.tag ? t.tags[m.tag] + ' · ' : ''), el('time', { text: ago(m.at) }));
    card.append(el('div', { class: 'v-hd' }, av, el('div', { class: 'v-who' }, name, meta)));
    if (m.quote) card.append(el('button', { type: 'button', class: 'v-quote', onclick: () => jump(m.quote.id) }, el('b', { text: m.quote.nick }), el('span', { text: m.quote.body })));
    card.append(el('p', { class: 'v-body', dir: 'auto', text: m.body }));
    if (m.progress && t.prog[m.progress]) card.append(el('div', null, el('span', { class: 'v-prog ' + m.progress, text: t.prog[m.progress] })));
    const act = el('div', { class: 'v-act' }, el('span', { class: 'v-rx', style: 'display:contents' }));
    const rbtn = el('button', { type: 'button', class: 'v-ic', 'aria-label': t.react, text: t.react, 'aria-haspopup': 'true' });
    rbtn.addEventListener('click', e => { e.stopPropagation(); openPicker(m, rbtn); });
    rbtn.addEventListener('mouseenter', () => { if (matchMedia('(hover:hover)').matches) hoverT = setTimeout(() => openPicker(m, rbtn), 260); });
    rbtn.addEventListener('mouseleave', () => clearTimeout(hoverT));
    act.append(rbtn, el('span', { class: 'v-sp' }));
    if (!m.parent) {
      const cbtn = el('button', { type: 'button', class: 'v-ic cc', onclick: () => toggleThread(m, card, true) });
      cbtn.textContent = m.replies ? t.replies(m.replies) : t.reply; act.append(cbtn);
    } else act.append(el('button', { type: 'button', class: 'v-ic', text: t.reply, onclick: () => replyTo(m) }));
    if (!m.mine && !m.admin) act.append(el('button', { type: 'button', class: 'v-ic', text: '⚑', title: t.report, 'aria-label': t.report, onclick: () => openReport(m) }));
    card.append(act);
    if (!m.parent) card.append(el('div', { class: 'v-thread', hidden: true }));
    paintReacts(m, card);
    reg.set(m.id, { m, card });
    attachLongPress(card, m);
    if (m.progress === 'done' && !m.parent) watchConfetti(card, m.id);
    return card;
  }
  function jump(id) {
    const r = reg.get(id); if (!r) return;
    r.card.scrollIntoView({ behavior: 'smooth', block: 'center' }); r.card.classList.remove('flash'); void r.card.offsetWidth; r.card.classList.add('flash');
  }
  const seenDone = new Set(); let io;
  function watchConfetti(card, id) {
    if (seenDone.has(id) || !('IntersectionObserver' in window) || matchMedia('(prefers-reduced-motion:reduce)').matches) return;
    io = io || new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { io.unobserve(e.target); const k = e.target.dataset.id; if (!seenDone.has(k)) { seenDone.add(k); confetti(e.target); } } }), { threshold: .6 });
    io.observe(card);
  }
  function confetti(card) {
    const box = el('div', { class: 'v-conf' }); card.append(box);
    const cols = ['#c4121f', '#e23441', '#3b6df0', '#9db9ff', '#ffd88a', '#4ade80'];
    for (let i = 0; i < 26; i++) {
      const p = el('i', { style: `background:${cols[i % cols.length]}` }); box.append(p);
      const a = (Math.random() - .5) * Math.PI * 1.4 - Math.PI / 2, d = 90 + Math.random() * 130;
      p.animate([{ transform: 'translate(0,0) rotate(0)', opacity: 1 }, { transform: `translate(${Math.cos(a) * d}px,${Math.sin(a) * d + 120}px) rotate(${Math.random() * 720}deg)`, opacity: 0 }], { duration: 1100 + Math.random() * 700, easing: 'cubic-bezier(.1,.7,.3,1)', delay: Math.random() * 150 });
    }
    setTimeout(() => box.remove(), 2200);
  }

  /* ───────── ريأكشنز ───────── */
  let pick = null, hoverT, lpT;
  function closePicker() { if (pick) { pick.remove(); pick = null; } }
  function openPicker(m, anchor) {
    closePicker();
    pick = el('div', { class: 'v-pick', role: 'menu' }, REACTS.map((e, i) => el('button', { type: 'button', role: 'menuitem', class: m.my === e ? 'cur' : '', style: `--i:${i}`, 'aria-label': e, text: e, onclick: ev => { ev.stopPropagation(); closePicker(); doReact(m, e); } })));
    document.body.append(pick);
    const r = anchor.getBoundingClientRect(), w = pick.offsetWidth, h = pick.offsetHeight;
    let x = r.left + r.width / 2 - w / 2; x = Math.max(8, Math.min(innerWidth - w - 8, x));
    let y = r.top - h - 8; if (y < 8) y = r.bottom + 8;
    pick.style.left = x + 'px'; pick.style.top = y + 'px';
  }
  document.addEventListener('click', e => { if (pick && !pick.contains(e.target)) closePicker(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closePicker(); });
  addEventListener('scroll', closePicker, { passive: true });
  function attachLongPress(card, m) {
    const body = card.querySelector(':scope > .v-body'); let sx, sy;
    body.addEventListener('pointerdown', e => {
      if (e.pointerType !== 'touch') return; sx = e.clientX; sy = e.clientY;
      lpT = setTimeout(() => { if (navigator.vibrate) navigator.vibrate(12); openPicker(m, body); }, 450);
    });
    body.addEventListener('pointermove', e => { if (Math.abs(e.clientX - sx) > 8 || Math.abs(e.clientY - sy) > 8) clearTimeout(lpT); });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(ev => body.addEventListener(ev, () => clearTimeout(lpT)));
    body.addEventListener('contextmenu', e => { if (e.pointerType === 'touch' || matchMedia('(hover:none)').matches) e.preventDefault(); });
  }
  async function doReact(m, emoji) {
    const snap = { r: { ...m.reactions }, my: m.my }, next = m.my === emoji ? null : emoji;
    if (m.my) m.reactions[m.my] = Math.max(0, m.reactions[m.my] - 1);
    if (next) m.reactions[next]++;
    m.my = next; const card = reg.get(m.id).card; paintReacts(m, card, next);
    try { const r = await api('/api/react', { method: 'POST', body: { id: m.id, emoji: next } }); m.reactions = r.reactions; m.my = r.my; paintReacts(m, card); }
    catch (e) { m.reactions = snap.r; m.my = snap.my; paintReacts(m, card); toast(errMsg(e)); }
  }

  /* ───────── الردود ───────── */
  async function toggleThread(m, card, focus) {
    const box = card.querySelector(':scope > .v-thread');
    if (!box.hidden) { box.hidden = true; return; }
    box.hidden = false; box.replaceChildren(el('div', { class: 'v-sk', style: 'height:60px' }));
    try { const r = await api('/api/replies?parent=' + m.id); renderThread(m, card, box, r.items, focus); }
    catch (e) { box.replaceChildren(el('div', { class: 'v-err', text: errMsg(e) })); }
  }
  function renderThread(m, card, box, items, focus) {
    const t = T(), list = el('div', { class: 'v-rc', style: 'gap:10px' });
    for (const x of items) { reg.delete(x.id); list.append(mkCard(x)); }
    const ta = el('textarea', { class: 'v-ta', maxlength: 600, placeholder: t.replyPh, rows: 2 });
    const rq = el('div', { class: 'v-rq', hidden: true }), btn = el('button', { type: 'button', class: 'btn open', text: t.send });
    box._quote = null; box._ta = ta; box._list = list;
    box._setQuote = rm => { box._quote = rm; rq.hidden = false; rq.replaceChildren(el('span', { text: `${t.replyTo} ${rm.nick}: ${rm.body}` }), el('button', { type: 'button', 'aria-label': t.close, text: '✕', onclick: () => { box._quote = null; rq.hidden = true; } })); ta.focus(); };
    btn.addEventListener('click', async () => {
      const text = ta.value.trim(); if (text.length < 3) return toast(t.err.short);
      btn.disabled = true;
      try {
        const cf = await getToken();
        const r = await api('/api/reply', { method: 'POST', body: { parent: m.id, quote: box._quote ? box._quote.id : undefined, body: text, nick: myNick(), avatar: ANIMALS[ident.a][0], hue: ident.hue, cf } });
        ta.value = ''; box._quote = null; rq.hidden = true;
        if (r.status === 'approved') { m.replies++; list.append(mkCard(r.message)); const cb = card.querySelector(':scope > .v-act .cc'); if (cb) cb.textContent = T().replies(m.replies); toast(t.replyOk); } else toast(t.replyPending);
      } catch (e) { toast(errMsg(e)); } finally { btn.disabled = false; spendToken(); }
    });
    box.replaceChildren(list, el('div', { class: 'v-rc' }, rq, ta, el('div', { class: 'v-rrow' }, btn)));
    if (focus) ta.focus({ preventScroll: true });
  }
  function replyTo(rm) {
    const parent = reg.get(rm.parent); if (!parent) return;
    const box = parent.card.querySelector(':scope > .v-thread');
    if (box._setQuote) box._setQuote(rm);
  }

  /* ───────── إبلاغ ───────── */
  let repDlg, repTarget, inbDlg;
  function buildDialogs() {
    const mk = (cls) => { const d = el('dialog', { class: 'v-dlg ' + (cls || '') }); d.addEventListener('click', e => { if (e.target === d) d.close(); }); document.body.append(d); return d; };
    repDlg = mk(); inbDlg = mk();
    for (const d of [repDlg, inbDlg]) d.addEventListener('close', () => {});
  }
  function dlgShell(title, body) {
    return [el('div', { class: 'v-dh' }, el('h3', { text: title }), el('button', { type: 'button', class: 'v-x', 'aria-label': T().close, text: '✕', onclick: e => e.target.closest('dialog').close() })), el('div', { class: 'v-db' }, body)];
  }
  function openReport(m) {
    repTarget = m; const t = T();
    repDlg.dir = L() === 'ar' ? 'rtl' : 'ltr';
    repDlg.replaceChildren(...dlgShell(t.reportT, el('div', { class: 'v-reasons' }, REASONS.map(k => el('button', { type: 'button', text: t.reasons[k], onclick: async () => {
      repDlg.close();
      try { await api('/api/report', { method: 'POST', body: { id: repTarget.id, reason: k } }); toast(t.reportOk); } catch (e) { toast(errMsg(e)); }
    } })))));
    repDlg.showModal();
  }
  function paintDialogs() { if (inbDlg.open) openInbox(); }

  /* ───────── رسايلي ───────── */
  const seenAdm = () => { try { return new Set(JSON.parse(store.get('eru_seen') || '[]')); } catch (_) { return new Set(); } };
  function paintBadge() {
    const seen = seenAdm(); let n = 0;
    for (const x of S.mine) for (const a of x.adminReplies) if (!seen.has(a.id)) n++;
    ui.badge.hidden = n === 0; ui.badge.textContent = n;
  }
  async function refreshMine() { try { S.mine = (await api('/api/mine')).items; paintBadge(); } catch (_) {} }
  async function openInbox() {
    const t = T(); inbDlg.dir = L() === 'ar' ? 'rtl' : 'ltr';
    inbDlg.replaceChildren(...dlgShell(t.inboxT, el('div', { class: 'v-sk', style: 'height:80px' })));
    if (!inbDlg.open) inbDlg.showModal();
    await refreshMine();
    const body = S.mine.length ? S.mine.map(x => {
      const del = el('button', { type: 'button', class: 'v-del', text: t.del });
      let armed = false;
      del.addEventListener('click', async () => {
        if (!armed) { armed = true; del.classList.add('arm'); del.textContent = t.delSure; setTimeout(() => { armed = false; del.classList.remove('arm'); del.textContent = t.del; }, 3000); return; }
        try { await api('/api/delete', { method: 'POST', body: { id: x.id } }); toast(t.deleted); const r = reg.get(x.id); if (r) { r.card.remove(); reg.delete(x.id); } openInbox(); } catch (e) { toast(errMsg(e)); }
      });
      const total = Object.values(x.reactions).reduce((a, b) => a + b, 0);
      return el('div', { class: 'v-mine' },
        el('div', { class: 'v-chips' }, el('span', { text: t.tags[x.tag] }), x.visibility === 'private' ? el('span', { text: t.privChip }) : null, el('span', { class: 'st-' + x.status, text: t.st[x.status] || x.status }),
          x.progress && t.prog[x.progress] ? el('span', { text: t.prog[x.progress] }) : null, x.visibility === 'public' && x.status === 'approved' ? el('span', { text: `💬 ${x.replies} · ❤️ ${total}` }) : null,
          el('span', { text: ago(x.at) })),
        el('p', { class: 'v-body', dir: 'auto', text: x.body }),
        x.adminReplies.map(a => el('div', { class: 'v-ad' }, el('b', { text: '✔ ' + t.adminReply }), el('span', { class: 'v-body', dir: 'auto', style: 'margin:2px 0 0;display:block', text: a.body }))), del);
    }) : [el('p', { class: 'v-empty', text: t.inboxEmpty })];
    inbDlg.replaceChildren(...dlgShell(t.inboxT, body));
    const seen = seenAdm(); for (const x of S.mine) for (const a of x.adminReplies) seen.add(a.id);
    store.set('eru_seen', JSON.stringify([...seen].slice(-300))); paintBadge();
  }

  /* ───────── الفيد ───────── */
  function setSort(s) { S.sort = s; ui.sortNew.classList.toggle('on', s === 'new'); ui.sortTop.classList.toggle('on', s === 'top'); loadFeed(true); }
  function setTag(k) { S.tag = k; ui.filterBtns.forEach(b => b.classList.toggle('on', b.dataset.f === k)); loadFeed(true); }
  async function loadFeed(reset) {
    if (S.loading) return; S.loading = true;
    if (reset) { S.next = null; reg.clear(); ui.list.replaceChildren(el('div', { class: 'v-sk' }), el('div', { class: 'v-sk' }), el('div', { class: 'v-sk' })); ui.more.hidden = true; }
    ui.more.disabled = true;
    try {
      const q = new URLSearchParams({ sort: S.sort }); if (S.tag) q.set('tag', S.tag); if (S.next) q.set('cursor', S.next);
      const r = await api('/api/feed?' + q);
      if (reset) ui.list.replaceChildren();
      const arr = (reset ? r.pinned : []).concat(r.items);
      for (const m of arr) ui.list.append(mkCard(m));
      if (reset && !arr.length) ui.list.append(el('p', { class: 'v-empty', text: T().empty }));
      S.next = r.next; ui.more.hidden = !r.next;
    } catch (e) {
      if (reset) ui.list.replaceChildren(el('div', { class: 'v-err v-glass' }, el('p', { text: T().fail }), el('button', { type: 'button', class: 'btn ghost', text: T().retry, onclick: () => { S.loading = false; loadFeed(true); } })));
      else toast(errMsg(e));
    } finally { S.loading = false; ui.more.disabled = false; }
  }
  function rerenderCards() { // عند تغيير اللغة
    if (!reg.size) return;
    const items = [...reg.values()].filter(r => !r.m.parent).map(r => r.m);
    reg.clear(); ui.list.replaceChildren(...items.map(mkCard));
  }

  /* ───────── الإرسال ───────── */
  async function submit() {
    const t = T(), body = ui.ta.value.trim();
    if (body.length < 3) return toast(t.err.short);
    ui.sendBtn.disabled = true;
    try {
      const cf = await getToken();
      const r = await api('/api/post', { method: 'POST', body: { body, tag: S.ctag, private: S.priv, nick: myNick(), avatar: ANIMALS[ident.a][0], hue: ident.hue, cf } });
      ui.ta.value = ''; ui.cnt.textContent = '0/600'; ui.cnt.classList.remove('warn');
      toast(r.visibility === 'private' ? t.sentPrivate : t.sentPending);
      if (S.priv) { S.priv = false; ui.privBtn.setAttribute('aria-pressed', 'false'); }
      refreshMine();
    } catch (e) { toast(errMsg(e)); } finally { ui.sendBtn.disabled = false; spendToken(); }
  }

  /* ───────── تحديث تلقائي خفيف ───────── */
  async function pulse(first) {
    try {
      const r = await api('/api/pulse?since=' + (first ? 0 : S.latest));
      if (first) S.latest = r.latest;
      else if (r.n > 0) { S.newCount = r.n; ui.newBar.textContent = T().newN(r.n); ui.newBar.hidden = false; S.latest = Math.max(S.latest, r.latest); }
    } catch (_) {}
  }
  setInterval(() => { if (document.visibilityState === 'visible' && S.polls < 40) { S.polls++; pulse(false); } }, 75000);
  setInterval(() => { if (document.visibilityState === 'visible') refreshMine(); }, 180000);

  /* ───────── تشغيل ───────── */
  root.hidden = false;
  build(); applyLang(); loadFeed(true); refreshMine(); pulse(true);
  const lb = document.getElementById('lang');
  if (lb) lb.addEventListener('click', () => setTimeout(() => { applyLang(); rerenderCards(); }, 0));
})();
