// 규칙 엔진·동기화 테스트: node tests/run-node.mjs
import * as E from '../js/engine.js';
import { wrapState, unwrap, applyActionToNode, overdueAction, RING_PAUSE_MS } from '../js/game.js';

let pass = 0, fail = 0;
function t(name, fn) {
  try { fn(); pass++; console.log('  ✓ ' + name); }
  catch (e) { fail++; console.log('  ✗ ' + name + '\n     ' + e.message); }
}
function eq(a, b, msg = '') {
  const A = JSON.stringify(a), B = JSON.stringify(b);
  if (A !== B) throw new Error(`${msg} 기대값 ${B}, 실제 ${A}`);
}
function ok(v, msg = '') { if (!v) throw new Error(msg || '참이어야 함'); }
function seeded(seed = 1) { return () => ((seed = (seed * 16807) % 2147483647) / 2147483647); }
const P3 = [{ id: 'a', name: '가' }, { id: 'b', name: '나' }, { id: 'c', name: '다' }];
const total = st => st.players.reduce((n, p) => n + E.cardsOf(st, p.id), 0);

// 원하는 상황을 직접 만드는 도우미
function setup({ decks, piles = {}, turn = 0, out = [] }) {
  const st = E.newGame(P3, {}, seeded(3));
  st.decks = { a: [], b: [], c: [], ...decks };
  st.piles = { a: [], b: [], c: [], ...piles };
  st.turn = turn; st.out = out;
  return st;
}

console.log('덱');
t('56장, 과일마다 14장, 개수별 5·3·3·2·1장', () => {
  const d = E.makeDeck();
  eq(d.length, 56); eq(new Set(d).size, 56);
  for (const f of E.FRUITS) {
    const mine = d.filter(id => id[0] === f).map(E.parse);
    eq(mine.length, 14);
    eq([1, 2, 3, 4, 5].map(n => mine.filter(c => c.n === n).length), [5, 3, 3, 2, 1]);
  }
});
t('카드 해석', () => eq(E.parse('c3.17'), { id: 'c3.17', fruit: 'c', n: 3 }));

console.log('새 게임');
t('똑같이 나누고 남는 카드는 빼 둔다', () => {
  for (const n of [2, 3, 4, 5, 6]) {
    const ps = Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'P' + i }));
    const st = E.newGame(ps, {}, seeded(n));
    const per = Math.floor(56 / n);
    for (const p of ps) eq(st.decks[p.id].length, per, `${n}명`);
    eq(st.removed, 56 - per * n);
    eq(new Set(Object.values(st.decks).flat()).size, per * n);
  }
});
t('인원 제한 2~6명', () => {
  let threw = 0;
  try { E.newGame([{ id: 'a', name: 'a' }]); } catch (e) { threw++; }
  try { E.newGame(Array.from({ length: 7 }, (_, i) => ({ id: 'x' + i, name: 'x' }))); } catch (e) { threw++; }
  eq(threw, 2);
});

console.log('뒤집기');
t('차례인 사람만, 맨 위 카드가 펼친 더미 맨 위로', () => {
  const st = setup({ decks: { a: ['c1.0', 'l2.1'], b: ['k3.2'], c: ['g4.3'] } });
  ok(!E.isLegal(st, { type: 'flip' }, 'b'));
  ok(E.isLegal(st, { type: 'flip' }, 'a'));
  const s2 = E.act(st, { type: 'flip', by: 'a' });
  eq(s2.piles.a, ['c1.0']); eq(s2.decks.a, ['l2.1']); eq(E.currentId(s2), 'b');
  eq(st.piles.a, [], '원래 상태는 그대로');
});
t('뒤집을 카드 없이 차례가 오면 탈락하고 건너뛴다', () => {
  const st = setup({ decks: { a: ['c1.0'], b: [], c: ['g4.3'] } });
  const s2 = E.act(st, { type: 'flip', by: 'a' });
  eq(s2.out, ['b']); eq(E.currentId(s2), 'c'); eq(s2.last.outs, ['b']);
  eq(s2.phase, 'play');
});
t('마지막 카드를 뒤집어도 다음 차례까지는 남아 있다', () => {
  const st = setup({ decks: { a: ['c1.0'], b: ['l1.1'], c: ['g4.3'] } });
  const s2 = E.act(st, { type: 'flip', by: 'a' });
  eq(s2.out, []); eq(s2.decks.a, []);
});

