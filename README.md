# 할뤼갈뤼

각자 스마트폰으로 함께 하는 실시간 과일 종치기 웹게임입니다. 보드게임 할리갈리와 규칙이 같습니다.
방장이 방을 만들고, 다른 사람은 4자리 코드·링크·QR로 들어옵니다. 2~6명.

- **실시간 동기화**: Firebase 익명 로그인 + Realtime Database — 공용 프로젝트 `mobile board game`(`mahe-for-mobile`)의 `halligalli/rooms` 경로
- **카드 그림**: 모두 SVG·CSS 코드로 그려서 이미지 파일이 없습니다 (`js/cards.js`, `css/cards.css`). 원작과 다른 과일(체리·레몬·키위·포도)과 그림을 씁니다.
- **배포**: Vercel — https://hallgall.vercel.app (빌드 도구 없음, `main`에 push하면 자동 배포)

## 파일 구성

```
index.html             화면 뼈대
css/cards.css          카드 디자인 (과일 4종 + 물방울 바탕 + 펠트 뒷면)
css/style.css          첫 화면·대기실·게임 화면
js/engine.js           규칙 엔진 (순수 함수, Firebase·화면 모름) — 덱 구성도 여기
js/game.js             상태 포장(version, turn, deadline, endsAt, s), 종 판정 순서·제한시간·대리 처리
js/room.js             방·대기실·접속 상태·호스트 이전 (Firebase) — 원카드 클래식과 같은 구조
js/cards.js            카드·종 SVG
js/app.js              화면 흐름 (첫 화면 → 대기실 → 게임 → 결과)
js/firebase-config.js  공용 Firebase 설정값
firebase/database.rules.halligalli.json   보안 규칙 (mahe 저장소에 붙여 넣는 원본)
tests/run-node.mjs     규칙 엔진·동기화 테스트: node tests/run-node.mjs
design/mockup.html     카드·화면 디자인 시안
```

## 규칙

- 덱: 과일 4종 × (1개 5장, 2개 3장, 3개 3장, 4개 2장, 5개 1장) = **56장**. 똑같이 나누고 남는 카드는 빼 둔다.
- 차례대로 자기 더미 맨 위 카드를 뒤집어 자기 앞에 펼친다(앞 카드 위에 덮는다).
- 펼친 맨 윗장들에서 어떤 과일이든 **정확히 5개**면 종을 친다. 먼저 친 사람이 펼친 카드를 모두 가져가 더미 아래에 넣고, 다음에 뒤집는다.
- **헛종**: 다른 사람(탈락하지 않은) 모두에게 1장씩. 카드가 모자라 다 주면 탈락.
- 뒤집을 카드가 없는 채로 차례가 오면 탈락. 마지막에 남은 한 명이 승리.

### 모바일로 옮기며 정한 것

| 항목 | 내용 |
|---|---|
| 먼저 친 사람 | 서버에 먼저 도착한 순. 각 기기는 자기가 본 `version`을 함께 보내고, 그 사이 상태가 바뀌었으면(누가 먼저 쳤거나 새 카드가 뒤집힘) 무효 — 벌칙도 없음 |
| 종 결과 | 1.5초 동안 친 순간의 맨 윗장들을 보여 주고, 그동안 뒤집기·종을 멈춘다 |
| 헛종 | 친 기기는 1초 더 종을 칠 수 없다 |
| 뒤집기 제한시간 | 기본 5초(없음·3·5·8·12초). 넘기거나 연결이 끊기면 방장 기기가 대신 뒤집는다 |
| 게임 시간 제한 | 기본 없음(5·10·15분). 시간이 다 되면 카드가 가장 많은 사람이 승리 |
| 키보드 | 스페이스 = 종, 엔터·↓·F = 뒤집기 (크롬북·PC) |

## 동기화 구조

- `halligalli/rooms/{code}/meta` 방장·상태·설정, `players/{uid}` 이름·접속, `game` 게임 상태
- `game` = `{ version, phase, turn, at, deadline, endsAt, s }` — `s`는 엔진 상태 JSON 문자열 (원카드·마헤와 같은 방식)
- 행동하는 기기가 엔진으로 새 상태를 계산해 `runTransaction`으로 기록. 보안 규칙이 `version + 1`과 참가자 여부를 검사.

## 로컬에서 시험

```bash
python3 -m http.server 8080
# 에뮬레이터로: npx firebase-tools emulators:start --only auth,database --project demo-halligalli
# http://localhost:8080/?emu=1
```

## 알려진 한계

- 게임 상태가 한 덩어리로 공유되므로, 개발자도구를 열면 다른 사람 더미의 순서를 볼 수 있다 (가족·지인용이라 감수).
- '먼저 친 사람'은 서버 도착 순이라 인터넷이 느린 기기가 조금 불리하다.
