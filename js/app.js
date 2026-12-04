// 할뤼갈뤼 — 화면 흐름 (첫 화면 → 대기실 → 게임 → 결과)
import * as E from './engine.js';
import { unwrap, overdueAction, inPause, RING_PAUSE_MS } from './game.js';
import * as Room from './room.js';
import { cardHTML, backHTML, bellSVG, installDefs } from './cards.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function store(k, v) {
  try {
    if (v === undefined) return localStorage.getItem('hg_' + k);
    if (v === null) localStorage.removeItem('hg_' + k); else localStorage.setItem('hg_' + k, v);
  } catch (e) { return null; }
}
let toastTimer;
function toast(msg) {
  const t = $('toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
}
let evTimer;
function eventToast(msg) {
  if (!msg) return;
  const t = $('eventToast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(evTimer); evTimer = setTimeout(() => t.classList.remove('show'), 2400);
}
const initial = name => (String(name || '?').trim()[0] || '?').toUpperCase();

// ---------- 효과음·진동 ----------
let audioCtx = null;
const soundOn = () => store('sound') !== '0';
const vibeOn = () => store('vibe') !== '0';
const vibrate = p => { if (vibeOn() && navigator.vibrate) try { navigator.vibrate(p); } catch (e) { /* 무시 */ } };
function ctx() {
  audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
  if (audioCtx.state === 'suspended') audioCtx.resume();
  return audioCtx;
}
function tone(freq, { at = 0, dur = 0.1, type = 'sine', vol = 0.12 } = {}) {
  const a = ctx(), t = a.currentTime + at;
  const o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
  o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur + 0.02);
}
function play(fn) { if (!soundOn()) return; try { fn(); } catch (e) { /* 소리 없이 */ } }
const sfx = {
  flip: () => play(() => { tone(420, { dur: 0.05, type: 'triangle', vol: 0.09 }); tone(640, { at: 0.03, dur: 0.05, type: 'triangle', vol: 0.06 }); }),
  // 종: 배음 몇 개를 길게 울린다
  ding: () => play(() => { [[1568, 0.16], [2352, 0.07], [3920, 0.04], [784, 0.05]].forEach(([f, v]) => tone(f, { dur: 1.3, vol: v })); }),
  buzz: () => play(() => { tone(150, { dur: 0.28, type: 'square', vol: 0.06 }); tone(110, { at: 0.12, dur: 0.3, type: 'square', vol: 0.05 }); }),
  myTurn: () => { play(() => { tone(660, { dur: 0.1 }); tone(880, { at: 0.08, dur: 0.12 }); }); vibrate(50); },
  win: () => play(() => [523, 659, 784, 1046].forEach((f, i) => tone(f, { at: i * 0.12, dur: 0.18 }))),
  out: () => play(() => [392, 330, 262].forEach((f, i) => tone(f, { at: i * 0.12, dur: 0.16, type: 'triangle' }))),
};

// ---------- 앱 상태 ----------
const app = {
  code: null, room: null, unwatch: null,
  state: null, node: null,
  shownSeq: 0, busy: false, ringing: false, lockUntil: 0, lastOverdueTry: -1,
  view: 'home', onlineError: null, ovTimer: null,
};
const me = () => Room.myUid();
const isHost = () => !!(app.room && app.room.meta && app.room.meta.hostUid === me());

// ---------- 시작 ----------
function setProgress(p, text) { $('progressBar').style.width = Math.round(p * 100) + '%'; if (text) $('loadingText').textContent = text; }
function fanHTML() {
  return ['c2.0', 'l3.0', 'k5.0', 'g1.0'].map((id, i) => cardHTML(id, { style: `transform:translateX(-50%) rotate(${(i - 1.5) * 15}deg)` })).join('');
}

async function boot() {
  installDefs();
  $('loadingFan').innerHTML = fanHTML();
  setProgress(0.15, '글꼴 불러오는 중…');
  try {
    await Promise.race([
      Promise.all(['16px "Black Han Sans"', '400 16px "Nanum Gothic"', '800 16px "Nanum Gothic"'].map(f => document.fonts.load(f))),
      new Promise(r => setTimeout(r, 3000)),
    ]);
  } catch (e) { /* 글꼴 없이 진행 */ }
  setProgress(0.5, '서버에 연결하는 중…');
  try {
    await Room.initOnline();
    setProgress(0.9);
    // 새로고침·앱 전환 후 같은 방으로 복귀
    const q = new URLSearchParams(location.search);
    const saved = store('room');
    if (saved && (!q.get('room') || q.get('room') === saved)) {
      const res = await Room.joinRoom(saved, store('name') || '');
      if (res.ok) { $('loading').hidden = true; enterRoom(saved); return; }
      store('room', null);
    }
  } catch (e) {
    console.error(e);
    app.onlineError = e.code === 'auth/operation-not-allowed' || e.code === 'auth/admin-restricted-operation'
      ? 'Firebase에서 익명 로그인이 꺼져 있어요'
      : '서버 연결에 실패했어요: ' + (e.code || e.message);
  }
  $('loading').hidden = true;
  showHome();
}

// ---------- 첫 화면 ----------
function showHome(err = '') {
  app.view = 'home';
  $('game').hidden = true;
  const scr = $('screen'); scr.hidden = false;
  const q = new URLSearchParams(location.search);
  const inviteCode = /^\d{4}$/.test(q.get('room') || '') ? q.get('room') : '';
  scr.innerHTML = `
    <div class="hero"><div class="fan">${fanHTML()}</div><div class="wordmark">할뤼갈뤼<span>FRUIT BELL</span></div>
      <p>과일이 딱 5개면 땡! · 각자 휴대폰으로 2~${E.MAX_PLAYERS}명</p></div>
    ${app.onlineError ? `<div class="panel err">${esc(app.onlineError)}</div>` : ''}
    <div class="panel">
      <label class="field"><span>내 이름</span><input id="inName" class="input" maxlength="10" placeholder="이름 (최대 10자)" value="${esc(store('name') || '')}"></label>
      ${inviteCode ? `
        <button id="btnJoinInvite" class="btn accent">방 ${inviteCode}에 참가하기</button>
        <button id="btnCreate" class="btn-line">새 방 만들기</button>` : `
        <button id="btnCreate" class="btn">방 만들기</button>
        <h2 style="margin:18px 0 8px">방 코드로 참가</h2>
        <div class="row2"><input id="inCode" class="input code" inputmode="numeric" maxlength="4" placeholder="0000"><button id="btnJoin" class="btn light" style="max-width:110px">참가</button></div>`}
      <div id="homeErr" class="err">${esc(err)}</div>
    </div>
    <button id="btnHomeRules" class="btn-text">규칙 보기</button>`;
  const nameVal = () => {
    const n = $('inName').value.trim();
    if (!n) { $('homeErr').textContent = '이름을 입력해 주세요'; $('inName').focus(); return null; }
    store('name', n); return n;
  };
  const guard = async fn => {
    if (app.busy) return;
    if (app.onlineError) { $('homeErr').textContent = app.onlineError; return; }
    app.busy = true;
    try { await fn(); } catch (e) { console.error(e); $('homeErr').textContent = e.message || '문제가 생겼어요'; }
    app.busy = false;
  };
  $('btnCreate').onclick = () => guard(async () => {
    const n = nameVal(); if (!n) return;
    const code = await Room.createRoom(n);
    enterRoom(code);
  });
  const join = code => guard(async () => {
    const n = nameVal(); if (!n) return;
    const res = await Room.joinRoom(code, n);
    if (!res.ok) { $('homeErr').textContent = res.error; return; }
    enterRoom(res.code);
  });
  if (inviteCode) $('btnJoinInvite').onclick = () => join(inviteCode);
  else {
    $('btnJoin').onclick = () => join($('inCode').value);
    $('inCode').addEventListener('keydown', e => { if (e.key === 'Enter') join($('inCode').value); });
  }
  $('btnHomeRules').onclick = () => { $('rules').hidden = false; };
}

// ---------- 방 ----------
function enterRoom(code) {
  app.code = code;
  store('room', code);
  history.replaceState(null, '', location.pathname + (location.search.includes('emu=1') ? '?emu=1' : ''));
  if (app.unwatch) app.unwatch();
  app.shownSeq = 0; app.state = null;
  app.unwatch = Room.watchRoom(code, onRoom);
}

function exitToHome(msg) {
  if (app.unwatch) { app.unwatch(); app.unwatch = null; }
  store('room', null);
  app.code = null; app.room = null; app.state = null; app.node = null;
  ['menu', 'rules', 'confirm'].forEach(id => { $(id).hidden = true; });
  $('result').hidden = true; $('ringOv').hidden = true;
  showHome();
  if (msg) toast(msg);
}

function onRoom(room) {
  app.room = room;
  if (!room.meta) { exitToHome('방이 닫혔어요'); return; }
  if (!room.players[me()] && room.meta.status === 'lobby') { exitToHome('방에서 나왔어요'); return; }
  Room.maybeTakeHost(app.code, room);
  const st = unwrap(room.game);
  if (room.meta.status === 'lobby' || !st) { renderLobby(room); return; }
  if (!st.decks[me()]) { renderLobby(room, '지금 진행 중인 판이 끝나면 함께할 수 있어요'); return; }
  if (isHost() && st.phase === 'ended' && room.meta.status === 'playing') Room.markEnded(app.code).catch(() => {});
  renderGame(room, st);
}

const qrCache = {};
function qrImage(url) {
  if (!qrCache[url] && window.QRCode) {
    try {
      const tmp = document.createElement('div');
      new QRCode(tmp, { text: url, width: 320, height: 320, colorDark: '#16574f', colorLight: '#ffffff', correctLevel: QRCode.CorrectLevel.M });
      const c = tmp.querySelector('canvas');
      qrCache[url] = c ? c.toDataURL() : (tmp.querySelector('img') || {}).src;
    } catch (e) { /* QR 없이 */ }
  }
  return qrCache[url] ? `<div class="qr"><img src="${qrCache[url]}" alt="참가용 QR 코드"></div>` : '';
}

function renderLobby(room, notice = '') {
  app.view = 'lobby';
  $('game').hidden = true;
  $('result').hidden = true;
  const scr = $('screen'); scr.hidden = false;
  const host = isHost();
  const link = Room.joinLink(app.code);
  const players = Object.entries(room.players).sort((a, b) => (a[1].joinedAt || 0) - (b[1].joinedAt || 0));
  const online = players.filter(([, p]) => p.connected !== false).length;
  const s = { ...E.DEFAULT_SETTINGS, ...(room.meta.settings || {}) };
  const sel = (id, val, opts) => `<select id="${id}" ${host ? '' : 'disabled'}>${opts.map(([v, t]) => `<option value="${v}" ${+v === +val ? 'selected' : ''}>${t}</option>`).join('')}</select>`;
  const per = online >= E.MIN_PLAYERS ? Math.floor(E.DECK_SIZE / online) : 0;
  scr.innerHTML = `
    <div class="panel lobby-code"><small>방 코드</small><b>${app.code}</b>
      ${qrImage(link)}
      <p class="muted" style="font-size:13px;margin:4px 0 12px">QR을 찍거나 같은 주소에서 코드를 입력하면 들어올 수 있어요.</p>
      <button id="btnShare" class="btn light">초대 링크 보내기</button>
    </div>
    ${notice ? `<div class="panel" style="font-weight:800">${esc(notice)}</div>` : ''}
    <div class="panel"><h2>참가자 ${players.length}명 <span class="muted" style="font-size:12px">(최대 ${E.MAX_PLAYERS}명)</span></h2>
      <ul class="plist">${players.map(([id, p]) => `<li class="${p.connected === false ? 'off' : ''}"><span class="av">${esc(initial(p.name))}</span>${esc(p.name)}${id === me() ? ' (나)' : ''}
        <span class="tag">${id === room.meta.hostUid ? '방장' : ''}${p.connected === false ? ' 연결 끊김' : ''}</span></li>`).join('')}</ul>
      ${per ? `<p class="muted" style="font-size:12.5px;margin-top:10px">${online}명이면 한 사람당 ${per}장${E.DECK_SIZE - per * online ? ` (남는 ${E.DECK_SIZE - per * online}장은 빼 둬요)` : ''}</p>` : ''}
    </div>
    <div class="panel"><h2>설정 ${host ? '' : '<span class="muted" style="font-size:12px">(방장이 정해요)</span>'}</h2>
      <div class="setting">뒤집기 제한시간 ${sel('setSec', s.turnSec, [[0, '없음'], [3, '3초'], [5, '5초'], [8, '8초'], [12, '12초']])}</div>
      <div class="setting">게임 시간 제한 ${sel('setLim', s.timeLimit, [[0, '없음'], [5, '5분'], [10, '10분'], [15, '15분']])}</div>
    </div>
    ${host ? `<button id="btnStart" class="btn" ${online < E.MIN_PLAYERS ? 'disabled' : ''}>${online < E.MIN_PLAYERS ? '2명 이상 모이면 시작할 수 있어요' : `게임 시작 (${online}명)`}</button>`
           : `<p class="muted center" style="margin-top:16px;font-weight:700">방장이 시작하기를 기다리는 중…</p>`}
    <button id="btnLobbyRules" class="btn-line">규칙 보기</button>
    <button id="btnLobbyLeave" class="btn-text">${host ? '방 닫고 나가기' : '나가기'}</button>`;
  $('btnShare').onclick = async () => {
    try {
      if (navigator.share) await navigator.share({ title: '할뤼갈뤼', text: `할뤼갈뤼 하자! 방 코드 ${app.code}`, url: link });
      else { await navigator.clipboard.writeText(link); toast('초대 링크를 복사했어요'); }
    } catch (e) { /* 취소 */ }
  };
  if (host) {
    const save = () => Room.setSettings(app.code, { ...s, turnSec: +$('setSec').value, timeLimit: +$('setLim').value }).catch(e => toast(e.message));
    $('setSec').onchange = save; $('setLim').onchange = save;
    $('btnStart').onclick = async () => {
      if (app.busy) return; app.busy = true;
      try { await Room.startGame(app.code, app.room); } catch (e) { toast(e.message); }
      app.busy = false;
    };
  }
  $('btnLobbyRules').onclick = () => { $('rules').hidden = false; };
  $('btnLobbyLeave').onclick = leave;
}

function ask(title, text, yes = '나가기') {
  return new Promise(resolve => {
    $('confirmTitle').textContent = title; $('confirmText').textContent = text; $('confirmYes').textContent = yes;
    $('confirm').hidden = false;
    const done = v => { $('confirm').hidden = true; resolve(v); };
    $('confirmYes').onclick = () => done(true);
    $('confirmNo').onclick = () => done(false);
    $('confirm').onclick = e => { if (e.target === $('confirm')) done(false); };
  });
}

async function leave() {
  $('menu').hidden = true;
  const room = app.room, code = app.code;
  const playing = room && room.meta && room.meta.status === 'playing';
  if (playing && !(await ask('게임 중이에요', '나가면 남은 사람들이 계속해요. 내 카드는 그대로 남고, 차례가 오면 방장 기기가 대신 뒤집어요.'))) return;
  await Room.leaveRoom(code, room);
  exitToHome();
}

// ---------- 게임 화면 ----------
function seatOrder(st) {
  // 내 다음 사람부터 차례 순서대로
  const i = st.players.findIndex(p => p.id === me());
  const n = st.players.length;
  return Array.from({ length: n - 1 }, (_, k) => st.players[(i + 1 + k) % n]);
}

// 펼친 더미: 아래 카드 2장까지 살짝 비뚤게 보여 준다
function pileHTML(st, id, flipped) {
  const pile = st.piles[id] || [];
  const n = pile.length;
  if (!n) return '';
  let h = '';
  if (n >= 3) h += cardHTML(pile[n - 3], { cls: 'under2' });
  if (n >= 2) h += cardHTML(pile[n - 2], { cls: 'under' });
  return h + cardHTML(pile[n - 1], { cls: flipped ? 'flip' : '' });
}

function renderGame(room, st) {
  app.view = 'game';
  $('screen').hidden = true;
  $('game').hidden = false;
  const node = room.game;
  const prev = app.state;
  const ev = st.last;
  const newEvent = ev && ev.seq !== app.shownSeq;
  const firstShow = !app.shownSeq;
  app.state = st; app.node = node;
  const myId = me();
  const now = Room.serverNow();
  const play = st.phase === 'play';
  const myTurn = play && E.currentId(st) === myId;
  const iOut = E.isOut(st, myId);
  const players = room.players || {};
  const others = seatOrder(st);
  $('game').classList.toggle('many', others.length > 3);

  // 상단
  $('roomBadge').textContent = '방 ' + app.code;
  const alive = E.activeIds(st).length;
  $('turnInfo').textContent = play ? `${myTurn ? '내 차례' : `${E.nameOf(st, E.currentId(st))} 님 차례`} · 남은 ${alive}명` : '게임 끝';

  // 다른 사람들
  const flipBy = newEvent && !firstShow && ev.type === 'flip' ? ev.by : null;
  $('opps').innerHTML = others.map(p => {
    const turn = play && E.currentId(st) === p.id;
    const off = players[p.id] && players[p.id].connected === false;
    const out = E.isOut(st, p.id);
    let bub = '';
    if (newEvent && !firstShow && ev.type === 'ring' && ev.by === p.id) bub = ev.ok ? '<div class="bub">땡!</div>' : '<div class="bub bad">헛종!</div>';
    return `<div class="opp ${turn ? 'turn' : ''} ${off ? 'off' : ''} ${out ? 'out' : ''}">${bub}
      <div class="who"><div class="av">${esc(initial(p.name))}</div><div class="nm"><b>${esc(p.name)}${off ? ' ⚠' : ''}</b>
        <small>${out ? '탈락' : `더미 ${st.decks[p.id].length}장`}</small></div></div>
      <div class="slot">${pileHTML(st, p.id, flipBy === p.id)}</div></div>`;
  }).join('');

  // 나
  $('myPile').innerHTML = pileHTML(st, myId, flipBy === myId);
  const myDeck = st.decks[myId] || [];
  const paused = inPause(node, st, now);
  const deck = $('myDeck');
  if (myDeck.length) {
    const k = Math.min(3, myDeck.length);
    deck.className = 'deck' + (myTurn && !paused ? ' go' : '');
    deck.innerHTML = Array.from({ length: k }, () => backHTML()).join('') + `<span class="n">${myDeck.length}</span>`;
  } else {
    deck.className = 'deck empty';
    deck.innerHTML = iOut ? '탈락' : '카드 없음';
  }
  $('deckLbl').textContent = myTurn && myDeck.length ? '탭해서 뒤집기' : '내 더미';
  $('meLabel').innerHTML = iOut ? '<span class="gone">탈락했어요 · 구경 중</span>'
    : myTurn ? `<span class="myturn">내 차례!</span> · 카드 ${E.cardsOf(st, myId)}장`
    : `내 카드 ${E.cardsOf(st, myId)}장`;
  updateBell();

  // 사건: 소리·알림·종 결과
  if (newEvent) {
    if (!firstShow) {
      if (ev.type === 'flip') {
        sfx.flip();
        if (ev.auto) eventToast(E.describe(st, ev));
        else if (ev.outs && ev.outs.length) eventToast(E.describe(st, ev));
      } else if (ev.type === 'ring') {
        showRing(st, ev);
      } else if (ev.type === 'timeup') eventToast('시간이 다 됐어요!');
      if (ev.outs && ev.outs.includes(myId)) { sfx.out(); vibrate([80, 60, 80]); }
      if (myTurn && !(prev && prev.phase === 'play' && E.currentId(prev) === myId)) setTimeout(sfx.myTurn, ev.type === 'ring' ? RING_PAUSE_MS : 150);
    } else if (play) {
      eventToast(myTurn ? '내 차례예요! 더미를 탭해서 뒤집어요' : `${E.nameOf(st, E.currentId(st))} 님부터 시작해요`);
    }
    app.shownSeq = ev.seq;
  }

  if (st.phase === 'ended') showResult(st, newEvent && !firstShow);
  else $('result').hidden = true;
  updateTimer();
}

// 종 결과: 친 순간의 맨 윗장들을 보여 주고, 맞힌 과일을 빛나게
function showRing(st, ev) {
  const mine = ev.by === me();
  const who = mine ? '내가' : `${E.nameOf(st, ev.by)} 님이`;
  const bell = document.querySelector('#bell');
  bell.classList.remove('ding'); void bell.offsetWidth; bell.classList.add('ding');
  const ov = $('ringOv');
  const tops = (ev.tops || []).map(id => cardHTML(id, { cls: ev.ok ? (id[0] === ev.fruit ? 'hit' : 'dim') : '' })).join('');
  if (ev.ok) {
    if (!mine) sfx.ding();
    vibrate(mine ? [40, 40, 120] : 40);
    ov.className = 'ring-ov win';
    ov.innerHTML = `<b>땡! ${esc(who)} 먼저!</b><p>${E.FRUIT_NAME[ev.fruit]} 딱 5개</p><div class="tops">${tops}</div>
      <span class="chip">펼친 카드 ${ev.got}장 → ${mine ? '내 더미로' : esc(E.nameOf(st, ev.by)) + ' 님 더미로'}</span>`;
  } else {
    sfx.buzz();
    if (mine) { app.lockUntil = Date.now() + 1000 + RING_PAUSE_MS; vibrate(200); setTimeout(updateBell, 1050 + RING_PAUSE_MS); }
    const outMsg = ev.outs && ev.outs.includes(ev.by) ? ' · 카드가 다 떨어져 탈락' : '';
    ov.className = 'ring-ov bad';
    ov.innerHTML = `<b>헛종!</b><p>${esc(who)} 쳤는데 5개인 과일이 없어요</p><div class="tops">${tops || '<span class="chip">펼친 카드가 없어요</span>'}</div>
      <span class="chip">다른 사람에게 1장씩 (${ev.to.length}장)${outMsg}</span>`;
  }
  ov.hidden = false;
  clearTimeout(app.ovTimer);
  app.ovTimer = setTimeout(() => { ov.hidden = true; updateBell(); }, RING_PAUSE_MS + 400);
  eventToast(E.describe(st, ev));
}

function updateBell() {
  const st = app.state, b = $('bell');
  if (!b.firstChild) b.innerHTML = bellSVG();
  if (!st || !app.node) return;
  const out = E.isOut(st, me()) || st.phase !== 'play';
  b.classList.toggle('locked', out || Date.now() < app.lockUntil);
  b.classList.toggle('paused', !out && inPause(app.node, st, Room.serverNow()));
  $('bellHint').textContent = out ? (st.phase === 'play' ? '탈락해서 종을 칠 수 없어요' : '') : Date.now() < app.lockUntil ? '헛종! 잠깐 종을 칠 수 없어요' : '과일 하나가 딱 5개면 종을 치세요!';
}

function showResult(st, fresh) {
  const box = $('result');
  const won = st.winner === me();
  const host = isHost();
  const delay = fresh && st.last.type === 'ring' ? RING_PAUSE_MS + 300 : 0;
  const draw = () => {
    if (app.state !== st && app.state && app.state.phase !== 'ended') return;
    if (fresh) (won ? sfx.win : sfx.flip)();
    box.hidden = false;
    box.innerHTML = `<div class="result-box">
      <div class="crown">${bellSVG()}</div>
      <h2>${won ? '내가 이겼어요!' : `${esc(E.nameOf(st, st.winner))} 님 승리!`}</h2>
      <p class="muted" style="font-size:13px">${st.last.type === 'timeup' ? '시간 종료 · 카드가 많은 순서예요' : '마지막까지 남은 사람이 이겨요'}</p>
      <ol>${E.ranking(st).map((p, i) => `<li><span>${i + 1}. ${esc(p.name)}${p.id === me() ? ' (나)' : ''}</span><span>${p.id === st.winner ? '승리' : p.out ? '탈락' : p.cards + '장'}</span></li>`).join('')}</ol>
      ${host ? `<button id="btnAgain" class="btn accent">한 판 더</button><button id="btnToLobby" class="btn light">대기실로</button>`
             : '<p class="muted" style="font-size:13px;font-weight:700">방장이 다음 판을 고르는 중…</p>'}
      <button id="btnResultLeave" class="btn-text">나가기</button></div>`;
    if (host) {
      $('btnAgain').onclick = async () => {
        if (app.busy) return; app.busy = true;
        try { await Room.startGame(app.code, app.room); } catch (e) { toast(e.message); }
        app.busy = false;
      };
      $('btnToLobby').onclick = () => Room.backToLobby(app.code).catch(e => toast(e.message));
    }
    $('btnResultLeave').onclick = leave;
  };
  if (delay) setTimeout(draw, delay); else draw();
}

// ---------- 행동 ----------
function shake(el) { el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); }

