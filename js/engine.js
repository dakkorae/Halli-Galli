// 할뤼갈뤼 — 규칙 엔진 (순수 함수: Firebase·화면을 모른다)
// 카드 id: 과일 글자 + 개수 + '.' + 일련번호  예) 'c3.17' = 체리 3개
//   과일: c 체리 · l 레몬 · k 키위 · g 포도
// 상태 s = { players:[{id,name}], settings, decks:{id:[카드…]}, piles:{id:[카드…]}, out:[id…],
//           turn, phase:'play'|'ended', winner, startedAt, seq, last }
//   decks[id][0] 이 맨 위(다음에 뒤집을 카드), piles[id] 의 마지막이 펼쳐진 맨 윗장.

export const FRUITS = ['c', 'l', 'k', 'g'];
export const FRUIT_NAME = { c: '체리', l: '레몬', k: '키위', g: '포도' };
export const COUNT_SPEC = { 1: 5, 2: 3, 3: 3, 4: 2, 5: 1 }; // 과일 하나당 개수별 장수 (14장)
export const DECK_SIZE = 56;
export const TARGET = 5; // 이 개수가 딱 맞으면 종을 친다
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 6;
export const DEFAULT_SETTINGS = { turnSec: 5, timeLimit: 0 }; // timeLimit: 분 (0 = 없음)

export function makeDeck() {
  const d = [];
  let i = 0;
  for (const f of FRUITS) for (const n of [1, 2, 3, 4, 5]) for (let k = 0; k < COUNT_SPEC[n]; k++) d.push(`${f}${n}.${i++}`);
  return d;
}
export const parse = id => ({ id, fruit: id[0], n: +id[1] });

export function shuffle(arr, rng = Math.random) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// 56장을 똑같이 나누고 남는 카드는 빼 둔다
export function newGame(players, settings = {}, rng = Math.random, now = 0) {
  if (players.length < MIN_PLAYERS || players.length > MAX_PLAYERS) throw new Error(`${MIN_PLAYERS}~${MAX_PLAYERS}명이 필요해요`);
  const deck = shuffle(makeDeck(), rng);
  const per = Math.floor(DECK_SIZE / players.length);
  const decks = {}, piles = {};
  players.forEach((p, i) => {
    decks[p.id] = [];
    piles[p.id] = [];
    for (let k = 0; k < per; k++) decks[p.id].push(deck[k * players.length + i]);
  });
  return {
    players: players.map(p => ({ id: p.id, name: p.name })),
    settings: { ...DEFAULT_SETTINGS, ...settings },
    decks, piles, out: [],
    removed: DECK_SIZE - per * players.length,
    turn: 0, phase: 'play', winner: null,
    startedAt: now,
    seq: 1, last: { seq: 1, type: 'start' },
  };
}

// ---------- 조회 ----------
export const currentId = st => st.players[st.turn].id;
export const nameOf = (st, id) => (st.players.find(p => p.id === id) || { name: '?' }).name;
export const isOut = (st, id) => st.out.includes(id);
export const activeIds = st => st.players.filter(p => !st.out.includes(p.id)).map(p => p.id);
export const topOf = (st, id) => { const p = st.piles[id] || []; return p.length ? p[p.length - 1] : null; };
export const cardsOf = (st, id) => (st.decks[id] || []).length + (st.piles[id] || []).length;

// 펼쳐진 맨 윗장들의 과일 합계
export function fruitTotals(st) {
  const t = { c: 0, l: 0, k: 0, g: 0 };
  for (const p of st.players) {
    const top = topOf(st, p.id);
    if (top) { const c = parse(top); t[c.fruit] += c.n; }
  }
  return t;
}
// 딱 5개인 과일들 (없으면 빈 배열)
export const fiveFruits = st => { const t = fruitTotals(st); return FRUITS.filter(f => t[f] === TARGET); };

// ---------- 판정 ----------
export function isLegal(st, action, by) {
  if (!st || st.phase !== 'play') return false;
  if (action.type === 'timeup') return !!action.auto; // 호스트 기기가 시간 종료를 알림
  if (!st.players.some(p => p.id === by)) return false;
  switch (action.type) {
    case 'flip': return currentId(st) === by && st.decks[by].length > 0;
    case 'ring': return !isOut(st, by);
    default: return false;
  }
}

