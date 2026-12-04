// 할뤼갈뤼 — 상태 포장·동기화 판단
// 온라인: halligalli/rooms/{code}/game 노드를 runTransaction으로 갱신한다.
// 노드 모양: { version, phase, turn, at, deadline, endsAt, s }  (s = 엔진 상태 JSON 문자열)
// 문자열로 저장하는 이유: Realtime Database는 빈 배열을 지워 버려 상태가 깨진다(원카드·마헤와 같은 방식).
//
// 종 치기 판정: 각 기기는 '자기가 본 version'을 함께 보낸다. 트랜잭션은 서버에 먼저 도착한 것부터
// 반영되므로, 그 사이 누가 먼저 종을 쳤거나 카드가 새로 뒤집혔으면 version이 달라져 무효가 된다
// (헛종 벌칙도 받지 않는다). 즉 '먼저 친 사람'은 서버 도착 순서로 정해진다.
import * as E from './engine.js';

export const RING_PAUSE_MS = 1500;   // 종을 친 뒤 결과를 보여 주며 뒤집기·종을 멈추는 시간
export const ANIM_GRACE_MS = 800;    // 화면에 카드가 그려지는 시간만큼 제한시간을 늘려 준다
export const ABSENT_GRACE_MS = 3000; // 차례인 사람이 접속이 끊겼으면 이만큼 기다린 뒤 대신 뒤집기

export function wrapState(state, version, now) {
  const sec = state.settings && state.settings.turnSec;
  const play = state.phase === 'play';
  const pause = state.last && state.last.type === 'ring' ? RING_PAUSE_MS : 0;
  const lim = state.settings && state.settings.timeLimit;
  return {
    version,
    phase: state.phase,
    turn: play ? E.currentId(state) : '',
    at: now,
    deadline: play && sec ? now + pause + sec * 1000 + ANIM_GRACE_MS : 0,
    endsAt: play && lim ? state.startedAt + lim * 60000 : 0,
    s: JSON.stringify(state),
  };
}

export function unwrap(node) {
  if (!node || !node.s) return null;
  try { return JSON.parse(node.s); } catch (e) { return null; }
}

// 종을 친 직후(결과 보여 주는 중)인지
export const inPause = (node, st, now) => !!(st && st.last && st.last.type === 'ring' && now < node.at + RING_PAUSE_MS);

// 트랜잭션 안에서 부른다: 새 노드, 적용할 수 없으면 undefined
// asHost: 호스트 기기가 차례인 사람 대신 뒤집거나(제한시간·연결 끊김) 시간 종료를 처리
export function applyActionToNode(node, action, uid, { expectedVersion, asHost = false, now = Date.now() } = {}) {
  if (!node) return undefined;
  if (expectedVersion != null && node.version !== expectedVersion) return undefined;
  const state = unwrap(node);
  if (!state) return undefined;
  if (action.type !== 'timeup' && inPause(node, state, now + 100)) return undefined;
  if (action.type === 'timeup' && !(node.endsAt && now >= node.endsAt)) return undefined;
  const by = asHost && action.type === 'flip' ? E.currentId(state) : uid;
  if (!E.isLegal(state, action, by)) return undefined;
  const next = E.act(state, { ...action, by });
  return wrapState(next, node.version + 1, now);
}

// 호스트 기기가 주기적으로 확인: 대신 처리할 행동이 있으면 돌려준다
export function overdueAction(node, players, now) {
  if (!node || node.phase !== 'play') return null;
  if (node.endsAt && now >= node.endsAt) return { type: 'timeup', auto: true };
  const actor = players && players[node.turn];
  const absent = !actor || actor.connected === false;
  if ((node.deadline && now > node.deadline) || (absent && now > node.at + RING_PAUSE_MS + ABSENT_GRACE_MS)) return { type: 'flip', auto: true };
  return null;
}
