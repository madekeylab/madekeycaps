// Madekeycaps 사이트 설정
// Supabase 대시보드 → Project Settings → API 에서 두 값을 복사해 넣으면 실제 서버 모드로 바뀝니다.
// anon key 는 공개용 키라 여기에 넣어도 됩니다. (보안은 supabase/schema.sql 의 RLS 정책이 지킵니다)
// service_role key 는 절대 여기에 넣지 마세요.
window.MK_CONFIG = Object.freeze({
  supabaseUrl: '',      // 예: 'https://abcdefghijkl.supabase.co'
  supabaseAnonKey: '',  // 예: 'eyJhbGciOi...'
  brand: 'Madekeycaps',
  contact: ''          // 문의처(선택): 예 '카카오톡 채널 @madekeycaps'
});
