/* 科目A・シナリオの「計算で答えが決まる問題」を、問題文の数値から別に計算し直して正解を確かめる。
   使い方：node _tools/verify-calc-answers.js
   - 各問題の計算をここに書く（data.js の解説は写さない。式を自分で立てる）
   - 正解の選択肢に計算結果が書かれていること、他の選択肢に同じ値が無いことを見る
   - 計算問題を足したら、ここにも1行足す。問題文の数値を変えたら、ここも直す
   2026-12-18：Q002（二分探索の最大比較回数）が 12回 になっていた誤りをこの検査の準備中に見つけた */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ctx = {};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'fe', 'data.js'), 'utf8') + '\nthis.B = [...QQ, ...SCENARIO_Q];', ctx);
const byId = Object.fromEntries(ctx.B.map(q => [q.id, q]));

// 二分探索：実際に探して、見つからない場合の比較回数の最大を数える
function binaryWorst(n){
  let worst = 0;
  for(let t = 0; t <= n; t++){
    const x = t * 2 - 1;               // 要素は 0,2,4,… なので奇数は必ず見つからない
    let lo = 0, hi = n - 1, c = 0;
    while(lo <= hi){
      const mid = (lo + hi) >> 1; c++;
      if(mid * 2 === x) break;
      if(x < mid * 2) hi = mid - 1; else lo = mid + 1;
    }
    worst = Math.max(worst, c);
  }
  return worst;
}
// アローダイアグラム：経路をすべて列挙して最長
function longest(edges, from, to){
  if(from === to) return 0;
  return Math.max(-Infinity, ...edges.filter(e => e[0] === from).map(e => e[2] + longest(edges, e[1], to)));
}
const twos = (bits) => { const v = parseInt(bits, 2); return v >= 2 ** (bits.length - 1) ? v - 2 ** bits.length : v; };
const num = (s) => Number(String(s).replace(/[,，]/g, '').replace(/[^0-9.\-−]/g, '').replace('−', '-'));
const round = (v, d) => Math.round(v * 10 ** d) / 10 ** d;

