// 할뤼갈뤼 — 카드·종 그림 (SVG·CSS, 이미지 파일 없음)
// 과일은 원작(딸기·바나나·라임·자두)과 다른 체리·레몬·키위·포도. 배치는 주사위 눈.
import { parse, FRUIT_NAME } from './engine.js';

const CLS = { c: 'f-cherry', l: 'f-lemon', k: 'f-kiwi', g: 'f-grape' };

// 과일 그림 (viewBox 0 0 100 100) — 문서에 <symbol>로 한 번 넣고 <use>로 쓴다
const FR = {
  c: `
  <path d="M36 66C40 44 50 28 64 16" fill="none" stroke="#6b3d1e" stroke-width="4.5" stroke-linecap="round"/>
  <path d="M68 68C68 46 66 30 64 16" fill="none" stroke="#6b3d1e" stroke-width="4.5" stroke-linecap="round"/>
  <path d="M64 17C70 6 84 4 92 10C84 20 72 22 64 17Z" fill="#4fa33a" stroke="#2f7a24" stroke-width="2.5" stroke-linejoin="round"/>
  <path d="M66 16C74 12 82 11 88 11" fill="none" stroke="#2f7a24" stroke-width="1.6"/>
  <circle cx="34" cy="72" r="19" fill="#e0262f" stroke="#9e1420" stroke-width="3"/>
  <circle cx="68" cy="74" r="19" fill="#e0262f" stroke="#9e1420" stroke-width="3"/>
  <ellipse cx="27" cy="65" rx="5" ry="7" fill="#fff" opacity=".75" transform="rotate(30 27 65)"/>
  <ellipse cx="61" cy="67" rx="5" ry="7" fill="#fff" opacity=".75" transform="rotate(30 61 67)"/>`,
  l: `
  <g transform="rotate(-28 50 52)">
    <path d="M8 52C14 30 34 22 50 22S86 30 92 52C86 74 66 82 50 82S14 74 8 52Z" fill="#ffd23a" stroke="#cf9300" stroke-width="3.2" stroke-linejoin="round"/>
    <path d="M4 52L12 47V57Z M96 52L88 47V57Z" fill="#ffd23a" stroke="#cf9300" stroke-width="3" stroke-linejoin="round"/>
    <path d="M26 40C34 32 46 30 56 31" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".75"/>
    <circle cx="36" cy="60" r="1.6" fill="#e0a600"/><circle cx="60" cy="66" r="1.6" fill="#e0a600"/><circle cx="70" cy="44" r="1.6" fill="#e0a600"/>
  </g>
  <path d="M68 18C74 8 86 8 90 14C82 20 74 22 68 18Z" fill="#4fa33a" stroke="#2f7a24" stroke-width="2.2" stroke-linejoin="round"/>`,
  k: `
  <circle cx="50" cy="52" r="40" fill="#8a5a2b" stroke="#5d3a17" stroke-width="3"/>
  <circle cx="50" cy="52" r="34" fill="#6fbf3a"/>
  <circle cx="50" cy="52" r="25" fill="#9ad65d"/>
  <ellipse cx="50" cy="52" rx="10" ry="12" fill="#f4f8dc"/>
  ${Array.from({ length: 12 }, (_, i) => `<ellipse cx="50" cy="31" rx="2.2" ry="3.6" fill="#1d1d1d" transform="rotate(${i * 30} 50 52)"/>`).join('')}
  ${Array.from({ length: 12 }, (_, i) => `<line x1="50" y1="40" x2="50" y2="20" stroke="#c8ec96" stroke-width="1.2" opacity=".7" transform="rotate(${i * 30 + 15} 50 52)"/>`).join('')}
  <path d="M22 34C26 26 34 20 42 18" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round" opacity=".45"/>`,
  g: `
  <path d="M50 22C50 14 54 8 60 4" fill="none" stroke="#6b3d1e" stroke-width="4" stroke-linecap="round"/>
  <path d="M52 16C60 6 76 8 82 16C72 24 60 24 52 16Z" fill="#4fa33a" stroke="#2f7a24" stroke-width="2.4" stroke-linejoin="round"/>
  ${[[30, 34], [50, 30], [70, 34], [40, 50], [60, 50], [50, 66], [40, 82], [60, 82], [50, 96]].map(([x, y]) => `
    <circle cx="${x}" cy="${y - 6}" r="11.5" fill="#7b3fa6" stroke="#4e2270" stroke-width="2.6"/>
    <circle cx="${x - 4}" cy="${y - 10}" r="3" fill="#fff" opacity=".6"/>`).join('')}`,
};

