// verify-drill.js — 計算タブ（drill-gens.js）の検算
//   各テーマ×各レベルを N 回ずつ作り、生成器の p（パラメータ）から別の書き方で正解を計算し直して照合する。
//   あわせて：採点関数が正解の表示を正解と判定するか／少しずらした値を誤答にするか／
//   テンキーで正解が打てるか／問題文に NaN・undefined が出ないか／数値のばらつき。
//   使い方：cd certs && node _tools/verify-drill.js
'use strict';
const path = require('path');
global.window = {};
require(path.join(__dirname, '../_engine/drill-gens.js'));
const D = window.DRILL;
const N = 400;
let fail = 0, pass = 0;
const bad = (msg) => { fail++; if(fail <= 40) console.log('  NG', msg); };

const C = (n, r) => { let x = 1; for(let i = 0; i < r; i++) x = x * (n - i) / (i + 1); return Math.round(x); };
const near = (a, b, tol) => Math.abs(a - b) <= (tol == null ? 1e-6 : tol);
const r2 = (x, dp) => Math.round(x * Math.pow(10, dp) + 1e-7) / Math.pow(10, dp);

// 後置記法をスタックで評価
function evalPost(tokens, env){
  const st = [];
  for(const t of tokens){
    if('+−×÷'.includes(t)){ const b = st.pop(), a = st.pop(); st.push(t === '+' ? a + b : t === '−' ? a - b : t === '×' ? a * b : a / b); }
    else st.push(env && t in env ? env[t] : Number(t));
  }
  return st.length === 1 ? st[0] : NaN;
}
// 前置記法は右から読む
function evalPre(tokens, env){
  const st = [];
  for(let i = tokens.length - 1; i >= 0; i--){ const t = tokens[i];
    if('+−×÷'.includes(t)){ const a = st.pop(), b = st.pop(); st.push(t === '+' ? a + b : t === '−' ? a - b : t === '×' ? a * b : a / b); }
    else st.push(env && t in env ? env[t] : Number(t));
  }
  return st.length === 1 ? st[0] : NaN;
}
// 中置記法（+−×÷と括弧）を再帰下降で解析して後置に
function infixToPost(s){
  let i = 0; const out = [];
  const peek = () => s[i];
  function prim(){ if(peek() === '('){ i++; expr(); i++; } else { out.push(s[i]); i++; } }
  function term(){ prim(); while(peek() === '×' || peek() === '÷'){ const op = s[i++]; prim(); out.push(op); } }
  function expr(){ term(); while(peek() === '+' || peek() === '−'){ const op = s[i++]; term(); out.push(op); } }
  expr();
  return out.join('');
}
// 作業網：全経路を列挙して最長経路を求める（drill-gens の solveNet とは別のやり方）
function allPaths(acts){
  const succ = n => acts.filter(a => a.pre.includes(n));
  const dur = Object.fromEntries(acts.map(a => [a.name, a.d]));
  const res = [];
  const walk = (n, path, len) => { const s = succ(n); if(!s.length){ res.push({path:path.concat(n), len:len + dur[n]}); return; } s.forEach(b => walk(b.name, path.concat(n), len + dur[n])); };
  acts.filter(a => !a.pre.length).forEach(a => walk(a.name, [], 0));
  return res;
}
function longest(acts){ return Math.max(...allPaths(acts).map(p => p.len)); }
// ページ置換を別実装で（時刻つき）
function faults(refs, f, algo){
  const mem = new Map(); let n = 0, t = 0;   // page -> 読込み時刻(FIFO) or 最終参照時刻(LRU)
  for(const r of refs){ t++;
    if(mem.has(r)){ if(algo === 'LRU') mem.set(r, t); continue; }
    n++;
    if(mem.size >= f){ let victim = null, best = Infinity; for(const [p, tt] of mem) if(tt < best){ best = tt; victim = p; } mem.delete(victim); }
    mem.set(r, t);
  }
  return n;
}
function huffLens(ps){   // 木を明示的に作って深さを数える
  let nodes = ps.map((p, i) => ({p, leaf:i}));
  while(nodes.length > 1){ nodes.sort((a, b) => a.p - b.p); const a = nodes.shift(), b = nodes.shift(); nodes.push({p:a.p + b.p, l:a, r:b}); }
  const len = []; const go = (n, d) => { if(n.leaf !== undefined){ len[n.leaf] = Math.max(d, 1); return; } go(n.l, d + 1); go(n.r, d + 1); };
  go(nodes[0], 0); return len;
}
const stackSim = ops => { const st = []; let last; ops.forEach(o => { const m = /^push\((\d+)\)$/.exec(o); if(m) st.push(+m[1]); else last = st.pop(); }); return last; };
const queueSim = ops => { const q = []; let last; ops.forEach(o => { const m = /^enq\((\d+)\)$/.exec(o); if(m) q.push(+m[1]); else last = q.shift(); }); return last; };

