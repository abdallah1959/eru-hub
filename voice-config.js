// إعدادات حيط الأفكار — ده الملف الوحيد اللي بتعدّل فيه بعد ما تجهّز Cloudflare.
// 1) API: رابط الـ Worker بتاعك (بيظهر في لوحة Cloudflare بعد النشر)
// 2) TURNSTILE: الـ Site Key بتاع الكابتشا (اتركه فاضي '' لو لسه مظبطتوش)
// لو الـ API فاضي، القسم كله بيفضل مخفي في الموقع.
window.VOICE_CONFIG = {
  API: '',          // مثال: 'https://eru-student-hub-api.xxxx.workers.dev'
  TURNSTILE: ''     // مثال: '0x4AAAAAAA...'
};
