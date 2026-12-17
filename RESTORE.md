# 복원 방법 (Artisan Atlas / madekeycaps)

이 압축 파일에는 사이트를 다시 띄우는 데 필요한 소스 코드와 데이터가 모두 들어 있습니다.

```
index.html              페이지
assets/app.css, app.js  스타일·동작
data/                   작가 239명·컬러웨이 70,504점 데이터 (JSON)
scripts/build_data.py   데이터 갱신 스크립트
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

## 3. 데이터 최신화

```bash
python3 scripts/build_data.py
```

작품 이미지는 Keycap Archivist CDN(cdn.keycap-archivist.com)에서 불러오므로 인터넷 연결이 필요합니다.
