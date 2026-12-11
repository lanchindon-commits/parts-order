// 共用：API、跳脫、車色示意圖
const API = 'https://hxzdmosganinyhtrswlj.supabase.co/functions/v1/parts-order';
const LIFF_ID = '2013101106-sHed4fMk';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const COL = { 黑: '#1d1e22', 白: '#f4f4f2', 深灰: '#4a4e55', 灰: '#8d9198', 深棕: '#5a4232', 棕: '#8a6040', 藍: '#2459b8', 深藍: '#1d2f5a', 天藍: '#5fa8dd', 紅: '#c62a2a', 銀: '#b9bcc2', 綠: '#3f7d4a', 淺綠: '#9cc9a0', 黃: '#e6b422', 橘: '#e5712a', 紫: '#5a3d7a', 深紫: '#3d2a55', 藍黑: '#1a2238', 粉: '#e7a3b5' };
const COLKEYS = Object.keys(COL).sort((a, b) => b.length - a.length);
function colHex(n) {
  n = String(n || '').replace(/[０-９0-9２]/g, '');
  if (COL[n]) return COL[n];
  for (const k of COLKEYS) if (n.includes(k)) return COL[k];
  return '#8d9198';
}
function bike(c, w = 240) {
  return `<svg viewBox="0 0 240 150" width="${w}" role="img" aria-label="車色示意圖"><ellipse cx="120" cy="132" rx="100" ry="6" fill="#000" opacity=".12"/><circle cx="62" cy="112" r="22" fill="#222"/><circle cx="62" cy="112" r="10" fill="#999"/><circle cx="182" cy="112" r="22" fill="#222"/><circle cx="182" cy="112" r="10" fill="#999"/><path d="M40 98 C46 70 80 64 104 72 L150 72 C160 56 170 46 176 40 L186 42 C182 58 196 76 206 98 L196 102 C186 86 176 84 168 92 L150 100 L84 100 C80 88 52 84 46 102Z" fill="${c}" stroke="#000" stroke-opacity=".35"/><path d="M104 72 L150 72 L146 62 L112 62Z" fill="#2a2a2a"/><path d="M176 40 L170 24 L184 22" stroke="#333" stroke-width="5" fill="none" stroke-linecap="round"/></svg>`;
}
async function api(body) {
  const r = await fetch(API, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  let j = {};
  try { j = await r.json(); } catch (e) { /* 空回應 */ }
  if (!r.ok) { const e = new Error(j.error || ('HTTP ' + r.status)); e.code = j.error; throw e; }
  return j;
}