const BELL = `
  <ellipse cx="100" cy="166" rx="86" ry="10" fill="rgba(0,0,0,.25)"/>
  <rect x="14" y="134" width="172" height="30" rx="12" fill="url(#hgRed)" stroke="#7d1414" stroke-width="3"/>
  <rect x="22" y="138" width="156" height="6" rx="3" fill="#fff" opacity=".25"/>
  <g class="dome">
    <path d="M28 136C28 84 60 52 100 52S172 84 172 136Z" fill="url(#hgGold)" stroke="#8a5a06" stroke-width="3.5" stroke-linejoin="round"/>
    <path d="M52 112C56 88 72 72 92 66" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" opacity=".55"/>
  </g>
  <g class="knob">
    <rect x="92" y="34" width="16" height="22" rx="3" fill="#9a9a9a" stroke="#555" stroke-width="2.5"/>
    <ellipse cx="100" cy="30" rx="20" ry="9" fill="#d8d8d8" stroke="#555" stroke-width="3"/>
    <ellipse cx="94" cy="27" rx="7" ry="2.5" fill="#fff" opacity=".8"/>
  </g>`;

export function installDefs() {
  if (document.getElementById('hg-defs')) return;
  const d = document.createElement('div');
  d.innerHTML = `<svg id="hg-defs" width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
    <linearGradient id="hgGold" x1="0" x2="1"><stop offset="0" stop-color="#b9820f"/><stop offset=".35" stop-color="#ffe27a"/><stop offset=".6" stop-color="#f3bf2e"/><stop offset="1" stop-color="#a86f08"/></linearGradient>
    <linearGradient id="hgRed" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#ef4a40"/><stop offset="1" stop-color="#a91f1f"/></linearGradient>
    ${Object.entries(FR).map(([f, g]) => `<symbol id="fr-${f}" viewBox="0 0 100 100" overflow="visible">${g}</symbol>`).join('')}
  </defs></svg>`;
  document.body.appendChild(d.firstElementChild);
}

// 주사위 배치 (얼굴 영역 % 좌표) + 크기(얼굴 폭 대비 %)
const POS = {
  1: { s: 62, p: [[50, 50]] },
  2: { s: 44, p: [[32, 28], [68, 72]] },
  3: { s: 38, p: [[28, 22], [50, 50], [72, 78]] },
  4: { s: 38, p: [[29, 27], [71, 27], [29, 73], [71, 73]] },
  5: { s: 35, p: [[27, 22], [73, 22], [50, 50], [27, 78], [73, 78]] },
};

export function cardHTML(id, { cls = '', style = '' } = {}) {
  const c = parse(id), L = POS[c.n];
  const fr = L.p.map(([x, y]) => `<svg class="fr" viewBox="0 0 100 100" style="left:${x}%;top:${y}%;width:${L.s}%"><use href="#fr-${c.fruit}" width="100" height="100"/></svg>`).join('');
  return `<div class="hc ${CLS[c.fruit]} ${cls}" style="${style}" data-card="${id}" aria-label="${FRUIT_NAME[c.fruit]} ${c.n}개"><div class="face">${fr}</div></div>`;
}

export function backHTML({ cls = '', style = '' } = {}) {
  return `<div class="hc back ${cls}" style="${style}"><div class="face"></div><div class="logo">${bellSVG()}<b>할뤼갈뤼</b></div></div>`;
}

export function bellSVG(cls = '') {
  return `<svg class="${cls}" viewBox="0 0 200 178" aria-hidden="true">${BELL}</svg>`;
}
