// 金旺昇 車行叫料系統：LIFF 網站的後端
// 動作：me / register / index / form / submit（需 LINE 登入）、order（暫存網址用，靠不可猜的 id）、GET ?approve=（群組核准車行）
const LIFF_CHANNEL_ID = "2013101106";
const GROUP_ID = "C7ece0b4566b59bc3005b8cdb4836cc00"; // 車行叫料領牌群
const SITE = "https://lanchindon-commits.github.io/parts-order/";
const ALLOWED_ORIGIN = "https://lanchindon-commits.github.io";
const DEV_KEY = ""; // 測試時才填，平常保持空白
const BUCKET = "parts-order-files";

const SB = Deno.env.get("SUPABASE_URL")!;
const SK = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const LINE_TOKEN = Deno.env.get("PARTS_LINE_TOKEN") ?? Deno.env.get("LINE_CHANNEL_ACCESS_TOKEN") ?? "";
const FN_URL = `${SB}/functions/v1/parts-order`;

const cors = {
  "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
  "Access-Control-Allow-Headers": "content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  Vary: "Origin",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const text = (t: string, s = 200) => new Response(t, { status: s, headers: { "Content-Type": "text/plain; charset=utf-8" } });
const db = { apikey: SK, Authorization: "Bearer " + SK, "Content-Type": "application/json" };
const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

async function rest(path: string, init: RequestInit = {}) {
  const r = await fetch(`${SB}/rest/v1/${path}`, { ...init, headers: { ...db, ...(init.headers ?? {}) } });
  if (!r.ok) throw new Error(`rest ${path} ${r.status} ${await r.text()}`);
  const t = await r.text();
  return t ? JSON.parse(t) : null;
}

async function who(body: Record<string, unknown>) {
  if (DEV_KEY && body.dev_key === DEV_KEY) return { userId: "DEV-TEST", displayName: "測試（Claude）" };
  const token = str(body.access_token, 4000);
  if (!token) return null;
  const v = await fetch("https://api.line.me/oauth2/v2.1/verify?access_token=" + encodeURIComponent(token));
  if (!v.ok) return null;
  const vj = await v.json();
  if (String(vj.client_id) !== LIFF_CHANNEL_ID || !(vj.expires_in > 0)) return null;
  const p = await fetch("https://api.line.me/v2/profile", { headers: { Authorization: "Bearer " + token } });
  if (!p.ok) return null;
  return await p.json();
}

async function shopOf(uid: string) {
  if (uid === "DEV-TEST") return { line_user_id: uid, shop_name: "測試車行（Claude）", approved: true };
  const r = await rest(`parts_shops?select=*&line_user_id=eq.${encodeURIComponent(uid)}`);
  return r?.[0] ?? null;
}

async function push(to: string, messages: unknown[]) {
  if (!LINE_TOKEN || !to || to === "DEV-TEST") return { ok: false, detail: "skip" };
  const r = await fetch("https://api.line.me/v2/bot/message/push", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + LINE_TOKEN },
    body: JSON.stringify({ to, messages }),
  });
  const detail = r.ok ? "" : await r.text();
  if (!r.ok) console.error("push failed", to.slice(0, 6), r.status, detail);
  return { ok: r.ok, detail };
}

