// Madekeycaps · 웹 푸시 발송 (알림함에 쌓인 새 알림을 구독한 기기로 보냄)
//
// 배포:  Supabase 대시보드 → Edge Functions → 새 함수(이름 push-dispatch)에 이 파일 전체를 붙여 넣기
//        또는 supabase functions deploy push-dispatch (한 파일로 돼 있어 따로 필요한 파일 없음)
// 비밀값:
//   VAPID_PRIVATE_JWK  관리자 화면 → 설정 → '웹 푸시 키 만들기'에서 나온 개인키(JSON 한 줄)
//   (선택) VAPID_SUBJECT  연락처. 기본값은 SITE_URL
//   (선택) PUSH_CRON_SECRET  pg_cron 등 예약 실행에서 x-cron-secret 헤더로 호출할 때 쓰는 값
//   SITE_ORIGIN / SITE_URL  notify-launch 와 같음
//
// 동작: 로그인한 사용자(또는 예약 실행)가 호출하면, 아직 푸시하지 않은 최근 24시간 알림을 한 번만 가져가(claim)
//       각 사용자의 기기로 보냅니다. 여러 번 호출해도 같은 알림이 두 번 가지 않습니다.
//       21시~08시(KST)에는 야간 수신에 동의한 사용자에게만 푸시하고, 나머지는 사이트 알림함에만 남깁니다.

import { createClient } from "npm:@supabase/supabase-js@2.119.2";

/* ===== 웹 푸시 암호화·서명 (RFC 8291 aes128gcm + RFC 8292 VAPID) ===== */
// Web Push (RFC 8291 aes128gcm 암호화 + RFC 8292 VAPID) — 외부 라이브러리 없이 WebCrypto 만 사용
// Deno(Supabase Edge Functions)와 Node 18+ 에서 동작합니다.

const te = new TextEncoder();
const b64u = {
  enc(buf: ArrayBuffer | Uint8Array): string {
    const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    let s = "";
    for (const x of b) s += String.fromCharCode(x);
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  },
  dec(s: string): Uint8Array {
    const t = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
    return Uint8Array.from(atob(t), (c) => c.charCodeAt(0));
  },
};
const cat = (...a: Uint8Array[]) => {
  const out = new Uint8Array(a.reduce((n, x) => n + x.length, 0));
  let o = 0;
  for (const x of a) { out.set(x, o); o += x.length; }
  return out;
};
async function hmac(key: Uint8Array, data: Uint8Array) {
  const k = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, data));
}

type VapidKeys = { privateKey: CryptoKey; publicRaw: Uint8Array };

// 관리자 화면에서 만든 개인키 JWK(JSON 문자열)를 불러옴
async function importVapid(jwkJson: string): Promise<VapidKeys> {
  const jwk = JSON.parse(jwkJson);
  if (jwk.kty !== "EC" || jwk.crv !== "P-256" || !jwk.d || !jwk.x || !jwk.y) throw new Error("bad VAPID key");
  const privateKey = await crypto.subtle.importKey("jwk", { kty: "EC", crv: "P-256", d: jwk.d, x: jwk.x, y: jwk.y, ext: true },
    { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  return { privateKey, publicRaw: cat(new Uint8Array([4]), b64u.dec(jwk.x), b64u.dec(jwk.y)) };
}

async function vapidHeader(endpoint: string, keys: VapidKeys, subject: string) {
  const aud = new URL(endpoint).origin;
  const head = b64u.enc(te.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const body = b64u.enc(te.encode(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: subject })));
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, keys.privateKey, te.encode(`${head}.${body}`));
  return `vapid t=${head}.${body}.${b64u.enc(sig)}, k=${b64u.enc(keys.publicRaw)}`;
}

// 구독자 공개키로 내용을 암호화 (aes128gcm, 레코드 1개)
async function encrypt(payload: Uint8Array, p256dh: string, authSecret: string) {
  const uaPublic = b64u.dec(p256dh), auth = b64u.dec(authSecret);
  if (uaPublic.length !== 65 || auth.length !== 16) throw new Error("bad subscription keys");
  const as = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const asPublic = new Uint8Array(await crypto.subtle.exportKey("raw", as.publicKey));
  const uaKey = await crypto.subtle.importKey("raw", uaPublic, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, as.privateKey, 256));
  const prkKey = await hmac(auth, shared);
  const ikm = await hmac(prkKey, cat(te.encode("WebPush: info\0"), uaPublic, asPublic, new Uint8Array([1])));
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const prk = await hmac(salt, ikm);
  const cek = (await hmac(prk, te.encode("Content-Encoding: aes128gcm\0\x01"))).slice(0, 16);
  const nonce = (await hmac(prk, te.encode("Content-Encoding: nonce\0\x01"))).slice(0, 12);
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, key, cat(payload, new Uint8Array([2]))));
  const header = new Uint8Array(21);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, 4096);
  header[20] = 65;
  return cat(header, asPublic, ct);
}

type Sub = { endpoint: string; p256dh: string; auth: string };