console.log('종 치기');
t('5개 판정: 여러 장의 합, 정확히 5', () => {
  const st = setup({ decks: { a: ['c1.9'] }, piles: { a: ['k5.0', 'c2.1'], b: ['c3.2'], c: ['l4.3'] } });
  eq(E.fruitTotals(st), { c: 5, l: 4, k: 0, g: 0 }, '덮인 카드(k5)는 세지 않음');
  eq(E.fiveFruits(st), ['c']);
  const st2 = setup({ piles: { a: ['c2.1'], b: ['c4.2'] } });
  eq(E.fiveFruits(st2), [], '6개는 아님');
});
t('성공: 펼친 카드를 모두 가져가 더미 아래에, 다음 차례는 친 사람', () => {
  const st = setup({ decks: { a: ['g1.8'], b: ['l1.7'], c: ['k1.6'] }, piles: { a: ['k5.0', 'c2.1'], b: ['c3.2'], c: ['l4.3'] }, turn: 0 });
  const s2 = E.act(st, { type: 'ring', by: 'c' });
  eq(s2.last.ok, true); eq(s2.last.fruit, 'c'); eq(s2.last.got, 4);
  eq(s2.decks.c, ['k1.6', 'k5.0', 'c2.1', 'c3.2', 'l4.3']);
  eq([s2.piles.a, s2.piles.b, s2.piles.c], [[], [], []]);
  eq(E.currentId(s2), 'c');
  eq(total(s2), total(st));
});
t('성공한 사람이 더미가 비어 있었어도 다시 살아난다', () => {
  const st = setup({ decks: { a: [], b: ['l1.7'], c: ['k1.6'] }, piles: { a: ['c5.0'] }, turn: 1 });
  const s2 = E.act(st, { type: 'ring', by: 'a' });
  eq(s2.decks.a, ['c5.0']); eq(s2.out, []); eq(E.currentId(s2), 'a');
});
t('헛종: 탈락하지 않은 다른 사람에게 1장씩', () => {
  const st = setup({ decks: { a: ['g1.8', 'g2.9', 'g3.10'], b: ['l1.7'], c: ['k1.6'] }, piles: { a: ['c2.1'] } });
  const s2 = E.act(st, { type: 'ring', by: 'a' });
  eq(s2.last.ok, false); eq(s2.last.to, ['b', 'c']);
  eq(s2.decks.a, ['g3.10']); eq(s2.decks.b, ['l1.7', 'g1.8']); eq(s2.decks.c, ['k1.6', 'g2.9']);
  eq(s2.piles.a, ['c2.1'], '펼친 카드는 그대로');
  eq(E.currentId(s2), 'a', '차례는 그대로');
});
t('헛종 벌칙: 탈락한 사람은 받지 않는다', () => {
  const st = setup({ decks: { a: ['g1.8', 'g2.9'], b: [], c: ['k1.6'] }, out: ['b'], turn: 2 });
  const s2 = E.act(st, { type: 'ring', by: 'a' });
  eq(s2.last.to, ['c']); eq(s2.decks.b, []);
});
t('헛종으로 카드가 다 떨어지면 탈락, 남은 1명이면 게임 끝', () => {
  const st = setup({ decks: { a: ['g1.8'], b: ['l1.7', 'l2.2'], c: [] }, out: ['c'], turn: 0 });
  const s2 = E.act(st, { type: 'ring', by: 'a' });
  eq(s2.out, ['c', 'a']); eq(s2.phase, 'ended'); eq(s2.winner, 'b');
  eq(E.ranking(s2).map(p => p.id), ['b', 'a', 'c']);
});
t('헛종으로 차례인 사람이 탈락하면 다음 사람 차례', () => {
  const st = setup({ decks: { a: ['g1.8'], b: ['l1.7'], c: ['k1.1'] }, turn: 0 });
  const s2 = E.act(st, { type: 'ring', by: 'a' });
  eq(s2.out, ['a']); eq(E.currentId(s2), 'b'); eq(s2.phase, 'play');
});
t('탈락한 사람은 종을 칠 수 없다', () => {
  const st = setup({ decks: { b: ['l1.7'], c: ['k1.1'] }, out: ['a'], turn: 1 });
  ok(!E.isLegal(st, { type: 'ring' }, 'a'));
  ok(E.isLegal(st, { type: 'ring' }, 'b'));
  ok(!E.isLegal(st, { type: 'ring' }, 'zz'), '참가자가 아니면 안 됨');
});