// 새 상태를 돌려준다 (원래 상태는 건드리지 않음)
export function act(state, action) {
  const s = JSON.parse(JSON.stringify(state));
  const by = action.by;
  s.seq += 1;
  if (action.type === 'flip') {
    const card = s.decks[by].shift();
    s.piles[by].push(card);
    s.last = { seq: s.seq, type: 'flip', by, card, auto: !!action.auto };
    advance(s, s.turn);
  } else if (action.type === 'ring') {
    ring(s, by);
  } else if (action.type === 'timeup') {
    s.last = { seq: s.seq, type: 'timeup' };
    finish(s);
  }
  return s;
}

function ring(s, by) {
  const tops = s.players.map(p => topOf(s, p.id)).filter(Boolean);
  const fives = fiveFruits(s);
  if (fives.length) {
    // 성공: 펼쳐진 카드를 모두(자리 순서, 아래에서 위로) 가져가 내 더미 아래에 넣는다
    const got = [];
    for (const p of s.players) { got.push(...s.piles[p.id]); s.piles[p.id] = []; }
    s.decks[by].push(...got);
    s.turn = s.players.findIndex(p => p.id === by); // 종을 친 사람이 다음에 뒤집는다
    s.last = { seq: s.seq, type: 'ring', ok: true, by, fruit: fives[0], got: got.length, tops };
    return;
  }
  // 헛종: 다른 사람(탈락하지 않은)에게 1장씩, 내 차례 다음 사람부터
  const n = s.players.length, me = s.players.findIndex(p => p.id === by);
  const to = [];
  for (let k = 1; k < n; k++) {
    const id = s.players[(me + k) % n].id;
    if (isOut(s, id)) continue;
    if (!s.decks[by].length) break;
    s.decks[id].push(s.decks[by].shift());
    to.push(id);
  }
  s.last = { seq: s.seq, type: 'ring', ok: false, by, to, tops, outs: [] };
  if (!s.decks[by].length) {
    s.out.push(by);
    s.last.outs.push(by);
    if (currentId(s) === by) advance(s, s.turn);
    else checkEnd(s);
  }
}

// 다음 사람에게 차례를 넘긴다. 뒤집을 카드가 없는 사람은 차례가 왔을 때 탈락.
function advance(s, from) {
  const n = s.players.length;
  const canFlip = id => !isOut(s, id) && s.decks[id].length > 0;
  if (!s.players.some(p => canFlip(p.id))) { finish(s); return; } // 아무도 뒤집을 수 없으면 카드 많은 순
  s.last.outs = s.last.outs || [];
  for (let k = 1; k <= n; k++) {
    const j = (from + k) % n, id = s.players[j].id;
    if (isOut(s, id)) continue;
    if (!s.decks[id].length) { s.out.push(id); s.last.outs.push(id); continue; }
    s.turn = j;
    break;
  }
  checkEnd(s);
}

function checkEnd(s) {
  if (activeIds(s).length <= 1) finish(s);
}

function finish(s) {
  s.phase = 'ended';
  s.winner = ranking(s)[0].id;
}

// 순위: 남은 사람(가진 카드 많은 순) → 탈락한 사람(늦게 탈락한 순)
export function ranking(st) {
  const alive = st.players.filter(p => !isOut(st, p.id))
    .map(p => ({ id: p.id, name: p.name, cards: cardsOf(st, p.id), out: false }))
    .sort((a, b) => b.cards - a.cards || (st.decks[b.id].length - st.decks[a.id].length));
  const gone = st.out.slice().reverse().map(id => ({ id, name: nameOf(st, id), cards: cardsOf(st, id), out: true }));
  return alive.concat(gone);
}

// 사건 설명 (알림 문구)
export function describe(st, ev) {
  if (!ev) return '';
  const nm = id => nameOf(st, id) + ' 님';
  const outs = ev.outs && ev.outs.length ? ` · ${ev.outs.map(nm).join(', ')} 탈락` : '';
  switch (ev.type) {
    case 'flip': return `${nm(ev.by)}이 ${FRUIT_NAME[ev.card[0]]} ${ev.card[1]}개를 뒤집었어요${ev.auto ? ' (시간 초과)' : ''}${outs}`;
    case 'ring': return ev.ok
      ? `땡! ${nm(ev.by)}이 ${FRUIT_NAME[ev.fruit]} 5개를 찾아 ${ev.got}장을 가져갔어요`
      : `헛종! ${nm(ev.by)}이 ${ev.to.length}장을 나눠 줬어요${outs}`;
    case 'timeup': return '시간이 다 됐어요!';
    default: return '';
  }
}
