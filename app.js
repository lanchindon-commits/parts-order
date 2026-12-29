// 整支包成函式，不要改回只用 { }：iOS 17.3 以前的 Safari 會找不到區塊裡的變數（Can't find variable: $），舊 iPhone 全部打不開
(() => {
const $ = s => document.querySelector(s);
let AUTH = {};               // { access_token } 或 { dev_key }
let IDX = [], FORMS = {};    // 目錄清單、已載入的生產形式
let S = { view: 'cars', cc: '全部', car: null, code: null, year: null, form: null, ck: 'A', fig: null, q: '' };
const PH = {};               // 車色照片簽名網址
let me = null, lastOrder = null;
const cart = new Map();      // key: form|pn|fig|ref

// ---------- 登入 ----------
async function boot() {
  const m = location.hash.match(/dev=([0-9a-f]{32})/);
  try { if (m) sessionStorage.setItem('dev', m[1]); } catch (e) {}
  let dev = null; try { dev = sessionStorage.getItem('dev'); } catch (e) {}
  if (dev) AUTH = { dev_key: dev };
  else {
    await liff.init({ liffId: LIFF_ID });
    if (!liff.isLoggedIn()) { liff.login({ redirectUri: location.href }); return; }
    AUTH = { access_token: liff.getAccessToken() };
  }
  me = await api({ action: 'me', ...AUTH });
  if (me.status === 'approved') { await loadIndex(); await handleAct(); return; }
  showGate();
}
function showGate() {
  const a = $('#app');
  if (me.status === 'pending') {
    a.innerHTML = `<div class="center"><h1>申請審核中</h1><p class="lead">${esc(me.shop_name)} 您好，我們確認後會用 LINE 通知您，開通後再從選單打開就能使用。</p></div>`;
    return;
  }
  a.innerHTML = `<div class="center"><h1>合作車行申請</h1><p class="lead">${esc(me.line_name)} 您好，第一次使用請填車行資料，我們確認是合作車行後就會開通。</p>
    <form id="reg"><input id="shop" required maxlength="40" placeholder="車行名稱" aria-label="車行名稱"><input id="tel" maxlength="20" inputmode="tel" placeholder="聯絡電話" aria-label="聯絡電話">
    <button class="btn pri" style="width:100%;margin-top:14px">送出申請</button></form><p class="note" id="regmsg" hidden></p></div>`;
  $('#reg').onsubmit = async e => {
    e.preventDefault(); const msg = $('#regmsg'); msg.hidden = false; msg.textContent = '送出中…';
    try { me = await api({ action: 'register', shop_name: $('#shop').value, phone: $('#tel').value, ...AUTH }); me.shop_name = $('#shop').value; me.status = 'pending'; showGate(); }
    catch (err) { msg.textContent = '送出失敗，請再試一次。'; }
  };
}
async function loadIndex() {
  const r = await api({ action: 'index', ...AUTH });
  IDX = r.forms; render();
}
async function getForm(id) {
  if (!FORMS[id]) { const r = await api({ action: 'form', id, ...AUTH }); FORMS[id] = r.form; }
  return FORMS[id];
}
const meta = id => IDX.find(f => f.id === id);
const colorOf = (m, k) => (m.colors || []).find(c => c.k === k) || { k: 'A', color: m.color || '未標顏色', img: '' };
// 車色照片：先放示意圖，拿到簽名網址後換成真的照片
async function photos(names) {
  const need = [...new Set(names.filter(n => n && !PH[n]))];
  for (let i = 0; i < need.length; i += 30) {
    try { const r = await api({ action: 'photos', names: need.slice(i, i + 30), ...AUTH }); Object.assign(PH, r.urls); } catch (e) {}
  }
  document.querySelectorAll('[data-ph]').forEach(el => {
    const u = PH[el.dataset.ph];
    if (u && /^https:\/\//.test(u)) el.outerHTML = `<img src="${esc(u)}" alt="車色照片" crossorigin="anonymous" style="width:100%;aspect-ratio:16/10;object-fit:contain;background:#fff;border-radius:10px;display:block">`;
  });
}
const firstColor = fs => { for (const f of fs) for (const c of f.colors || []) if (c.img) return c; return colorOf(fs[0], 'A'); };
const nColors = fs => fs.reduce((n, f) => n + Math.max(1, (f.colors || []).length), 0);
// 照片轉成 data URL（PDF、LINE 卡片才畫得出來）
const PHD = {};
async function photoData(name) {
  if (!name || PHD[name] || !PH[name]) return PHD[name] || '';
  try {
    const b = await (await fetch(PH[name], { cache: 'no-store' })).blob();
    PHD[name] = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(b); });
  } catch (e) { PHD[name] = ''; }
  return PHD[name];
}
// 依顏色換外殼件料號、分解圖
const FIGC = {};
function figsFor(f, ck) {
  const key = f.id + ':' + ck; if (FIGC[key]) return FIGC[key];
  const c = (f.cols || {})[ck] || { imgs: {}, parts: {} };
  return FIGC[key] = f.figs.map(g => ({ ...g, img: c.imgs[g.no] || g.img || '', p: c.parts[g.no] || g.p, alt: !!c.parts[g.no] }));
}
// 圖的分類（依圖名判斷）
const FCATS = ['全部', '引擎', '車架', '外殼', '電裝'];
function figCat(n) {
  if (/側蓋|擋泥|檔泥|整流罩|腳防護|擋風鏡|座墊/.test(n)) return '外殼';
  if (/電裝|燈|儀錶|計量|開關|起動馬達/.test(n)) return '電裝';
  if (/車架|前叉|轉向|把手|鋼索|後臂|懸吊|緩衝|車輪|前輪|後輪|剎車|主缸|支架|置腳踏|汽油箱|操縱|舵/.test(n)) return '車架';
  return '引擎';
}
const inCat = g => !S.fc || S.fc === '全部' || figCat(g.name) === S.fc;
const catTabs = () => `<div class="tabs ftabs">${FCATS.map(c => `<button class="${c === (S.fc || '全部') ? 'on' : ''}" data-fc="${c}">${c}</button>`).join('')}</div>`;
const hasCol = (f, ck) => ck === 'A' || !!(f.cols || {})[ck];
// 分解圖：私有空間，拿簽名網址
const DG = {};
async function diagrams() {
  const els = [...document.querySelectorAll('img[data-dg]')], need = [...new Set(els.map(e => e.dataset.dg).filter(n => n && !DG[n]))];
  for (let i = 0; i < need.length; i += 30) {
    try { const r = await api({ action: 'photos', kind: 'dg', names: need.slice(i, i + 30), ...AUTH }); Object.assign(DG, r.urls); } catch (e) {}
  }
  els.forEach(e => { const u = DG[e.dataset.dg]; if (u && /^https:\/\//.test(u)) { e.alt = '分解圖'; e.src = u; } });
}
const dgImg = (g, cls) => g.img ? `<img class="${cls}" data-dg="${esc(g.img)}" alt="" loading="lazy">` : '<span class="dgwait"></span>';
const photoBox = (c, w) => `<span data-ph="${esc(c.img)}" class="phwait"></span>`;

// 引擎號碼前 5 碼＝引擎型式（同一型式可能用在好幾款車），後面流水號跟各型式的起始號碼比對
function engineHits(raw) {
  const t = String(raw).toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (t.length < 5) return '<p class="note">請輸入引擎號碼，至少前 5 碼（例如 E32YE）。</p>';
  const pre = t.slice(0, 5), sn = /^\d+$/.test(t.slice(5)) && t.length > 5 ? +t.slice(5) : null;
  const start = f => { const m = String(f.engine || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(5).match(/^\d+$/); return m ? +m[0] : 0; };
  let fs = IDX.filter(f => String(f.engine || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5) === pre);
  if (!fs.length) return `<p class="note">找不到引擎型式 ${esc(pre)} 的車款。請確認號碼，或改用上面的車款清單找。</p>`;
  if (sn !== null && fs.some(f => start(f) <= sn)) fs = fs.filter(f => start(f) <= sn);
  const g = {}; fs.forEach(f => { (g[f.car + '|' + f.code + '|' + f.year] ??= []).push(f); });
  const keys = Object.keys(g).sort((x, y) => y.split('|')[2] - x.split('|')[2] || x.localeCompare(y, 'zh-Hant'));
  return `<p class="note">引擎型式 <b class="num">${esc(pre)}</b> 對到 ${keys.length} 個車型年份。同一款引擎會用在不同車款、年份，請對照車子外觀和顏色，直接點那台車的照片：</p>
    ${keys.map(k => { const [car, c, y] = k.split('|'), fs = g[k], f = fs[0];
      const cards = fs.flatMap(m => (m.colors && m.colors.length ? m.colors : [colorOf(m, 'A')]).map(cc => ({ m, cc })));
      return `<div class="ehit"><h3>${esc(car)}　<span class="num">${esc(c)}</span>　${esc(y)} 年式</h3><small>${esc(f.full || '')}${f.ym ? '・' + esc(f.ym.slice(0, 4) + '/' + f.ym.slice(4)) + ' 上市' : ''}</small>
        <div class="colors">${cards.map(({ m, cc }) => `<button class="ccard" data-ef="${esc(m.id)}" data-eck="${esc(cc.k)}">${photoBox(cc)}<b>${esc(cc.color)}</b><small class="num">${esc(m.id)}・${esc(cc.k)} 色</small></button>`).join('')}</div></div>`; }).join('')}`;
}

// ---------- 畫面 ----------
function go(v, o = {}) { Object.assign(S, o, { view: v }); render(); scrollTo(0, 0); }
function crumb() {
  const c = [['選車款', () => go('cars', { car: null, code: null, form: null, fig: null })]];
  if (S.car) c.push([S.car, () => go('models', { code: null, form: null, fig: null })]);
  if (S.code) c.push([S.code + ' ' + S.year, () => go('colors', { form: null, fig: null })]);
  if (S.form) { const f = meta(S.form); c.push([colorOf(f, S.ck).color + ' ' + f.id, () => go('catalog', { fig: null })]); }
  if (S.fig && S.view === 'fig') c.push(['圖 ' + S.fig, () => {}]);
  if (S.view === 'done') { $('#crumb').innerHTML = ''; return; }
  $('#crumb').innerHTML = c.map((x, i) => `<button data-c="${i}">${esc(x[0])}</button>`).join('<span>›</span>');
  $('#crumb').querySelectorAll('button').forEach(b => b.onclick = c[+b.dataset.c][1]);
  $('#crumb').scrollLeft = 9999;
}
async function render() {
  crumb(); document.documentElement.style.setProperty('--hh', document.querySelector('header').offsetHeight + 'px'); $('#who').textContent = me ? me.shop_name : '';
  const v = S.view, a = $('#app');
  $('#bar').hidden = v === 'done' || !cart.size; $('#cnt').textContent = cart.size;
  if (v === 'done') return done();
  if (v === 'cars') {
    const cars = {}; IDX.forEach(f => { cars[f.car] = Math.max(cars[f.car] || 0, f.cc); });
    const ccs = ['全部', ...[...new Set(Object.values(cars))].sort((x, y) => x - y).map(c => c + 'cc')];
    const list = Object.keys(cars).filter(n => S.cc === '全部' || cars[n] + 'cc' === S.cc).sort((x, y) => x.localeCompare(y, 'zh-Hant'));
    a.innerHTML = `<h1>選擇車款</h1><p class="lead">先選排氣量，再點車款；或輸入引擎號碼直接找車型年份。</p>
      <form class="search" id="ef"><input id="eq" placeholder="引擎號碼，例如 E32YE-012345" value="${esc(S.eq || '')}" aria-label="引擎號碼" autocapitalize="characters" autocomplete="off"><button class="btn">查車型</button></form><div id="eres">${S.eq ? engineHits(S.eq) : ''}</div>
      <div class="tabs">${ccs.map(c => `<button class="${c === S.cc ? 'on' : ''}" data-cc="${c}">${c}</button>`).join('')}</div>
      <div class="grid">${list.map(n => `<button class="card" data-car="${esc(n)}"><b>${esc(n)}</b><small>${cars[n]}cc・${IDX.filter(f => f.car === n).length} 種型式</small></button>`).join('')}</div>`;
    a.querySelectorAll('[data-cc]').forEach(b => b.onclick = () => go('cars', { cc: b.dataset.cc }));
    a.querySelectorAll('[data-car]').forEach(b => b.onclick = () => go('models', { car: b.dataset.car }));
    const bindE = () => {
      const r = $('#eres');
      r.querySelectorAll('[data-ef]').forEach(b => b.onclick = () => { const m = meta(b.dataset.ef); go('catalog', { car: m.car, code: m.code, year: m.year, form: m.id, ck: b.dataset.eck, fig: null, q: '', fc: '全部', lastFig: null }); });
      photos([...r.querySelectorAll('[data-ph]')].map(e => e.dataset.ph));
    };
    $('#ef').onsubmit = e => { e.preventDefault(); S.eq = $('#eq').value; $('#eres').innerHTML = engineHits(S.eq); bindE(); };
    bindE();
    return;
  }
  if (v === 'models') {
    const g = {}; IDX.filter(f => f.car === S.car).forEach(f => { (g[f.code + '|' + f.year] ??= []).push(f); });
    const keys = Object.keys(g).sort((x, y) => y.split('|')[1] - x.split('|')[1] || x.localeCompare(y));
    a.innerHTML = `<h1>${esc(S.car)}：選年份型號</h1><p class="lead">機種碼與年式可對照行照或車架上的標示。</p>
      ${keys.map(k => { const [c, y] = k.split('|'); return `<button class="row" data-k="${esc(k)}"><span><b class="num" style="font-size:22px">${esc(c)}</b>　${esc(y)} 年式<br><small style="color:var(--mut)">${nColors(g[k])} 種顏色</small></span><span style="width:120px;flex:none">${photoBox(firstColor(g[k]), 120)}</span></button>`; }).join('')}`;
    a.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { const [c, y] = b.dataset.k.split('|'); go('colors', { code: c, year: y }); });
    photos(keys.map(k => firstColor(g[k]).img));
    return;
  }
  if (v === 'colors') {
    const fs = IDX.filter(f => f.car === S.car && f.code === S.code && f.year === S.year), f0 = fs[0];
    const cards = fs.flatMap(f => (f.colors && f.colors.length ? f.colors : [colorOf(f, 'A')]).map(c => ({ f, c })));
    a.innerHTML = `<div class="spec"><div class="info"><h2>${esc(f0.full || S.car)}</h2><dl>
      <dt>機種碼</dt><dd class="num">${esc(S.code)}</dd><dt>生產形式</dt><dd class="num">${fs.map(f => esc(f.id)).join('、')}</dd>
      <dt>年度</dt><dd>${esc(f0.ym ? f0.ym.slice(0, 4) + '/' + f0.ym.slice(4) : S.year)}</dd><dt>CC 數</dt><dd>${f0.cc} cc</dd>
      <dt>起始引擎號碼</dt><dd class="num">${fs.map(f => esc(f.engine || '待補')).filter((x, i, a) => a.indexOf(x) === i).join('、')}</dd><dt>目錄號碼</dt><dd class="num">${esc(f0.cat)}</dd></dl></div>
      <div><h1>選車色</h1><p class="lead">外殼件依顏色不同，請點要修的那台車的顏色。</p>
      <div class="colors">${cards.map(({ f, c }) => `<button class="ccard" data-f="${esc(f.id)}" data-k="${esc(c.k)}">${photoBox(c)}<b>${esc(c.color)}</b><small class="num">${esc(f.id)}・${esc(c.k)} 色</small></button>`).join('')}</div></div></div>`;
    a.querySelectorAll('[data-f]').forEach(b => b.onclick = () => go('catalog', { form: b.dataset.f, ck: b.dataset.k, fig: null, q: '', fc: '全部', lastFig: null }));
    photos(cards.map(x => x.c.img));
    return;
  }
  const m = S.form && meta(S.form);
  let f;
  try { a.innerHTML = '<div class="spin"></div>'; f = await getForm(S.form); }
  catch (e) { a.innerHTML = '<p class="empty">料號資料載入失敗，請返回再試一次。</p>'; return; }
  const N = i => f.names[i], FG = figsFor(f, S.ck);
  if (v === 'catalog') {
    const cc = colorOf(m, S.ck);
    a.innerHTML = `<h1>${esc(m.car)} ${esc(m.code)}　<span>${esc(cc.color)}</span></h1>
      ${!hasCol(f, cc.k) ? `<p class="note">這個顏色的外殼件料號還在整理中，目前列的是原廠 A 色（${esc(colorOf(m, 'A').color)}）的料號。叫外殼件時請在備註寫「${esc(cc.color)}」，我們會幫您核對。</p>` : ''}
      <p class="lead">點左邊圖號或右邊分解圖進去勾選材料；也可以直接搜尋料號、原廠品名或俗稱（例如：培林、普利、大燈）。</p>
      ${catTabs()}<div class="cat"><nav class="figs">${FG.filter(inCat).map(g => `<button data-g="${g.no}"><span class="num">${g.no}</span>${esc(g.name)}</button>`).join('')}</nav>
      <div><form class="search" id="sf"><input id="q" placeholder="搜尋料號、品名或俗稱" value="${esc(S.q)}" aria-label="搜尋"><button class="btn">搜尋</button></form><div id="res"></div></div></div>`;
    a.querySelectorAll('[data-g]').forEach(b => b.onclick = () => go('fig', { fig: b.dataset.g }));
    a.querySelectorAll('[data-fc]').forEach(b => b.onclick = () => { S.fc = b.dataset.fc; render(); });
    $('#sf').onsubmit = e => { e.preventDefault(); S.q = $('#q').value.trim(); showRes(f, m); };
    $('#q').oninput = e => { S.q = e.target.value.trim(); showRes(f, m); };
    showRes(f, m);
    if (S.lastFig) { const t = document.querySelector(`.thumb[data-g="${S.lastFig}"]`); if (t) t.scrollIntoView({ block: 'center' }); S.lastFig = null; }
    return;
  }
  if (v === 'fig') {
    const g = FG.find(x => x.no === S.fig), i = FG.indexOf(g);
    a.innerHTML = `<button class="toidx" id="back" aria-label="回到索引">☰ 回到索引</button><h1><span class="num" style="color:var(--acc)">${g.no}</span> ${esc(g.name)}</h1><p class="lead">${esc(m.car)} ${esc(m.code)}・${esc(colorOf(m, S.ck).color)}・${esc(m.id)}</p>
      <div class="big"><div class="dgbox">${dgImg(g, 'dg')}<p class="note">圖上的編號＝下面表格的「號」。可以用兩指放大圖。</p><div id="refs" class="refs"></div></div><div>${table(f, m, g.p.map(p => [g, p]))}
      <div class="acts"><button class="btn" id="prev">上一張圖</button><button class="btn" id="next">下一張圖</button></div></div></div>`;
    $('#back').onclick = () => go('catalog', { fig: null, lastFig: g.no });
    $('#prev').disabled = i < 1; $('#next').disabled = i >= FG.length - 1;
    $('#prev').onclick = () => go('fig', { fig: FG[i - 1].no }); $('#next').onclick = () => go('fig', { fig: FG[i + 1].no });
    bindTable(f, m); diagrams(); markRefs(); return;
  }
}
// 圖旁標出已勾選的參考號
function markRefs() {
  const box = $('#refs'); if (!box) return;
  const rs = [...document.querySelectorAll('tr.sel[data-k]')].map(tr => tr.dataset.k.split('|')[3]);
  box.innerHTML = rs.length ? '已勾選參考號：' + rs.map(r => `<b>${esc(r)}</b>`).join('') : '';
}
function figSvg(no, name) {
  let d = '';
  for (let i = 0; i < 7; i++) { const x = 30 + ((no * 37 + i * 53) % 150), y = 20 + ((no * 29 + i * 41) % 80); d += `<circle cx="${x}" cy="${y}" r="${6 + (i * 3 + no) % 10}" fill="none" stroke="currentColor" stroke-opacity=".5"/>`; }
  return `<svg viewBox="0 0 220 140" role="img" aria-label="分解圖示意">${d}<text x="12" y="130" font-size="11" fill="currentColor" opacity=".6">分解圖準備中：${esc(name)}</text></svg>`;
}
function showRes(f, m) {
  const N = i => f.names[i], q = S.q.toLowerCase().replace(/[\s-]/g, ''), r = $('#res'), FG = figsFor(f, S.ck);
  if (!q) {
    r.innerHTML = `<div class="thumbs">${FG.filter(inCat).map(g => `<button class="thumb" data-g="${g.no}">${dgImg(g, 'dgt')}<div><span class="num">${g.no}</span>${esc(g.name)}</div></button>`).join('')}</div>`;
    r.querySelectorAll('[data-g]').forEach(b => b.onclick = () => go('fig', { fig: b.dataset.g })); diagrams(); return;
  }
  const hits = []; FG.forEach(g => g.p.forEach(p => { if ((p[1].toLowerCase().replace(/-/g, '') + N(p[2]) + N(p[3])).toLowerCase().includes(q)) hits.push([g, p]); }));
  r.innerHTML = hits.length ? `<p class="lead">找到 ${hits.length} 筆${hits.length > 200 ? '（顯示前 200 筆）' : ''}</p>` + table(f, m, hits.slice(0, 200), true) : `<p class="empty">找不到「${esc(S.q)}」，換個叫法試試，或直接輸入料號。</p>`;
  bindTable(f, m);
}
function table(f, m, rows, showFig) {
  const N = i => f.names[i];
  return `<table><thead><tr><th></th><th>號</th><th>料號</th><th>品名（俗稱／原廠）</th>${showFig ? '<th class="hide-s">圖</th>' : ''}<th class="hide-s">用量</th><th>數量</th></tr></thead><tbody>
  ${rows.map(([g, p]) => { const k = m.id + ':' + S.ck + '|' + p[1] + '|' + g.no + '|' + p[0], it = cart.get(k); return `<tr class="${it ? 'sel' : ''}" data-k="${esc(k)}"><td><input type="checkbox" class="chk" ${it ? 'checked' : ''} aria-label="勾選 ${esc(p[1])}"></td><td>${esc(p[0])}</td><td class="pn">${esc(p[1])}</td>
  <td><span class="alias">${esc(N(p[3]))}</span>${p[5] ? '<span class="tag">此顏色專用</span>' : ''}${N(p[3]) !== N(p[2]) ? `<div class="orig">原廠：${esc(N(p[2]))}</div>` : ''}</td>${showFig ? `<td class="hide-s">${g.no} ${esc(g.name)}</td>` : ''}<td class="hide-s">${esc(p[4])}</td>
  <td><input class="qty" type="number" min="1" inputmode="numeric" value="${it ? it.qty : 1}" aria-label="數量"></td></tr>`; }).join('')}</tbody></table>`;
}
function bindTable(f, m) {
  document.querySelectorAll('tr[data-k]').forEach(tr => {
    const k = tr.dataset.k, [, pn, gno, ref] = k.split('|'), c = tr.querySelector('.chk'), q = tr.querySelector('.qty');
    const g = figsFor(f, S.ck).find(x => x.no === gno), p = g.p.find(x => x[1] === pn && x[0] === ref);
    const set = () => {
      if (c.checked) cart.set(k, { form: m.id, ck: S.ck, fig: g.no, figName: g.name, ref, pn, name: f.names[p[2]], alias: f.names[p[3]], qty: Math.max(1, +q.value || 1) });
      else cart.delete(k);
      tr.classList.toggle('sel', c.checked); $('#cnt').textContent = cart.size; $('#bar').hidden = !cart.size; markRefs();
    };
    c.onchange = set; q.oninput = () => { if (+q.value > 0 && !c.checked) c.checked = true; set(); };
  });
}

// ---------- 叫料單 ----------
function groups() {
  const mp = new Map();
  for (const it of cart.values()) {
    const gk = it.form + ':' + it.ck;
    if (!mp.has(gk)) { const f = meta(it.form), c = colorOf(f, it.ck); mp.set(gk, { id: f.id, car: f.car, code: f.code, year: f.year, color: c.color, ck: c.k, ccode: c.ccode || (c.k === 'A' ? (f.ccode || '') : ''), img: c.img, items: [] }); }
    mp.get(gk).items.push(it);
  }
  const out = [...mp.values()];
  out.forEach(g => { const u = new Map(); g.items.forEach(i => { const x = u.get(i.pn); if (x) x.qty += i.qty; else u.set(i.pn, { ...i }); }); g.items = [...u.values()]; });
  return out;
}
function review() {
  const gs = groups();
  $('#dlg').innerHTML = `<div class="dlg"><div class="box" role="dialog" aria-label="確認叫料單"><h2>確認叫料單</h2>
    <p class="lead" style="margin:0">請先核對車型與顏色，避免叫錯外殼件。</p>
    ${gs.map(g => `<div class="confirm"><b>${esc(g.car)} ${esc(g.code)}・${esc(g.color)}</b><span class="num">${esc(g.id)}・${esc(g.year)} 年式・共 ${g.items.length} 項</span>
    <table style="margin-top:8px"><tbody>${g.items.map(i => `<tr><td class="pn">${esc(i.pn)}</td><td>${esc(i.alias)}</td><td class="num" style="font-size:18px;text-align:right">× ${i.qty}</td><td><button class="btn" data-rm="${esc(g.id + '|' + i.pn + '|' + g.ck)}" style="min-height:36px">移除</button></td></tr>`).join('')}</tbody></table></div>`).join('')}
    <label>備註（車牌、取貨方式等）<textarea id="note" maxlength="200" placeholder="例如：ABC-1234，明天下午自取"></textarea></label>
    <p class="note" id="sendmsg" hidden></p>
    <div class="acts"><button class="btn" id="x">繼續選材料</button><button class="btn pri" id="ok">送出，到 LINE 核對</button></div></div></div>`;
  $('#x').onclick = () => $('#dlg').innerHTML = '';
  $('#dlg').querySelectorAll('[data-rm]').forEach(b => b.onclick = () => {
    const [fid, pn, ck] = b.dataset.rm.split('|');
    for (const [k, v] of cart) if (v.form === fid && v.pn === pn && v.ck === ck) cart.delete(k);
    if (!cart.size) { $('#dlg').innerHTML = ''; render(); } else review();
  });
  $('#ok').onclick = () => submit(gs);
}
// LINE 卡片最上面的車色照片（轉成 JPEG，LINE 不吃 webp）
function heroJpg(im) {
  try {
    if (!im || !im.naturalWidth) return '';
    const W = 800, H = 500, cv = document.createElement('canvas'), x = cv.getContext('2d');
    cv.width = W; cv.height = H; x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
    const k = Math.min(W / im.naturalWidth, H / im.naturalHeight), w = im.naturalWidth * k, h = im.naturalHeight * k;
    x.drawImage(im, (W - w) / 2, (H - h) / 2, w, h);
    return cv.toDataURL('image/jpeg', .85).split(',')[1];
  } catch { return ''; }
}
async function submit(gs) {
  const msg = $('#sendmsg'), ok = $('#ok'); msg.hidden = false; ok.disabled = true;
  try {
    msg.textContent = '準備車色照片…';
    await photos(gs.map(g => g.img));
    const pics = {};
    for (const g of gs) {
      if (!g.img || pics[g.img]) continue;
      const d = await photoData(g.img); if (!d) continue;
      const im = new Image(); im.src = d;
      try { await im.decode(); } catch (e) { continue; }
      const j = heroJpg(im); if (j) pics[g.img] = j;
    }
    msg.textContent = '傳送中…';
    const r = await api({ action: 'submit', id: crypto.randomUUID(), ...AUTH, note: $('#note').value.trim(), groups: gs.map(g => ({ ...g, items: g.items.map(i => ({ pn: i.pn, qty: i.qty, name: i.name, alias: i.alias, fig: i.fig, figName: i.figName, ref: i.ref })) })), photos_b64: pics });
    lastOrder = r; cart.clear(); $('#dlg').innerHTML = ''; go('done');
  } catch (e) { msg.textContent = '送出失敗，請再按一次。（' + (e.code || e.message) + '）'; ok.disabled = false; }
}
const closeBtn = () => window.liff && liff.isInClient && liff.isInClient() ? '<button class="btn" id="close">關閉</button>' : '';
function bindClose() { const cl = $('#close'); if (cl) cl.onclick = () => liff.closeWindow(); }
function done() {
  const o = lastOrder, a = $('#app');
  if (o.msg) { a.innerHTML = o.msg; bindClose(); const ag = $('#again'); if (ag) ag.onclick = () => go('cars', { car: null, code: null, form: null }); return; }
  a.innerHTML = `<h1>請到 LINE 核對叫料單</h1><p class="lead">單號 ${esc(o.order_no)}。我們傳了一張<b>核對卡</b>到您的 LINE，請看車型、顏色和材料有沒有錯：</p>
    <p class="lead">沒問題就按「<b>確認無誤送單</b>」，我們才會收到；有錯就按「<b>刪掉重填</b>」，材料會帶回來讓您修改。</p>
    <div class="acts" style="justify-content:flex-start">${closeBtn()}<button class="btn" id="again">再叫一單</button></div>`;
  $('#again').onclick = () => go('cars', { car: null, code: null, form: null });
  bindClose();
}
// 從 LINE 核對卡按鈕打開：?act=confirm|cancel&id=...
async function handleAct() {
  const q = new URLSearchParams(location.search), act = q.get('act'), id = q.get('id') || '';
  if (!['confirm', 'cancel'].includes(act) || !/^[0-9a-f-]{36}$/.test(id)) return false;
  try { history.replaceState(null, '', location.pathname); } catch (e) {}
  const a = $('#app'); a.innerHTML = '<div class="spin"></div>';
  let r;
  try { r = await api({ action: act, id, ...AUTH }); }
  catch (e) { lastOrder = { msg: `<div class="center"><h1>找不到這張叫料單</h1><p class="lead">可能不是用這個 LINE 帳號送出的。</p>${closeBtn()}</div>` }; go('done'); return true; }
  const no = esc(r.order_no);
  if (act === 'confirm') {
    lastOrder = { msg: r.ok
      ? `<div class="center"><h1>已送單</h1><p class="lead">單號 ${no} 已送到金旺昇，我們叫好料會再用 LINE 傳交貨單給您。</p><div class="acts">${closeBtn()}<button class="btn" id="again">再叫一單</button></div></div>`
      : `<div class="center"><h1>這張單${r.status === '已取消' ? '已經刪掉了' : '已經送出過了'}</h1><p class="lead">單號 ${no}（${esc(r.status)}）。</p><div class="acts">${closeBtn()}<button class="btn" id="again">再叫一單</button></div></div>` };
    go('done'); return true;
  }
  if (!r.ok && r.status !== '已取消') {
    lastOrder = { msg: `<div class="center"><h1>這張單已經送出，不能刪了</h1><p class="lead">單號 ${no}（${esc(r.status)}）。要修改請直接在 LINE 跟我們說。</p>${closeBtn()}</div>` };
    go('done'); return true;
  }
  // 刪掉重填：把原本的材料放回購物車
  cart.clear();
  for (const g of r.groups || []) {
    const ck = g.ck || 'A';
    for (const i of g.items) cart.set(g.id + ':' + ck + '|' + i.pn + '|' + i.fig + '|' + (i.ref || ''), { form: g.id, ck, fig: i.fig, figName: i.figName, ref: i.ref || '', pn: i.pn, name: i.name, alias: i.alias, qty: i.qty });
  }
  go('cars', { car: null, code: null, form: null });
  if (cart.size) review();
  const box = document.querySelector('#dlg .box .lead');
  if (box) box.innerHTML = `<b>單號 ${no} 已刪掉。</b>原本的材料都帶回來了，可以移除、或按「繼續選材料」加料後再送出。`;
  return true;
}

$('#viewcart').onclick = review; $('#send').onclick = review;
boot().catch(e => { $('#app').innerHTML = `<div class="center"><h1>無法登入</h1><p class="lead">請從金旺昇 LINE 官方帳號的選單打開叫料系統。</p><p class="note">${esc(e.code || e.message)}</p></div>`; });
})();
