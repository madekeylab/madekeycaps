// Madekeycaps · 문자 인증번호 발송 (Supabase Auth 'Send SMS Hook' → Solapi)
//
// Supabase 의 휴대폰 로그인은 기본으로 Twilio 등 해외 업체만 지원합니다. 국내 문자(Solapi)로 보내기 위해
// Auth Hooks 의 Send SMS Hook 이 이 함수를 호출하게 합니다.
//
// 배포:  supabase functions deploy send-sms --no-verify-jwt
// 비밀값:
//   SEND_SMS_HOOK_SECRET  Auth → Hooks → Send SMS hook 을 만들 때 나오는 비밀값 (v1,whsec_... 형태 그대로)
//   SOLAPI_API_KEY / SOLAPI_API_SECRET / SENDER_PHONE  notify-launch 와 같음 (발신번호는 Solapi 에 사전 등록 필요)
//
// 보안: 요청 서명(Standard Webhooks)을 검증해 Supabase Auth 가 보낸 요청만 처리합니다. 인증번호는 기록하지 않습니다.

const env = (k: string) => Deno.env.get(k) ?? "";
const te = new TextEncoder();
const fail = (status: number, message: string) =>
  new Response(JSON.stringify({ error: { http_code: status, message } }), { status, headers: { "Content-Type": "application/json" } });

function b64dec(s: string) { return Uint8Array.from(atob(s), (c) => c.charCodeAt(0)); }
function b64enc(b: Uint8Array) { let s = ""; for (const x of b) s += String.fromCharCode(x); return btoa(s); }

async function verify(req: Request, body: string) {
  const id = req.headers.get("webhook-id") ?? "";
  const ts = req.headers.get("webhook-timestamp") ?? "";
  const sigs = (req.headers.get("webhook-signature") ?? "").split(" ");
  if (!id || !/^\d+$/.test(ts) || Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false;
  const secret = env("SEND_SMS_HOOK_SECRET").replace(/^v1,/, "").replace(/^whsec_/, "");
  if (!secret) return false;
  const key = await crypto.subtle.importKey("raw", b64dec(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = b64enc(new Uint8Array(await crypto.subtle.sign("HMAC", key, te.encode(`${id}.${ts}.${body}`))));
  return sigs.some((s) => {
    const v = s.startsWith("v1,") ? s.slice(3) : "";
    if (v.length !== mac.length) return false;
    let d = 0;
    for (let i = 0; i < v.length; i++) d |= v.charCodeAt(i) ^ mac.charCodeAt(i);
    return d === 0;
  });
}

async function solapiAuth() {
  const date = new Date().toISOString();
  const salt = crypto.randomUUID().replaceAll("-", "");
  const key = await crypto.subtle.importKey("raw", te.encode(env("SOLAPI_API_SECRET")), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, te.encode(date + salt));
  const hex = [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `HMAC-SHA256 apiKey=${env("SOLAPI_API_KEY")}, date=${date}, salt=${salt}, signature=${hex}`;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return fail(405, "method not allowed");
  const body = await req.text();
  if (!(await verify(req, body))) return fail(401, "invalid signature");

  let p: { user?: { phone?: string }; sms?: { otp?: string } };
  try { p = JSON.parse(body); } catch { return fail(400, "invalid json"); }
  let to = String(p.user?.phone ?? "").replace(/\D/g, "");
  if (to.startsWith("82")) to = "0" + to.slice(2);
  const otp = String(p.sms?.otp ?? "");
  if (!/^01[016789]\d{7,8}$/.test(to)) return fail(400, "국내 휴대폰 번호만 지원합니다");
  if (!/^\d{4,10}$/.test(otp)) return fail(400, "invalid otp");
  for (const k of ["SOLAPI_API_KEY", "SOLAPI_API_SECRET", "SENDER_PHONE"]) if (!env(k)) return fail(500, `missing secret ${k}`);

  const res = await fetch("https://api.solapi.com/messages/v4/send", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: await solapiAuth() },
    body: JSON.stringify({ message: { to, from: env("SENDER_PHONE"), text: `[Madekeycaps] 인증번호 ${otp}\n5분 안에 입력해 주세요. 타인에게 알려 주지 마세요.` } }),
  });
  if (!res.ok) {
    const out = await res.json().catch(() => ({}));
    console.error("solapi", res.status, out?.errorCode);
    return fail(502, "문자 발송에 실패했습니다");
  }
  await res.body?.cancel();
  return new Response("{}", { headers: { "Content-Type": "application/json" } });
});
