/* ERU Hub — Central Final Exams Countdown */
(() => {
  'use strict';
  const E = window.ERU;
  const words = {
    ar: {
      kicker: 'الفرقة الأولى · امتحانات نهاية الفصل الدراسي',
      title: 'Final Exams Countdown',
      subtitle: 'كل مواعيد امتحاناتك في مكان واحد. بالتوفيق! 🎓',
      progress: 'امتحانات تمت', next: 'الامتحان القادم',
      days: 'يوم', hours: 'ساعة', minutes: 'دقيقة', seconds: 'ثانية',
      done: 'تم الامتحان', today: 'الامتحان النهارده', upcoming: 'قادم',
      waiting: 'في انتظار تأكيد الامتحان', none: 'لا توجد امتحانات قادمة.',
      note: 'العدّاد قبل يوم الامتحان يصل إلى بداية اليوم فقط ما لم تُضف الإدارة وقتًا رسميًا. حالة الامتحان لا تتغير تلقائيًا بعد مرور التاريخ؛ الإدارة هي المسؤولة عن تأكيد انعقاد الامتحان.',
      loadError: 'تعذر تحميل مواعيد الامتحانات حاليًا. حاول تحديث الصفحة.'
    },
    en: {
      kicker: 'First Year · End-of-Term Exams',
      title: 'Final Exams Countdown',
      subtitle: 'All your exam dates in one place. You’ve got this! 🎓',
      progress: 'Exams completed', next: 'NEXT EXAM',
      days: 'Days', hours: 'Hours', minutes: 'Mins', seconds: 'Secs',
      done: 'Completed', today: 'Exam today', upcoming: 'Upcoming',
      waiting: 'Awaiting exam confirmation', none: 'No upcoming exams.',
      note: 'Before exam day, the countdown targets the start of that day unless the administration adds an official time. Exam status does not change automatically after the date; only the administration can confirm that an exam took place.',
      loadError: 'Exam dates could not be loaded. Please refresh the page.'
    }
  };
  const names = {
    ph101: { ar: 'الفيزياء', en: 'Physics' },
    mth102: { ar: 'الجبر الخطي', en: 'Linear Algebra' },
    mth101: { ar: 'الرياضيات 1', en: 'Mathematics-1' },
    is101: { ar: 'نظم المعلومات', en: 'Information Systems' },
    hm001: { ar: 'اللغة الإنجليزية 1', en: 'English Language 1' },
    cs101: { ar: 'علوم الحاسب', en: 'Computer Science' }
  };
  let exams = [];
  let lastLang = '';
  const lang = () => document.documentElement.lang === 'en' ? 'en' : 'ar';
  const tr = () => words[lang()];
  const cairoDate = d => {
    const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(d);
    const g = k => p.find(x => x.type === k).value;
    return g('year') + '-' + g('month') + '-' + g('day');
  };
  const target = e => new Date(e.date + 'T' + (e.time || '00:00') + ':00+02:00');
  const dateLabel = e => new Date(e.date + 'T12:00:00+02:00').toLocaleDateString(lang() === 'ar' ? 'ar-EG' : 'en-GB', {
    timeZone: 'Africa/Cairo', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric'
  });
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function clock(when, t) {
    const n = Math.floor(Math.max(0, when - Date.now()) / 1000);
    const d = Math.floor(n / 86400), h = Math.floor(n % 86400 / 3600), m = Math.floor(n % 3600 / 60), s = n % 60;
    return '<div class="exam-clock" aria-label="' + d + ' ' + t.days + ', ' + h + ' ' + t.hours + ', ' + m + ' ' + t.minutes + '">' +
      '<div class="exam-time"><strong>' + d + '</strong><span>' + t.days + '</span></div>' +
      '<div class="exam-time"><strong>' + String(h).padStart(2, '0') + '</strong><span>' + t.hours + '</span></div>' +
      '<div class="exam-time"><strong>' + String(m).padStart(2, '0') + '</strong><span>' + t.minutes + '</span></div>' +
      '<div class="exam-time"><strong>' + String(s).padStart(2, '0') + '</strong><span>' + t.seconds + '</span></div></div>';
  }
  function status(e, t, today) {
    if (e.completed) return { label: t.done, cls: 'done' };
    if (e.date === today) return { label: t.today, cls: 'today' };
    if (e.date > today) return { label: t.upcoming, cls: '' };
    return { label: t.waiting, cls: '' };
  }
  function render() {
    const host = document.getElementById('exam-countdown-slot');
    if (!host) return;
    let section = document.getElementById('exam-countdown');
    if (!section) {
      section = document.createElement('section');
      section.id = 'exam-countdown';
      section.className = 'exam-countdown';
      section.setAttribute('aria-labelledby', 'exam-title');
      host.appendChild(section);
    }
    if (!exams.length) {
      section.innerHTML = '<p class="exam-note">' + esc(tr().loadError) + '</p>';
      return;
    }
    const t = tr(), today = cairoDate(new Date());
    const completed = exams.filter(e => e.completed).length;
    const pending = exams.filter(e => !e.completed).sort((a, b) => target(a) - target(b));
    const next = pending.find(e => e.date >= today);
    const nextHTML = next
      ? '<div class="exam-next"><div><div class="exam-next-label">' + t.next + '</div><div class="exam-next-name">' +
        esc((names[next.id] || {})[lang()] || next.name) + ' <span class="exam-next-code">' + esc(next.code) + '</span></div></div>' +
        (next.date === today ? '<strong>' + t.today + '</strong>' : clock(target(next), t)) + '</div>'
      : '<div class="exam-next"><div class="exam-next-name">' + t.none + '</div></div>';
    section.innerHTML =
      '<div class="exam-head"><div><div class="exam-kicker"><i></i>' + t.kicker + '</div>' +
      '<h2 class="exam-title" id="exam-title">' + t.title + '</h2><p class="exam-subtitle">' + t.subtitle + '</p></div>' +
      '<div class="exam-progress"><strong>' + completed + '/' + exams.length + '</strong><span>' + t.progress + '</span></div></div>' +
      nextHTML + '<div class="exam-grid">' + exams.map(e => {
        const st = status(e, t, today);
        return '<article class="exam-card' + (e.completed ? ' is-done' : '') + '" data-exam="' + esc(e.id) + '">' +
          '<div class="exam-card-top"><span class="exam-code">' + esc(e.code) + '</span><span class="exam-status ' + st.cls + '">' + st.label + '</span></div>' +
          '<h3 class="exam-name">' + esc((names[e.id] || {})[lang()] || e.name) + '</h3>' +
          '<div class="exam-date">' + dateLabel(e) + (e.time ? ' · ' + esc(e.time) : '') + '</div></article>';
      }).join('') + '</div><p class="exam-note">' + t.note + '</p>';
  }
  async function load() {
    if (!E || typeof E.api !== 'function') {
      const host = document.getElementById('exam-countdown-slot');
      if (host) host.innerHTML = '<p class="exam-note">' + esc(tr().loadError) + '</p>';
      return;
    }
    try {
      const r = await E.api('/api/exams');
      exams = Array.isArray(r.exams) ? r.exams : [];
      render();
    } catch (_) {
      exams = [];
      render();
    }
  }
  load();
  setInterval(() => {
    if (document.visibilityState !== 'visible') return;
    if (lastLang !== lang()) { lastLang = lang(); render(); }
    const t = tr(), today = cairoDate(new Date());
    const next = exams.filter(e => !e.completed && e.date >= today).sort((a, b) => target(a) - target(b))[0];
    const clockEl = document.querySelector('#exam-countdown .exam-clock');
    if (clockEl && next && next.date !== today) clockEl.outerHTML = clock(target(next), t);
  }, 1000);
  setInterval(() => { if (document.visibilityState === 'visible') load(); }, 30000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') load(); });
})();