console.log('게임 끝');
t('아무도 뒤집을 수 없으면 카드 많은 순으로 끝', () => {
  const st = setup({ decks: { a: ['c1.0'], b: [], c: [] }, piles: { b: ['l1.1', 'l2.2'], c: ['g1.3'] }, turn: 0 });
  const s2 = E.act(st, { type: 'flip', by: 'a' });
  eq(s2.phase, 'ended'); eq(s2.winner, 'b');
});
t('시간 종료: 카드가 가장 많은 사람이 승리', () => {
  const st = setup({ decks: { a: ['c1.0'], b: ['l1.1', 'l2.2', 'l3.3'], c: ['k1.4', 'k2.5'] } });
  ok(E.isLegal(st, { type: 'timeup', auto: true }, 'nobody'));
  const s2 = E.act(st, { type: 'timeup', auto: true, by: 'a' });
  eq(s2.phase, 'ended'); eq(s2.winner, 'b');
  eq(E.ranking(s2).map(p => p.cards), [3, 2, 1]);
});
t('무작위 진행: 카드 수가 보존되고 언젠가 끝난다', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const rng = seeded(seed);
    const ps = Array.from({ length: 2 + (seed % 5) }, (_, i) => ({ id: 'p' + i, name: 'P' + i }));
    let st = E.newGame(ps, {}, rng);
    const start = total(st);
    let steps = 0;
    while (st.phase === 'play' && steps < 20000) {
      steps++;
      const fives = E.fiveFruits(st).length > 0;
      const alive = E.activeIds(st);
      const r = rng();
      if (fives && r < 0.7) st = E.act(st, { type: 'ring', by: alive[Math.floor(rng() * alive.length)] });
      else if (r < 0.05) st = E.act(st, { type: 'ring', by: alive[Math.floor(rng() * alive.length)] });
      else st = E.act(st, { type: 'flip', by: E.currentId(st) });
      if (total(st) !== start) throw new Error(`seed ${seed}: 카드 수 ${total(st)} ≠ ${start}`);
      if (st.phase === 'play' && !st.decks[E.currentId(st)].length) throw new Error(`seed ${seed}: 차례인 사람이 뒤집을 카드가 없음`);
    }
    // 끝나지 않는 판은 시간 제한으로 끝낸다 (5개가 안 나오면서 계속 돌 수 있음)
    if (st.phase === 'play') st = E.act(st, { type: 'timeup', auto: true, by: 'p0' });
    eq(st.phase, 'ended', `seed ${seed}`);
    ok(st.winner);
  }
});

console.log('동기화 (game.js)');
const players = [{ id: 'a', name: '가' }, { id: 'b', name: '나' }];
t('먼저 도착한 종만 인정, 같은 version으로 늦게 온 종은 무효(벌칙 없음)', () => {
  const st = E.newGame(players, {}, seeded(5), 1000);
  st.piles = { a: ['c2.0'], b: ['c3.1'] };
  let node = wrapState(st, 4, 10000);
  const n1 = applyActionToNode(node, { type: 'ring' }, 'b', { expectedVersion: 4, now: 12000 });
  ok(n1 && unwrap(n1).last.by === 'b' && unwrap(n1).last.ok);
  const n2 = applyActionToNode(n1, { type: 'ring' }, 'a', { expectedVersion: 4, now: 12001 });
  eq(n2, undefined);
});
t('종 결과를 보여 주는 동안은 뒤집기·종 무효, 지나면 가능', () => {
  const st = E.newGame(players, {}, seeded(5), 1000);
  st.piles = { a: ['c2.0'], b: ['c3.1'] };
  const n1 = applyActionToNode(wrapState(st, 1, 10000), { type: 'ring' }, 'b', { expectedVersion: 1, now: 10000 });
  eq(applyActionToNode(n1, { type: 'flip' }, 'b', { expectedVersion: 2, now: 10500 }), undefined);
  eq(applyActionToNode(n1, { type: 'ring' }, 'a', { expectedVersion: 2, now: 10500 }), undefined);
  ok(applyActionToNode(n1, { type: 'flip' }, 'b', { expectedVersion: 2, now: 10000 + RING_PAUSE_MS + 10 }));
});
t('제한시간이 지나면 호스트가 대신 뒤집는다', () => {
  const st = E.newGame(players, { turnSec: 5 }, seeded(5), 1000);
  const node = wrapState(st, 1, 10000);
  const online = { a: { connected: true }, b: { connected: true } };
  eq(overdueAction(node, online, 12000), null);
  const act = overdueAction(node, online, node.deadline + 1);
  eq(act, { type: 'flip', auto: true });
  const n2 = applyActionToNode(node, act, 'b', { expectedVersion: 1, asHost: true, now: node.deadline + 1 });
  eq(unwrap(n2).last.by, 'a'); eq(unwrap(n2).last.auto, true);
});
t('연결이 끊긴 사람 차례는 잠깐 기다렸다 대신 뒤집는다', () => {
  const st = E.newGame(players, { turnSec: 0 }, seeded(5), 1000);
  const node = wrapState(st, 1, 10000);
  eq(node.deadline, 0);
  const players2 = { a: { connected: false }, b: { connected: true } };
  eq(overdueAction(node, players2, 10500), null);
  eq(overdueAction(node, players2, 20000), { type: 'flip', auto: true });
});
t('게임 시간 제한', () => {
  const st = E.newGame(players, { timeLimit: 5 }, seeded(5), 1000);
  const node = wrapState(st, 1, 2000);
  eq(node.endsAt, 1000 + 5 * 60000);
  eq(applyActionToNode(node, { type: 'timeup', auto: true }, 'b', { expectedVersion: 1, now: 5000 }), undefined, '시간 전에는 무효');
  eq(overdueAction(node, {}, node.endsAt), { type: 'timeup', auto: true });
  const n2 = applyActionToNode(node, { type: 'timeup', auto: true }, 'b', { expectedVersion: 1, now: node.endsAt + 1 });
  eq(unwrap(n2).phase, 'ended');
});

console.log(`\n${pass}개 통과, ${fail}개 실패`);
process.exit(fail ? 1 : 0);
