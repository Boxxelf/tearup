// Talks to the Supabase RPC functions. Falls back to local fortunes when offline.

const SUPABASE_URL = 'https://fxgxlxiyfrygldhkmtcj.supabase.co';
// Publishable key: safe to ship in the browser. Tables are locked; only the RPC functions are exposed.
const SUPABASE_KEY = 'sb_publishable_4d0qEol69JZXTd_JdkJZlA_OPrOub3h';

const LOCAL_FORTUNES = [
  ['You already won. You just haven\'t opened it yet.', 'love'],
  ['Someone is glad you exist. Probably more than one someone.', 'wow'],
  ['The next door you push will open.', 'sing'],
  ['Eat the good snack today. Don\'t save it.', 'peek'],
  ['A small brave thing is waiting for you this week.', 'zen'],
  ['You are allowed to start over as many times as you want.', 'sleepy'],
  ['Your weird idea is the good idea.', 'love'],
  ['Rest counts as progress.', 'peek'],
  ['Go outside and look up. That\'s the whole fortune.', 'sing'],
  ['Keep going. You\'re closer than it looks.', 'wow'],
];

export function clientId() {
  let id = localStorage.getItem('tearup.id');
  if (!id) {
    id = crypto.randomUUID ? crypto.randomUUID() : fallbackUuid();
    localStorage.setItem('tearup.id', id);
  }
  return id;
}

function fallbackUuid() {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

async function rpc(name, body, timeout = 7000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    const text = await res.text();
    const data = text ? JSON.parse(text) : null;
    if (!res.ok) {
      const err = new Error((data && data.message) || `rpc ${name} failed`);
      err.server = true;
      throw err;
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

export async function drawFortune(sharedId = null) {
  try {
    const args = { p_reader: clientId() };
    if (sharedId) args.p_fortune = sharedId;
    const f = await rpc('draw_fortune', args);
    if (f) return f;
  } catch (e) {
    console.warn('offline draw', e.message);
  }
  const [body, doodle] = LOCAL_FORTUNES[Math.floor(Math.random() * LOCAL_FORTUNES.length)];
  return { id: -1, body, doodle, reads: 1, tier: Math.random() < 0.12 ? 'golden' : 'common', created_at: new Date().toISOString(), offline: true };
}

export async function bakeFortune(body, doodle, name) {
  return rpc('bake_fortune', { p_author: clientId(), p_body: body, p_doodle: doodle, p_name: name || null });
}

export async function reportFortune(id, undo = false) {
  if (id < 0) return;
  try {
    await rpc(undo ? 'unreport_fortune' : 'report_fortune', { p_fortune: id, p_reader: clientId() });
  } catch (e) { console.warn(e.message); }
}

export async function heartFortune(id, on) {
  if (id < 0) return null;
  try {
    return await rpc('heart_fortune', { p_fortune: id, p_reader: clientId(), p_on: on });
  } catch (e) {
    console.warn(e.message);
    return null;
  }
}

export async function jarStats() {
  try {
    return await rpc('jar_stats', { p_client: clientId() });
  } catch {
    return null;
  }
}

export function friendlyError(message = '') {
  if (message.includes('not nice')) return 'keep it kind';
  if (message.includes('no links')) return 'no links please';
  if (message.includes('slow down')) return 'slow down a little';
  if (message.includes('bad length')) return 'write a little something';
  if (message.includes('name too long')) return 'shorter name please';
  return 'the oven is cold, try again';
}
