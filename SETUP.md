# 실서버 연결 가이드 (Supabase · 안전거래 · 공제 · 문자 로그인 · 웹 푸시 · 카카오 알림톡)

사이트는 키가 없으면 **데모 모드**(이 브라우저에만 저장)로 동작합니다. 아래 순서대로 하면 실제 회원·주문·알림이 작동합니다.

## 1. Supabase 프로젝트 만들기 (무료)

1. https://supabase.com 가입 → **New project** (Region: Northeast Asia (Seoul) 권장)
2. 왼쪽 **SQL Editor** → `supabase/schema.sql` 내용을 통째로 붙여 넣고 **Run**
   - 여러 번 실행해도 안전합니다. 사이트를 업데이트하면(예: v3 판매·공제 기능) **최신 schema.sql 을 다시 한 번 Run** 하세요. 기존 데이터는 그대로 두고 빠진 표·열·함수만 추가됩니다.
3. **Project Settings → API Keys** 에서 두 값을 복사해 `assets/config.js` 에 넣고 `main` 에 커밋 (✅ 연결 완료: 프로젝트 `madekey`)
   - `supabaseUrl`: `https://xxxx.supabase.co`
   - `supabaseAnonKey`: **Publishable** 키(`sb_publishable_...`) 또는 legacy `anon` 키
   - ⚠️ **Secret** 키(`sb_secret_...`)와 `service_role` 키는 절대 넣지 마세요.

## 2. 로그인(이메일 링크) 설정

**Authentication → URL Configuration**
- Site URL: `https://madekeylab.github.io/madekeycaps/`
- Redirect URLs: `https://madekeylab.github.io/madekeycaps/**`

**Authentication → Providers → Email**: Enable, "Confirm email" 켜기.

> 무료 플랜의 기본 메일 발송은 시간당 몇 통으로 제한됩니다. 고객이 늘면 **Authentication → SMTP Settings** 에서
> 자체 메일 서버(예: Resend, AWS SES)를 연결하세요.

## 2-1. 휴대폰 문자 인증 로그인 (Solapi)

사이트의 로그인 창에는 **휴대폰 문자 인증**과 **이메일 링크** 두 가지가 있습니다. 문자는 Supabase 의 *Send SMS Hook* 이 우리 함수(`send-sms`)를 부르고, 그 함수가 Solapi 로 문자를 보냅니다.

1. Solapi 에서 **발신번호 등록**(본인 인증 필요)과 API Key/Secret 발급
2. 함수 배포 (Supabase 가 직접 부르므로 JWT 검사를 끕니다. 대신 함수가 웹훅 서명을 검사합니다):
   ```bash
   supabase functions deploy send-sms --no-verify-jwt
   ```
3. **Authentication → Hooks → Send SMS hook** → 종류 **HTTPS**, URL `https://<프로젝트>.supabase.co/functions/v1/send-sms` → **Generate secret** → 저장
4. 비밀값 등록 (`v1,whsec_...` 값 그대로):
   ```bash
   supabase secrets set SEND_SMS_HOOK_SECRET='v1,whsec_...' SOLAPI_API_KEY=... SOLAPI_API_SECRET=... SENDER_PHONE=010XXXXXXXX
   ```
5. **Authentication → Providers → Phone** 을 Enable (공급자는 아무거나 골라도 훅이 우선합니다). SMS OTP 만료는 300초 권장.
6. 국내 번호(010 등)만 발송합니다. 문자 요금은 Solapi 에 충전된 금액에서 나갑니다. **Authentication → Rate Limits** 에서 시간당 SMS 수를 적당히(예: 30) 제한하세요.

## 3. 관리자 지정 · 입금 계좌

1. 사이트에서 본인 이메일(또는 휴대폰)로 한 번 로그인
2. SQL Editor 에서 실행:
   ```sql
   update public.profiles set role = 'admin' where email = '본인@이메일';
   -- 휴대폰으로 가입했다면: where phone = '01012345678';
   ```
3. 사이트 상단 계정 메뉴 → **관리자** → 설정 탭에서 입금 계좌와 **판매 수수료(%)** 입력

## 4. 상품 등록 흐름

관리자 → 상품 탭 → 작품 상세 주소(`#/item/작가/ID`)를 붙여 넣으면 작가·이름이 자동 입력됩니다 → 판매가·재고 입력 → 저장.
주문이 들어오면 주문 탭에서 **입금 확인**으로 바꾸세요. 그 순간 구매자의 My Atlas 전시실에 작품이 자동으로 올라갑니다.
**취소**로 바꾸면 재고가 자동 복구됩니다.

## 4-1. 중고·작가 판매 (안전거래)

- 누구나 **판매** 메뉴에서 정산 계좌를 등록한 뒤 중고를 올릴 수 있습니다(실물 사진 필수, 사진은 브라우저에서 줄이고 위치 정보를 지운 뒤 Storage `listing-photos` 에 저장).
- **작가 인증**: 작가가 판매 → 작가 계정 탭에서 신청 → 관리자 → **작가 신청** 탭에서 본인 확인(인스타 DM 등) 후 승인. 승인된 계정만 그 작가의 **새제품**을 올리고 **공제**를 열 수 있습니다.
- 진행: 구매자 주문·입금 → 관리자 **입금 확인** → 판매자에게 알림, 판매자 화면에 배송지 표시 → 판매자 송장 입력 → 구매자 **수령 확인** → 관리자 **주문·정산** 탭에서 판매자 계좌로 이체 후 **정산 완료**.
- 배송지는 판매자가 발송 처리하는 동안에만 보이고, 수령 확인 뒤에는 다시 가려집니다.

