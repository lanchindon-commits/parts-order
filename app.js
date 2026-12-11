{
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
  if (me.status === 'approved') return loadIndex();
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
const photoBox = (c, w) => `<span data-ph="${esc(c.img)}" style="display:block">${bike(colHex(c.color), w)}</span>`;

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
}
async function render() {
  crumb(); $('#who').textContent = me ? me.shop_name : '';
  const v = S.view, a = $('#app');
  $('#bar').hidden = v === 'done' || !cart.size; $('#cnt').textContent = cart.size;
  if (v === 'done') return done();
  if (v === 'cars') {
    const cars = {}; IDX.forEach(f => { cars[f.car] = Math.max(cars[f.car] || 0, f.cc); });
    const ccs = ['全部', ...[...new Set(Object.values(cars))].sort((x, y) => x - y).map(c => c + 'cc')];
    const list = Object.keys(cars).filter(n => S.cc === '全部' || cars[n] + 'cc' === S.cc).sort((x, y) => x.localeCompare(y, 'zh-Hant'));
    a.innerHTML = `<h1>選擇車款</h1><p class="lead">先選排氣量，再點車款。</p>
      <div class="tabs">${ccs.map(c => `<button class="${c === S.cc ? 'on' : ''}" data-cc="${c}">${c}</button>`).join('')}</div>
      <div class="grid">${list.map(n => `<button class="card" data-car="${esc(n)}"><b>${esc(n)}</b><small>${cars[n]}cc・${IDX.filter(f => f.car === n).length} 種型式</small></button>`).join('')}</div>`;
    a.querySelectorAll('[data-cc]').forEach(b => b.onclick = () => go('cars', { cc: b.dataset.cc }));
    a.querySelectorAll('[data-car]').forEach(b => b.onclick = () => go('models', { car: b.dataset.car }));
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
    a.querySelectorAll('[data-f]').forEach(b => b.onclick = () => go('catalog', { form: b.dataset.f, ck: b.dataset.k, fig: null, q: '' }));
    photos(cards.map(x => x.c.img));
    return;
  }
  const m = S.form && meta(S.form);
  let f;
  try { a.innerHTML = '<div class="spin"></div>'; f = await getForm(S.form); }
  catch (e) { a.innerHTML = '<p class="empty">料號資料載入失敗，請返回再試一次。</p>'; return; }
  const N = i => f.names[i];
  if (v === 'catalog') {
    const cc = colorOf(m, S.ck);
    a.innerHTML = `<h1>${esc(m.car)} ${esc(m.code)}　<span>${esc(cc.color)}</span></h1>
      ${cc.k !== 'A' ? `<p class="note">這個顏色的外殼件料號還在整理中，目前列的是原廠 A 色（${esc(colorOf(m, 'A').color)}）的料號。叫外殼件時請在備註寫「${esc(cc.color)}」，我們會幫您核對。</p>` : ''}
      <p class="lead">點左邊圖號或右邊分解圖進去勾選材料；也可以直接搜尋料號、原廠品名或俗稱（例如：培林、普利、大燈）。</p>
      <div class="cat"><nav class="figs">${f.figs.map(g => `<button data-g="${g.no}"><span class="num">${g.no}</span>${esc(g.name)}</button>`).join('')}</nav>
      <div><form class="search" id="sf"><input id="q" placeholder="搜尋料號、品名或俗稱" value="${esc(S.q)}" aria-label="搜尋"><button class="btn">搜尋</button></form><div id="res"></div></div></div>`;
    a.querySelectorAll('[data-g]').forEach(b => b.onclick = () => go('fig', { fig: b.dataset.g }));
    $('#sf').onsubmit = e => { e.preventDefault(); S.q = $('#q').value.trim(); showRes(f, m); };
    $('#q').oninput = e => { S.q = e.target.value.trim(); showRes(f, m); };
    showRes(f, m); return;
  }
  if (v === 'fig') {
    const g = f.figs.find(x => x.no === S.fig), i = f.figs.indexOf(g);
    a.innerHTML = `<h1><span class="num" style="color:var(--acc)">${g.no}</span> ${esc(g.name)}</h1><p class="lead">${esc(m.car)} ${esc(m.code)}・${esc(colorOf(m, S.ck).color)}・${esc(m.id)}</p>
      <div class="big">${figSvg(+g.no, g.name)}<div>${table(f, m, g.p.map(p => [g, p]))}
      <div class="acts"><button class="btn" id="prev">上一張圖</button><button class="btn" id="next">下一張圖</button></div></div></div>`;
    $('#prev').disabled = i < 1; $('#next').disabled = i >= f.figs.length - 1;
    $('#prev').onclick = () => go('fig', { fig: f.figs[i - 1].no }); $('#next').onclick = () => go('fig', { fig: f.figs[i + 1].no });
    bindTable(f, m); return;
  }
}
function figSvg(no, name) {
  let d = '';
  for (let i = 0; i < 7; i++) { const x = 30 + ((no * 37 + i * 53) % 150), y = 20 + ((no * 29 + i * 41) % 80); d += `<circle cx="${x}" cy="${y}" r="${6 + (i * 3 + no) % 10}" fill="none" stroke="currentColor" stroke-opacity=".5"/>`; }
  return `<svg viewBox="0 0 220 140" role="img" aria-label="分解圖示意">${d}<text x="12" y="130" font-size="11" fill="currentColor" opacity=".6">分解圖準備中：${esc(name)}</text></svg>`;
}
function showRes(f, m) {
  const N = i => f.names[i], q = S.q.toLowerCase().replace(/[\s-]/g, ''), r = $('#res');
  if (!q) {
    r.innerHTML = `<div class="thumbs">${f.figs.map(g => `<button class="thumb" data-g="${g.no}">${figSvg(+g.no, g.name)}<div><span class="num">${g.no}</span>${esc(g.name)}</div></button>`).join('')}</div>`;
    r.querySelectorAll('[data-g]').forEach(b => b.onclick = () => go('fig', { fig: b.dataset.g })); return;
  }
  const hits = []; f.figs.forEach(g => g.p.forEach(p => { if ((p[1].toLowerCase().replace(/-/g, '') + N(p[2]) + N(p[3])).toLowerCase().includes(q)) hits.push([g, p]); }));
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
    const g = f.figs.find(x => x.no === gno), p = g.p.find(x => x[1] === pn && x[0] === ref);
    const set = () => {
      if (c.checked) cart.set(k, { form: m.id, ck: S.ck, fig: g.no, figName: g.name, ref, pn, name: f.names[p[2]], alias: f.names[p[3]], qty: Math.max(1, +q.value || 1) });
      else cart.delete(k);
      tr.classList.toggle('sel', c.checked); $('#cnt').textContent = cart.size; $('#bar').hidden = !cart.size;
    };
    c.onchange = set; q.oninput = () => { if (+q.value > 0 && !c.checked) c.checked = true; set(); };
  });
}

