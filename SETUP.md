# 실서버 연결 가이드 (Supabase · 계좌이체 · 카카오 알림톡)

사이트는 키가 없으면 **데모 모드**(이 브라우저에만 저장)로 동작합니다. 아래 순서대로 하면 실제 회원·주문·알림이 작동합니다.

## 1. Supabase 프로젝트 만들기 (무료)

1. https://supabase.com 가입 → **New project** (Region: Northeast Asia (Seoul) 권장)
2. 왼쪽 **SQL Editor** → `supabase/schema.sql` 내용을 통째로 붙여 넣고 **Run**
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

## 3. 관리자 지정 · 입금 계좌

1. 사이트에서 본인 이메일로 한 번 로그인
2. SQL Editor 에서 실행:
   ```sql
   update public.profiles set role = 'admin' where email = '본인@이메일';
   ```
3. 사이트 상단 계정 메뉴 → **관리자** → 설정 탭에서 입금 계좌 입력

## 4. 상품 등록 흐름

관리자 → 상품 탭 → 작품 상세 주소(`#/item/작가/ID`)를 붙여 넣으면 작가·이름이 자동 입력됩니다 → 판매가·재고 입력 → 저장.
주문이 들어오면 주문 탭에서 **입금 확인**으로 바꾸세요. 그 순간 구매자의 My Atlas 전시실에 작품이 자동으로 올라갑니다.
**취소**로 바꾸면 재고가 자동 복구됩니다.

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