// 성공하면 상태코드, 구독이 만료됐으면 'gone'
async function sendPush(sub: Sub, data: unknown, keys: VapidKeys, subject: string, ttl = 86400) {
  const body = await encrypt(te.encode(JSON.stringify(data)), sub.p256dh, sub.auth);
  const res = await fetch(sub.endpoint, {
    method: "POST",
    headers: {
      Authorization: await vapidHeader(sub.endpoint, keys, subject),
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      TTL: String(ttl),
      Urgency: "normal",
    },
    body,
  });
  await res.body?.cancel();
  return res.status === 404 || res.status === 410 ? "gone" : res.status;
}

/* ===== 발송 ===== */
const env = (k: string) => Deno.env.get(k) ?? "";
// 예전 키(anon/service_role)와 새 키(publishable/secret) 어느 쪽이 들어 있어도 동작하게
const firstKey = (k: string) => {
  const v = env(k);
  if (!v.trim().startsWith("{")) return v;
  try { const o = JSON.parse(v); return String(o.default ?? Object.values(o)[0] ?? ""); } catch { return ""; }
};
const ANON_KEY = env("SUPABASE_ANON_KEY") || env("SUPABASE_PUBLISHABLE_KEY") || firstKey("SUPABASE_PUBLISHABLE_KEYS");
const SERVICE_KEY = env("SUPABASE_SERVICE_ROLE_KEY") || env("SUPABASE_SECRET_KEY") || firstKey("SUPABASE_SECRET_KEYS");
const ORIGIN = env("SITE_ORIGIN") || "https://madekeylab.github.io";
const SITE = env("SITE_URL") || "https://madekeylab.github.io/madekeycaps/";
const cors = {
  "Access-Control-Allow-Origin": ORIGIN,
  "Access-Control-Allow-Headers": "authorization, content-type, apikey, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const PUSH_HOST = /^https:\/\/(fcm\.googleapis\.com|android\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)\//;

function isNightKST() {
  const h = (new Date().getUTCHours() + 9) % 24;
  return h >= 21 || h < 8;
}
function safeEqual(a: string, b: string) {
  if (!a || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

let vapid: VapidKeys | null = null;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json(405, { error: "method not allowed" });

  const cron = env("PUSH_CRON_SECRET");
  if (!(cron && safeEqual(req.headers.get("x-cron-secret") ?? "", cron))) {
    const userClient = createClient(env("SUPABASE_URL"), ANON_KEY, {
      global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
    });
    const { data: { user } } = await userClient.auth.getUser();
    if (!user) return json(401, { error: "login required" });
  }
  if (!env("VAPID_PRIVATE_JWK")) return json(200, { skipped: "push not configured" });
  try { vapid ??= await importVapid(env("VAPID_PRIVATE_JWK")); } catch { return json(500, { error: "bad VAPID key" }); }

  if (!SERVICE_KEY) return json(500, { error: "server key missing" });
  const admin = createClient(env("SUPABASE_URL"), SERVICE_KEY);
  const { data: rows, error } = await admin.rpc("claim_push_batch", { p_limit: 2000 });
  if (error) return json(500, { error: "claim failed" });
  if (!rows?.length) return json(200, { notifications: 0, sent: 0 });

  const night = isNightKST();
  type Row = { id: number; user_id: string; title: string; body: string | null; url: string | null; night_ok: boolean };
  const byUser = new Map<string, Row[]>();
  for (const r of rows as Row[]) {
    if (night && !r.night_ok) continue;
    byUser.set(r.user_id, [...(byUser.get(r.user_id) ?? []), r]);
  }
  const users = [...byUser.keys()];
  const subs: { id: number; user_id: string; endpoint: string; p256dh: string; auth: string }[] = [];
  for (let i = 0; i < users.length; i += 200) {
    const { data } = await admin.from("push_subscriptions").select("id,user_id,endpoint,p256dh,auth").in("user_id", users.slice(i, i + 200));
    subs.push(...(data ?? []));
  }

  // 한 사람에게 알림이 여러 건이면 3건까지 따로, 그 이상은 한 건으로 묶어서
  const jobs: { sub: typeof subs[number]; data: Record<string, string> }[] = [];
  for (const s of subs) {
    if (!PUSH_HOST.test(s.endpoint)) continue;
    const list = byUser.get(s.user_id) ?? [];
    const msgs = list.length > 3
      ? [{ title: `Madekeycaps 새 알림 ${list.length}건`, body: list.slice(0, 3).map((x) => x.title).join(" · "), url: "#/alerts", tag: "mk-many" }]
      : list.map((x) => ({ title: x.title, body: x.body ?? "", url: x.url ?? "#/alerts", tag: `mk-${x.id}` }));
    for (const m of msgs) jobs.push({ sub: s, data: { ...m, url: SITE + (m.url.startsWith("#/") ? m.url : "#/alerts") } });
  }

  let sent = 0;
  const gone: number[] = [];
  const subject = env("VAPID_SUBJECT") || SITE;
  for (let i = 0; i < jobs.length; i += 20) {
    await Promise.all(jobs.slice(i, i + 20).map(async (j) => {
      try {
        const r = await sendPush(j.sub, j.data, vapid!, subject);
        if (r === "gone") gone.push(j.sub.id);
        else if (r >= 200 && r < 300) sent++;
      } catch { /* 한 기기 실패는 건너뜀 */ }
    }));
  }
  if (gone.length) await admin.from("push_subscriptions").delete().in("id", gone);
  return json(200, { notifications: rows.length, devices: subs.length, sent, removed: gone.length, night });
});
