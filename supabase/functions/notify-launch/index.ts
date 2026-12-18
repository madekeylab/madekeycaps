// Madekeycaps · 신규 런칭 소식 단체 발송 (카카오 알림톡, Solapi 발송 대행)
//
// 배포:  supabase functions deploy notify-launch
// 비밀값(대시보드 → Edge Functions → Secrets 또는 CLI):
//   supabase secrets set SOLAPI_API_KEY=... SOLAPI_API_SECRET=... \
//     KAKAO_PFID=... KAKAO_TEMPLATE_ID=... SENDER_PHONE=01012345678 \
//     SITE_ORIGIN=https://madekeylab.github.io
//   (선택) KAKAO_MSG_TYPE=CTA  → 친구톡(광고성 메시지). 기본값은 ATA(알림톡)
// SUPABASE_URL / SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY 는 Supabase 가 자동으로 넣어 줍니다.
//
// 보안:
//  - 호출자의 로그인 토큰을 검증하고 profiles.role = 'admin' 인 경우에만 발송
//  - 광고성 정보 수신에 동의(marketing_opt_in)하고 휴대폰 번호가 있는 고객만 대상
//  - 21시~08시(KST)에는 야간 수신 동의(night_opt_in)한 고객에게만 발송
//  - API 키는 서버 비밀값에만 있고 브라우저로 내려가지 않음

import { createClient } from "npm:@supabase/supabase-js@2.119.2";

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

async function solapiAuth() {
  const date = new Date().toISOString();
  const salt = crypto.randomUUID().replaceAll("-", "");
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(env("SOLAPI_API_SECRET")),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(date + salt));
  const hex = [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `HMAC-SHA256 apiKey=${env("SOLAPI_API_KEY")}, date=${date}, salt=${salt}, signature=${hex}`;
}

function isNightKST() {
  const h = (new Date().getUTCHours() + 9) % 24;
  return h >= 21 || h < 8;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json(405, { error: "method not allowed" });

  const auth = req.headers.get("Authorization") ?? "";
  const userClient = createClient(env("SUPABASE_URL"), ANON_KEY, {
    global: { headers: { Authorization: auth } },
  });
  const { data: { user } } = await userClient.auth.getUser();
  if (!user) return json(401, { error: "login required" });

  const admin = createClient(env("SUPABASE_URL"), SERVICE_KEY);
  const { data: me } = await admin.from("profiles").select("role").eq("id", user.id).single();
  if (me?.role !== "admin") return json(403, { error: "admin only" });

  let body: { title?: string; body?: string; link?: string; dryRun?: boolean };
  try { body = await req.json(); } catch { return json(400, { error: "invalid json" }); }
  const title = String(body.title ?? "").trim().slice(0, 60);
  const text = String(body.body ?? "").trim().slice(0, 600);
  const link = String(body.link ?? "").trim();
  if (!title || !text) return json(400, { error: "title and body required" });
  if (link && !/^https:\/\/[^\s<>"']+$/.test(link)) return json(400, { error: "link must be https" });

  const night = isNightKST();
  let q = admin.from("profiles").select("name, phone").eq("marketing_opt_in", true).not("phone", "is", null);
  if (night) q = q.eq("night_opt_in", true);
  const { data: targets, error } = await q;
  if (error) return json(500, { error: "query failed" });

  if (body.dryRun) return json(200, { targets: targets.length, night });

  const need = ["SOLAPI_API_KEY", "SOLAPI_API_SECRET", "KAKAO_PFID", "SENDER_PHONE"];
  if (env("KAKAO_MSG_TYPE") !== "CTA") need.push("KAKAO_TEMPLATE_ID");
  for (const k of need) {
    if (!env(k)) return json(500, { error: `missing secret ${k}` });
  }

  // ATA = 알림톡(정보성, 승인된 템플릿 필요) / CTA = 친구톡(광고 가능, 채널 친구에게만 도달)
  const type = env("KAKAO_MSG_TYPE") === "CTA" ? "CTA" : "ATA";
  const optOut = env("OPT_OUT_GUIDE") || `수신거부: ${SITE} 내 정보에서 알림 끄기`;
  const messages = targets.map((t) => type === "ATA"
    ? {
      to: t.phone, from: env("SENDER_PHONE"), type,
      // 카카오에 승인받은 템플릿의 #{...} 변수 이름과 맞춰야 합니다.
      kakaoOptions: {
        pfId: env("KAKAO_PFID"), templateId: env("KAKAO_TEMPLATE_ID"),
        variables: { "#{이름}": t.name || "고객", "#{제목}": title, "#{내용}": text, "#{링크}": link || SITE },
      },
    }
    : {
      // 광고성 정보는 (광고) 표시와 수신거부 방법을 반드시 넣어야 합니다(정보통신망법).
      to: t.phone, from: env("SENDER_PHONE"), type,
      text: `(광고) ${title}\n\n${text}\n${link || SITE}\n\n${optOut}`.slice(0, 1000),
      kakaoOptions: { pfId: env("KAKAO_PFID") },
    });

  let sent = 0;
  const errors: string[] = [];
  for (let i = 0; i < messages.length; i += 500) {
    const res = await fetch("https://api.solapi.com/messages/v4/send-many/detail", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: await solapiAuth() },
      body: JSON.stringify({ messages: messages.slice(i, i + 500) }),
    });
    const out = await res.json().catch(() => ({}));
    if (res.ok) sent += out?.groupInfo?.count?.registeredSuccess ?? messages.slice(i, i + 500).length;
    else errors.push(String(out?.errorMessage ?? res.status).slice(0, 200));
  }

  await admin.from("launch_notices").insert({
    title, body: text, target_count: targets.length, sent_count: sent,
    result: errors.length ? errors.join(" | ") : "ok", created_by: user.id,
  });
  return json(200, { targets: targets.length, sent, night, errors });
});