async function flip() {
  const st = app.state;
  if (!st || st.phase !== 'play' || app.busy) return;
  if (E.currentId(st) !== me()) { shake($('myDeck')); eventToast(`지금은 ${E.nameOf(st, E.currentId(st))} 님 차례예요`); return; }
  if (!st.decks[me()].length) return;
  if (inPause(app.node, st, Room.serverNow())) return;
  app.busy = true;
  try { await Room.sendAction(app.code, { type: 'flip' }, app.node.version); }
  catch (e) { console.error(e); toast('전송에 실패했어요. 연결을 확인해 주세요'); }
  app.busy = false;
}

async function ringBell() {
  const st = app.state, b = $('bell');
  if (!st || st.phase !== 'play' || !app.node) return;
  if (E.isOut(st, me())) { eventToast('탈락해서 종을 칠 수 없어요'); return; }
  if (Date.now() < app.lockUntil || app.ringing) return;
  if (inPause(app.node, st, Room.serverNow())) return;
  app.ringing = true;
  b.classList.add('press');
  sfx.ding();
  const version = app.node.version;
  let ok = false;
  try { ok = await Room.sendAction(app.code, { type: 'ring' }, version); }
  catch (e) { console.error(e); toast('전송에 실패했어요. 연결을 확인해 주세요'); }
  b.classList.remove('press');
  app.ringing = false;
  if (!ok) eventToast('한발 늦었어요!');
}

