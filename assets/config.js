// Madekeycaps 사이트 설정
// Supabase 대시보드 → Project Settings → API Keys 의 Publishable 키(또는 legacy anon 키)를 넣으면 실서버 모드.
// Publishable/anon 키는 공개용이라 여기에 있어도 됩니다. (보안은 supabase/schema.sql 의 RLS 정책이 지킵니다)
// Secret 키 / service_role 키는 절대 여기에 넣지 마세요.
window.MK_CONFIG = Object.freeze({
  supabaseUrl: 'https://vnsdrsbecbhzpbsctgjp.supabase.co',
  supabaseAnonKey: 'sb_publishable_knwKCwriTcAedqW5roFyKg_Y3hpkS7Z',
  brand: 'Madekeycaps',
  contact: ''          // 문의처(선택): 예 '카카오톡 채널 @madekeycaps'
});