// テーマごとの独立検算。戻り値は「正しい答え」（num なら数値・str なら文字列）
const expect = {
  radix(g){ const p = g.p;
    if(g.lv === 1) return parseInt(p.b, 2);
    if(g.lv === 2) return p.k === 0 ? p.v.toString(16).toUpperCase() : p.k === 1 ? parseInt(p.h, 16) : parseInt(p.b, 2).toString(16).toUpperCase();
    if(g.lv === 3){ if(p.s){ const [a, b] = p.s.split('.'); return parseInt(a, 2) + parseInt(b, 2) / Math.pow(2, b.length); }
      let v = p.val, ip = Math.floor(v), f = v - ip, s = ip.toString(2) + '.'; while(f > 0){ f *= 2; s += f >= 1 ? '1' : '0'; if(f >= 1) f -= 1; } return s; }
    if(p.t === 0){ const [a, b] = p.s.split('.'); return parseInt(a, 16) + parseInt(b, 16) / Math.pow(16, b.length); }
    if(p.t === 1){ let v = p.val, ip = Math.floor(v), f = v - ip, s = ip.toString(8) + '.'; while(f > 1e-12){ f *= 8; s += Math.floor(f); f -= Math.floor(f); } return s; }
    const [a, b] = p.b.split('.'); return parseInt(a, 2).toString(16).toUpperCase() + '.' + parseInt(b, 2).toString(16).toUpperCase(); },
  complement(g){ const p = g.p;
    if(g.lv === 1) return p.b.split('').map(c => c === '1' ? '0' : '1').join('');
    if(g.lv === 2) return ((~p.n + 1) & 0xFF).toString(2).padStart(8, '0');
    if(g.lv === 3){ const v = parseInt(p.t, 2); return v >= 128 ? v - 256 : v; }
    if(p.n) return -Math.pow(2, p.n - 1);
    const s = h => { const v = parseInt(h, 16); return v >= 128 ? v - 256 : v; }; return s(p.ha) + s(p.hb); },
  shift(g){ const p = g.p;
    if(g.lv === 1) return p.x << p.n;
    if(g.lv === 2){ const a = parseInt(p.a, 2), b = parseInt(p.b, 2); return ({AND:a & b, OR:a | b, XOR:a ^ b})[p.op].toString(2).padStart(8, '0'); }
    if(g.lv === 3) return p.v !== undefined ? ((((-p.v) & 0xFF) << 24) >> 24) >> p.n : (1 << p.a) + (1 << p.b);
    return ((((p.x & p.m) << p.s) & 0xFF) | p.y).toString(16).toUpperCase().padStart(2, '0'); },
  float(g){ const p = g.p;
    if(g.lv === 1) return p.e;
    if(g.lv === 2) return p.k * Math.pow(2, p.n - 4);
    if(g.lv === 3) return (p.s ? -1 : 1) * (8 + p.f) / 8 * Math.pow(2, p.e - 7);
    const t = Math.floor(p.d * Math.pow(2, p.n) + 1e-9) / Math.pow(2, p.n); return r2((p.d - t) / p.d * 100, 2); },
  prob(g){ const p = g.p;
    if(g.lv === 1){ let x = 1; for(let i = 0; i < p.r; i++) x *= p.n - i; return p.isP ? x : x / [1, 1, 2, 6][p.r]; }
    if(g.lv === 2) return (p.r / (p.r + p.w)) * ((p.r - 1) / (p.r + p.w - 1));
    if(g.lv === 3) return r2(1 - Math.pow(1 - p.p, p.n), 4);
    return C(p.n, p.k) * Math.pow(1 / p.den, p.k) * Math.pow(1 - 1 / p.den, p.n - p.k); },
  stats(g){ const xs = g.p.xs, m = xs.reduce((a, b) => a + b, 0) / xs.length;
    if(g.lv === 1) return m;
    if(g.lv === 2){ const s = xs.slice().sort((a, b) => a - b); return (s[2] + s[3]) / 2; }
    const v = xs.reduce((a, x) => a + (x - m) * (x - m), 0) / xs.length;
    if(g.lv === 3) return v;
    return 50 + 10 * (g.p.x - m) / Math.sqrt(v); },
  info(g){ const p = g.p;
    if(g.lv === 1){ let b = 0; while((1 << b) < p.n) b++; return b; }
    if(g.lv === 2){ let b = 0; while((1 << b) < p.m) b++; return b * p.L; }
    if(g.lv === 3) return r2((p.ps[0] * 1 + p.ps[1] * 2 + p.ps[2] * 3 + p.ps[3] * 3) / 100, 2);
    const L = huffLens(p.ps); return r2(p.ps.reduce((s, x, i) => s + x * L[i], 0) / 100, 2); },
  rpn(g){ const p = g.p;
    if(g.lv <= 2) return evalPost(p.expr.split(' '));
    if(g.lv === 3) return infixToPost(p.infix.split(''));
    const t = p.form.split(' '); return p.isPre ? evalPre(t, p.env) : evalPost(t, p.env); },
  search(g){ const p = g.p;
    if(g.lv === 1) return p.found ? (p.n + 1) / 2 : p.n;
    if(g.lv === 2){ let c = 0, lo = 1, hi = p.n; while(lo <= hi){ c++; const mid = Math.floor((lo + hi) / 2); lo = mid + 1; } return c; }   // 常に右へ行く最悪ケース
    if(g.lv === 3){ const a = p.a.slice(); let s = 0; for(let i = 0; i < a.length; i++) for(let j = 0; j < a.length - 1 - i; j++) if(a[j] > a[j + 1]){ [a[j], a[j + 1]] = [a[j + 1], a[j]]; s++; } return s; }
    const t = []; let pos; p.keys.forEach(k => { let h = k % p.m; while(t[h] !== undefined) h = (h + 1) % p.m; t[h] = k; pos = h; }); return pos; },
  stackq(g){ const p = g.p;
    if(g.lv === 1) return stackSim(p.ops);
    if(g.lv === 2) return queueSim(p.ops);
    if(g.lv === 3){ const st = [], q = []; let last; p.ops.forEach(o => { const m = /^push\((\d+)\)$/.exec(o); if(m) st.push(+m[1]); else if(o === 'pop→enq') q.push(st.pop()); else last = q.shift(); }); return last; }
    if(!p.ops){ let c = 1; for(let i = 0; i < p.n; i++) c = c * 2 * (2 * i + 1) / (i + 2); return Math.round(c); }
    let tail = 0; p.ops.forEach(o => { if(o.includes('格納')) tail = (tail + parseInt(o)) % p.n; }); return tail; },
  recursion(g){ const p = g.p;
    if(g.lv === 1){ const f = n => n === 1 ? p.a : (p.kind === 0 ? n + f(n - 1) : 2 * f(n - 1) + 1); return f(p.n); }
    if(g.lv === 2){ const f = n => n === 1 ? p.a : n === 2 ? p.b : f(n - 1) + f(n - 2); return f(p.k); }
    let calls = 0;
    if(g.lv === 3){ const f = (x, y) => { calls++; return y === 0 ? x : f(y, x % y); }; f(p.x, p.y); return calls; }
    const fib = n => { calls++; return n <= p.base ? (p.base === 1 ? n : 1) : fib(n - 1) + fib(n - 2); }; fib(p.n); return calls; },
  cpu(g){ const p = g.p;
    if(g.lv === 1) return 1 / p.f;
    if(g.lv === 2) return p.clk * 1000 / p.cpi;
    const cpi = c => p.r.reduce((s, x, i) => s + x * c[i], 0) / 100;
    if(g.lv === 3) return p.clk * 1000 / cpi(p.c);
    const c2 = p.c.slice(); c2[p.i2] = p.c2; return r2(cpi(c2) / cpi(p.c) * 100, 1); },
  cache(g){ const p = g.p;
    if(g.lv === 1) return p.h * p.c + (1 - p.h) * p.m;
    if(g.lv === 2) return (p.m - p.T) / (p.m - p.c);
    if(g.lv === 3) return r2(p.h1 * p.t1 + (1 - p.h1) * p.h2 * p.t2 + (1 - p.h1) * (1 - p.h2) * p.tm, 2);
    const t = h => h * p.c + (1 - h) * p.m; return r2((1 - t(p.h2) / t(p.h)) * 100, 1); },
  datasize(g){ const p = g.p;
    if(g.lv === 1) return r2(p.w * p.h * p.b / 8000, 1);
    if(g.lv === 2) return r2(p.fs * p.bits * p.ch * p.sec / 8000, 2);
    if(g.lv === 3) return r2(p.w * p.h * 3 * p.fps * p.sec / p.k / 1e6, 1);
    const bytesPerSec = p.fs * 1000 * 2 * 2 / p.k; return Math.floor(p.cap * 1e9 / bytesPerSec / 60); },
  disk(g){ const p = g.p;
    if(g.lv === 1) return r2(60000 / p.rpm / 2, 2);
    if(g.lv === 2) return r2(p.seek + 60000 / p.rpm / 2 + p.kb / p.mbs, 2);
    if(g.lv === 3) return r2(p.seek + 60000 / p.rpm * (0.5 + p.size / p.track), 2);
    const perTrack = Math.floor(p.trackB / (p.rec * p.bf)); return Math.ceil(Math.ceil(Math.ceil(p.n / p.bf) / perTrack) / p.tpc); },
  paging(g){ const p = g.p;
    if(g.lv <= 2) return faults(p.refs, p.f, p.algo);
    if(g.lv === 3) return faults(p.refs, p.f, p.algo) - Math.min(p.f, new Set(p.refs).size);
    return Math.abs(faults(p.refs, 3, 'FIFO') - faults(p.refs, 3, 'LRU')); },
  raid(g){ const p = g.p;
    if(g.lv === 1) return p.lv === 0 ? p.n * p.c : p.c;
    if(g.lv === 2) return (p.n - 1) * p.c;
    if(g.lv === 3) return [(p.n - 2) * p.c, p.n * p.c / 2, (p.n - 2) * p.c][p.kind];
    let s = 0; for(let k = 0; k <= 1; k++) s += C(p.n, k) * Math.pow(1 - p.a, k) * Math.pow(p.a, p.n - k); return r2(s, 4); },
  availability(g){ const p = g.p;
    if(g.lv === 1) return r2(p.mtbf / (p.mtbf + p.mttr) * 100, 2);
    if(g.lv === 2) return r2(p.kind === 0 ? p.as.reduce((a, b) => a * b, 1) : 1 - (1 - p.as[0]) * (1 - p.as[1]), 4);
    if(g.lv === 3) return r2((1 - (1 - p.a) * (1 - p.b)) * p.c, 4);
    if(p.kind === 0){ let s = 0; for(let k = 2; k <= 3; k++) s += C(3, k) * Math.pow(p.a, k) * Math.pow(1 - p.a, 3 - k); return r2(s * p.c, 4); }
    return r2(p.m1 * p.m2 / (p.m1 + p.m2), 1); },
  queue(g){ const p = g.p;
    if(g.lv === 1) return p.perH * p.ts / 3600;
    if(g.lv === 2) return r2(p.ts * p.rho / (1 - p.rho), 1);
    if(g.lv === 3) return p.kind === 0 ? r2(p.ts / (1 - p.rho), 1) : r2(p.rho * p.rho / (1 - p.rho), 2);
    // Wq = ρ/(1−ρ)·Ts ≦ wq → ρ ≦ wq/(wq+Ts)、λ = ρ/Ts
    return p.wq / (p.wq + p.ts) / p.ts * 3600; },
  transfer(g){ const p = g.p;
    if(g.lv === 1) return r2(p.size * 8 / p.sp, 1);
    if(g.lv === 2) return r2(p.size * 8 / p.sp / (p.e / 100), 1);
    if(g.lv === 3) return p.size * 8 / p.t / p.sp * 100;
    return Math.floor(p.sp * 1000 * p.e / 100 * 3600 / ((p.data + p.hdr) * 8) + 1e-9); },
  subnet(g){ const p = g.p;
    const mask = n => (0xFFFFFFFF << (32 - n)) >>> 0;
    if(g.lv === 1) return Math.pow(2, 32 - p.n) - 2;
    if(g.lv === 2) return `192.168.${p.x}.${p.y & (mask(p.n) & 0xFF)}`;
    if(g.lv === 3){ if(p.hosts){ for(let n = 30; n >= 1; n--) if(Math.pow(2, 32 - n) - 2 >= p.hosts) return n; }
      return `10.${p.x}.20.${(p.y & (mask(p.n) & 0xFF)) | (~mask(p.n) & 0xFF)}`; }
    if(p.parts){ const sz = 256 / p.parts; return `192.168.${p.x}.${p.j * sz - 1}`; }
    let n = 16; for(let b = 7; b >= 0; b--){ if(((p.c >> b) & 1) !== ((p.d >> b) & 1)) break; n++; } return n; },
  arrow(g){ const p = g.p;
    if(g.lv <= 2) return longest(p.acts);
    if(g.lv === 3){ const ps = allPaths(p.acts), T = Math.max(...ps.map(x => x.len)), crit = ps.filter(x => x.len === T); return crit.length === 1 ? crit[0].path.join('') : '（クリティカルパスが複数）'; }
    if(p.mode === 'float'){ // 余裕＝全体−（その作業を通る最長経路）
      const T = longest(p.acts), through = allPaths(p.acts).filter(x => x.path.includes(p.t)).map(x => x.len); return T - Math.max(...through); }
    return longest(p.acts.map(a => a.name === p.t ? Object.assign({}, a, {d:a.d - p.k}) : a)); },
  evm(g){ const p = g.p;
    if(g.lv === 1) return p.which === 'SV' ? p.ev - p.pv : p.ev - p.ac;
    if(g.lv === 2) return r2(p.which === 'SPI' ? p.ev / p.pv : p.ev / p.ac, 2);
    if(g.lv === 3) return r2(p.bac * p.ac / p.ev, 1);
    return p.kind === 0 ? r2(p.bac - p.bac * p.ac / p.ev, 1) : r2(p.months * p.pv / p.ev, 1); },
  // 2026-12-22 追加：命令ごとに完了時刻を数える／組を数える／時間を分で数え上げる（生成器と別の解き方）
  pipeline(g){ const p = g.p;
    const finish = (k, n) => { let last = 0; for(let i = 0; i < n; i++) last = i + k; return last; };   // i番目の命令は i クロック目に入り k 段後に終わる
    if(g.lv === 1) return finish(p.k, p.n);
    if(g.lv === 2) return r2(finish(p.k, p.n) * p.t, 1);
    if(g.lv === 3){ const serial = 100 - p.f, par = p.f / p.c; return r2(100 / (serial + par), 2); }
    let stall = 0; for(let i = 0; i < p.m; i++) stall += p.st; return finish(p.k, p.n) + stall; },
  estimate(g){ const p = g.p;
    const pairs = n => { let c = 0; for(let i = 0; i < n; i++) for(let j = i + 1; j < n; j++) c++; return c; };
    const pert = t => (t[0] + t[1] * 4 + t[2]) / 6;
    if(g.lv === 1) return pairs(p.n);
    if(g.lv === 2) return r2(pert([p.o, p.m, p.pe]), 1);
    if(g.lv === 3) return pairs(p.b) - pairs(p.a);
    return r2(p.ts.map(pert).reduce((x, y) => x + y, 0), 1); },
  sla(g){ const p = g.p, month = 30 * 1440;
    if(g.lv === 1){ const m = p.days * 1440; return r2(m - m * p.a / 100, 1); }
    if(g.lv === 2) return r2(100 - p.d / month * 100, 2);
    if(g.lv === 3){ const mins = p.days * p.h * 60; return r2(mins - mins * p.a / 100, 1); }
    const up = month * (p.a1 / 100) * (p.a2 / 100); return r2(month - up, 1); },
  effort(g){ const p = g.p;
    if(g.lv === 1) return r2(p.n * p.m / p.n2, 1);
    if(g.lv === 2) return r2(p.ks / p.pr / p.ppl, 1);
    if(g.lv === 3) return r2((p.W - p.a * p.m) / (p.a + p.b * p.r), 1);
    return r2(p.pc.reduce((s, x, i) => s + p.W * x / 100 / p.ppl[i], 0), 1); },
  fp(g){ const W = [4, 5, 4, 10, 7], p = g.p;
    if(g.lv === 1) return p.a * W[p.i] + p.b * W[p.j];
    const u = p.cnt ? p.cnt.reduce((s, c, i) => s + c * W[i], 0) : p.u;
    if(g.lv === 2) return u;
    const fp = u * (0.65 + 0.01 * p.tdi);
    if(g.lv === 3) return r2(fp, 1);
    return r2(fp * p.hpf / 160 / p.ppl, 1); },
  breakeven(g){ const p = g.p;
    if(g.lv === 1) return p.f / (1 - p.v);
    if(g.lv === 2) return p.f / (1 - p.V / p.s);
    if(g.lv === 3) return (p.f + p.pr) / (1 - p.v);
    if(p.kind === 0) return Math.ceil(p.f / (p.p + p.up - p.c) - 1e-9);
    const be = p.f / (1 - p.v); return r2((p.s - be) / p.s * 100, 1); },
  finance(g){ const p = g.p;
    if(g.lv === 1) return p.op / p.s * 100;
    if(g.lv === 2) return p.kind === 0 ? p.prof / p.inv * 100 : r2((p.cost - p.res) / p.y, 1);
    if(g.lv === 3) return r2(p.cost * Math.pow(1 - p.r, p.n - 1) * p.r, 1);
    return r2(p.cf[0] * p.k[0] + p.cf[1] * p.k[1] + p.cf[2] * p.k[2] - p.I, 1); },
  inventory(g){ const p = g.p;
    if(g.lv === 1) return p.d * p.L + p.ss;
    if(g.lv === 2){ const lots = [[p.q1, p.p1], [p.q2, p.p2]]; let out = p.out; for(const l of lots){ const k = Math.min(out, l[0]); l[0] -= k; out -= k; } return lots[0][0] * lots[0][1] + lots[1][0] * lots[1][1]; }
    if(g.lv === 3){ let q = p.q0 + p.q1, val = p.q0 * p.p0 + p.q1 * p.p1; val -= val / q * p.o1; q -= p.o1; q += p.q2; val += p.q2 * p.p2; return r2(val, 1); }
    return Math.sqrt(2 * p.D * p.S / p.H); },
  decision(g){ const p = g.p, L = 'ABCD';
    if(g.lv === 1) return (p.g[0] * p.pr[0] + p.g[1] * p.pr[1]) / 100;
    if(g.lv === 2) return Math.max(...p.g.map(r => r.reduce((s, x, i) => s + x * p.pr[i], 0) / 100));
    if(g.lv === 3){ const sc = p.g.map(r => p.crit === 'マクシミン' ? Math.min(...r) : Math.max(...r)); return L[sc.indexOf(Math.max(...sc))]; }
    const best = [0, 1, 2].map(j => Math.max(...p.g.map(r => r[j]))), w = p.g.map(r => Math.max(...r.map((x, j) => best[j] - x))); return L[w.indexOf(Math.min(...w))]; },
};

