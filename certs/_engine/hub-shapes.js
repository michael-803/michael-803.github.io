/* hub-shapes.js — 表紙の形（資格一覧・資格ロードマップで共有・2026-12-28） */
/* 資格ごとの形（試験の中身から）：FE＝2進のマス目／AP＝重なる2つの円／SAA＝設計図の円弧／SOA＝監視の波形／
   SAP＝羅針／SCS＝多重の枠／IP＝旅券のスタンプ／CLF＝雲／自分で作った資格＝重ねたカード */
window.HubShapes = (function(){
  const S = {
    fe:  '<g fill="currentColor"><rect x="8" y="8" width="20" height="20"/><rect x="56" y="8" width="20" height="20"/><rect x="80" y="8" width="20" height="20"/><rect x="32" y="32" width="20" height="20"/><rect x="80" y="32" width="20" height="20"/><rect x="8" y="56" width="20" height="20"/><rect x="32" y="56" width="20" height="20"/><rect x="56" y="80" width="20" height="20"/></g><g fill="none" stroke="currentColor" stroke-width="2"><rect x="32" y="8" width="20" height="20"/><rect x="8" y="32" width="20" height="20"/><rect x="56" y="32" width="20" height="20"/><rect x="56" y="56" width="20" height="20"/><rect x="80" y="56" width="20" height="20"/><rect x="8" y="80" width="20" height="20"/><rect x="32" y="80" width="20" height="20"/><rect x="80" y="80" width="20" height="20"/></g>',
    ap:  '<g fill="none" stroke="currentColor" stroke-width="9"><circle cx="38" cy="54" r="32"/><circle cx="66" cy="54" r="32"/></g>',
    saa: '<g fill="none" stroke="currentColor" stroke-width="5"><path d="M4 100 A96 96 0 0 1 100 4"/><path d="M28 100 A72 72 0 0 1 100 28"/><path d="M52 100 A48 48 0 0 1 100 52"/><path d="M76 100 A24 24 0 0 1 100 76"/></g>',
    soa: '<polyline fill="none" stroke="currentColor" stroke-width="8" stroke-linejoin="miter" points="0,62 22,62 32,30 46,88 58,18 70,70 80,52 100,52"/>',
    sap: '<path fill="currentColor" d="M50 2 L60 40 L98 50 L60 60 L50 98 L40 60 L2 50 L40 40 Z"/>',
    scs: '<g fill="none" stroke="currentColor" stroke-width="6"><rect x="6" y="6" width="88" height="88"/><rect x="22" y="22" width="56" height="56"/><rect x="38" y="38" width="24" height="24"/></g>',
    ip:  '<g fill="none" stroke="currentColor"><circle cx="50" cy="50" r="44" stroke-width="6"/><circle cx="50" cy="50" r="34" stroke-width="2" stroke-dasharray="4 4"/></g>',
    clf: '<path fill="currentColor" d="M22 78 a20 20 0 0 1 4-39 a26 26 0 0 1 49-6 a22 22 0 0 1 3 45 z"/>',
    custom: '<g fill="none" stroke="currentColor" stroke-width="5"><rect x="30" y="8" width="62" height="44" rx="4"/><rect x="18" y="28" width="62" height="44" rx="4"/></g><rect x="6" y="48" width="62" height="44" rx="4" fill="currentColor"/>',
  };
  return { svg: k => `<svg class="cv-shape" viewBox="0 0 100 100" aria-hidden="true">${S[k] || S.custom}</svg>` };
})();
