# 할뤼갈뤼 — 작업 안내

- 빌드 도구 없음. `main`에 push하면 Vercel이 자동 배포한다 → https://hallgall.vercel.app 원카드 클래식(`dakkorae/one-card`)과 같은 구조.
- Firebase: 공용 프로젝트 `mahe-for-mobile`("mobile board game"), Realtime Database 경로 `halligalli/rooms`. 마헤·원카드 등과 같은 서버.
- 보안 규칙은 `halligalli` 항목(원카드 `onecard` 항목과 같은 구조). 원본은 이 저장소의 `firebase/database.rules.halligalli.json`이고 2026-12-04 서버에 배포했다. `dakkorae/mahe` 저장소 `database.rules.json`에도 이 항목을 넣어 둬야 한다 (그쪽에서 배포하면 덮어쓰므로). DB 구조를 바꾸면 양쪽 다 바꾼다.
- 규칙 엔진(`js/engine.js`)은 순수 함수로 유지하고, 바꾸면 `node tests/run-node.mjs`를 돌린다.
- 카드 그림은 `js/cards.js`(SVG)와 `css/cards.css`. 원작 할리갈리의 과일(딸기·바나나·라임·자두)·그림은 쓰지 않는다 → 체리·레몬·키위·포도.
- 앱 안 이름은 '할뤼갈뤼'.
- localStorage 접두사 `hg_`.
- UI 문구는 한국어, 커밋 메시지도 한국어로 짧게.
