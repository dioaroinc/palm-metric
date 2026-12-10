# 손금 측정

손바닥 사진 한 장으로 손금(생명선·두뇌선·감정선·운명선)을 찾아 사진 위에 그리고, 사용자가 고친 선의 길이·곡률·기울기를 측정해 규칙 기반으로 해석하는 웹서비스입니다.

- 설치나 빌드가 필요 없는 정적 웹앱입니다 (`index.html`, `style.css`, `app.js`, `config.js`).
- 사진은 브라우저 안에서만 처리되고 서버로 전송되지 않습니다.
- 손 인식은 MediaPipe Hand Landmarker를 쓰고, 불러오지 못하면 피부 영역 분할 방식으로 대체합니다.

## 설정 (`config.js`)

- `KAKAO_JS_KEY`: Kakao Developers 앱의 JavaScript 키. 앱의 플랫폼 > Web에 사이트 도메인을 등록해야 공유가 동작합니다.
- `SITE_URL`: 배포 주소. 공유 링크와 카카오 공유 이미지(`og.png`)에 쓰입니다.

## 배포

GitHub Pages(main 브랜치 루트)로 배포됩니다: https://dioaroinc.github.io/palm-metric/
