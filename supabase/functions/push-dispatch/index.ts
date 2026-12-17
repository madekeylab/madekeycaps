// Madekeycaps · 웹 푸시 발송 (알림함에 쌓인 새 알림을 구독한 기기로 보냄)
//
// 배포:  supabase functions deploy push-dispatch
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
import { importVapid, sendPush, type VapidKeys } from "../_shared/webpush.ts";

const env = (k: string) => Deno.env.get(k) ?? "";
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
    const userClient = createClient(env("SUPABASE_URL"), env("SUPABASE_ANON_KEY"), {
      global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
    });
    const { data: { user } } = await userClient.auth.getUser();
    if (!user) return json(401, { error: "login required" });
  }
  if (!env("VAPID_PRIVATE_JWK")) return json(200, { skipped: "push not configured" });
  try { vapid ??= await importVapid(env("VAPID_PRIVATE_JWK")); } catch { return json(500, { error: "bad VAPID key" }); }

  const admin = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"));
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
