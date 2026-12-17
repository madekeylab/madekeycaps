# Madekeycaps — 아티산 키캡 도감 · 구매 · 작가 응원

**🔗 사이트: https://madekeylab.github.io/madekeycaps/**

전 세계 아티산 키캡 작가 **239명**, 컬러웨이 **70,504점**을 백과사전처럼 찾아보고, 재고가 있으면 바로 주문하고, 좋아하는 작가를 응원하는 사이트입니다.

## 메뉴
| 메뉴 | 내용 |
|---|---|
| 홈 | 작가 둘러보기 · 무작위로 발견하기 · 신제품 |
| 작가 | 검색·국가·정렬. 작가 페이지에서 **응원하기**, **커스텀 주문 문의**, 인스타그램 |
| 발견 | **취향 추천**(스타일 선택 + 수집·보유·응원·최근 본 작품 기반) + 랜덤 탐색 |
| 구매 | 관리자가 등록한 재고. 장바구니 → 주문 신청 → 계좌이체 |
| 수집 | 즐겨찾기. 로그인하면 계정에 저장 |
| 소개 | 이용 방법, 데이터 출처, 개인정보 |
| My Atlas | 내 아티산을 전시하는 가상 전시실. 구매 작품 자동 전시, 내 작가 신작 **NEW** |
| 관리자 | 상품·주문·문의·고객 CSV·런칭 알림(카카오 알림톡)·참고 가격대·입금 계좌 |

작품 상세 페이지에는 판매가(재고가 있을 때) 또는 작가별 참고 가격대가 표시됩니다.

## 구조
```
index.html                 페이지 뼈대 (CSP 포함)
assets/config.js           Supabase 연결 설정 ← 여기에 키를 넣으면 실서버 모드
assets/app.css             스타일
assets/js/app.js           라우팅·화면
assets/js/backend.js       데이터 계층 (Supabase / 데모)
assets/js/atlas.js         My Atlas 전시실
assets/js/admin.js         관리자
assets/js/reco.js          추천
assets/vendor/             Supabase JS (체크섬 검증본)
data/                      도감 데이터 (매일 자동 갱신)
scripts/build_data.py      데이터 생성 (스타일 태그·신작 추적)
supabase/schema.sql        DB 스키마 + 보안 정책
supabase/functions/        알림톡 발송 서버 함수
.github/workflows/         데이터 자동 갱신
```

## 문서
- [SETUP.md](SETUP.md): Supabase·로그인·관리자·알림톡 연결 방법
- [SECURITY.md](SECURITY.md): 보안 설계와 점검 결과
- [RESTORE.md](RESTORE.md): 백업에서 복원하기

## 로컬 실행
```bash
python3 -m http.server 8000
```

## 출처와 권리
도감 데이터는 [Keycap Archivist](https://www.keycap-archivist.com) 공개 데이터베이스([keycap-archivist/database](https://github.com/keycap-archivist/database))에서 가져옵니다.
모든 작품 이미지와 디자인의 권리는 각 작가에게 있습니다.
