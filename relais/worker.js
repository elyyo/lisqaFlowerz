const SITE = 'https://elyyo.github.io';

const texte = (v) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, 80) : '') || 'inconnu';

export default {
  async fetch(request, env) {
    if (request.method !== 'POST') return new Response(null, { status: 405 });
    if (request.headers.get('Origin') !== SITE) return new Response(null, { status: 403 });

    let v;
    try { v = JSON.parse((await request.text()).slice(0, 2000)); } catch { v = null; }
    if (!v || typeof v !== 'object') return new Response(null, { status: 400 });

    const { city, region, country, asOrganization } = request.cf || {};
    const lieu = [...new Set([city, region, country].filter(Boolean))].join(', ');
    const message = [
      v.moi === true ? '🛠️ Toi (test)' : '💗 Le site vient d\'être ouvert',
      `📱 ${texte(v.appareil)} · ${texte(v.navigateur)}`,
      `🖥️ ${texte(v.ecran)} · ${texte(v.langue)}`,
      `📍 ${texte(lieu)} (approximatif)`,
      `📡 ${texte(asOrganization)}`,
    ].join('\n');

    const r = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: env.CHAT_ID, text: message }),
    });
    if (!r.ok) console.error('Telegram', r.status, await r.text());
    return new Response(null, { status: r.ok ? 204 : 502 });
  },
};