// ---------- 叫料單 ----------
function groups() {
  const mp = new Map();
  for (const it of cart.values()) {
    const gk = it.form + ':' + it.ck;
    if (!mp.has(gk)) { const f = meta(it.form), c = colorOf(f, it.ck); mp.set(gk, { id: f.id, car: f.car, code: f.code, year: f.year, color: c.color, ck: c.k, ccode: c.k === 'A' ? (f.ccode || '') : '', img: c.img, items: [] }); }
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
    <table style="margin-top:8px"><tbody>${g.items.map(i => `<tr><td class="pn">${esc(i.pn)}</td><td>${esc(i.alias)}</td><td class="num" style="font-size:18px;text-align:right">× ${i.qty}</td><td><button class="btn" data-rm="${esc(g.id + '|' + i.pn + '|' + g.ccode.slice(-1))}" style="min-height:36px">移除</button></td></tr>`).join('')}</tbody></table></div>`).join('')}
    <label>備註（車牌、取貨方式等）<textarea id="note" maxlength="200" placeholder="例如：ABC-1234，明天下午自取"></textarea></label>
    <p class="note" id="sendmsg" hidden></p>
    <div class="acts"><button class="btn" id="x">繼續選材料</button><button class="btn pri" id="ok">確認送出</button></div></div></div>`;
  $('#x').onclick = () => $('#dlg').innerHTML = '';
  $('#dlg').querySelectorAll('[data-rm]').forEach(b => b.onclick = () => {
    const [fid, pn, ck] = b.dataset.rm.split('|');
    for (const [k, v] of cart) if (v.form === fid && v.pn === pn && v.ck === ck) cart.delete(k);
    if (!cart.size) { $('#dlg').innerHTML = ''; render(); } else review();
  });
  $('#ok').onclick = () => submit(gs);
}
function slip(o) {
  return `<div id="slip"><div class="hd"><div><h3>材料叫料單</h3><div>${esc(o.time)}</div></div><div style="text-align:right">${esc(o.shop)}<br>${esc(o.line)}</div></div>
  <div id="vehs"><div style="font-weight:700;margin-bottom:6px">請先核對車型與顏色</div>
  ${o.groups.map(g => `<div class="veh">${PHD[g.img] && /^data:image\//.test(PHD[g.img]) ? `<img src="${PHD[g.img]}" data-n="${esc(g.img)}" alt="" style="width:170px;flex:none;border-radius:6px;background:#fff">` : bike(colHex(g.color), 150)}<div><b>${esc(g.car)}　${esc(g.color)}</b>機種碼 ${esc(g.code)}・生產形式 ${esc(g.id)}・${esc(g.year)} 年式・${esc(g.ccode ? '色碼 ' + g.ccode : '色別 ' + g.ck)}<br>共 ${g.items.length} 項</div></div>`).join('')}</div>
  ${o.note ? `<div style="margin:10px 0"><b>備註：</b>${esc(o.note)}</div>` : ''}
  <div class="url"><b>暫存網址</b>（保留 30 天，打開即可看料號叫料）<br>${esc(o.url)}</div>
  ${o.groups.map(g => `<div style="font-weight:700;margin:14px 0 4px">${esc(g.car)} ${esc(g.code)}・${esc(g.color)}</div><table><thead><tr><th>#</th><th>料號</th><th>俗稱</th><th>原廠品名</th><th>圖號</th><th style="text-align:right">數量</th></tr></thead><tbody>
  ${g.items.map((i, n) => `<tr><td>${n + 1}</td><td style="font-family:'Barlow Condensed',sans-serif;font-size:15px;white-space:nowrap">${esc(i.pn)}</td><td>${esc(i.alias)}</td><td>${esc(i.name)}</td><td>${esc(i.fig)} ${esc(i.figName)}</td><td style="text-align:right;font-weight:700">${i.qty}</td></tr>`).join('')}</tbody></table>`).join('')}
  <div style="margin-top:24px;font-size:11px;color:#777">本叫料單不含價格，價格以本公司實際報價為準。金旺昇車業有限公司為山葉機車授權經銷商，本系統僅供合作車行使用。</div></div>`;
}
async function renderPdf() {
  const c = await html2canvas($('#slip'), { scale: 2, backgroundColor: '#fff' });
  const { jsPDF } = window.jspdf, pdf = new jsPDF('p', 'mm', 'a4'), W = 210, H = 297, ph = c.width * H / W;
  for (let y = 0, first = true; y < c.height; y += ph, first = false) {
    const h = Math.min(ph, c.height - y), cv = document.createElement('canvas');
    cv.width = c.width; cv.height = h; cv.getContext('2d').drawImage(c, 0, y, c.width, h, 0, 0, c.width, h);
    if (!first) pdf.addPage();
    pdf.addImage(cv.toDataURL('image/jpeg', .85), 'JPEG', 0, 0, W, h * W / c.width);
  }
  return pdf.output('datauristring').split(',')[1];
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
  const d = new Date(), z = n => String(n).padStart(2, '0');
  const oid = crypto.randomUUID();
  const o = { id: oid, url: new URL('order.html?id=' + oid, location.href.split('#')[0].split('?')[0]).href, shop: me.shop_name, line: me.line_name, time: `${d.getFullYear()}/${z(d.getMonth() + 1)}/${z(d.getDate())} ${z(d.getHours())}:${z(d.getMinutes())}`, note: $('#note').value.trim(), groups: gs };
  try {
    msg.textContent = '產生叫料單 PDF…';
    await photos(gs.map(g => g.img));
    for (const g of gs) await photoData(g.img);
    $('#slipbox').innerHTML = slip(o);
    await Promise.all([...document.querySelectorAll('#slipbox img')].map(im => im.complete ? 0 : new Promise(r => { im.onload = im.onerror = r; })));
    const pics = {};
    for (const im of document.querySelectorAll('#vehs img[data-n]')) { const j = heroJpg(im); if (j) pics[im.dataset.n] = j; }
    const pdf = await renderPdf();
    msg.textContent = '傳送中…';
    const r = await api({ action: 'submit', id: oid, ...AUTH, note: o.note, groups: gs.map(g => ({ ...g, items: g.items.map(i => ({ pn: i.pn, qty: i.qty, name: i.name, alias: i.alias, fig: i.fig, figName: i.figName })) })), pdf_b64: pdf, photos_b64: pics });
    lastOrder = { ...o, ...r }; cart.clear(); $('#dlg').innerHTML = ''; go('done');
  } catch (e) { msg.textContent = '送出失敗，請再按一次確認送出。（' + (e.code || e.message) + '）'; ok.disabled = false; }
}
function done() {
  const o = lastOrder, a = $('#app');
  a.innerHTML = `<h1>叫料單已送出</h1><p class="lead">單號 ${esc(o.order_no)}。我們已收到，也傳了一份到您的 LINE，請核對最上面的<b>車型與顏色</b>是否正確，有錯請直接在 LINE 回覆我們。</p>
    <div class="acts" style="justify-content:flex-start"><a class="btn pri" style="display:inline-flex;align-items:center;text-decoration:none" href="${esc(o.order_url)}">查看叫料單</a><button class="btn" id="again">再叫一單</button>${window.liff && liff.isInClient && liff.isInClient() ? '<button class="btn" id="close">關閉</button>' : ''}</div>`;
  $('#again').onclick = () => go('cars', { car: null, code: null, form: null });
  const cl = $('#close'); if (cl) cl.onclick = () => liff.closeWindow();
}

$('#viewcart').onclick = review; $('#send').onclick = review;
boot().catch(e => { $('#app').innerHTML = `<div class="center"><h1>無法登入</h1><p class="lead">請從金旺昇 LINE 官方帳號的選單打開叫料系統。</p><p class="note">${esc(e.code || e.message)}</p></div>`; });
}
