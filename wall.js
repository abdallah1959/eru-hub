/* ERU Hub — صوت طلاب ERU (suggestions / complaints / comments), connected to accounts */
(() => {
  'use strict';
  const E = window.ERU;
  const root = document.getElementById('vw');
  if (!E || !E.API || !root) return;
  const esc = E.esc;

  const TX = {
    ar: {
      title: 'صوت طلاب ERU', sub: 'اقتراح؟ شكوى؟ سؤال؟ اكتب وإحنا بنسمع.', mine: 'رسائلي',
      ph: 'اكتب اقتراحك أو شكواك أو سؤالك هنا…', priv: '🔒 خاصة: تتبعت للإدارة بس', anon: '🕶️ اكتب كمجهول',
      hintPub: 'هتظهر للكل بعد ما الإدارة تراجعها.', hintPriv: 'مش هتظهر لحد، وهتلاقي رد الإدارة في «رسائلي».', hintAnon: 'الناس مش هتشوف اسمك ولا صورتك، والإدارة بتشوفها.',
      send: 'إرسال', sending: 'جاري الإرسال…',
      rules: 'ممنوع الإساءة والأسماء الشخصية وأرقام التليفونات والروابط. الرسائل بتتراجع قبل ما تظهر.',
      okPub: 'وصلتنا ✅', okPubSub: 'هتظهر بعد ما نراجعها.', okPriv: 'وصلت للإدارة بس 🔒', okPrivSub: 'تابع الرد من «رسائلي».', okAdmin: 'اتنشرت ✅', okAdminSub: 'ظهرت للكل باسمك.',
      all: 'الكل', new: '🆕 الأحدث', top: '🔥 الأكثر تفاعلاً',
      tag_idea: 'اقتراح', tag_complaint: 'شكوى', tag_question: 'سؤال', tag_opinion: 'رأي',
      admin: 'الإدارة', owner: 'المالك', anonTag: 'مجهول', you: '(إنت)', replies: 'ردود', reply: 'رد', react: 'تفاعل', report: 'إبلاغ', del: 'حذف',
      loading: 'بنحمّل…', empty: 'لسه مفيش رسايل هنا. كن أول واحد 💡', more: 'عرض المزيد',
      newPill: n => `↑ ${n} رسالة جديدة`, replyPh: 'اكتب ردك…', replying: 'ردّ على', retry: 'جرّب تاني',
      prog_studying: '👀 بيتدرس', prog_done: '✅ اتنفّذ', prog_declined: '❌ مش هينفع',
      reasonTitle: 'ليه بتبلّغ عن الرسالة دي؟', r_abuse: '🤬 إساءة', r_spam: '📢 سبام / إعلان', r_personal: '🪪 بيانات شخصية', r_other: '❔ سبب تاني',
      reported: 'وصلنا البلاغ، شكراً ليك 🙏', reportedDup: 'بلّغت عنها قبل كده.',
      mineTitle: 'رسائلي', mineEmpty: 'لسه ماكتبتش حاجة.',
      st_pending: '⏳ بتتراجع', st_approved: '✅ منشورة', st_hidden: '🙈 مخفية', st_priv: '🔒 وصلت للإدارة', st_privRead: '🔒 اتقرأت ✔',
      adminReplied: 'رد الإدارة', confirmDel: 'تمسح الرسالة دي؟', deleted: 'اتمسحت.', close: 'إغلاق',
      gateTitle: 'سجّل دخولك عشان تشارك', gateText: 'بحساب واحد تكتب وتتفاعل وتوصلك الإشعارات.', gateLogin: 'دخول', gateRegister: 'حساب جديد', gateDoneTitle: 'كمّل بياناتك', gateDoneText: 'محتاجين رقم الجامعة بتاعك الأول.', gateDo: 'كمّل',
      needLogin: 'سجّل دخولك الأول 🔐',
      e_short: 'اكتب كام كلمة الأول 🙂', e_long: 'الرسالة طويلة (الحد 600 حرف).', e_slow: 'براحة شوية ✋ استنى كام دقيقة وجرّب تاني.',
      e_daily: 'وصلت للحد اليومي.', e_dup: 'الرسالة دي اتبعتت قبل كده.', e_blocked: 'مش هينفع تبعت دلوقتي.', e_auth: 'سجّل دخولك الأول 🔐', e_profile_incomplete: 'كمّل بياناتك الأول (رقم الجامعة).',
      e_notfound: 'الرسالة دي مبقتش موجودة.', e_net: 'مشكلة في الاتصال، جرّب تاني.', e_server: 'حصلت مشكلة عندنا، جرّب بعد شوية.',
      replyHeld: 'ردك وصل وهيظهر بعد المراجعة.'
    },
    en: {
      title: 'ERU Student Voice', sub: 'A suggestion? A complaint? A question? Write it, we are listening.', mine: 'My messages',
      ph: 'Write your suggestion, complaint or question here…', priv: '🔒 Private: send to the admin only', anon: '🕶️ Post anonymously',
      hintPub: 'It will appear to everyone after the admin reviews it.', hintPriv: 'Nobody else sees it. Find the admin’s answer in “My messages”.', hintAnon: 'People will not see your name or photo; admins can.',
      send: 'Send', sending: 'Sending…',
      rules: 'No insults, personal names, phone numbers or links. Messages are reviewed before they appear.',
      okPub: 'Received ✅', okPubSub: 'It will appear once reviewed.', okPriv: 'Sent to the admin only 🔒', okPrivSub: 'Follow the answer in “My messages”.', okAdmin: 'Published ✅', okAdminSub: 'It is live under your name.',
      all: 'All', new: '🆕 Newest', top: '🔥 Most active',
      tag_idea: 'Idea', tag_complaint: 'Complaint', tag_question: 'Question', tag_opinion: 'Opinion',
      admin: 'Admin', owner: 'Owner', anonTag: 'anonymous', you: '(you)', replies: 'Replies', reply: 'Reply', react: 'React', report: 'Report', del: 'Delete',
      loading: 'Loading…', empty: 'No messages here yet. Be the first 💡', more: 'Load more',
      newPill: n => `↑ ${n} new message${n > 1 ? 's' : ''}`, replyPh: 'Write your reply…', replying: 'Replying to', retry: 'Try again',
      prog_studying: '👀 Under review', prog_done: '✅ Done', prog_declined: '❌ Not possible',
      reasonTitle: 'Why are you reporting this?', r_abuse: '🤬 Abuse', r_spam: '📢 Spam / ad', r_personal: '🪪 Personal info', r_other: '❔ Something else',
      reported: 'Report received, thank you 🙏', reportedDup: 'You already reported this.',
      mineTitle: 'My messages', mineEmpty: 'You have not written anything yet.',
      st_pending: '⏳ In review', st_approved: '✅ Published', st_hidden: '🙈 Hidden', st_priv: '🔒 Sent to admin', st_privRead: '🔒 Read ✔',
      adminReplied: 'Admin reply', confirmDel: 'Delete this message?', deleted: 'Deleted.', close: 'Close',
      gateTitle: 'Sign in to take part', gateText: 'One account to write, react and get notifications.', gateLogin: 'Sign in', gateRegister: 'Create account', gateDoneTitle: 'Finish your profile', gateDoneText: 'We need your university ID first.', gateDo: 'Continue',
      needLogin: 'Please sign in first 🔐',
      e_short: 'Write a few words first 🙂', e_long: 'Message is too long (600 characters max).', e_slow: 'Slow down ✋ wait a few minutes and try again.',
      e_daily: 'Daily limit reached.', e_dup: 'You already sent this message.', e_blocked: 'You can’t send right now.', e_auth: 'Please sign in first 🔐', e_profile_incomplete: 'Finish your profile first (university ID).',
      e_notfound: 'This message no longer exists.', e_net: 'Connection problem, try again.', e_server: 'Something went wrong on our side, try again later.',
      replyHeld: 'Your reply was received and will appear after review.'
    }
  };
  const t = k => TX[E.L()][k];
  const TAGS = ['idea', 'complaint', 'question', 'opinion'];
  const TAG_ICON = { idea: '💡', complaint: '⚠️', question: '❓', opinion: '💬' };
  const EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🙏'];
  const REASONS = ['abuse', 'spam', 'personal', 'other'];
  const RM = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const rnd = n => Math.floor(Math.random() * n);

  const me = () => E.user();
  const isAdmin = () => { const u = me(); return !!u && (u.role === 'admin' || u.role === 'owner'); };
  const errMsg = e => TX[E.L()]['e_' + e.code] || t('e_server');
  function needLogin() { E.toast(t('needLogin'), true); setTimeout(() => E.goLogin('index.html#vw'), 700); }
  async function api(path, body) {
    try { return await E.api(path, body); }
    catch (e) { if (e.code === 'auth') { render(); } throw e; }
  }

  /* ---------- state + skeleton ---------- */
  const S = { tag: 'all', sort: 'new', items: [], pinned: [], next: null, loading: false, open: new Set(), replies: {}, replyTo: null, composeTag: 'idea', priv: false, anon: false, since: 0, mine: [] };
  root.innerHTML = `
    <div class="vwHead"><div><h2 data-i="title"></h2><p data-i="sub"></p></div>
      <button type="button" class="vwMineBtn" id="vwMineBtn" hidden><span data-i="mine"></span><b id="vwBadge" hidden>0</b></button></div>
    <div class="vwComposer" id="vwComposer"></div>
    <div class="vwBar"><div class="vwTabs" id="vwTabs"></div><div class="vwSort" id="vwSort"></div></div>
    <button type="button" class="vwNew" id="vwNew" hidden></button>
    <div id="vwList" aria-live="polite"></div>
    <button type="button" class="vwMore" id="vwMore" hidden></button>`;
  const $ = s => root.querySelector(s);
  const list = $('#vwList');

  /* ---------- composer (changes with the login state) ---------- */
  function renderComposer() {
    const c = $('#vwComposer'), u = me();
    if (!u) {
      c.innerHTML = `<div class="vwGate"><span class="ic">🔐</span><div><h3>${t('gateTitle')}</h3><p>${t('gateText')}</p></div>
        <div class="acts"><a class="e-btn" href="account.html?next=${encodeURIComponent('index.html#vw')}">${t('gateLogin')}</a><a class="e-btn ghost" href="account.html?mode=register&next=${encodeURIComponent('index.html#vw')}">${t('gateRegister')}</a></div></div>`;
      return;
    }
    if (!u.profileDone) {
      c.innerHTML = `<div class="vwGate"><span class="ic">🎓</span><div><h3>${t('gateDoneTitle')}</h3><p>${t('gateDoneText')}</p></div><div class="acts"><a class="e-btn" href="account.html?next=${encodeURIComponent('index.html#vw')}">${t('gateDo')}</a></div></div>`;
      return;
    }
    const keep = c.querySelector('#vwText') ? c.querySelector('#vwText').value : '';
    c.innerHTML = `
      <div class="vwWho">${E.avatar(u, 44)}<div class="nm">${esc(u.name)} ${E.badge(u)}<small>@${esc(u.username)}</small></div></div>
      <textarea id="vwText" maxlength="600" rows="3" placeholder="${esc(t('ph'))}"></textarea>
      <div class="vwTags" id="vwTags">${TAGS.map(k => `<button type="button" class="t-${k}${S.composeTag === k ? ' on' : ''}" data-tag="${k}">${TAG_ICON[k]} ${t('tag_' + k)}</button>`).join('')}</div>
      <div class="vwOpts">
        <label class="vwPriv"><input type="checkbox" id="vwPriv" ${S.priv ? 'checked' : ''}><span class="vwSw"></span><span>${t('priv')}</span></label>
        ${isAdmin() ? '' : `<label class="vwPriv" id="vwAnonWrap" ${S.priv ? 'hidden' : ''}><input type="checkbox" id="vwAnon" ${S.anon ? 'checked' : ''}><span class="vwSw"></span><span>${t('anon')}</span></label>`}
      </div>
      <p class="vwHint" id="vwHint"></p>
      <div class="vwSend"><span class="vwCount" id="vwCount">0/600</span><button type="button" class="vwGo" id="vwGo">${t('send')}</button></div>
      <p class="vwRules">${t('rules')}</p>`;
    $('#vwText').value = keep; $('#vwCount').textContent = `${keep.length}/600`; hint();
    $('#vwTags').onclick = e => { const b = e.target.closest('[data-tag]'); if (!b) return; S.composeTag = b.dataset.tag; $('#vwTags').querySelectorAll('button').forEach(x => x.classList.toggle('on', x.dataset.tag === S.composeTag)); };
    $('#vwPriv').onchange = e => { S.priv = e.target.checked; const w = $('#vwAnonWrap'); if (w) w.hidden = S.priv; hint(); };
    if ($('#vwAnon')) $('#vwAnon').onchange = e => { S.anon = e.target.checked; hint(); };
    $('#vwText').oninput = e => { $('#vwCount').textContent = `${e.target.value.length}/600`; };
    $('#vwGo').onclick = submitPost;
  }
  function hint() { const h = $('#vwHint'); if (h) h.textContent = S.priv ? t('hintPriv') : (S.anon && !isAdmin() ? t('hintAnon') + ' ' + t('hintPub') : t('hintPub')); }
  function shake(el) { if (RM || !el) return; el.classList.remove('vwShake'); void el.offsetWidth; el.classList.add('vwShake'); }
  async function submitPost() {
    const ta = $('#vwText'), text = ta.value.trim();
    if (text.length < 2) { shake(ta); E.toast(t('e_short'), true); return; }
    const go = $('#vwGo'); go.disabled = true; go.textContent = t('sending');
    try {
      const priv = S.priv, r = await api('/api/post', { body: text, tag: S.composeTag, private: priv, anon: S.anon && !priv });
      ta.value = ''; $('#vwCount').textContent = '0/600'; E.LS.set('eru_posted', true);
      showDone(priv, r.status === 'approved' && !priv);
      if (r.status === 'approved' && !priv) load(true);
      loadMine(true);
    } catch (e) { E.toast(errMsg(e), true); shake($('#vwComposer')); }
    finally { const g = $('#vwGo'); if (g) { g.disabled = false; g.textContent = t('send'); } }
  }
  function showDone(priv, live) {
    const c = $('#vwComposer'), d = document.createElement('div'); d.className = 'vwDone';
    d.innerHTML = `<svg viewBox="0 0 80 80" aria-hidden="true"><circle cx="40" cy="40" r="36"/><path d="M24 41l11 11 21-24"/></svg><h4>${priv ? t('okPriv') : live ? t('okAdmin') : t('okPub')}</h4><p>${priv ? t('okPrivSub') : live ? t('okAdminSub') : t('okPubSub')}</p>`;
    const kill = () => d.remove(); d.onclick = kill; c.appendChild(d); setTimeout(kill, 3800); if (!RM) burst(d, 22);
  }

  function paintStatic() {
    root.querySelectorAll('[data-i]').forEach(el => { el.textContent = t(el.dataset.i); });
    $('#vwTabs').innerHTML = ['all', ...TAGS].map(k => `<button type="button" class="${S.tag === k ? 'on' : ''}" data-tab="${k}">${k === 'all' ? t('all') : TAG_ICON[k] + ' ' + t('tag_' + k)}</button>`).join('');
    $('#vwSort').innerHTML = ['new', 'top'].map(k => `<button type="button" class="${S.sort === k ? 'on' : ''}" data-sort="${k}">${t(k)}</button>`).join('');
    $('#vwMore').textContent = t('more'); $('#vwMineBtn').hidden = !me();
  }
  function render() { paintStatic(); renderComposer(); }

  /* ---------- messages ---------- */
  const totalReacts = m => Object.values(m.reactions || {}).reduce((a, b) => a + b, 0);
  function avatarOf(m, size) {
    if (m.author) return `<button type="button" class="vwAvBtn" data-a="profile" data-uid="${m.author.id}" aria-label="${esc(m.author.name)}">${E.avatar({ ...m.author, admin: m.admin }, size)}</button>`;
    if (m.admin) return `<span class="e-av adm" style="--s:${size}px">🛡️</span>`;
    return `<span class="vwav" style="--h:${m.hue | 0};${size < 40 ? 'width:32px;height:32px;font-size:17px' : ''}">${esc(m.avatar)}</span>`;
  }
  function footHTML(m) {
    const isReply = m.parent != null;
    const chips = Object.entries(m.reactions || {}).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1])
      .map(([e, n]) => `<button type="button" class="vwChip${m.my === e ? ' me' : ''}" data-a="react" data-id="${m.id}" data-e="${e}"><span>${e}</span><b>${n}</b></button>`).join('');
    const actBtn = isReply ? `<button type="button" class="vwAct" data-a="replyto" data-id="${m.id}" data-parent="${m.parent}">↩ ${t('reply')}</button>`
      : `<button type="button" class="vwAct" data-a="thread" data-id="${m.id}">💬 ${t('replies')}${m.replies ? ' (' + m.replies + ')' : ''}</button>`;
    return `${chips}<button type="button" class="vwAdd" data-a="pick" data-id="${m.id}" aria-label="${esc(t('react'))}">😊<i>+</i></button><span class="vwSp"></span>${actBtn}` +
      (m.admin ? '' : `<button type="button" class="vwIco" data-a="report" data-id="${m.id}" title="${esc(t('report'))}" aria-label="${esc(t('report'))}">⚑</button>`) +
      (m.mine ? `<button type="button" class="vwIco" data-a="del" data-id="${m.id}" title="${esc(t('del'))}" aria-label="${esc(t('del'))}">🗑</button>` : '');
  }
  function msgHTML(m, i = 0) {
    const isReply = m.parent != null, size = isReply ? 32 : 42;
    const nm = `<b class="vwNm">${esc(m.nick)}</b>${E.badge(m)}${m.anon && !m.admin ? `<span class="vwAnonTag">🕶️ ${t('anonTag')}</span>` : ''}${m.mine ? `<span class="vwYou">${t('you')}</span>` : ''}`;
    const tag = !isReply && TAGS.includes(m.tag) ? `<span class="vwTag t-${m.tag}">${TAG_ICON[m.tag]} ${t('tag_' + m.tag)}</span>` : '';
    const q = m.quote ? `<button type="button" class="vwQuote" data-a="quote" data-id="${m.quote.id}">↩ <b>${esc(m.quote.nick)}</b>: ${esc(m.quote.body)}</button>` : '';
    const prog = m.progress ? `<div class="vwProg p-${m.progress}">${t('prog_' + m.progress)}</div>` : '';
    const n = totalReacts(m);
    const cls = `vwm${isReply ? ' vwr' : ''}${m.admin ? ' isAdm' : ''}${m.pinned ? ' isPin' : ''}${n >= 15 ? ' hot hotter' : n >= 5 ? ' hot' : ''}`;
    return `<article class="${cls}" data-id="${m.id}" ${m.progress === 'done' ? 'data-done="1"' : ''} style="--d:${Math.min(i, 8) * 55}ms">
      <div class="vwTop">${avatarOf(m, size)}<div class="vwMeta"><span style="display:flex;align-items:center;flex-wrap:wrap">${nm}</span><span class="vwTime">${E.ago(m.ts)}</span></div>${tag}${m.pinned ? '<span class="vwPin">📌</span>' : ''}</div>
      ${q}<p class="vwBody" data-a="body">${esc(m.body)}</p>${prog}
      <div class="vwF" data-f="${m.id}">${footHTML(m)}</div>${isReply ? '' : `<div class="vwThread" data-th="${m.id}"></div>`}</article>`;
  }
  function renderList() {
    const all = [...S.pinned, ...S.items];
    list.innerHTML = all.length ? all.map((m, i) => msgHTML(m, i)).join('') : `<p class="vwEmpty">${t('empty')}</p>`;
    $('#vwMore').hidden = !S.next;
    S.open.forEach(id => renderThread(id));
    watchDone();
  }
  const find = id => {
    for (const m of S.pinned) if (m.id === id) return m;
    for (const m of S.items) if (m.id === id) return m;
    for (const k in S.replies) for (const m of S.replies[k]) if (m.id === id) return m;
    return null;
  };
  function refreshFoot(id, pop) {
    const m = find(id); if (!m) return;
    const el = root.querySelector(`[data-f="${id}"]`); if (!el) return;
    el.innerHTML = footHTML(m);
    const art = el.closest('.vwm'), n = totalReacts(m);
    art.classList.toggle('hot', n >= 5); art.classList.toggle('hotter', n >= 15);
    if (pop) { const c = el.querySelector(`[data-e="${pop}"]`); if (c) c.classList.add('pop'); }
  }
  async function load(reset) {
    if (S.loading) return; S.loading = true;
    if (reset) { S.next = null; list.innerHTML = '<div class="vwSk"></div><div class="vwSk"></div><div class="vwSk"></div>'; $('#vwMore').hidden = true; }
    try {
      const r = await E.api('/api/feed', { tag: S.tag === 'all' ? undefined : S.tag, sort: S.sort, cursor: !reset && S.next ? S.next : undefined });
      if (reset) { S.pinned = r.pinned; S.items = r.items; S.since = r.serverTime; $('#vwNew').hidden = true; } else S.items.push(...r.items);
      S.next = r.next; renderList();
    } catch (e) {
      if (reset) { list.innerHTML = `<div class="vwErr">${esc(errMsg(e))}<br><button type="button" id="vwRetry">${t('retry')}</button></div>`; $('#vwRetry').onclick = () => load(true); }
      else E.toast(errMsg(e), true);
    } finally { S.loading = false; }
  }
  $('#vwTabs').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (!b || b.dataset.tab === S.tag) return; S.tag = b.dataset.tab; paintStatic(); load(true); });
  $('#vwSort').addEventListener('click', e => { const b = e.target.closest('[data-sort]'); if (!b || b.dataset.sort === S.sort) return; S.sort = b.dataset.sort; paintStatic(); load(true); });
  $('#vwMore').onclick = () => load(false);
  $('#vwNew').onclick = () => { load(true); window.scrollTo({ top: root.offsetTop - 10, behavior: RM ? 'auto' : 'smooth' }); };

  /* ---------- threads ---------- */
  function replyBox(parent) {
    if (!me()) return `<div class="vwRB"><a class="e-btn sm" href="account.html?next=${encodeURIComponent('index.html#vw')}">🔐 ${t('gateLogin')}</a></div>`;
    const rt = S.replyTo && S.replyTo.parent === parent ? S.replyTo : null;
    return `<div class="vwRB">${rt ? `<div class="vwQ"><span>↩ ${t('replying')} <b>${esc(rt.nick)}</b>: ${esc(rt.snip)}</span><button type="button" data-a="cancelq" aria-label="${esc(t('close'))}">✕</button></div>` : ''}
      <textarea data-rt="${parent}" maxlength="600" rows="2" placeholder="${esc(t('replyPh'))}"></textarea>
      <div class="vwRBrow"><button type="button" class="vwGo" data-a="sendreply" data-parent="${parent}">${t('send')}</button></div></div>`;
  }
  function renderThread(id) {
    const el = root.querySelector(`[data-th="${id}"]`); if (!el) return;
    if (!S.open.has(id)) { el.classList.remove('on'); el.innerHTML = ''; return; }
    const keep = el.querySelector('textarea') ? el.querySelector('textarea').value : '';
    el.classList.add('on');
    const l = S.replies[id];
    el.innerHTML = (l ? l.map((r, i) => msgHTML(r, i)).join('') : `<p class="vwLoad">${t('loading')}</p>`) + replyBox(id);
    const ta = el.querySelector('textarea'); if (ta && keep) ta.value = keep;
  }
  async function toggleThread(id) {
    if (S.open.has(id)) { S.open.delete(id); if (S.replyTo && S.replyTo.parent === id) S.replyTo = null; renderThread(id); return; }
    S.open.add(id); renderThread(id);
    if (!S.replies[id]) {
      try { S.replies[id] = (await E.api('/api/replies', { parent: id })).items; }
      catch (e) { S.replies[id] = []; E.toast(errMsg(e), true); }
      renderThread(id);
    }
  }
  async function sendReply(parent, btn) {
    const ta = root.querySelector(`[data-rt="${parent}"]`), text = ta.value.trim();
    if (text.length < 2) { shake(ta); E.toast(t('e_short'), true); return; }
    btn.disabled = true;
    try {
      const rt = S.replyTo && S.replyTo.parent === parent ? S.replyTo.quote : null;
      const r = await api('/api/reply', { parent, body: text, quote: rt });
      S.replyTo = null; ta.value = '';
      if (r.status === 'approved') {
        (S.replies[parent] = S.replies[parent] || []).push(r.message);
        const pm = find(parent); if (pm) pm.replies++;
        refreshFoot(parent); renderThread(parent);
        const last = root.querySelector(`[data-th="${parent}"] .vwr:last-of-type`); if (last) last.scrollIntoView({ block: 'nearest', behavior: RM ? 'auto' : 'smooth' });
      } else { renderThread(parent); E.toast(t('replyHeld')); }
      E.LS.set('eru_posted', true); loadMine(true);
    } catch (e) { E.toast(errMsg(e), true); }
    finally { btn.disabled = false; }
  }

  /* ---------- reactions ---------- */
  let picker = null;
  function closePicker() { if (picker) { picker.remove(); picker = null; } }
  function openPicker(anchor, id) {
    closePicker();
    const p = document.createElement('div'); p.className = 'vwPicker'; p.setAttribute('role', 'group'); p.dataset.id = id;
    p.innerHTML = EMOJIS.map((e, i) => `<button type="button" style="--i:${i}" data-e="${e}" aria-label="${e}">${e}</button>`).join('');
    document.body.appendChild(p);
    const r = anchor.getBoundingClientRect(), pw = p.offsetWidth, ph = p.offsetHeight;
    let top = r.top - ph - 10; if (top < 8) top = r.bottom + 10;
    const left = Math.min(Math.max(8, r.left + r.width / 2 - pw / 2), innerWidth - pw - 8);
    p.style.top = (top + scrollY) + 'px'; p.style.left = (left + scrollX) + 'px'; picker = p;
  }
  document.addEventListener('click', e => {
    if (!picker) return;
    const b = e.target.closest('.vwPicker button');
    if (b) { const id = +picker.dataset.id, em = b.dataset.e, r = b.getBoundingClientRect(); closePicker(); react(id, em, r.left + r.width / 2, r.top); }
    else if (!e.target.closest('.vwPicker')) closePicker();
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { closePicker(); closeSheet(); } });
  window.addEventListener('scroll', () => { if (picker) closePicker(); }, { passive: true });
  async function react(id, emoji, x, y) {
    if (!me()) return needLogin();
    const m = find(id); if (!m) return;
    const prev = { my: m.my, r: { ...m.reactions } };
    const dec = e => { if (e) m.reactions[e] = Math.max(0, (m.reactions[e] || 0) - 1); };
    if (m.my === emoji) { dec(emoji); m.my = null; }
    else { dec(m.my); m.reactions[emoji] = (m.reactions[emoji] || 0) + 1; m.my = emoji; if (x != null) floatEmoji(emoji, x, y); }
    refreshFoot(id, m.my);
    try { const r = await api('/api/react', { id, emoji: m.my }); m.reactions = r.reactions; m.my = r.my; refreshFoot(id); }
    catch (e) { m.my = prev.my; m.reactions = prev.r; refreshFoot(id); E.toast(errMsg(e), true); }
  }
  function fxLayer() { let f = document.querySelector('.vwFx'); if (!f) { f = document.createElement('div'); f.className = 'vwFx'; document.body.appendChild(f); } return f; }
  function floatEmoji(emoji, x, y) {
    if (RM) return; const f = fxLayer();
    for (let i = 0; i < 7; i++) {
      const s = document.createElement('span'); s.textContent = emoji; s.style.left = x + 'px'; s.style.top = y + 'px'; f.appendChild(s);
      const dx = (Math.random() - .5) * 120, dy = -(70 + Math.random() * 110), rot = (Math.random() - .5) * 90;
      s.animate([{ transform: 'translate(-50%,0) scale(.4)', opacity: 1 }, { transform: `translate(calc(-50% + ${dx}px),${dy}px) scale(${1 + Math.random() * .8}) rotate(${rot}deg)`, opacity: 0 }],
        { duration: 800 + Math.random() * 500, easing: 'cubic-bezier(.2,.7,.3,1)', delay: i * 30 }).onfinish = () => s.remove();
    }
  }
  const COLORS = ['#c4121f', '#e23441', '#3b6df0', '#9db9ff', '#ffd35a', '#3ddc84', '#ffffff'];
  function burst(el, n = 26) {
    if (RM) return; const r = el.getBoundingClientRect(), f = fxLayer();
    for (let i = 0; i < n; i++) {
      const s = document.createElement('span'); s.textContent = ['●', '■', '▲'][i % 3]; s.style.cssText = `left:${r.left + r.width / 2}px;top:${r.top + 30}px;font-size:${8 + rnd(10)}px;color:${COLORS[i % COLORS.length]}`; f.appendChild(s);
      const a = Math.random() * Math.PI * 2, d = 90 + Math.random() * 220;
      s.animate([{ transform: 'translate(-50%,0) rotate(0)', opacity: 1 }, { transform: `translate(calc(-50% + ${Math.cos(a) * d}px),${Math.sin(a) * d + 120}px) rotate(${Math.random() * 720}deg)`, opacity: 0 }],
        { duration: 1100 + Math.random() * 700, easing: 'cubic-bezier(.15,.7,.3,1)' }).onfinish = () => s.remove();
    }
  }
  let io = null;
  function watchDone() {
    if (!('IntersectionObserver' in window)) return;
    const seen = E.LS.get('eru_done_seen', []);
    if (!io) io = new IntersectionObserver(es => es.forEach(en => {
      if (!en.isIntersecting) return;
      const id = +en.target.dataset.id, s = E.LS.get('eru_done_seen', []); io.unobserve(en.target);
      if (!s.includes(id)) { s.push(id); E.LS.set('eru_done_seen', s.slice(-200)); burst(en.target, 34); }
    }), { threshold: .6 });
    root.querySelectorAll('[data-done="1"]').forEach(el => { if (!seen.includes(+el.dataset.id)) io.observe(el); });
  }

  /* ---------- sheets: report + my messages ---------- */
  let sheet = null;
  function closeSheet() { if (sheet) { sheet.ov.remove(); sheet.el.remove(); sheet = null; } }
  function openSheet(html) {
    closeSheet();
    const ov = document.createElement('div'); ov.className = 'vwOv'; ov.onclick = closeSheet;
    const el = document.createElement('div'); el.className = 'vwSheet'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
    el.innerHTML = `<button type="button" class="vwX" aria-label="${esc(t('close'))}">✕</button>${html}`;
    el.querySelector('.vwX').onclick = closeSheet; document.body.append(ov, el); sheet = { ov, el };
    const first = el.querySelector('button:not(.vwX)'); if (first) first.focus(); return el;
  }
  function openReport(id) {
    if (!me()) return needLogin();
    const el = openSheet(`<h3>${t('reasonTitle')}</h3><div class="vwReasons">${REASONS.map(r => `<button type="button" data-r="${r}">${t('r_' + r)}</button>`).join('')}</div>`);
    el.querySelector('.vwReasons').onclick = async e => {
      const b = e.target.closest('[data-r]'); if (!b) return; closeSheet();
      try {
        const r = await api('/api/report', { id, reason: b.dataset.r });
        E.toast(r.dup ? t('reportedDup') : t('reported'));
        if (r.hidden) { const a = root.querySelector(`.vwm[data-id="${id}"]`); if (a) a.remove(); }
      } catch (er) { E.toast(errMsg(er), true); }
    };
  }
  async function delOwn(id) {
    if (!confirm(t('confirmDel'))) return;
    try {
      await api('/api/delete', { id });
      S.items = S.items.filter(m => m.id !== id); S.pinned = S.pinned.filter(m => m.id !== id);
      for (const k in S.replies) S.replies[k] = S.replies[k].filter(m => m.id !== id);
      renderList(); E.toast(t('deleted')); loadMine(true);
    } catch (e) { E.toast(errMsg(e), true); }
  }
  async function loadMine(quiet) {
    if (!me()) return;
    try { S.mine = (await E.api('/api/mine')).items; } catch (_) { return; }
    const seen = E.LS.get('eru_admin_seen', []);
    const unseen = S.mine.reduce((n, m) => n + m.adminReplies.filter(a => !seen.includes(a.id)).length, 0);
    const b = $('#vwBadge'); b.textContent = unseen; b.hidden = !unseen;
    if (!quiet) renderMine();
  }
  const stLabel = m => m.visibility === 'private' ? (m.status === 'pending' ? t('st_priv') : t('st_privRead')) : t('st_' + m.status);
  function renderMine() {
    const body = S.mine.length ? S.mine.map(m => `<div class="vwMi"><div class="vwMiTop"><span class="vwSt">${stLabel(m)}</span>
      <span>${TAG_ICON[m.tag] || ''} ${esc(t('tag_' + m.tag) || '')}</span>${m.anon ? `<span>🕶️</span>` : ''}<span>${E.ago(m.ts)}</span>${m.progress ? `<span class="vwSt">${t('prog_' + m.progress)}</span>` : ''}
      <span class="vwSp"></span><button type="button" class="vwIco" data-a="delmine" data-id="${m.id}" aria-label="${esc(t('del'))}">🗑</button></div>
      <p class="vwBody">${esc(m.body)}</p>
      ${m.adminReplies.map(a => `<div class="vwAdm"><div class="by">${a.avatar ? E.avatar({ name: a.by, avatar: a.avatar, role: 'admin' }, 30) : '🛡️'}<b>${esc(a.by)} · ${t('adminReplied')} · ${E.ago(a.ts)}</b></div><p>${esc(a.body)}</p></div>`).join('')}</div>`).join('') : `<p class="vwEmpty">${t('mineEmpty')}</p>`;
    const el = openSheet(`<h3>${t('mineTitle')}</h3>${body}`);
    el.addEventListener('click', async e => { const b = e.target.closest('[data-a="delmine"]'); if (!b) return; closeSheet(); await delOwn(+b.dataset.id); });
    E.LS.set('eru_admin_seen', S.mine.flatMap(m => m.adminReplies.map(a => a.id)));
    const bd = $('#vwBadge'); bd.hidden = true;
  }
  $('#vwMineBtn').onclick = async () => { await loadMine(true); renderMine(); };

  /* ---------- clicks inside the wall ---------- */
  root.addEventListener('click', e => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    const a = b.dataset.a, id = +b.dataset.id;
    if (a === 'profile') E.openProfile(+b.dataset.uid, b);
    else if (a === 'react') { const r = b.getBoundingClientRect(); react(id, b.dataset.e, r.left + r.width / 2, r.top); }
    else if (a === 'pick') { e.stopPropagation(); if (!me()) return needLogin(); if (picker && picker.dataset.id == id) closePicker(); else openPicker(b, id); }
    else if (a === 'thread') toggleThread(id);
    else if (a === 'replyto') {
      if (!me()) return needLogin();
      const parent = +b.dataset.parent, m = find(id); if (!m) return;
      S.replyTo = { parent, quote: id, nick: m.nick, snip: m.body.slice(0, 60) };
      renderThread(parent); const ta = root.querySelector(`[data-rt="${parent}"]`); if (ta) ta.focus();
    }
    else if (a === 'cancelq') { const p = S.replyTo && S.replyTo.parent; S.replyTo = null; if (p) renderThread(p); }
    else if (a === 'sendreply') sendReply(+b.dataset.parent, b);
    else if (a === 'report') openReport(id);
    else if (a === 'del') delOwn(id);
    else if (a === 'quote') {
      const t2 = root.querySelector(`.vwm[data-id="${id}"]`);
      if (t2) { t2.scrollIntoView({ block: 'center', behavior: RM ? 'auto' : 'smooth' }); t2.classList.remove('vwFlash'); void t2.offsetWidth; t2.classList.add('vwFlash'); }
    }
  });
  // long-press on a message (touch) opens the reaction bar, like WhatsApp / Telegram
  let lp = null;
  root.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'touch') return;
    const body = e.target.closest('[data-a="body"]'); if (!body) return;
    const art = body.closest('.vwm'), x = e.clientX, y = e.clientY;
    lp = setTimeout(() => { lp = null; if (!me()) return needLogin(); if (navigator.vibrate) try { navigator.vibrate(12); } catch (_) {} openPicker({ getBoundingClientRect: () => ({ top: y - 18, bottom: y + 18, left: x, width: 0 }) }, +art.dataset.id); }, 450);
  });
  ['pointerup', 'pointercancel', 'pointermove', 'scroll'].forEach(ev => root.addEventListener(ev, () => { if (lp) { clearTimeout(lp); lp = null; } }, { passive: true }));
  root.addEventListener('contextmenu', e => { if (e.target.closest('[data-a="body"]')) e.preventDefault(); });

  /* ---------- live bits ---------- */
  setInterval(async () => {
    if (document.visibilityState !== 'visible' || !S.since) return;
    try { const r = await E.api('/api/new', { since: S.since }); const p = $('#vwNew'); if (r.n > 0 && S.tag === 'all') { p.textContent = t('newPill')(r.n); p.hidden = false; } } catch (_) {}
  }, 45000);
  setInterval(() => { if (document.visibilityState === 'visible') loadMine(true); }, 90000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') loadMine(true); });
  document.addEventListener('eru:auth', () => { render(); load(true); loadMine(true); });
  const langBtn = document.getElementById('lang');
  if (langBtn) langBtn.addEventListener('click', () => setTimeout(() => { render(); renderList(); }, 0));

  /* ---------- go ---------- */
  root.hidden = false; render(); load(true); loadMine(true);
})();