/* id: [計算結果, 選択肢の値の取り出し方（省略時は数値を抜き出す）, 比べ方（省略時は完全一致）] */
const SPEC = {
  Q001: () => twos('11101100'),
  Q002: () => binaryWorst(4096),
  Q006: () => 0.9 * 10 + 0.1 * 90,
  Q007: () => 2.5e9 / 5 / 1e6,
  Q009: () => round(480 / (480 + 20), 3),
  Q013: () => round(44100 * 16 * 2 * 60 / 8 / 1e6, 1),
  Q019: () => 2 ** (32 - 26) - 2,
  Q027: () => longest([[1,2,4],[2,4,5],[1,3,3],[3,4,2],[4,5,6]], 1, 5),   // FIG_ARROW：A4 C5 B3 D2 E6
  Q031: () => 840 / (1 - 0.3),
  Q041: () => binaryWorst(1000),
  Q042: () => ((0b1011 | 0b1101) >>> 0).toString(2),
  Q043: () => 3 ** 2,
  Q044: () => 1e8 * 4 / 2.0e9,
  Q046: () => round((1 - 0.1 * 0.1) * 0.95, 3),
  Q050: () => round(1024 * 768 * 24 / 8 / 1e6, 1),
  Q053: () => 24 * 8 / 8,
  Q060: () => longest([[1,2,6],[2,4,5],[1,3,3],[3,4,6]], 1, 4) - 6 - 3,    // FIG_ARROW2：Bの最遅開始＝全体−D−B
  Q065: () => 480 / (1 - 0.6),
  // 2026-12-18 追加分（テクノロジ系）
  Q074: () => parseInt('2F', 16),
  Q075: () => { const f = [0, 1, 1]; for(let n = 3; n <= 7; n++) f[n] = f[n-1] + f[n-2]; return f[7]; },
  Q078: () => [1,0,1,1].reduce((v, b, i) => v + b / 2 ** (i + 1), 0),
  Q079: () => round(4 / 3e9 * 1e9, 2),
  Q080: () => { const done = []; for(let k = 0; k < 10; k++) done.push(k + 5); return Math.max(...done); },   // k番目の命令は k クロック目に入り、5段を通って完了
  Q083: () => 1 / (0.2 + 0.8 / 4),
  Q084: () => (4 - 1) * 2,
  Q085: () => round(1 - (1 - 0.9) ** 3, 3),
  Q088: () => { const jobs = [[0,4],[1,3],[2,1]]; let t = 0, sum = 0; jobs.forEach(([arr, run]) => { t = Math.max(t, arr) + run; sum += t - arr; }); return round(sum / 3, 1); },
  Q089: () => { const ref = '1 2 3 4 1 2 5 1 2 3 4 5'.split(' '); const mem = []; let f = 0; ref.forEach(p => { if(!mem.includes(p)){ f++; if(mem.length === 3) mem.shift(); mem.push(p); } }); return f; },
  Q092: () => 8000 * 8 * 60 / 8 / 1000,
  Q101: () => 2 ** (32 - 28) - 2,
  Q103: () => 500 * 8 / (100 * 0.8),
  Q106: () => 10 * 9 / 2,
  Q094: () => { const dept = ['営業','開発','営業','総務','開発','営業']; const n = {}; dept.forEach(d => n[d] = (n[d]||0) + 1); return Object.values(n).filter(v => v >= 2).length; },
  Q100: () => { const h = {P:10, Q:50, R:70, S:60}; const net = k => h[k] & 192; return Object.keys(h).find(k => Object.keys(h).filter(j => net(j) === net(k)).length === 1); },
  Q107: () => { const r = {A:[0.1,500], B:[0.4,100], C:[0.05,2000], D:[0.3,200]}; return Object.keys(r).sort((x, y) => r[y][0]*r[y][1] - r[x][0]*r[x][1])[0]; },
  // 2026-12-22 追加分（マネジメント・ストラテジ）
  Q113: () => 400 / 500,                                                      // SPI＝EV÷PV（TBL_EVM）
  Q114: () => (4 + 4 * 7 + 16) / 6,
  Q115: () => { const paths = n => { let c = 0; for(let i = 0; i < n; i++) for(let j = i + 1; j < n; j++) c++; return c; }; return paths(10) - paths(6); },
  Q117: () => Math.ceil(24 / 4) - 4,
  Q119: () => round(30 * 24 * 60 * (1 - 0.999), 1),
  Q126: () => { const lots = [[10, 100], [20, 120]]; let need = 15, cost = 0; for(const [n, p] of lots){ const k = Math.min(n, need); cost += k * p; need -= k; } return cost; },
  Q127: () => { const r = {A:[100,-20], B:[60,20], C:[40,40], D:[80,0]}; const ev = k => r[k][0] * 0.6 + r[k][1] * 0.4; return Object.keys(r).sort((x, y) => ev(y) - ev(x))[0]; },
  Q128: () => 120 / 1500 * 100,
  Q129: () => 600 / 400 * 100,
  Q142: () => (1000 - 600) / 1000 * 100,
  S046: () => round(475 / (475 + 25), 3),
  S057: () => 2400 - 1500 - 600,
};
const TEXT = { Q042: o => o, Q100: o => o, Q107: o => o, Q127: o => o };   // 文字列はそのまま比べる   // 2進数の文字列はそのまま比べる

let ok = 0, ng = 0;
for(const [id, f] of Object.entries(SPEC)){
  const q = byId[id];
  if(!q){ ng++; console.log(`  NG   ${id}: 問題が見つからない`); continue; }
  const want = f();
  const val = TEXT[id] || num;
  const hits = q.o.map((o, i) => [i, val(o)]).filter(([, v]) => String(v) === String(want) || (typeof want === 'number' && Math.abs(v - want) < 1e-9));
  if(hits.length !== 1){ ng++; console.log(`  NG   ${id}: 計算結果 ${want} に一致する選択肢が ${hits.length} 個`); continue; }
  if(hits[0][0] !== q.a){ ng++; console.log(`  NG   ${id}: 計算結果 ${want} は選択肢${hits[0][0]}「${q.o[hits[0][0]]}」だが、正解は「${q.o[q.a]}」になっている`); continue; }
  ok++;
}
console.log(`\nfe 計算問題 ${ok + ng}問：正解を計算し直して一致 ${ok} ／ NG ${ng}`);
if(ng) process.exit(1);
