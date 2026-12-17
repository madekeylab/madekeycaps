# 복원 방법 (Madekeycaps)

이 압축 파일에는 사이트를 다시 띄우는 데 필요한 소스 코드와 데이터가 모두 들어 있습니다.

```
index.html, assets/     사이트 화면·동작 (assets/config.js 에 Supabase 설정)
data/                   작가 239명·컬러웨이 70,504점 데이터 (JSON)
scripts/build_data.py   데이터 갱신 스크립트
supabase/               DB 스키마·보안 정책·알림톡 함수 (SETUP.md 참고)
.github/workflows/      데이터 자동 갱신
.nojekyll               GitHub Pages 설정 파일
```

## 1. 내 컴퓨터에서 바로 보기

압축을 푼 폴더에서:

```bash
python3 -m http.server 8000
```

브라우저에서 http://localhost:8000 을 엽니다. (index.html을 더블클릭하면 데이터가 안 불러와지니 꼭 서버로 여세요.)

## 2. GitHub Pages에 다시 올리기

1. GitHub에서 새 **Public** 저장소를 만듭니다.
2. 압축을 푼 폴더에서:

```bash
git init -b main
git add -A
git commit -m "Restore Artisan Atlas"
git remote add origin https://github.com/<계정>/<저장소>.git
git push -u origin main
```

3. 저장소 Settings → Pages → Branch `main`, `/ (root)` → Save.

## 3. 회원·주문 데이터

회원·주문·수집 데이터는 Supabase 에 있습니다. Supabase 대시보드 → Database → Backups 에서 백업하세요.
새 Supabase 프로젝트로 옮길 때는 `supabase/schema.sql` 을 먼저 실행한 뒤 데이터를 가져오면 됩니다.

## 4. 데이터 최신화

```bash
python3 scripts/build_data.py
```

작품 이미지는 Keycap Archivist CDN(cdn.keycap-archivist.com)에서 불러오므로 인터넷 연결이 필요합니다.