$('bell').addEventListener('pointerdown', e => { e.preventDefault(); ringBell(); });
$('myDeck').addEventListener('click', flip);
document.addEventListener('keydown', e => {
  if (app.view !== 'game' || e.repeat || !$('menu').hidden || !$('rules').hidden || !$('confirm').hidden) return;
  if (e.code === 'Space') { e.preventDefault(); ringBell(); }
  else if (e.key === 'Enter' || e.key === 'ArrowDown' || e.key === 'f') { e.preventDefault(); flip(); }
});
$('btnMenu').onclick = () => { $('chkSound').checked = soundOn(); $('chkVibe').checked = vibeOn(); $('menu').hidden = false; };
$('menuClose').onclick = () => { $('menu').hidden = true; };
$('chkSound').onchange = e => store('sound', e.target.checked ? '1' : '0');
$('chkVibe').onchange = e => store('vibe', e.target.checked ? '1' : '0');
$('btnRules').onclick = () => { $('menu').hidden = true; $('rules').hidden = false; };
$('rulesClose').onclick = () => { $('rules').hidden = true; };
$('btnLeave').onclick = leave;
['menu', 'rules'].forEach(id => $(id).addEventListener('click', e => { if (e.target === $(id)) $(id).hidden = true; }));

// ---------- 제한시간 · 시계 · 호스트 대리 처리 ----------
function updateTimer() {
  const node = app.node, t = $('timer'), clock = $('clock');
  if (app.view !== 'game' || !node || node.phase !== 'play') { t.hidden = true; clock.hidden = true; return; }
  const now = Room.serverNow();
  if (node.endsAt) {
    const left = Math.max(0, node.endsAt - now);
    const m = Math.floor(left / 60000), s = Math.floor(left / 1000) % 60;
    clock.hidden = false;
    clock.textContent = `${m}:${String(s).padStart(2, '0')}`;
    clock.classList.toggle('low', left < 30000);
  } else clock.hidden = true;
  if (!node.deadline || node.turn !== me()) { t.hidden = true; return; }
  const sec = (app.state.settings.turnSec || 5) * 1000;
  const left = Math.max(0, node.deadline - now - 800);
  t.hidden = false;
  t.firstElementChild.style.width = Math.min(100, (left / sec) * 100) + '%';
  t.classList.toggle('low', left < Math.min(2000, sec / 2));
}
let wasPaused = false;
setInterval(() => {
  updateTimer();
  if (app.view !== 'game' || !app.node) return;
  // 종 결과가 끝나면 내 더미 반짝임·종 상태를 되살린다
  const p = inPause(app.node, app.state, Room.serverNow());
  if (wasPaused && !p) { renderGame(app.room, app.state); }
  wasPaused = p;
  if (!isHost()) return;
  const act = overdueAction(app.node, app.room.players, Room.serverNow());
  if (act && app.lastOverdueTry !== app.node.version) {
    app.lastOverdueTry = app.node.version;
    Room.sendAction(app.code, act, app.node.version, true).catch(e => console.warn(e));
  }
}, 250);

boot();