const ACC = "#E5482A", INK = "#15171B", MUT = "#686C73";
const row = (k: string, v: string) => ({
  type: "box", layout: "horizontal", spacing: "md", contents: [
    { type: "text", text: k, size: "sm", color: MUT, flex: 2 },
    { type: "text", text: v || "-", size: "sm", color: INK, flex: 5, wrap: true, weight: "bold" },
  ],
});
const btn = (label: string, uri: string, primary = false) => ({
  type: "button", style: primary ? "primary" : "secondary", color: primary ? ACC : undefined, height: "sm",
  action: { type: "uri", label, uri },
});
function bubble(title: string, sub: string, rows: unknown[], buttons: unknown[], top: unknown[] = [], hero = "") {
  const body = top.length ? [...top, { type: "separator", margin: "lg" }, { type: "box", layout: "vertical", spacing: "sm", margin: "lg", contents: rows }] : rows;
  return {
    type: "bubble",
    hero: hero ? { type: "image", url: hero, size: "full", aspectRatio: "16:10", aspectMode: "fit", backgroundColor: "#FFFFFF" } : undefined,
    header: { type: "box", layout: "vertical", backgroundColor: ACC, paddingAll: "16px", contents: [
      { type: "text", text: title, color: "#FFFFFF", weight: "bold", size: "lg", wrap: true },
      { type: "text", text: sub, color: "#FFFFFF", size: "xs", wrap: true },
    ] },
    body: { type: "box", layout: "vertical", spacing: "sm", contents: body },
    footer: buttons.length ? { type: "box", layout: "vertical", spacing: "sm", contents: buttons } : undefined,
  };
}
// 車型顏色核對區（卡片最上面）
const vehBlock = (g: { car: string; color: string; code: string; id: string; year: string; ck: string; ccode: string; items: unknown[] }) => ({
  type: "box", layout: "vertical", spacing: "xs", contents: [
    { type: "text", text: `${g.car}　${g.color}`, size: "xl", weight: "bold", color: INK, wrap: true },
    { type: "text", text: `機種碼 ${g.code}・生產形式 ${g.id}`, size: "sm", color: MUT, wrap: true },
    { type: "text", text: `${g.year} 年式・${g.ccode ? "色碼 " + g.ccode : "色別 " + (g.ck || "-")}・${g.items.length} 項`, size: "sm", color: MUT, wrap: true },
  ],
});

function b64(s: string) {
  const bin = atob(s);
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u;
}
async function upload(path: string, data: Uint8Array, type: string) {
  const r = await fetch(`${SB}/storage/v1/object/${BUCKET}/${path}`, {
    method: "POST", headers: { apikey: SK, Authorization: "Bearer " + SK, "Content-Type": type, "x-upsert": "true" }, body: data,
  });
  if (!r.ok) throw new Error("upload " + r.status + " " + (await r.text()));
  return `${SB}/storage/v1/object/public/${BUCKET}/${path}`;
}

