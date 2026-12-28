import { DurableObject } from "cloudflare:workers";
import PAGE from "./page.html";

const HEAD = {"x-content-type-options":"nosniff","referrer-policy":"no-referrer","x-frame-options":"DENY","x-robots-tag":"noindex, nofollow","strict-transport-security":"max-age=31536000"};
const CSP = "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self'; manifest-src 'self'; worker-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'";
const ICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><path fill="#0b143f" d="M0 0h512v512H0z"/><path fill="#843cff" d="M90 110h190l60 40-190 50z"/><path fill="#24cc78" d="M150 200v130l70 20z"/><path fill="#0f2f7a" d="M150 200l190-50v200l-80 50z"/><path fill="#54c0ff" d="M340 190l100 30v70l-60 20zM215 345l45 55-45 20z"/><path fill="#2a3cff" d="M340 150l90 145-170 105 80-50z"/></svg>`;
const MANIFEST = JSON.stringify({name:"كنترول الاختبارات",short_name:"الكنترول",lang:"ar",dir:"rtl",start_url:"/",display:"standalone",background_color:"#0b143f",theme_color:"#0b143f",icons:[{src:"/icon.svg",sizes:"any",type:"image/svg+xml"}]});
const SW = `self.addEventListener("notificationclick",e=>{e.notification.close();e.waitUntil(clients.matchAll({type:"window"}).then(l=>{for(const c of l)if(!new URL(c.url).pathname.startsWith("/c/"))return c.focus();return clients.openWindow("/")}))})`;
const json = (d, s = 200, h = {}) => new Response(JSON.stringify(d), {status: s, headers: {"content-type":"application/json; charset=utf-8","cache-control":"no-store",...HEAD,...h}});
const text = (b, t, h = {}) => new Response(b, {headers: {"content-type": t, ...HEAD, ...h}});

export default {
  async fetch(req, env) {
    const u = new URL(req.url), p = u.pathname;
    if (u.protocol === "http:" && u.hostname !== "localhost" && u.hostname !== "127.0.0.1") { u.protocol = "https:"; return Response.redirect(u.href, 301); }
    if (p.startsWith("/api/") || p.startsWith("/ws")) {
      const o = req.headers.get("origin");
      if ((req.method !== "GET" || p.startsWith("/ws")) && o !== u.origin) return json({error:"origin"}, 403);
      if (Number(req.headers.get("content-length") || 0) > 100000) return json({error:"size"}, 413);
      return env.HUB.get(env.HUB.idFromName("main")).fetch(req);
    }
    if (req.method !== "GET" && req.method !== "HEAD") return json({error:"method"}, 405);
    if (p === "/icon.svg") return text(ICON, "image/svg+xml", {"cache-control":"max-age=86400"});
    if (p === "/manifest.webmanifest") return text(MANIFEST, "application/manifest+json");
    if (p === "/sw.js") return text(SW, "text/javascript");
    if (p === "/" || /^\/c\/[A-Za-z0-9-]{1,60}$/.test(p)) return text(PAGE, "text/html; charset=utf-8", {"cache-control":"no-cache","content-security-policy":CSP});
    return Response.redirect(u.origin + "/", 302);
  }
};

const str = (v, n) => String(v ?? "").trim().slice(0, n), int = (v, m) => Math.min(m, Math.max(0, Math.floor(Number(v)) || 0));
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("");
const rnd = n => hex(crypto.getRandomValues(new Uint8Array(n)));
const sha = async s => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
// الأرقام العربية تُقبل مثل الإنجليزية في كلمة المرور
const latin = s => String(s ?? "").replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/[۰-۹]/g, d => "۰۱۲۳۴۵۶۷۸۹".indexOf(d));
const uname = s => { const n = latin(s).trim().toLowerCase().slice(0, 40); return /^[آأا]دمن$/.test(n) ? "admin" : n; };
async function hash(pw, salt) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(latin(pw)), "PBKDF2", false, ["deriveBits"]);
  return hex(await crypto.subtle.deriveBits({name:"PBKDF2",hash:"SHA-256",salt:new TextEncoder().encode(salt),iterations:100000}, k, 256));
}
const same = (a, b) => { let r = a.length ^ b.length; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; };
const STAGE = ["s1","s2","s3"], STAT = ["new","go","done","no"];
const clean = {
  committees: d => ({num:str(d.num,12),order:Number(d.order)||0,place:str(d.place,60),proctor:str(d.proctor,80),date:/^\d{4}-\d\d-\d\d$/.test(d.date)?d.date:"",time:/^\d\d:\d\d$/.test(d.time)?d.time:"",
    counts:Object.fromEntries(STAGE.map(s => [s, int((d.counts||{})[s], 999)])), students:(Array.isArray(d.students)?d.students:[]).slice(0,300).map(s => str(s,80)).filter(Boolean),
    subjects:(Array.isArray(d.subjects)?d.subjects:[]).slice(0,12).map(s => ({stage:STAGE.includes(s&&s.stage)?s.stage:"s1",name:str(s&&s.name,60)})).filter(s => s.name)}),
  requests: d => ({cid:str(d.cid,60),num:str(d.num,12),proctor:str(d.proctor,80),type:str(d.type,60),qty:Math.max(1,int(d.qty,99)),stage:STAGE.includes(d.stage)?d.stage:"",subject:str(d.subject,80),student:str(d.student,80),note:str(d.note,300),
    ts:Number(d.ts)||Date.now(),status:STAT.includes(d.status)?d.status:"new",...(d.goAt?{goAt:Number(d.goAt)}:{}),...(d.handledAt?{handledAt:Number(d.handledAt)}:{}),...(d.by?{by:str(d.by,40)}:{})}),
  meta: (d, id) => { if (id === "catalog") return Object.fromEntries(STAGE.map(s => [s, (Array.isArray(d[s])?d[s]:[]).slice(0,40).map(x => str(x,60)).filter(Boolean)]));
    const cells = {}; for (const [k, v] of Object.entries(d.cells||{}).slice(0,200)) if (Array.isArray(v)) cells[str(k,80)] = v.map(x => int(x,20)).slice(0,20); return {cells}; }
};
const KEEP = 14 * 864e5, WIN = 15 * 6e4;

export class Hub extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env); this.sql = ctx.storage.sql; this.hits = new Map();
    this.sql.exec(`CREATE TABLE IF NOT EXISTS docs(c TEXT, id TEXT, ts INTEGER, d TEXT, PRIMARY KEY(c,id));
      CREATE TABLE IF NOT EXISTS users(name TEXT PRIMARY KEY, role TEXT, salt TEXT, hash TEXT);
      CREATE TABLE IF NOT EXISTS sess(id TEXT PRIMARY KEY, name TEXT, exp INTEGER);
      CREATE TABLE IF NOT EXISTS fails(ip TEXT, ts INTEGER);`);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
    ctx.blockConcurrencyWhile(async () => { if (env.ADMIN_PASSWORD && !this.q("SELECT 1 FROM users LIMIT 1").length) await this.setUser("admin", "admin", env.ADMIN_PASSWORD); });
  }
  q(s, ...a) { return this.sql.exec(s, ...a).toArray(); }
  async setUser(n, role, pw) { const salt = rnd(16); this.sql.exec("INSERT OR REPLACE INTO users VALUES(?,?,?,?)", n, role, salt, await hash(pw, salt)); }
  get(c, id) { const r = this.q("SELECT d FROM docs WHERE c=? AND id=?", c, id)[0]; return r ? JSON.parse(r.d) : null; }
  put(c, id, d) { this.sql.exec("INSERT OR REPLACE INTO docs VALUES(?,?,?,?)", c, id, d.ts || 0, JSON.stringify(d)); this.cast(c, id, d); }
  del(c, id) { const o = this.get(c, id); this.sql.exec("DELETE FROM docs WHERE c=? AND id=?", c, id); this.cast(c, id, null, o); }
  send(tag, m) { const s = JSON.stringify(m); for (const w of this.ctx.getWebSockets(tag)) try { w.send(s); } catch (_) {} }
  cast(c, id, d, old) { this.send("ctl", {t:"ch",c,id,d}); const cid = c === "committees" ? id : c === "requests" ? (d || old || {}).cid : ""; if (cid && this.ctx.getWebSockets("c:" + cid).length) this.send("c:" + cid, this.pub(cid)); }
  state() { const o = {t:"init",committees:{},requests:{},meta:{}}; for (const c of ["committees","meta"]) for (const r of this.q("SELECT id,d FROM docs WHERE c=?", c)) o[c][r.id] = JSON.parse(r.d);
    for (const r of this.q("SELECT id,d FROM docs WHERE c='requests' ORDER BY ts DESC LIMIT 1000")) o.requests[r.id] = JSON.parse(r.d); return o; }
  // ما يراه المراقب: بلا أسماء طلاب ولا ملاحظات
  pub(cid) { const c = this.get("committees", cid); if (!c) return {t:"pub",c:null,reqs:[]};
    const l = this.q("SELECT id,d FROM docs WHERE c='requests' AND ts>? AND json_extract(d,'$.cid')=? ORDER BY ts DESC LIMIT 50", Date.now() - 18*36e5, cid);
    return {t:"pub",c:{id:cid,num:c.num,place:c.place,proctor:c.proctor,counts:c.counts,subjects:c.subjects,n:c.students.length},reqs:l.map(r => { const {type,qty,stage,subject,ts,status} = JSON.parse(r.d); return {id:r.id,type,qty,stage,subject,ts,status}; })}; }
  async who(req) { const m = /(?:^|;\s*)sid=([0-9a-f]{64})/.exec(req.headers.get("cookie") || ""); if (!m) return null; const sid = await sha(m[1]);
    const s = this.q("SELECT s.name,s.exp,u.role FROM sess s JOIN users u ON u.name=s.name WHERE s.id=?", sid)[0]; return s && s.exp > Date.now() ? {name:s.name,role:s.role,sid} : null; }
  limited(k, n, ms) { const now = Date.now(), l = (this.hits.get(k) || []).filter(t => t > now - ms); if (l.length >= n) return true; l.push(now); this.hits.set(k, l); if (this.hits.size > 2000) this.hits.clear(); return false; }
  ws(tags, first) { const [a, b] = Object.values(new WebSocketPair()); this.ctx.acceptWebSocket(b, tags); b.send(JSON.stringify(first)); return new Response(null, {status:101,webSocket:a}); }
  webSocketMessage() {}
  webSocketClose(w, code) { try { w.close(code === 1005 || code === 1006 ? 1000 : code); } catch (_) {} }
  drop(tag) { for (const w of this.ctx.getWebSockets(tag)) try { w.close(4001, "auth"); } catch (_) {} }

  async fetch(req) {
    const p = new URL(req.url).pathname, post = req.method === "POST", ip = req.headers.get("cf-connecting-ip") || "local"; let b = {};
    if (post) { try { b = await req.json(); } catch (_) {} if (!b || typeof b !== "object") b = {}; }
    // المراقب: بلا تسجيل دخول، ويكفي رابط اللجنة
    let m = /^\/(ws|api)\/c\/([A-Za-z0-9-]{1,60})$/.exec(p);
    if (m) { const cid = m[2];
      if (m[1] === "ws") return req.headers.get("upgrade") === "websocket" ? this.ws(["c:" + cid], this.pub(cid)) : json({error:"ws"}, 426);
      if (!post) return json(this.pub(cid));
      const c = this.get("committees", cid); if (!c) return json({error:"gone"}, 404);
      if (typeof b.id !== "string" || !/^r[a-z0-9]{8,40}$/.test(b.id) || !str(b.type, 60)) return json({error:"bad"}, 400);
      if (this.get("requests", b.id)) return json({ok:true});
      if (this.limited("c:" + cid, 15, 6e4) || this.limited("ip:" + ip, 120, 6e4)) return json({error:"rate"}, 429);
      this.put("requests", b.id, clean.requests({...b, cid, num:c.num, proctor:str(b.proctor, 80) || c.proctor, ts:Date.now(), status:"new", goAt:0, handledAt:0, by:""})); return json({ok:true}); }
    if (p === "/api/login" && post) { const now = Date.now(); this.sql.exec("DELETE FROM fails WHERE ts<?", now - WIN);
      if (this.q("SELECT COUNT(*) n FROM fails WHERE ip=?", ip)[0].n >= 8 || this.q("SELECT COUNT(*) n FROM fails")[0].n >= 60) return json({error:"locked"}, 429);
      this.sql.exec("INSERT INTO fails VALUES(?,?)", ip, now);
      const n = uname(b.name), u = this.q("SELECT * FROM users WHERE name=?", n)[0], h = await hash(str(b.pass, 100), u ? u.salt : "x");
      if (!u || !same(h, u.hash)) return json({error:"login"}, 401);
      this.sql.exec("DELETE FROM fails WHERE ip=?", ip); this.sql.exec("DELETE FROM sess WHERE exp<?", now); const t = rnd(32); this.sql.exec("INSERT INTO sess VALUES(?,?,?)", await sha(t), n, now + KEEP);
      return json({name:n,role:u.role}, 200, {"set-cookie":`sid=${t}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${KEEP/1000}`}); }
    const me = await this.who(req); if (!me) return json({error:"auth"}, 401);
    if (p === "/ws") return req.headers.get("upgrade") === "websocket" ? this.ws(["ctl","u:" + me.name], this.state()) : json({error:"ws"}, 426);
    if (p === "/api/me") return json({name:me.name,role:me.role});
    if (p === "/api/state") return json(this.state());
    if (!post) return json({error:"none"}, 404);
    if (p === "/api/logout") { this.sql.exec("DELETE FROM sess WHERE id=?", me.sid); return json({ok:true}, 200, {"set-cookie":"sid=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0"}); }
    if (p === "/api/w") { const [c, id, x] = str(b.path, 100).split("/"); if (!Object.hasOwn(clean, c) || !/^[A-Za-z0-9-]{1,60}$/.test(id || "") || x !== undefined || (c === "meta" && !["catalog","progress"].includes(id))) return json({error:"path"}, 400);
      if (b.op === "delete") { this.del(c, id); return json({ok:true}); }
      const old = this.get(c, id); if (b.op === "update" && !old) return json({error:"gone"}, 404);
      const d = clean[c]({...(b.op === "update" ? old : {}), ...(b.data || {})}, id); if (c === "committees" && !d.num) return json({error:"bad"}, 400); if (c === "requests" && b.op === "update") d.by = me.name;
      this.put(c, id, d); return json({ok:true}); }
    // الحسابات: للمدير فقط، ولكل مستخدم تغيير كلمة مروره
    if (p === "/api/password") { const n = me.role === "admin" && b.name ? uname(b.name) : me.name, u = this.q("SELECT * FROM users WHERE name=?", n)[0], pw = str(b.pass, 100);
      if (!u) return json({error:"gone"}, 404); if (pw.length < 6) return json({error:"short"}, 400);
      if (n === me.name) { if (this.limited("pw:" + n, 8, WIN)) return json({error:"locked"}, 429); if (!same(await hash(str(b.old, 100), u.salt), u.hash)) return json({error:"old"}, 403); }
      await this.setUser(n, u.role, pw); this.sql.exec("DELETE FROM sess WHERE name=? AND id<>?", n, me.sid); this.drop("u:" + n); return json({ok:true}); }
    if (me.role !== "admin") return json({error:"role"}, 403);
    if (p === "/api/users") return json(this.q("SELECT name,role FROM users ORDER BY role,name"));
    if (p === "/api/users/add") { const n = uname(b.name), pw = str(b.pass, 100); if (!/^[\p{L}\p{N}._-]{2,40}$/u.test(n)) return json({error:"name"}, 400); if (pw.length < 6) return json({error:"short"}, 400);
      if (this.q("SELECT 1 FROM users WHERE name=?", n).length) return json({error:"dup"}, 409); await this.setUser(n, "staff", pw); return json({ok:true}); }
    if (p === "/api/users/del") { const n = uname(b.name); if (n === "admin") return json({error:"admin"}, 400); this.sql.exec("DELETE FROM users WHERE name=?", n); this.sql.exec("DELETE FROM sess WHERE name=?", n); this.drop("u:" + n); return json({ok:true}); }
    return json({error:"none"}, 404);
  }
}
