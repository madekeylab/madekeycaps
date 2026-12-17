# Artisan Atlas — 아티산 키캡 작가 도감

**🔗 사이트: https://madekeylab.github.io/madekeycaps/**

전 세계 아티산 키캡 작가 **239명**, 조각(sculpt) **3,101개**, 컬러웨이 **70,504점**을 작가별로 둘러보는 정적 웹사이트입니다.

- **작가 디렉터리**: 이름·인스타그램 검색, 국가 필터, A–Z 점프, 정렬(이름 / 컬러웨이 수 / 조각 수 / 최근 활동 / 활동 시작)
- **작가 페이지**: 인스타그램·웹사이트·디스코드·카탈로그 링크, 활동 연도, 조각별 필터, 컬러웨이 검색·정렬
- **작품 보기(라이트박스)**: 고해상도 이미지, 조각, 출시일, 수량, 스템, 커미션/기브어웨이, 사진 크레딧, ← → 키·스와이프 탐색
- **발견**: 아카이브 전체에서 무작위로 섞어 보기
- **즐겨찾기**: 브라우저(localStorage)에 저장

## 실행

빌드 과정이 없는 정적 사이트입니다. `fetch()`를 쓰므로 로컬 서버로 여세요.

```bash
python3 -m http.server 8000
```

GitHub Pages(브랜치 루트)에 그대로 배포할 수 있습니다.

## 구조

```
index.html              페이지 뼈대
assets/app.css          스타일 (라이트/다크 자동)
assets/app.js           라우팅·렌더링·라이트박스
data/makers.json        작가 인덱스 + '발견' 풀
data/makers/<slug>.json 작가별 조각·컬러웨이
scripts/build_data.py   데이터 생성 스크립트
```

## 데이터 갱신

```bash
python3 scripts/build_data.py
```

## 출처와 권리

작가 정보·인스타그램·작품 메타데이터는 [Keycap Archivist](https://www.keycap-archivist.com)의 공개 데이터베이스
([keycap-archivist/database](https://github.com/keycap-archivist/database))에서 가져왔으며, 이는 작가와 수집가가 관리하는
[keycap.info](https://keycap.info) 카탈로그를 동기화한 것입니다. 이미지는 Keycap Archivist CDN에서 직접 불러오며,
모든 작품 이미지와 디자인의 권리는 각 작가에게 있습니다.