// 檢查並整理送來的叫料內容（只收我們目錄裡有的欄位格式）
function cleanGroups(v: unknown) {
  if (!Array.isArray(v)) return null;
  const out = [];
  let n = 0;
  for (const g of v.slice(0, 10)) {
    const items = Array.isArray(g?.items) ? g.items : [];
    const it = [];
    for (const i of items) {
      if (++n > 300) return null;
      const qty = Math.max(1, Math.min(999, parseInt(String(i?.qty), 10) || 1));
      const pn = str(i?.pn, 30);
      if (!/^[0-9A-Z-]{5,30}$/.test(pn)) continue;
      it.push({ pn, qty, name: str(i?.name, 60), alias: str(i?.alias, 60), fig: str(i?.fig, 4), figName: str(i?.figName, 40) });
    }
    if (!it.length) continue;
    out.push({ id: str(g?.id, 10), car: str(g?.car, 30), code: str(g?.code, 20), year: str(g?.year, 6), color: str(g?.color, 20), ck: /^[A-Z]$/.test(String(g?.ck)) ? String(g.ck) : "", img: /^[A-Za-z0-9_-]{1,40}$/.test(String(g?.img)) ? String(g.img) : "", photo: "", ccode: str(g?.ccode, 20), items: it });
  }
  return out.length ? out : null;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  const u = new URL(req.url);

  // 群組裡按「核准」
  if (req.method === "GET") {
    const tok = u.searchParams.get("approve") ?? "";
    if (!/^[0-9a-f-]{36}$/.test(tok)) return text("連結無效", 400);
    const r = await rest(`parts_shops?approve_token=eq.${tok}&select=*`);
    const s = r?.[0];
    if (!s) return text("找不到這個申請", 404);
    if (!s.approved) {
      await rest(`parts_shops?approve_token=eq.${tok}`, { method: "PATCH", body: JSON.stringify({ approved: true, approved_at: new Date().toISOString() }) });
      await push(s.line_user_id, [{ type: "text", text: `${s.shop_name} 您好，您的叫料帳號已開通，現在可以從選單打開「叫料系統」查料號、送叫料單了。` }]);
      await push(GROUP_ID, [{ type: "text", text: `✅ 已核准車行：${s.shop_name}` }]);
    }
    return text(`已核准：${s.shop_name}\n可以關閉這個頁面了。`);
  }
  if (req.method !== "POST") return json({ error: "method" }, 405);

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: "bad_json" }, 400); }
  const action = str(body.action, 20);

  try {
    // 暫存網址：用訂單 id 讀叫料單（不回傳 LINE userId）
    if (action === "order") {
      const id = str(body.id, 36);
      if (!/^[0-9a-f-]{36}$/.test(id)) return json({ error: "id" }, 400);
      const r = await rest(`parts_shop_orders?id=eq.${id}&expires_at=gt.${new Date().toISOString()}&select=id,order_no,line_name,shop_name,note,groups,item_count,pdf_path,status,created_at,expires_at`);
      if (!r?.[0]) return json({ error: "not_found" }, 404);
      return json({ ok: true, order: r[0] });
    }

    const p = await who(body);
    if (!p) return json({ error: "login" }, 401);
    const shop = await shopOf(p.userId);

    if (action === "me") {
      return json({ ok: true, line_name: p.displayName, status: !shop ? "new" : shop.approved ? "approved" : "pending", shop_name: shop?.shop_name ?? "" });
    }

    if (action === "register") {
      const shop_name = str(body.shop_name, 40), phone = str(body.phone, 20);
      if (!shop_name) return json({ error: "shop_name" }, 400);
      if (shop?.approved) return json({ ok: true, status: "approved" });
      const r = await rest("parts_shops?on_conflict=line_user_id", {
        method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=representation" },
        body: JSON.stringify({ line_user_id: p.userId, line_name: p.displayName ?? null, shop_name, phone, approved: false }),
      });
      const s = r[0];
      await push(GROUP_ID, [{ type: "flex", altText: `新車行申請：${shop_name}`, contents: bubble("新車行申請叫料帳號", "確認是合作車行再按核准", [
        row("車行", shop_name), row("電話", phone), row("LINE 名稱", p.displayName ?? ""),
      ], [btn("核准這家車行", `${FN_URL}?approve=${s.approve_token}`, true)]) }]);
      return json({ ok: true, status: "pending" });
    }

    if (!shop?.approved) return json({ error: "not_approved" }, 403);

    if (action === "index") {
      const r = await rest("parts_catalog?id=eq._index&select=data");
      return json({ ok: true, shop_name: shop.shop_name, forms: r[0].data });
    }
    if (action === "form") {
      const id = str(body.id, 10);
      const r = await rest(`parts_catalog?id=eq.${encodeURIComponent(id)}&select=data`);
      if (!r?.[0] || id.startsWith("_")) return json({ error: "not_found" }, 404);
      return json({ ok: true, form: r[0].data });
    }

    if (action === "photos") {
      const size = body.size === "big" ? "big" : "small";
      const names = (Array.isArray(body.names) ? body.names : []).slice(0, 30).map((n) => str(n, 40)).filter((n) => /^[A-Za-z0-9_-]+$/.test(n));
      if (!names.length) return json({ ok: true, urls: {} });
      const r = await fetch(`${SB}/storage/v1/object/sign/parts-car-photos`, {
        method: "POST", headers: db, body: JSON.stringify({ expiresIn: 3600, paths: names.map((n) => `${size}/${n}.webp`) }),
      });
      const arr = r.ok ? await r.json() : [];
      const urls: Record<string, string> = {};
      for (const x of arr) if (x.signedURL && x.path) urls[x.path.replace(/^(big|small)\//, "").replace(/\.webp$/, "")] = `${SB}/storage/v1${x.signedURL}`;
      return json({ ok: true, urls });
    }

    if (action === "submit") {
      const groups = cleanGroups(body.groups);
      if (!groups) return json({ error: "items" }, 400);
      const note = str(body.note, 200);
      const pdf = str(body.pdf_b64, 15_000_000);
      const pics = (body.photos_b64 && typeof body.photos_b64 === "object") ? body.photos_b64 as Record<string, unknown> : {};
      const d = new Date(Date.now() + 8 * 3600_000), z = (n: number) => String(n).padStart(2, "0");
      const order_no = `${d.getUTCFullYear()}${z(d.getUTCMonth() + 1)}${z(d.getUTCDate())}-${z(d.getUTCHours())}${z(d.getUTCMinutes())}${z(d.getUTCSeconds())}`;
      const item_count = groups.reduce((a, g) => a + g.items.length, 0);
      const cid = str(body.id, 36);
      const ins = await rest("parts_shop_orders?on_conflict=id", {
        method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=representation" },
        body: JSON.stringify({ ...(/^[0-9a-f-]{36}$/.test(cid) ? { id: cid } : {}), order_no, line_user_id: p.userId, line_name: p.displayName ?? null, shop_name: shop.shop_name, note, groups, item_count }),
      });
      const id = ins[0].id;
      let pdfUrl = "", imgUrl = "";
      if (pdf) pdfUrl = await upload(`${id}/order_${order_no}.pdf`, b64(pdf), "application/pdf");
      // 每台車的車色照片（網站轉好的 JPEG）存到這張單的資料夾，給 LINE 卡片和暫存網址用
      const done: Record<string, string> = {};
      for (const g of groups) {
        if (!g.img) continue;
        if (!(g.img in done)) {
          const j = str(pics[g.img], 1_500_000);
          done[g.img] = "";
          if (j) { try { done[g.img] = await upload(`${id}/car_${g.img}.jpg`, b64(j), "image/jpeg"); } catch (e) { console.error("photo", e); } }
        }
        g.photo = done[g.img];
      }
      imgUrl = groups.find((g) => g.photo)?.photo ?? "";
      await rest(`parts_shop_orders?id=eq.${id}`, { method: "PATCH", body: JSON.stringify({ pdf_path: pdfUrl || null, img_path: imgUrl || null, groups }) });

      const orderUrl = `${SITE}order.html?id=${id}`;
      const rows = [row("車行", shop.shop_name), row("項數", `${item_count} 項`), row("單號", order_no)];
      if (note) rows.push(row("備註", note));
      const top = groups.flatMap((g, i) => i ? [{ type: "separator", margin: "md" }, vehBlock(g)] : [vehBlock(g)]);
      const buttons = [btn("打開叫料單（看料號）", orderUrl, true)];
      if (pdfUrl) buttons.push(btn("下載 PDF", pdfUrl));
      const veh1 = `${groups[0].car} ${groups[0].color}`;
      const msgs = (title: string, sub: string) => [{
        type: "flex", altText: `${title}：${shop.shop_name} ${veh1} ${item_count} 項`, contents: bubble(title, sub, rows, buttons, top, imgUrl),
      }];
      const g = await push(GROUP_ID, msgs("新叫料單", `單號 ${order_no}・請核對車型顏色後叫料`));
      const s = await push(p.userId, msgs("已收到您的叫料單", `單號 ${order_no}・請核對車型與顏色，有錯請直接回覆`));
      return json({ ok: true, id, order_no, order_url: orderUrl, pdf_url: pdfUrl, pushed_group: g.ok, pushed_shop: s.ok, push_detail: DEV_KEY ? g.detail : undefined });
    }
    return json({ error: "action" }, 400);
  } catch (e) {
    console.error(action, e);
    return json({ error: "server" }, 500);
  }
});