## 4-2. 공제 (공동제작)

- 작가(또는 관리자)가 **공제 → 공제 등록**에서 정가·공제가·목표 인원·총 수량·1인 최대·오픈/종료 일시를 정합니다. 오픈은 최소 24시간 뒤여야 합니다.
- 오픈 전까지 '판매 예정'으로 보이고 사전 신청(선입금)을 받습니다. 관리자가 **공제** 탭 → 신청자에서 입금 확인.
- 오픈 시각에 입금 확인 인원이 목표 이상이면 성사(할인가로 오픈 판매), 아니면 자동 취소되고 입금자는 **환불 예정**으로 바뀝니다 → 환불 계좌로 보낸 뒤 **환불 완료**.
- 판정은 누군가 공제 화면을 열 때 자동으로 돌지만, 정확한 시각에 돌리려면 **Database → Extensions → pg_cron** 을 켜고:
  ```sql
  select cron.schedule('mk-gb-tick', '*/5 * * * *', 'select public.gb_tick()');
  ```

## 4-3. 웹 푸시 알림

수집(하트)한 작품이나 응원하는 작가에 새제품·중고·공제가 올라오면 **알림함**에 쌓이고, 푸시를 켠 기기로 알림이 갑니다.

1. 관리자 → 설정 → **웹 푸시 키 만들기**. 화면에 한 번만 나오는 개인 키를 복사해:
   ```bash
   supabase secrets set VAPID_PRIVATE_JWK='{"kty":"EC",...}' SITE_URL=https://madekeylab.github.io/madekeycaps/
   supabase functions deploy push-dispatch
   ```
   개인 키는 Supabase 비밀값에만 두세요(저장소·채팅·메일 금지).
2. 고객은 **내 정보 → 이 기기에서 알림 받기**. 아이폰은 Safari 공유 → **홈 화면에 추가** 후 그 앱에서 켜야 합니다(iOS 16.4+).
3. 사이트가 판매 등록·주문 처리 때 함수를 바로 부르므로 보통은 이것으로 충분합니다. 공제 자동 판정 알림까지 놓치지 않으려면 비밀값 `PUSH_CRON_SECRET` 을 정하고 pg_cron + pg_net 으로 5분마다 호출하세요:
   ```sql
   select cron.schedule('mk-push', '*/5 * * * *', $$select net.http_post(
     url := 'https://<프로젝트>.supabase.co/functions/v1/push-dispatch',
     headers := jsonb_build_object('x-cron-secret', '<PUSH_CRON_SECRET 값>', 'Content-Type', 'application/json'),
     body := '{}'::jsonb)$$);
   ```
- 21시~8시에는 **야간 알림 동의**(내 정보)한 분께만 푸시가 가고, 나머지는 알림함에만 쌓입니다.

## 5. 카카오 알림톡 (신규 런칭 단체 알림)

필요한 것: 사업자등록, **카카오톡 채널**(비즈니스 인증), 발송 대행사 계정(이 코드는 **Solapi** 기준).

1. 카카오톡 채널 개설 → 비즈니스 채널 인증
2. Solapi 가입 → 카카오 **발신 프로필(pfId)** 등록 → 발신번호 등록
3. 알림톡 **템플릿** 등록·승인. 변수 이름을 아래와 맞추세요:
   ```
   #{이름}님, Madekeycaps 소식입니다.
   #{제목}
   #{내용}
   자세히 보기: #{링크}
   ```
4. Supabase CLI 로 함수 배포 · 비밀값 등록:
   ```bash
   supabase functions deploy notify-launch
   supabase secrets set SOLAPI_API_KEY=... SOLAPI_API_SECRET=... KAKAO_PFID=... KAKAO_TEMPLATE_ID=... SENDER_PHONE=010XXXXXXXX
   ```
5. 관리자 → 고객·런칭 알림 탭 → **발송 대상 확인** → **발송**

### ⚠️ 꼭 알아 둘 규칙
- **알림톡은 정보성 메시지 전용**입니다. "신작 출시, 구매하세요" 같은 **광고성 내용은 카카오 정책상 알림톡으로 보낼 수 없어** 템플릿 심사에서 반려될 수 있습니다.
  광고성 런칭 소식은 **친구톡/브랜드 메시지**로 보내야 하며, 채널을 친구 추가한 고객에게만 도달합니다.
  이 경우 비밀값 `KAKAO_MSG_TYPE=CTA` 를 추가하면 같은 버튼으로 친구톡이 발송되고, `(광고)` 표시와 수신거부 안내가 자동으로 붙습니다.
- 광고성 정보는 **사전 수신 동의**한 고객에게만(사이트의 ‘내 정보’ 동의 체크), **21시~8시**에는 야간 동의 고객에게만 보냅니다. 이 규칙은 함수가 자동으로 지킵니다.
- 수신 동의 고객에게는 **2년마다 수신 동의 여부를 다시 알려야** 합니다(정보통신망법). 동의 일시는 `profiles.marketing_opt_in_at` 에 기록됩니다.
- 대행사 정책·요금은 바뀔 수 있으니 계약 전 최신 안내를 확인하세요.

알림톡 계약 전에는 관리자 화면의 **수신 동의 고객 CSV** 로 명단을 내려받아 다른 도구로 보낼 수도 있습니다.

## 6. 데이터 자동 갱신

`.github/workflows/update-data.yml` 이 매일 새벽 카탈로그를 받아 `data/` 를 갱신합니다(신작 NEW 표시).
저장소 **Settings → Actions → General → Workflow permissions** 를 **Read and write** 로 두세요.
수동 실행: Actions 탭 → Update archive data → Run workflow.