console.log(`計算タブ：${D.themes.length}テーマ × ${D.levels.length}レベル × ${N}回`);
if(D.themes.length < 32) bad('テーマが32に足りない');
const ids = new Set();
for(const th of D.themes){
  if(ids.has(th.id)) bad('テーマidが重複: ' + th.id); ids.add(th.id);
  if(!expect[th.id]){ bad('独立検算がない: ' + th.id); continue; }
  if(!th.hint) bad('ヒントがない: ' + th.id);
  for(const L of D.levels){
    const seen = new Set(); let ok = true;
    for(let i = 0; i < N && ok; i++){
      let g;
      try{ g = D.make(th.id, L.lv); }catch(e){ bad(`${th.id} Lv${L.lv} 生成失敗 ${e.message}`); ok = false; break; }
      const tag = `${th.id} Lv${L.lv}`;
      const text = g.q + JSON.stringify(g.table || '') + g.steps.join('');
      if(/NaN|undefined|Infinity|\[object/.test(text)){ bad(`${tag} 文面に異常値: ${g.q.slice(0, 80)}`); ok = false; }
      if(!g.steps || !g.steps.length){ bad(`${tag} 解き方がない`); ok = false; }
      let exp;
      try{ exp = expect[th.id](g); }catch(e){ bad(`${tag} 検算で例外 ${e.message} p=${JSON.stringify(g.p)}`); ok = false; break; }
      if(g.type === 'num'){
        const tol = g.dp != null ? 0.5 * Math.pow(10, -g.dp) + 1e-9 : 1e-9;
        if(!Number.isFinite(exp) || !near(g.ans, exp, tol)){ bad(`${tag} 答えが合わない 生成=${g.ans} 検算=${exp} q=${g.q.slice(0, 90)}`); ok = false; }
      }else if(D.normStr(g.ans, g.norm) !== D.normStr(String(exp), g.norm)){ bad(`${tag} 答えが合わない 生成=${g.ans} 検算=${exp}`); ok = false; }
      // 採点：正解の表示はそのまま正解。少しずらした値は誤答
      const shown = D.ansText(g).replace(/（.*$/, '');
      if(!D.check(g, shown)){ bad(`${tag} 正解の表示 ${shown} が不正解扱い`); ok = false; }
      if(g.type === 'num'){
        const step = g.dp != null ? Math.pow(10, -g.dp) : 1;
        if(D.check(g, String(g.ans + step * 1.01))){ bad(`${tag} ずらした値が正解扱い`); ok = false; }
      }else if(D.check(g, g.ans + '1')){ bad(`${tag} 余計な文字つきが正解扱い`); ok = false; }
      // テンキーで正解が打てるか
      const keyset = { num:'0123456789.−', frac:'0123456789.−/', bin:'01.', oct:'01234567.', hex:'0123456789ABCDEF.', ip:'0123456789.', abc:g.letters || '', rpn:(g.letters || '') + '+−×÷' }[g.keys];
      if(keyset === undefined){ bad(`${tag} 未知のテンキー ${g.keys}`); ok = false; }
      else { const typed = shown.replace(/,/g, '').replace(/^-/, '−'); if([...typed].some(c => !keyset.includes(c))){ bad(`${tag} テンキーで打てない文字 ${typed} (${g.keys})`); ok = false; } }
      seen.add(g.q + JSON.stringify(g.table || ''));
    }
    const minVar = 8;
    if(ok && seen.size < minVar) { bad(`${th.id} Lv${L.lv} 数値のばらつきが少ない（${seen.size}通り）`); ok = false; }
    if(ok) pass++;
  }
}
// 採点関数の単体確認
const unit = [
  [{type:'num', ans:0.375, frac:true}, '3/8', true], [{type:'num', ans:0.375, frac:true}, '0.375', true],
  [{type:'num', ans:-12}, '−12', true], [{type:'num', ans:-12}, '-12', true], [{type:'num', ans:1234}, '1,234', true],
  [{type:'num', ans:12.35, dp:2}, '12.35', true], [{type:'num', ans:12.35, dp:2}, '12.3', false], [{type:'num', ans:5}, '', false],
  [{type:'str', ans:'1F', norm:'radix'}, '001f', true], [{type:'str', ans:'101.1', norm:'radix'}, '101.10', true],
  [{type:'str', ans:'00001111', norm:'exact'}, '1111', false], [{type:'str', ans:'AB+C×', norm:'expr'}, 'AB+C*', true],
];
unit.forEach(([g, inp, want], i) => { if(D.check(g, inp) !== want) bad(`採点の単体 ${i}: ${inp} → ${!want}`); else pass++; });

console.log(fail ? `\n${fail} 件 NG（合格 ${pass}）` : `\nすべて合格（${pass} 項目）`);
process.exit(fail ? 1 : 0);
