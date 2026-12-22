// ═══════════════════════════════════════════════════════════
//  drill-gens.js — 計算タブの問題生成器（数字入力式・4段階の難易度）
//
//  基本情報 科目Aの計算テーマ32個 × 難易度4段階。出題のたびに数値を引き直す。
//  画面は engine-drill.js。AIは呼ばない。
//
//  【生成器が返すもの】
//    q      … 設問文
//    table  … 任意。{head:[…], rows:[[…]]}（設問の下に表で出す）
//    type   … 'num'（数値で答える）| 'str'（文字列で答える）
//    ans    … 正解（num なら数値、str なら正規形の文字列）
//    dp     … num の小数桁。この桁で四捨五入した値まで正解にする
//    frac   … true なら分数（a/b）でも答えられる（確率など）
//    unit   … 入力欄の右に出す単位
//    keys   … テンキーの種類 'num' | 'frac' | 'hex' | 'bin' | 'oct' | 'ip' | 'abc' | 'rpn'
//    letters… keys が abc/rpn のとき使う文字
//    norm   … str の比べ方 'radix'（先頭・末尾の余分な0を無視）| 'exact' | 'expr'
//    steps  … 解き方（1行ずつ）
//    p      … 検算用のパラメータ（_tools/verify-drill.js が別の式で計算し直す）
//
//  ★テーマの id は学習記録 drillStats のキー。振り直さない。
// ═══════════════════════════════════════════════════════════
(function(){
'use strict';

const R = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const P = arr => arr[Math.floor(Math.random() * arr.length)];
const shuf = arr => { for(let i = arr.length - 1; i > 0; i--){ const j = Math.floor(Math.random() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; };
const gcd = (a, b) => { a = Math.abs(a); b = Math.abs(b); while(b){ [a, b] = [b, a % b]; } return a; };
const comb = (n, r) => { if(r < 0 || r > n) return 0; let x = 1; for(let i = 1; i <= r; i++) x = x * (n - r + i) / i; return Math.round(x); };
const perm = (n, r) => { let x = 1; for(let i = 0; i < r; i++) x *= (n - i); return x; };
const isHalf = (x, dp) => { const y = Math.abs(x) * Math.pow(10, dp); return Math.abs(y - Math.floor(y) - 0.5) < 1e-6; };
const rnd = (x, dp) => { const p = Math.pow(10, dp); return Math.round(x * p + (x >= 0 ? 1e-7 : -1e-7)) / p; };

// 表示用の数値。桁区切り・末尾0の除去・負号は「−」
function F(x, dp){
  if(dp === undefined) dp = 6;
  const r = rnd(x, dp);
  const neg = r < 0;
  const parts = String(Math.abs(r)).split('.');
  if(/e/.test(parts[0])){ return (neg ? '−' : '') + Math.abs(r).toFixed(dp).replace(/\.?0+$/, ''); }
  parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return (neg ? '−' : '') + parts.join('.');
}
function frac(n, d){ const g = gcd(n, d); n /= g; d /= g; return d === 1 ? String(n) : n + '/' + d; }
const bin = (v, w) => v.toString(2).padStart(w || 0, '0');
const hex = (v, w) => v.toString(16).toUpperCase().padStart(w || 0, '0');
const ones = s => s.split('1').length - 1;

// 小数を含む基数表記（val は 1/den 単位で割り切れる正の数）
function radixStr(val, base, fracDigits){
  const ip = Math.floor(val);
  let fr = val - ip, s = ip.toString(base).toUpperCase();
  if(fr > 1e-12){
    s += '.';
    for(let i = 0; i < fracDigits && fr > 1e-12; i++){ fr *= base; const d = Math.floor(fr + 1e-12); s += d.toString(base).toUpperCase(); fr -= d; }
  }
  return s;
}

const T = [];   // テーマ一覧
function theme(def){ T.push(def); }

/* ══════════ 基礎理論 ══════════ */
theme({ id:'radix', field:'基礎理論', name:'基数変換', star:true,
  hint:'2進→10進は各桁の重み（…8・4・2・1・0.5・0.25…）を足す。10進→N進は、整数部をNで割った余りを下から、小数部はNを掛けて出た整数部を上から並べる。2進4桁＝16進1桁、2進3桁＝8進1桁。',
  levels:{
    1(){ let v; do{ v = R(9, 63); }while(ones(bin(v)) < 3);
      const b = bin(v), w = b.split('').map((c,i)=>c==='1' ? 1 << (b.length-1-i) : 0).filter(Boolean);
      return { q:`2進数 ${b} を10進数に変換せよ。`, type:'num', ans:v, keys:'num', p:{b},
        steps:[`桁の重みは右から 1・2・4・8・16・32`, `1が立っている桁の重みを足す：${w.join('＋')}＝${v}`] }; },
    2(){ const k = R(0, 2);
      if(k === 0){ const v = R(100, 255), q = Math.floor(v/16), r = v % 16;
        return { q:`10進数 ${v} を16進数に変換せよ。`, type:'str', ans:hex(v), keys:'hex', norm:'radix', p:{k, v},
          steps:[`${v}÷16＝${q} 余り ${r}`, `商 ${q}→「${hex(q)}」、余り ${r}→「${hex(r)}」`, `上から並べて ${hex(v)}`] }; }
      if(k === 1){ const v = R(26, 255), h = hex(v, 2);
        return { q:`16進数 ${h} を10進数に変換せよ。`, type:'num', ans:v, keys:'num', p:{k, h},
          steps:[`上の桁 ${h[0]}＝${parseInt(h[0],16)}、下の桁 ${h[1]}＝${parseInt(h[1],16)}`, `${parseInt(h[0],16)}×16＋${parseInt(h[1],16)}＝${v}`] }; }
      const v = R(17, 255), b = bin(v, 8);
      return { q:`2進数 ${b.slice(0,4)} ${b.slice(4)} を16進数に変換せよ。`, type:'str', ans:hex(v), keys:'hex', norm:'radix', p:{k, b},
        steps:[`4桁ずつ区切る：${b.slice(0,4)}｜${b.slice(4)}`, `${b.slice(0,4)}＝${parseInt(b.slice(0,4),2)}→${hex(parseInt(b.slice(0,4),2))}、${b.slice(4)}＝${parseInt(b.slice(4),2)}→${hex(parseInt(b.slice(4),2))}`, `答え ${hex(v)}`] }; },
    3(){ const ip = R(1, 15), k = R(1, 7), val = ip + k/8;
      if(Math.random() < 0.5){ const s = bin(ip) + '.' + bin(k, 3);
        return { q:`2進数 ${s} を10進数に変換せよ。`, type:'num', ans:val, dp:4, keys:'num', p:{s},
          steps:[`整数部 ${bin(ip)}＝${ip}`, `小数部 .${bin(k,3)}：重みは 0.5・0.25・0.125 → ${F(k/8)}`, `合わせて ${F(val)}`] }; }
      return { q:`10進数 ${F(val)} を2進数に変換せよ。`, type:'str', ans:radixStr(val, 2, 8), keys:'bin', norm:'radix', p:{val, base:2},
        steps:[`整数部 ${ip} → ${bin(ip)}`, `小数部 ${F(k/8)}：×2 を繰り返し、出た整数部を上から並べる`, `${F(k/8)} ＝ ${k}/8 → .${bin(k,3).replace(/0+$/,'')}`, `答え ${radixStr(val,2,8)}`] }; },
    4(){ const t = R(0, 2);
      if(t === 0){ const ip = R(16, 255), k = R(1, 15), val = ip + k/16, s = hex(ip) + '.' + hex(k);
        return { q:`16進数 ${s} を10進数に変換せよ。`, type:'num', ans:val, dp:4, keys:'num', p:{t, s},
          steps:[`整数部 ${hex(ip)}＝${ip}`, `小数部 .${hex(k)}＝${k}/16＝${F(k/16)}`, `合わせて ${F(val)}`] }; }
      if(t === 1){ const ip = R(9, 200), k = R(1, 7), val = ip + k/8;
        return { q:`10進数 ${F(val)} を8進数に変換せよ。`, type:'str', ans:radixStr(val, 8, 6), keys:'oct', norm:'radix', p:{t, val, base:8},
          steps:[`整数部 ${ip}：8で割った余りを下から → ${ip.toString(8)}`, `小数部 ${F(k/8)}×8＝${k} → .${k}`, `答え ${radixStr(val,8,6)}`] }; }
      const ip = R(8, 15), k = R(1, 15), b = bin(ip, 4) + '.' + bin(k, 4);
      return { q:`2進数 ${b} を16進数に変換せよ。`, type:'str', ans:radixStr(ip + k/16, 16, 4), keys:'hex', norm:'radix', p:{t, b},
        steps:[`小数点を基準に4桁ずつ区切る：${bin(ip,4)} . ${bin(k,4)}`, `${bin(ip,4)}→${hex(ip)}、${bin(k,4)}→${hex(k)}`, `答え ${radixStr(ip+k/16,16,4)}`] }; },
  } });

theme({ id:'complement', field:'基礎理論', name:'負の数（補数）', star:true,
  hint:'1の補数＝全ビット反転。2の補数＝1の補数＋1。nビットの2の補数で表せる範囲は −2ⁿ⁻¹ 〜 2ⁿ⁻¹−1。最上位ビットが1なら負の数：反転して1を足した値にマイナスを付ける。',
  levels:{
    1(){ let v; do{ v = R(5, 120); }while(ones(bin(v,8)) < 3); const b = bin(v, 8), c = bin(255 - v, 8);
      return { q:`8ビットのビット列 ${b} の1の補数を求めよ。`, type:'str', ans:c, keys:'bin', norm:'exact', p:{b},
        steps:[`1の補数は全ビットを反転（0↔1）するだけ`, `${b} → ${c}`] }; },
    2(){ const n = R(3, 127), b = bin(n, 8), o = bin(255 - n, 8), t = bin(256 - n, 8);
      return { q:`−${n} を8ビットの2の補数で表せ。`, type:'str', ans:t, keys:'bin', norm:'exact', p:{n},
        steps:[`${n} を2進数に：${b}`, `全ビット反転（1の補数）：${o}`, `1を足す：${t}`] }; },
    3(){ const n = R(3, 128), t = bin(256 - n, 8);
      return { q:`8ビットの2の補数表現 ${t} が表す10進数を求めよ。`, type:'num', ans:-n, keys:'num', p:{t},
        steps:[`最上位ビットが1なので負の数`, `反転：${bin(n - 1, 8)}、1を足す：${bin(n, 8)}＝${n}`, `答え −${n}`] }; },
    4(){ if(Math.random() < 0.4){ const n = P([6, 10, 12, 16]), lo = -Math.pow(2, n - 1);
        return { q:`${n}ビットの2の補数で表現できる整数のうち、最小の値を10進数で答えよ。`, type:'num', ans:lo, keys:'num', p:{n},
          steps:[`nビットの2の補数の範囲は −2ⁿ⁻¹ 〜 2ⁿ⁻¹−1`, `n＝${n} → 最小は −2^${n-1}＝${F(lo)}`] }; }
      let a, b; do{ a = R(-100, 100); b = R(-100, 100); }while(a >= 0 && b >= 0 || Math.abs(a + b) > 127 || a === 0 || b === 0);
      const ha = hex((a + 256) % 256, 2), hb = hex((b + 256) % 256, 2);
      return { q:`16進数 ${ha} と ${hb} は、それぞれ8ビットの2の補数表現の整数である。2つの和を10進数で答えよ。`, type:'num', ans:a + b, keys:'num', p:{ha, hb},
        steps:[`${ha}＝${bin((a+256)%256,8)} → ${a >= 0 ? '正' : '負'}の数 ${a}`, `${hb}＝${bin((b+256)%256,8)} → ${b >= 0 ? '正' : '負'}の数 ${b}`, `和：${a}＋(${b})＝${a + b}`] }; },
  } });

theme({ id:'shift', field:'基礎理論', name:'シフト・ビット演算', star:false,
  hint:'左に nビット論理シフト＝×2ⁿ、右に nビット＝÷2ⁿ（端数切捨て）。算術右シフトは符号ビットを保つ（負の数のまま半分に）。AND＝両方1で1（取り出し）、OR＝どちらか1で1（立てる）、XOR＝違えば1（反転）。',
  levels:{
    1(){ const x = R(3, 31), n = R(1, 3);
      return { q:`10進数 ${x} を2進数で表し、左に ${n} ビット論理シフトした値を10進数で答えよ（桁あふれは起きないものとする）。`, type:'num', ans:x * Math.pow(2, n), keys:'num', p:{x, n},
        steps:[`左に1ビットずらすと2倍`, `${n}ビットなので ×2^${n}＝×${Math.pow(2,n)}`, `${x}×${Math.pow(2,n)}＝${x*Math.pow(2,n)}`] }; },
    2(){ const a = R(16, 255), b = R(16, 255), op = P(['AND', 'OR', 'XOR']);
      const r = op === 'AND' ? a & b : op === 'OR' ? a | b : a ^ b;
      return { q:`8ビットの ${bin(a,8)} と ${bin(b,8)} の ${op} を求めよ。`, type:'str', ans:bin(r, 8), keys:'bin', norm:'exact', p:{a:bin(a,8), b:bin(b,8), op},
        steps:[op === 'AND' ? '桁ごとに「両方1なら1」' : op === 'OR' ? '桁ごとに「どちらかが1なら1」' : '桁ごとに「違えば1、同じなら0」', `  ${bin(a,8)}\n  ${bin(b,8)}\n＝${bin(r,8)}`] }; },
    3(){ if(Math.random() < 0.5){ const n = R(1, 3), m = R(3, Math.floor(128 / Math.pow(2, n))), v = m * Math.pow(2, n);
        return { q:`8ビットの2の補数で表した −${v} を、右に ${n} ビット算術シフトした結果を10進数で答えよ。`, type:'num', ans:-m, keys:'num', p:{v, n},
          steps:[`算術シフトは符号を保ったまま 1ビットごとに ÷2`, `−${v}÷2^${n}＝−${m}`] }; }
      const a = R(2, 4), b = P([0, 1, 2].filter(x => x < a));
      return { q:`ある正の整数 x を左に ${a} ビットシフトした値に、x を左に ${b} ビットシフトした値を加えた。結果は x の何倍か（桁あふれは起きないものとする）。`, type:'num', ans:Math.pow(2,a) + Math.pow(2,b), keys:'num', unit:'倍', p:{a, b},
        steps:[`左に ${a} ビット→×${Math.pow(2,a)}、左に ${b} ビット→×${Math.pow(2,b)}`, `${Math.pow(2,a)}＋${Math.pow(2,b)}＝${Math.pow(2,a)+Math.pow(2,b)}倍`] }; },
    4(){ const x = R(16, 255), m = P([0x0F, 0xF0, 0x3C, 0x33, 0x55]), s = R(1, 3), y = R(1, 15);
      const r = (((x & m) << s) & 0xFF) | y;
      return { q:`8ビットのデータ X＝16進数 ${hex(x,2)} がある。X と ${hex(m,2)} の AND をとり、その結果を左に ${s} ビット論理シフトし（8ビットからあふれたビットは捨てる）、さらに 16進数 ${hex(y,2)} と OR をとった。結果を16進数2桁で答えよ。`,
        type:'str', ans:hex(r, 2), keys:'hex', norm:'radix', p:{x, m, s, y},
        steps:[`X＝${bin(x,8)}、マスク＝${bin(m,8)} → AND＝${bin(x&m,8)}`, `左に ${s} ビット（あふれ除去）→ ${bin(((x&m)<<s)&0xFF,8)}`, `${hex(y,2)}＝${bin(y,8)} と OR → ${bin(r,8)}＝${hex(r,2)}`] }; },
  } });

theme({ id:'float', field:'基礎理論', name:'浮動小数点と誤差', star:false,
  hint:'正規化＝仮数の先頭桁が0でない形にそろえる。2進の 0.1011×2ⁿ は小数点を右へ n 桁ずらす。指数にバイアスがある形式は「実際の指数＝指数部−バイアス」。10進の0.1などは2進で割り切れず、途中で切ると誤差（けた落ち・丸め誤差）が出る。',
  levels:{
    1(){ const m = R(101, 999), e = P([-5,-4,-3,-2,-1,1,2,3,4]);
      const x = m / 1000 * Math.pow(10, e);
      const xs = e < 0 ? '0.' + '0'.repeat(-e) + String(m).replace(/0+$/,'') : F(x, 6);
      return { q:`10進数 ${xs} を 0.${String(m).replace(/0+$/,'')} × 10ⁿ の形に正規化したとき、n はいくつか。`, type:'num', ans:e, keys:'num', p:{m, e},
        steps:[`0.${String(m).replace(/0+$/,'')} から ${xs} にするには小数点を${e < 0 ? '左' : '右'}へ ${Math.abs(e)} 桁動かす`, `n＝${e}`] }; },
    2(){ let k; do{ k = R(9, 15); }while(k % 2 === 0); const n = R(1, 4), val = k / 16 * Math.pow(2, n);
      return { q:`2進数 0.${bin(k,4)} × 2^${n} を10進数で答えよ。`, type:'num', ans:val, dp:4, keys:'num', p:{k, n},
        steps:[`×2^${n} は小数点を右へ ${n} 桁：${radixStr(val, 2, 8)}（2進）`, `10進数にすると ${F(val)}`] }; },
    3(){ const s = R(0, 1), e = R(5, 10), f = R(1, 7), val = (s ? -1 : 1) * (1 + f/8) * Math.pow(2, e - 7);
      const bits = `${s} ${bin(e,4)} ${bin(f,3)}`;
      return { q:`符号1ビット・指数部4ビット（バイアス7）・仮数部3ビットの8ビット浮動小数点形式がある。値は (−1)^符号 × 1.仮数部（2進） × 2^(指数部−7) で表す。ビット列 ${bits} が表す値を10進数で答えよ。`,
        type:'num', ans:val, dp:4, keys:'num', p:{s, e, f},
        steps:[`符号 ${s} → ${s ? '負' : '正'}`, `指数部 ${bin(e,4)}＝${e} → 実際の指数 ${e}−7＝${e-7}`, `仮数 1.${bin(f,3)}（2進）＝${F(1+f/8)}`, `${s?'−':''}${F(1+f/8)}×2^${e-7}＝${F(val)}`] }; },
    4(){ const d = P([0.1,0.2,0.3,0.4,0.6,0.7,0.8,0.9]), n = P([6, 8, 10]), num = Math.floor(d * Math.pow(2, n) + 1e-9);
      const tv = num / Math.pow(2, n), err = (d - tv) / d * 100;
      return { q:`10進数 ${d} を2進数に変換し、小数点以下 ${n} ビットで切り捨てて記憶した。このとき生じる相対誤差（真の値に対する誤差の割合）は何%か。小数第2位まで答えよ（第3位を四捨五入）。`,
        type:'num', ans:rnd(err, 2), dp:2, keys:'num', unit:'%', p:{d, n},
        steps:[`${d}×2^${n}＝${F(d*Math.pow(2,n),4)} → 切り捨てて ${num}`, `記憶される値＝${num}/${Math.pow(2,n)}＝${F(tv,8)}`, `誤差＝${d}−${F(tv,8)}＝${F(d-tv,8)}`, `相対誤差＝${F(d-tv,8)}÷${d}×100≒${F(err,2)}%`] }; },
  } });

theme({ id:'prob', field:'基礎理論', name:'確率・場合の数', star:true,
  hint:'順列 ₙPᵣ＝n×(n−1)×…（r個）、組合せ ₙCᵣ＝ₙPᵣ÷r!。「少なくとも1回」は 1−（1回も起きない確率）。ちょうど k 回起きる確率は ₙCₖ×pᵏ×(1−p)ⁿ⁻ᵏ。',
  levels:{
    1(){ const n = R(5, 9), r = R(2, 3), isP = Math.random() < 0.5;
      return { q: isP ? `異なる ${n} 個から ${r} 個を選んで一列に並べる並べ方は何通りか。` : `異なる ${n} 個から ${r} 個を選ぶ組合せは何通りか。`,
        type:'num', ans: isP ? perm(n, r) : comb(n, r), keys:'num', unit:'通り', p:{n, r, isP},
        steps: isP ? [`₍${n}₎P₍${r}₎＝${Array.from({length:r},(_,i)=>n-i).join('×')}＝${perm(n,r)}`]
                   : [`₍${n}₎C₍${r}₎＝₍${n}₎P₍${r}₎÷${r}!＝${perm(n,r)}÷${perm(r,r)}＝${comb(n,r)}`] }; },
    2(){ const r = R(3, 6), w = R(2, 5), t = r + w, num = comb(r, 2), den = comb(t, 2);
      return { q:`赤玉 ${r} 個と白玉 ${w} 個が入った袋から、同時に2個取り出す。2個とも赤玉である確率を求めよ（分数で答えてよい）。`,
        type:'num', ans:num / den, frac:true, keys:'frac', p:{r, w},
        steps:[`全体：₍${t}₎C₂＝${den}通り`, `赤2個：₍${r}₎C₂＝${num}通り`, `確率＝${num}/${den}＝${frac(num,den)}`] }; },
    3(){ const p = P([0.01,0.02,0.05,0.1,0.2]), n = R(2, 4), v = 1 - Math.pow(1 - p, n);
      return { q:`不良品の割合が ${F(p*100)}% の製品を ${n} 個無作為に取り出す。少なくとも1個が不良品である確率を小数第4位まで求めよ（第5位を四捨五入）。`,
        type:'num', ans:rnd(v, 4), dp:4, keys:'num', p:{p, n},
        steps:[`1個も不良品でない確率＝(1−${p})^${n}＝${F(Math.pow(1-p,n),6)}`, `少なくとも1個＝1−${F(Math.pow(1-p,n),6)}＝${F(v,6)}`, `四捨五入して ${F(rnd(v,4),4)}`] }; },
    4(){ const den = P([2, 3, 4]), n = R(4, 6), k = R(1, n - 1);
      const num = comb(n, k) * Math.pow(den - 1, n - k), d = Math.pow(den, n);
      const word = den === 2 ? '表が出る' : den === 3 ? '1回の試行で確率1/3で成功する試行が成功する' : '1回の試行で確率1/4で成功する試行が成功する';
      return { q: den === 2 ? `硬貨を ${n} 回投げたとき、表がちょうど ${k} 回出る確率を求めよ（分数で答えてよい）。`
                            : `1回あたり確率 1/${den} で成功する試行を ${n} 回くり返したとき、ちょうど ${k} 回成功する確率を求めよ（分数で答えてよい）。`,
        type:'num', ans:num / d, frac:true, keys:'frac', p:{den, n, k, word},
        steps:[`どの ${k} 回が成功か：₍${n}₎C₍${k}₎＝${comb(n,k)}通り`, `1通りの確率＝(1/${den})^${k}×(${den-1}/${den})^${n-k}＝${Math.pow(den-1,n-k)}/${d}`, `${comb(n,k)}×${Math.pow(den-1,n-k)}/${d}＝${frac(num,d)}`] }; },
  } });

theme({ id:'stats', field:'基礎理論', name:'統計（平均・分散・偏差値）', star:false,
  hint:'平均＝合計÷個数。中央値＝並べて真ん中（偶数個なら真ん中2つの平均）。分散＝(各値−平均)² の平均。標準偏差＝√分散。偏差値＝50＋10×(値−平均)÷標準偏差。',
  levels:{
    1(){ const mean = R(40, 80), dev = shuf([R(-12,-6), R(-5,-1), 0, R(1,5), 0]); dev[4] = -(dev[0]+dev[1]+dev[2]+dev[3]);
      const xs = dev.map(d => mean + d);
      return { q:`次の5つのデータの平均値を求めよ。\n${xs.join('、')}`, type:'num', ans:mean, keys:'num', p:{xs},
        steps:[`合計：${xs.join('＋')}＝${xs.reduce((a,b)=>a+b,0)}`, `÷5＝${mean}`] }; },
    2(){ const xs = []; while(xs.length < 6){ const v = R(10, 60); if(!xs.includes(v)) xs.push(v); }
      const s = xs.slice().sort((a,b)=>a-b), med = (s[2] + s[3]) / 2;
      return { q:`次の6つのデータの中央値を求めよ。\n${shuf(xs.slice()).join('、')}`, type:'num', ans:med, dp:1, keys:'num', p:{xs},
        steps:[`小さい順：${s.join('、')}`, `6個（偶数）なので3番目と4番目の平均：(${s[2]}＋${s[3]})÷2＝${F(med)}`] }; },
    3(){ let d; do{ d = [R(-6,6), R(-6,6), R(-6,6), R(-6,6)]; d.push(-(d[0]+d[1]+d[2]+d[3])); }while(Math.abs(d[4]) > 8 || d.reduce((a,x)=>a+x*x,0) % 5 !== 0 || d.every(x=>x===0));
      const mean = R(20, 70), xs = d.map(x => mean + x), v = d.reduce((a,x)=>a+x*x,0) / 5;
      return { q:`次の5つのデータの分散を求めよ（各値と平均の差の2乗の平均とする）。\n${xs.join('、')}`, type:'num', ans:v, dp:2, keys:'num', p:{xs},
        steps:[`平均＝${xs.reduce((a,b)=>a+b,0)}÷5＝${mean}`, `平均との差：${d.join('、')}`, `2乗の合計：${d.map(x=>x*x).join('＋')}＝${d.reduce((a,x)=>a+x*x,0)}`, `÷5＝${F(v)}`] }; },
    4(){ const m = R(2, 5), mu = R(50, 70), dev = shuf([-3,-1,0,1,3]), xs = dev.map(x => mu + x * m), k = P([-4,-3,-2,2,3,4,5,6]);
      const x = mu + k * m, sd = 2 * m, z = 50 + 10 * (x - mu) / sd;
      return { q:`あるテストの受験者5人の得点は ${xs.join('、')} 点だった。この5人の得点の平均と標準偏差（各値と平均の差の2乗の平均の平方根）を基準にしたとき、${x} 点の偏差値はいくつか。`,
        type:'num', ans:z, dp:1, keys:'num', p:{xs, x},
        steps:[`平均＝${mu}`, `平均との差：${dev.map(v=>v*m).join('、')} → 2乗の平均＝${4*m*m} → 標準偏差＝${sd}`, `偏差値＝50＋10×(${x}−${mu})÷${sd}＝${F(z)}`] }; },
  } });

theme({ id:'info', field:'基礎理論', name:'情報量・符号化', star:false,
  hint:'n種類を区別するビット数は 2ᵇ≧n となる最小の b。平均符号長＝Σ（出現確率×符号長）。ハフマン符号は「確率の小さい2つをまとめる」をくり返して木を作り、根からの深さが符号長になる。',
  levels:{
    1(){ const n = R(5, 1000), b = Math.ceil(Math.log2(n));
      return { q:`${F(n)} 種類のものを、すべて異なる固定長のビット列で区別したい。最低何ビット必要か。`, type:'num', ans:b, keys:'num', unit:'ビット', p:{n},
        steps:[`2^${b-1}＝${Math.pow(2,b-1)} ＜ ${n} ≦ 2^${b}＝${Math.pow(2,b)}`, `よって ${b} ビット`] }; },
    2(){ const m = P([10, 26, 36, 52, 62, 70, 100]), L = R(4, 12), b = Math.ceil(Math.log2(m));
      return { q:`${m} 種類の文字を、1文字ごとに同じビット数の符号で表す。${L} 文字の文字列を表すのに最低何ビット必要か。`, type:'num', ans:b * L, keys:'num', unit:'ビット', p:{m, L},
        steps:[`1文字：2ᵇ≧${m} → ${b} ビット`, `${b}×${L}＝${b*L} ビット`] }; },
    3(){ let ps; do{ ps = [R(2,8), R(1,6), R(1,5)].map(x=>x*5); ps.push(100 - ps.reduce((a,b)=>a+b,0)); ps.sort((a,b)=>b-a); }while(ps[3] < 5); const codes = ['0','10','110','111'];
      const L = ps.reduce((a, p, i) => a + p / 100 * codes[i].length, 0), sym = ['A','B','C','D'];
      return { q:`記号 A〜D の出現確率と符号が表のとおりのとき、1記号あたりの平均符号長は何ビットか。`, type:'num', ans:rnd(L, 2), dp:2, keys:'num', unit:'ビット',
        table:{ head:['記号','出現確率','符号'], rows:sym.map((s,i)=>[s, ps[i]+'%', codes[i]]) }, p:{ps},
        steps:[`Σ 確率×符号長＝${ps.map((p,i)=>`${p/100}×${codes[i].length}`).join('＋')}`, `＝${F(L,2)} ビット`] }; },
    4(){ let ps; do{ ps = [R(1,8), R(1,8), R(1,8), R(1,8)].map(x=>x*5); ps.push(100 - ps.reduce((a,b)=>a+b,0)); }while(ps[4] < 5 || ps[4] > 50 || new Set(ps).size < 3);
      ps.sort((a,b)=>b-a);
      const lens = huffman(ps), L = ps.reduce((a,p,i)=>a + p/100 * lens[i], 0), sym = ['A','B','C','D','E'];
      return { q:`記号 A〜E の出現確率が表のとおりのとき、ハフマン符号で符号化した場合の1記号あたりの平均符号長は何ビットか。`, type:'num', ans:rnd(L, 2), dp:2, keys:'num', unit:'ビット',
        table:{ head:['記号','出現確率'], rows:sym.map((s,i)=>[s, ps[i]+'%']) }, p:{ps},
        steps:[`確率の小さい2つをまとめる操作をくり返して木を作る`, `各記号の符号長：${sym.map((s,i)=>s+'＝'+lens[i]).join('、')}`, `平均符号長＝${ps.map((p,i)=>`${p/100}×${lens[i]}`).join('＋')}＝${F(L,2)}`] }; },
  } });
function huffman(ps){
  let nodes = ps.map((p, i) => ({p, ids:[i]}));
  const len = ps.map(() => 0);
  while(nodes.length > 1){
    nodes.sort((a, b) => a.p - b.p);
    const a = nodes.shift(), b = nodes.shift();
    a.ids.concat(b.ids).forEach(i => len[i]++);
    nodes.push({p:a.p + b.p, ids:a.ids.concat(b.ids)});
  }
  return len;
}

/* ══════════ アルゴリズム ══════════ */
// 式の木：{op, l, r} か 葉（数値または文字）
function exprTree(depth, leaf){
  if(depth <= 0) return leaf();
  const op = P(['+', '−', '×', '÷']);
  const l = Math.random() < 0.6 ? exprTree(depth - 1, leaf) : leaf();
  const r = Math.random() < 0.5 ? exprTree(depth - 1, leaf) : leaf();
  return {op, l, r};
}
const isLeaf = t => typeof t !== 'object';
const prec = op => (op === '+' || op === '−') ? 1 : 2;
function postfix(t){ return isLeaf(t) ? String(t) : postfix(t.l) + ' ' + postfix(t.r) + ' ' + t.op; }
function prefix(t){ return isLeaf(t) ? String(t) : t.op + ' ' + prefix(t.l) + ' ' + prefix(t.r); }
function infix(t){
  if(isLeaf(t)) return String(t);
  const wrap = (c, right) => isLeaf(c) ? String(c) : (prec(c.op) < prec(t.op) || (right && prec(c.op) === prec(t.op))) ? '(' + infix(c) + ')' : infix(c);
  return wrap(t.l, false) + t.op + wrap(t.r, true);
}
function evalT(t, env){
  if(isLeaf(t)) return typeof t === 'number' ? t : env[t];
  const a = evalT(t.l, env), b = evalT(t.r, env);
  return t.op === '+' ? a + b : t.op === '−' ? a - b : t.op === '×' ? a * b : a / b;
}
function opsCount(t){ return isLeaf(t) ? 0 : 1 + opsCount(t.l) + opsCount(t.r); }
function intOK(t, env){   // 途中の割り算が割り切れて、値が大きすぎないこと
  if(isLeaf(t)) return true;
  if(!intOK(t.l, env) || !intOK(t.r, env)) return false;
  const a = evalT(t.l, env), b = evalT(t.r, env);
  if(t.op === '÷' && (b === 0 || a % b !== 0)) return false;
  return Math.abs(evalT(t, env)) <= 999;
}
function postfixSteps(t, env){
  const st = [], out = [];
  postfix(t).split(' ').forEach(tok => {
    if('+−×÷'.includes(tok)){ const b = st.pop(), a = st.pop(); const v = tok === '+' ? a + b : tok === '−' ? a - b : tok === '×' ? a * b : a / b;
      out.push(`${tok}：${a}${tok}${b}＝${v}　［スタック ${st.concat(v).join(' ')}］`); st.push(v); }
    else st.push(typeof env[tok] === 'number' ? env[tok] : Number(tok));
  });
  return out;
}

theme({ id:'rpn', field:'アルゴリズム', name:'逆ポーランド記法', star:false,
  hint:'後置記法（逆ポーランド）は左から読み、数はスタックに積み、演算子が来たら上の2つを取り出して計算し結果を積む（先に出した方が右側）。中置→後置は「演算の順に、オペランド・オペランド・演算子」と並べる。',
  levels:{
    1(){ let t; do{ t = exprTree(2, () => R(1, 9)); }while(opsCount(t) !== 2 || !intOK(t, {}));
      return { q:`逆ポーランド記法で表された次の式の値を求めよ。\n${postfix(t)}`, type:'num', ans:evalT(t, {}), keys:'num', p:{expr:postfix(t)},
        steps:[`左から読み、数はスタックに積み、演算子で上2つを計算`].concat(postfixSteps(t, {})) }; },
    2(){ let t; do{ t = exprTree(3, () => R(1, 9)); }while(opsCount(t) < 3 || opsCount(t) > 4 || !intOK(t, {}));
      return { q:`逆ポーランド記法で表された次の式の値を求めよ。\n${postfix(t)}`, type:'num', ans:evalT(t, {}), keys:'num', p:{expr:postfix(t)},
        steps:[`左から読み、数はスタックに積み、演算子で上2つを計算`].concat(postfixSteps(t, {})) }; },
    3(){ let t, used; do{ let i = 0; const L = 'ABCDE'; t = exprTree(3, () => L[i++] || 'E'); used = new Set(postfix(t).split(' ').filter(x=>/[A-E]/.test(x))); }while(opsCount(t) < 3 || opsCount(t) > 4 || used.size !== opsCount(t) + 1);
      const ans = postfix(t).replace(/ /g, '');
      return { q:`中置記法の式 ${infix(t)} を、逆ポーランド記法（後置記法）で表せ。`, type:'str', ans, keys:'rpn', letters:[...used].sort().join(''), norm:'expr', p:{infix:infix(t)},
        steps:[`計算する順に「左・右・演算子」で書き出す`, `${infix(t)} → ${postfix(t)}`] }; },
    4(){ let t, env, used;
      do{ let i = 0; const L = 'ABCDE'; t = exprTree(3, () => L[i++] || 'E'); env = {A:R(1,9), B:R(1,9), C:R(1,9), D:R(1,9), E:R(1,9)}; used = new Set(postfix(t).split(' ').filter(x=>/[A-E]/.test(x))); }
      while(opsCount(t) !== 4 || used.size !== 5 || !intOK(t, env));
      const isPre = Math.random() < 0.5, form = isPre ? prefix(t) : postfix(t);
      const vals = [...used].sort().map(k => `${k}＝${env[k]}`).join('、');
      return { q:`次の${isPre ? '前置記法（ポーランド記法）' : '逆ポーランド記法（後置記法）'}の式で、${vals} のときの値を求めよ。\n${form}`, type:'num', ans:evalT(t, env), keys:'num', p:{form, isPre, env},
        steps:[isPre ? `前置記法は右から読むと後置と同じ要領で計算できる（演算子が来たら、上から取り出した方が左側）` : `左から読み、数はスタックに積み、演算子で上2つを計算`, `中置記法に直すと ${infix(t)}`, `値を入れて計算：${evalT(t, env)}`] }; },
  } });

theme({ id:'search', field:'アルゴリズム', name:'探索・整列の比較回数', star:false,
  hint:'線形探索：最大 n 回、平均 (n＋1)/2 回（見つかる場合）。二分探索：最大 ⌊log₂n⌋＋1 回。バブルソートの交換回数＝「前にある方が大きい組」の数（転倒数）。ハッシュの線形探査法：衝突したら次の番地へ（末尾の次は0番地）。',
  levels:{
    1(){ const n = R(10, 200), found = Math.random() < 0.6;
      return { q: found ? `${n} 個のデータを線形探索する。探すデータが必ず存在し、どの位置にある確率も等しいとき、平均比較回数は何回か。`
                        : `${n} 個のデータを線形探索する。探すデータが存在しない場合の比較回数は何回か。`,
        type:'num', ans: found ? (n + 1) / 2 : n, dp:1, keys:'num', unit:'回', p:{n, found},
        steps: found ? [`1〜${n}回のどれかで見つかるので平均 (1＋${n})÷2＝${F((n+1)/2)}`] : [`全部と比べて見つからない → ${n} 回`] }; },
    2(){ const n = R(20, 5000), c = Math.floor(Math.log2(n)) + 1;
      return { q:`${F(n)} 個の整列済みデータを二分探索する。最大比較回数は何回か。`, type:'num', ans:c, keys:'num', unit:'回', p:{n},
        steps:[`1回ごとに候補が半分になる`, `2^${c-1}＝${Math.pow(2,c-1)} ≦ ${n} ＜ 2^${c}＝${Math.pow(2,c)} → ⌊log₂${n}⌋＋1＝${c}`] }; },
    3(){ const a = shuf([R(1,9), R(10,19), R(20,29), R(30,39), R(40,49), R(50,59)]);
      let inv = 0; const pairs = []; for(let i = 0; i < 6; i++) for(let j = i + 1; j < 6; j++) if(a[i] > a[j]){ inv++; pairs.push(`(${a[i]},${a[j]})`); }
      return { q:`配列 [${a.join(', ')}] をバブルソートで昇順に並べ替える。隣り合う要素の交換は合計何回行われるか。`, type:'num', ans:inv, keys:'num', unit:'回', p:{a},
        steps:[`交換回数＝「前の方が大きい組」の数`, `該当する組：${pairs.join(' ') || 'なし'}`, `${inv} 回`] }; },
    4(){ const m = P([7, 11, 13]), keys = []; while(keys.length < 6){ const k = R(10, 99); if(!keys.includes(k)) keys.push(k); }
      // 少なくとも1回は衝突させる
      do{ keys[5] = keys[R(0,4)] % m + m * R(1, 13); }while(keys.slice(0,5).includes(keys[5]) || keys[5] > 99);
      const tbl = new Array(m).fill(null), log = [];
      keys.forEach(k => { let h = k % m; const h0 = h; while(tbl[h] !== null) h = (h + 1) % m; tbl[h] = k; log.push(`${k} mod ${m}＝${h0}${h !== h0 ? ' → 衝突して ' + h : ''}`); });
      const last = keys[5]; let pos = tbl.indexOf(last);
      return { q:`大きさ ${m}（番地0〜${m-1}）のハッシュ表に、キー ${keys.join('、')} をこの順に格納する。ハッシュ関数は「キー mod ${m}」で、衝突したら次の番地（${m-1}番地の次は0番地）を順に調べて空きに入れる。最後のキー ${last} は何番地に入るか。`,
        type:'num', ans:pos, keys:'num', unit:'番地', p:{m, keys},
        steps:log };
    },
  } });

theme({ id:'stackq', field:'アルゴリズム', name:'スタック・キュー', star:false,
  hint:'スタックは後入れ先出し（LIFO）：push で上に積み、pop で上から取り出す。キューは先入れ先出し（FIFO）：enq で末尾に入れ、deq で先頭から取り出す。n個の要素をスタックに通して得られる出力順はカタラン数 ₂ₙCₙ÷(n＋1) 通り。',
  levels:{
    1(){ const ops = [], st = []; let v = R(1, 5); const out = [];
      for(let i = 0; i < 7; i++){ if(st.length === 0 || (Math.random() < 0.6 && st.length < 4)){ v += R(1, 3); st.push(v); ops.push(`push(${v})`); } else { out.push(st.pop()); ops.push('pop'); } }
      if(st.length === 0){ v += 1; st.push(v); ops.push(`push(${v})`); }
      ops.push('pop'); const ans = st.pop();
      return { q:`空のスタックに次の操作を順に行った。最後の pop で取り出される値はいくつか。\n${ops.join(' → ')}`, type:'num', ans, keys:'num', p:{ops},
        steps:[`スタックは最後に入れたものから出る`, `最後の pop の直前の一番上は ${ans}`] }; },
    2(){ const ops = [], q = []; let v = R(1, 5);
      for(let i = 0; i < 8; i++){ if(q.length === 0 || (Math.random() < 0.6 && q.length < 4)){ v += R(1, 3); q.push(v); ops.push(`enq(${v})`); } else { q.shift(); ops.push('deq'); } }
      if(q.length === 0){ v += 1; q.push(v); ops.push(`enq(${v})`); }
      ops.push('deq'); const ans = q.shift();
      return { q:`空のキューに次の操作を順に行った。最後の deq で取り出される値はいくつか。\n${ops.join(' → ')}`, type:'num', ans, keys:'num', p:{ops},
        steps:[`キューは先に入れたものから出る`, `最後の deq の直前の先頭は ${ans}`] }; },
    3(){ const st = [], q = [], ops = []; let v = 0;
      for(let i = 0; i < 10; i++){ const r = Math.random();
        if(st.length === 0 || (r < 0.45 && st.length < 4)){ v += R(1, 4); st.push(v); ops.push(`push(${v})`); }
        else if(r < 0.8){ const x = st.pop(); q.push(x); ops.push('pop→enq'); }
        else if(q.length){ q.shift(); ops.push('deq'); }
        else { const x = st.pop(); q.push(x); ops.push('pop→enq'); } }
      if(st.length){ q.push(st.pop()); ops.push('pop→enq'); }
      ops.push('deq'); const ans = q.shift();
      return { q:`空のスタックと空のキューがある。「push(x)」はスタックへ積む、「pop→enq」はスタックから取り出した値をそのままキューへ入れる、「deq」はキューから取り出す操作である。次の操作を順に行ったとき、最後の deq で取り出される値はいくつか。\n${ops.join(' → ')}`,
        type:'num', ans, keys:'num', p:{ops},
        steps:[`スタックとキューの中身を1手ずつ書き出す`, `最後の deq の直前のキューの先頭は ${ans}`] }; },
    4(){ if(Math.random() < 0.5){ const n = R(3, 6), c = comb(2 * n, n) / (n + 1);
        return { q:`1〜${n} の ${n} 個のデータをこの順にスタックへ push する。push と pop は自由な順に混ぜてよく、pop したデータを順に出力する。出力される並び方は全部で何通りあるか。`, type:'num', ans:c, keys:'num', unit:'通り', p:{n},
          steps:[`スタックで作れる並びの数はカタラン数`, `₂ₙCₙ÷(n＋1)＝₍${2*n}₎C₍${n}₎÷${n+1}＝${comb(2*n,n)}÷${n+1}＝${c}`] }; }
      const n = R(5, 8), ops = []; let head = 0, tail = 0, cnt = 0;
      for(let i = 0; i < 12; i++){ const k = R(1, 3);
        if(cnt === 0 || (Math.random() < 0.55 && cnt + k <= n)){ const kk = Math.min(k, n - cnt); if(kk === 0) continue; ops.push(`${kk}個格納`); tail = (tail + kk) % n; cnt += kk; }
        else { const kk = Math.min(k, cnt); ops.push(`${kk}個取出し`); head = (head + kk) % n; cnt -= kk; } }
      return { q:`要素番号 0〜${n-1} の配列を使った大きさ ${n} の循環キューがある。head は先頭要素の番号、tail は次に格納する位置の番号で、最初はどちらも0。格納すると tail が、取り出すと head が1ずつ進み、${n-1} の次は 0 に戻る。次の操作を順に行った後の tail の値はいくつか。\n${ops.join(' → ')}`,
        type:'num', ans:tail, keys:'num', p:{n, ops},
        steps:[`tail は格納した個数の合計だけ進む（mod ${n}）`, `格納の合計 ${ops.filter(o=>o.includes('格納')).map(o=>parseInt(o)).reduce((a,b)=>a+b,0)} 個 → mod ${n} で ${tail}`] }; },
  } });

theme({ id:'recursion', field:'アルゴリズム', name:'再帰関数のトレース', star:false,
  hint:'再帰は「一番小さいケース（終了条件）」から値を積み上げると速い。表に f(1)、f(2)、… と順に書く。呼び出し回数を聞かれたら、回数(n)＝1＋（中で呼ぶ関数の回数の合計）。',
  levels:{
    1(){ const kind = R(0, 1), n = R(4, 6), a = R(2, 5);
      if(kind === 0){ const vals = [a]; for(let i = 2; i <= n; i++) vals.push(vals[i-2] + i);
        return { q:`関数 f(n) を、n＝1 のとき ${a}、n＞1 のとき n＋f(n−1) と定義する。f(${n}) の値を求めよ。`, type:'num', ans:vals[n-1], keys:'num', p:{kind, n, a},
          steps:vals.map((v,i)=>`f(${i+1})＝${i===0 ? a : (i+1)+'＋'+vals[i-1]+'＝'+v}`) }; }
      const vals = [a]; for(let i = 2; i <= n; i++) vals.push(vals[i-2] * 2 + 1);
      return { q:`関数 f(n) を、n＝1 のとき ${a}、n＞1 のとき 2×f(n−1)＋1 と定義する。f(${n}) の値を求めよ。`, type:'num', ans:vals[n-1], keys:'num', p:{kind, n, a},
        steps:vals.map((v,i)=>`f(${i+1})＝${i===0 ? a : '2×'+vals[i-1]+'＋1＝'+v}`) }; },
    2(){ const a = R(1, 3), b = R(1, 4), k = R(5, 8), vals = [a, b]; for(let i = 2; i < k; i++) vals.push(vals[i-1] + vals[i-2]);
      return { q:`関数 f(n) を、f(1)＝${a}、f(2)＝${b}、n≧3 のとき f(n)＝f(n−1)＋f(n−2) と定義する。f(${k}) の値を求めよ。`, type:'num', ans:vals[k-1], keys:'num', p:{a, b, k},
        steps:vals.map((v,i)=>`f(${i+1})＝${i<2 ? v : vals[i-1]+'＋'+vals[i-2]+'＝'+v}`) }; },
    3(){ let x, y; do{ x = R(30, 200); y = R(10, 120); }while(x === y);
      let calls = 0, a = x, b = y; const tr = [];
      while(true){ calls++; tr.push(`f(${a}, ${b})`); if(b === 0) break; [a, b] = [b, a % b]; }
      return { q:`関数 f(x, y) を、y＝0 のとき x、それ以外のとき f(y, x mod y) と定義する。f(${x}, ${y}) を計算するとき、最初の呼び出しも含めて f は何回呼び出されるか。`, type:'num', ans:calls, keys:'num', unit:'回', p:{x, y},
        steps:[tr.join(' → '), `呼び出しは ${calls} 回（値は ${a}：最大公約数）`] }; },
    4(){ const base = P([1, 2]), n = R(5, 11), lo = base === 1 ? 0 : 1, c = [];
      for(let i = lo; i <= n; i++) c[i] = i <= base ? 1 : 1 + c[i-1] + c[i-2];
      const cond = base === 1 ? 'n≦1 のとき n' : 'n≦2 のとき 1';
      return { q:`関数 fib(n) を、${cond} を返し、それ以外のとき fib(n−1)＋fib(n−2) を返すと定義する。fib(${n}) を計算するとき、最初の呼び出しも含めて fib は何回呼び出されるか。`, type:'num', ans:c[n], keys:'num', unit:'回', p:{n, base},
        steps:[`回数(n)＝1＋回数(n−1)＋回数(n−2)。終了条件の n（${base === 1 ? '0と1' : '1と2'}）は1回`, c.map((v,i)=>v === undefined ? null : `回数(${i})＝${v}`).filter(Boolean).join('、')] }; },
  } });

/* ══════════ コンピュータシステム ══════════ */
theme({ id:'cpu', field:'コンピュータシステム', name:'CPU性能（クロック・CPI・MIPS）', star:true,
  hint:'1クロックの時間＝1÷クロック周波数（1GHz なら 1ナノ秒）。MIPS＝クロック周波数(MHz)÷CPI。平均CPI＝Σ（命令の割合×その命令のクロック数）。実行時間＝命令数×CPI÷クロック周波数。',
  levels:{
    1(){ const f = P([0.5, 1, 2, 2.5, 4, 5, 0.8, 1.25]);
      return { q:`クロック周波数 ${f}GHz の CPU の、1クロックの時間は何ナノ秒か。`, type:'num', ans:1 / f, dp:2, keys:'num', unit:'ナノ秒', p:{f},
        steps:[`1GHz＝10⁹回/秒 → 1クロック＝1ナノ秒`, `1÷${f}＝${F(1/f,3)} ナノ秒`] }; },
    2(){ let clk, cpi; do{ clk = P([1, 1.2, 1.6, 2, 2.4, 2.5, 3, 3.2, 4]); cpi = P([2, 4, 5, 8]); }while((clk * 1000) % cpi !== 0);
      return { q:`クロック周波数 ${clk}GHz の CPU で、1命令の実行に平均 ${cpi} クロックかかる。この CPU は何 MIPS か。`, type:'num', ans:clk * 1000 / cpi, keys:'num', unit:'MIPS', p:{clk, cpi},
        steps:[`${clk}GHz＝${clk*1000}MHz`, `MIPS＝${clk*1000}÷${cpi}＝${clk*1000/cpi}`] }; },
    3(){ let r, c, clk, cpi; do{ r = P([[50,30,20],[60,30,10],[40,40,20],[70,20,10],[50,40,10]]); c = [R(1,4), R(3,8), R(6,12)]; clk = P([1, 2, 2.4, 3, 4]); cpi = r.reduce((a,x,i)=>a + x/100*c[i], 0); }while(Math.abs(clk*1000/cpi - rnd(clk*1000/cpi, 1)) > 1e-9);
      return { q:`クロック周波数 ${clk}GHz の CPU で、命令の種類・割合・実行クロック数が表のとおりのとき、この CPU の性能は何 MIPS か。`, type:'num', ans:clk * 1000 / cpi, dp:1, keys:'num', unit:'MIPS',
        table:{ head:['命令','割合','クロック数'], rows:[['転送',r[0]+'%',c[0]],['演算',r[1]+'%',c[1]],['分岐',r[2]+'%',c[2]]] }, p:{r, c, clk},
        steps:[`平均CPI＝${r.map((x,i)=>`${x/100}×${c[i]}`).join('＋')}＝${F(cpi)}`, `MIPS＝${clk*1000}MHz÷${F(cpi)}＝${F(clk*1000/cpi,1)}`] }; },
    4(){ let r, c, clk, N, i2, c2, t1, t2; do{ r = P([[50,30,20],[60,30,10],[40,40,20],[40,50,10]]); c = [R(2,4), R(4,8), R(6,12)]; clk = P([1, 2, 4]); N = P([200, 400, 500, 800]); i2 = R(0, 2); c2 = Math.max(1, c[i2] - R(1, 3));
        const cpi = r.reduce((a,x,i)=>a + x/100*c[i], 0), cpi2 = r.reduce((a,x,i)=>a + x/100*(i===i2?c2:c[i]), 0);
        t1 = N * 1e6 * cpi / (clk * 1e9); t2 = N * 1e6 * cpi2 / (clk * 1e9); }while(c2 >= c[i2]);
      const names = ['転送','演算','分岐'], pct = t2 / t1 * 100;
      return { q:`クロック周波数 ${clk}GHz の CPU で、表の命令構成のプログラム（${N}百万命令）を実行する。${names[i2]}命令の実行クロック数を ${c[i2]} から ${c2} に改善すると、実行時間は改善前の何%になるか。小数第1位まで答えよ。`, type:'num', ans:rnd(pct, 1), dp:1, keys:'num', unit:'%',
        table:{ head:['命令','割合','クロック数'], rows:names.map((n,i)=>[n, r[i]+'%', c[i]]) }, p:{r, c, i2, c2},
        steps:[`改善前の平均CPI＝${F(t1*clk*1e9/(N*1e6))}`, `改善後の平均CPI＝${F(t2*clk*1e9/(N*1e6))}`, `命令数とクロックは同じなので、時間の比＝CPIの比＝${F(t2/t1,4)} → ${F(pct,1)}%`, `（改善前 ${F(t1,3)}秒 → 改善後 ${F(t2,3)}秒）`] }; },
  } });

theme({ id:'cache', field:'コンピュータシステム', name:'キャッシュの実効アクセス時間', star:true,
  hint:'実効アクセス時間＝h×キャッシュ＋(1−h)×主記憶（h＝ヒット率）。ヒット率の逆算は h＝(主記憶−目標)÷(主記憶−キャッシュ)。2階層は、1次でミスしたときに2次を見て、2次でもミスしたら主記憶。',
  levels:{
    1(){ const c = P([5, 10, 20]), m = P([50, 60, 80, 100, 120, 200]), h = P([0.8, 0.85, 0.9, 0.95, 0.98]), v = h*c + (1-h)*m;
      return { q:`キャッシュのアクセス時間 ${c}ナノ秒、主記憶のアクセス時間 ${m}ナノ秒、ヒット率 ${h} のとき、実効アクセス時間は何ナノ秒か。`, type:'num', ans:v, dp:2, keys:'num', unit:'ナノ秒', p:{c, m, h},
        steps:[`${h}×${c}＋${F(1-h,2)}×${m}`, `＝${F(h*c,2)}＋${F((1-h)*m,2)}＝${F(v,2)}`] }; },
    2(){ let c, m, h, T; do{ c = P([5, 10, 20]); m = P([60, 80, 100, 110, 120, 200]); h = P([0.75, 0.8, 0.85, 0.9, 0.95]); T = h*c + (1-h)*m; }while(Math.abs(T - rnd(T, 1)) > 1e-9);
      return { q:`キャッシュのアクセス時間 ${c}ナノ秒、主記憶のアクセス時間 ${m}ナノ秒の装置で、実効アクセス時間を ${F(T,1)}ナノ秒にしたい。必要なヒット率はいくつか（小数第2位まで）。`, type:'num', ans:h, dp:2, keys:'num', p:{c, m, T},
        steps:[`h×${c}＋(1−h)×${m}＝${F(T,1)}`, `${m}−${m-c}h＝${F(T,1)} → h＝(${m}−${F(T,1)})÷${m-c}＝${F(h,2)}`] }; },
    3(){ const t1 = P([1, 2, 5]), t2 = P([10, 20]), tm = P([60, 80, 100]), h1 = P([0.8, 0.9, 0.95]), h2 = P([0.5, 0.6, 0.8, 0.9]);
      const v = h1*t1 + (1-h1)*(h2*t2 + (1-h2)*tm);
      return { q:`1次キャッシュ（${t1}ナノ秒、ヒット率 ${h1}）、2次キャッシュ（${t2}ナノ秒）、主記憶（${tm}ナノ秒）の構成で、1次でミスしたアクセスのうち ${F(h2*100)}% が2次キャッシュでヒットする。実効アクセス時間は何ナノ秒か（小数第2位まで）。`,
        type:'num', ans:rnd(v, 2), dp:2, keys:'num', unit:'ナノ秒', p:{t1, t2, tm, h1, h2},
        steps:[`1次ミス後の時間＝${h2}×${t2}＋${F(1-h2,2)}×${tm}＝${F(h2*t2+(1-h2)*tm,3)}`, `全体＝${h1}×${t1}＋${F(1-h1,2)}×${F(h2*t2+(1-h2)*tm,3)}＝${F(v,4)}`] }; },
    4(){ const c = P([5, 10]), m = P([80, 100, 150, 200]), h = P([0.8, 0.85, 0.9]), h2 = P([0.95, 0.98, 0.99].filter(x => x > h));
      const t1 = h*c + (1-h)*m, t2 = h2*c + (1-h2)*m, red = (t1 - t2) / t1 * 100;
      return { q:`キャッシュ ${c}ナノ秒・主記憶 ${m}ナノ秒の装置で、ヒット率を ${h} から ${h2} に高めた。実効アクセス時間は何%短くなるか。小数第1位まで答えよ。`, type:'num', ans:rnd(red, 1), dp:1, keys:'num', unit:'%', p:{c, m, h, h2},
        steps:[`改善前＝${h}×${c}＋${F(1-h,2)}×${m}＝${F(t1,2)}`, `改善後＝${h2}×${c}＋${F(1-h2,2)}×${m}＝${F(t2,2)}`, `短縮率＝(${F(t1,2)}−${F(t2,2)})÷${F(t1,2)}×100＝${F(red,1)}%`] }; },
  } });

theme({ id:'datasize', field:'コンピュータシステム', name:'データ量（画像・音声・動画）', star:false,
  hint:'画像＝横×縦×1画素のビット数÷8（バイト）。音声＝サンプリング周波数×量子化ビット数×チャネル数×秒÷8。動画＝1フレームのデータ量×フレーム数/秒×秒。圧縮率 1/k なら ÷k。kは1,000・Mは10⁶・Gは10⁹とする。',
  levels:{
    1(){ const [w, h] = P([[640,480],[800,600],[1024,768],[1280,720],[1920,1080]]), b = P([8, 16, 24]), kb = w*h*b/8/1000;
      return { q:`${F(w)}×${F(h)}画素、1画素 ${b}ビットの画像のデータ量は何kバイトか（1kバイト＝1,000バイト、小数第1位まで）。`, type:'num', ans:rnd(kb,1), dp:1, keys:'num', unit:'kバイト', p:{w, h, b},
        steps:[`${F(w)}×${F(h)}×${b}÷8＝${F(w*h*b/8)}バイト`, `÷1,000＝${F(kb,1)}kバイト`] }; },
    2(){ const fs = P([8, 11.025, 16, 22.05, 44.1, 48]), bits = P([8, 16]), ch = P([1, 2]), sec = P([10, 15, 20, 30, 60]), mb = fs*1000*bits*ch*sec/8/1e6;
      return { q:`サンプリング周波数 ${fs}kHz、量子化ビット数 ${bits}ビット、${ch===1?'モノラル':'ステレオ（2チャネル）'}で ${sec}秒間録音した。非圧縮のデータ量は何Mバイトか（小数第2位まで）。`, type:'num', ans:rnd(mb,2), dp:2, keys:'num', unit:'Mバイト', p:{fs, bits, ch, sec},
        steps:[`${F(fs*1000)}回/秒×${bits}ビット×${ch}ch×${sec}秒＝${F(fs*1000*bits*ch*sec)}ビット`, `÷8＝${F(fs*1000*bits*ch*sec/8)}バイト＝${F(mb,3)}Mバイト`] }; },
    3(){ const [w, h] = P([[640,480],[1280,720],[1920,1080]]), fps = P([15, 24, 30, 60]), sec = P([10, 30, 60, 120]), k = P([10, 20, 50, 100]);
      const mb = w*h*24/8*fps*sec/k/1e6;
      return { q:`${F(w)}×${F(h)}画素・1画素24ビットのフレームを毎秒 ${fps} フレームで ${sec} 秒間撮影し、データ量を 1/${k} に圧縮した。圧縮後のデータ量は何Mバイトか（小数第1位まで）。`, type:'num', ans:rnd(mb,1), dp:1, keys:'num', unit:'Mバイト', p:{w, h, fps, sec, k},
        steps:[`1フレーム＝${F(w)}×${F(h)}×3バイト＝${F(w*h*3)}バイト`, `×${fps}×${sec}＝${F(w*h*3*fps*sec)}バイト`, `÷${k}＝${F(mb,2)}Mバイト`] }; },
    4(){ const fs = P([44.1, 48]), bits = 16, ch = 2, k = P([4, 8, 10, 11]), cap = P([1, 2, 4, 8]);
      const perMin = fs*1000*bits*ch*60/8/k, minutes = Math.floor(cap*1e9 / perMin);
      return { q:`サンプリング周波数 ${fs}kHz・量子化16ビット・ステレオの音声を 1/${k} に圧縮して、${cap}Gバイトのメモリに記録する。最大何分間記録できるか（1分未満は切り捨て、1G＝10⁹）。`, type:'num', ans:minutes, keys:'num', unit:'分', p:{fs, k, cap},
        steps:[`1秒あたり ${F(fs*1000)}×16×2÷8＝${F(fs*1000*4)}バイト`, `圧縮後 1分あたり ${F(fs*1000*4)}×60÷${k}＝${F(perMin)}バイト`, `${F(cap*1e9)}÷${F(perMin)}＝${F(cap*1e9/perMin,2)} → ${minutes}分`] }; },
  } });

theme({ id:'disk', field:'コンピュータシステム', name:'磁気ディスクのアクセス時間', star:false,
  hint:'平均回転待ち時間＝1回転の時間÷2（1回転＝60÷回転数［秒］）。平均アクセス時間＝平均シーク時間＋平均回転待ち時間＋データ転送時間。転送時間＝データ量÷転送速度、または（データ量÷1トラックの容量）×1回転の時間。',
  levels:{
    1(){ const rpm = P([3000, 4000, 5000, 6000, 7500, 10000, 12000, 15000]), w = 30000 / rpm;
      return { q:`回転数 ${F(rpm)} 回転/分 の磁気ディスクの平均回転待ち時間は何ミリ秒か（小数第2位まで）。`, type:'num', ans:rnd(w,2), dp:2, keys:'num', unit:'ミリ秒', p:{rpm},
        steps:[`1回転＝60÷${F(rpm)}秒＝${F(60000/rpm,3)}ミリ秒`, `平均回転待ち＝半回転＝${F(w,3)}ミリ秒`] }; },
    2(){ const rpm = P([6000, 7500, 10000, 12000, 15000]), seek = P([3, 4, 5, 6, 8, 10]), kb = P([4, 8, 16, 32, 64]), mbs = P([20, 40, 50, 80, 100]);
      const w = 30000/rpm, tr = kb*1000/(mbs*1e6)*1000, tot = seek + w + tr;
      return { q:`平均シーク時間 ${seek}ミリ秒、回転数 ${F(rpm)} 回転/分、データ転送速度 ${mbs}Mバイト/秒 の磁気ディスクで、${kb}kバイトのデータを読み出す平均アクセス時間は何ミリ秒か（小数第2位まで、1k＝1,000、1M＝10⁶）。`, type:'num', ans:rnd(tot,2), dp:2, keys:'num', unit:'ミリ秒', p:{rpm, seek, kb, mbs},
        steps:[`平均回転待ち＝30,000÷${F(rpm)}＝${F(w,3)}ミリ秒`, `転送＝${kb}k÷${mbs}M＝${F(tr,3)}ミリ秒`, `合計＝${seek}＋${F(w,3)}＋${F(tr,3)}＝${F(tot,3)}`] }; },
    3(){ const rpm = P([6000, 7500, 10000, 12000]), seek = P([4, 5, 8]), track = P([25000, 40000, 50000, 100000]), size = track * P([0.2, 0.25, 0.5, 1, 1.5, 2]);
      const rot = 60000/rpm, w = rot/2, tr = size/track*rot, tot = seek + w + tr;
      return { q:`回転数 ${F(rpm)} 回転/分、1トラックの記憶容量 ${F(track)}バイト、平均シーク時間 ${seek}ミリ秒 の磁気ディスクから、${F(size)}バイトのデータを読み出す平均アクセス時間は何ミリ秒か（小数第2位まで。データは連続して記録されているものとする）。`, type:'num', ans:rnd(tot,2), dp:2, keys:'num', unit:'ミリ秒', p:{rpm, seek, track, size},
        steps:[`1回転＝${F(rot,3)}ミリ秒、平均回転待ち＝${F(w,3)}ミリ秒`, `転送＝${F(size)}÷${F(track)}回転＝${F(size/track,3)}回転×${F(rot,3)}＝${F(tr,3)}ミリ秒`, `合計＝${seek}＋${F(w,3)}＋${F(tr,3)}＝${F(tot,3)}`] }; },
    4(){ const rec = P([200, 250, 400, 500]), bf = P([4, 5, 8, 10]), trackB = P([15000, 20000, 25000, 30000]), n = P([10000, 20000, 50000, 100000]), tpc = P([10, 20]);
      const block = rec * bf, bpt = Math.floor(trackB / block), blocks = Math.ceil(n / bf), tracks = Math.ceil(blocks / bpt), cyl = Math.ceil(tracks / tpc);
      return { q:`レコード長 ${rec}バイトのレコード ${F(n)} 件を、${bf}件ずつブロック化して磁気ディスクに格納する。1トラックの容量は ${F(trackB)}バイトで、ブロックはトラックをまたがない。1シリンダは ${tpc} トラックである。必要なシリンダ数はいくつか。`, type:'num', ans:cyl, keys:'num', unit:'シリンダ', p:{rec, bf, trackB, n, tpc},
        steps:[`1ブロック＝${rec}×${bf}＝${F(block)}バイト → 1トラックに ⌊${F(trackB)}÷${F(block)}⌋＝${bpt}ブロック`, `ブロック数＝⌈${F(n)}÷${bf}⌉＝${F(blocks)}`, `トラック数＝⌈${F(blocks)}÷${bpt}⌉＝${F(tracks)}`, `シリンダ数＝⌈${F(tracks)}÷${tpc}⌉＝${F(cyl)}`] }; },
  } });

function pageFaults(refs, frames, algo){
  const mem = []; let faults = 0; const log = [];
  refs.forEach(r => {
    const i = mem.indexOf(r);
    if(i >= 0){ if(algo === 'LRU'){ mem.splice(i, 1); mem.push(r); } log.push(`${r}：ヒット［${mem.join(' ')}］`); return; }
    faults++;
    if(mem.length >= frames){ const out = mem.shift(); mem.push(r); log.push(`${r}：${out} を追い出す［${mem.join(' ')}］`); }
    else { mem.push(r); log.push(`${r}：空きに読込み［${mem.join(' ')}］`); }
  });
  return {faults, log};
}
const refString = n => Array.from({length:n}, () => R(1, 5)).join(' ').split(' ').map(Number).reduce((a, x) => (a.length && a[a.length-1] === x) ? a.concat((x % 5) + 1) : a.concat(x), []);

theme({ id:'paging', field:'コンピュータシステム', name:'ページ置換（FIFO・LRU）', star:false,
  hint:'FIFO は一番先に読み込んだページを、LRU は一番長く参照されていないページを追い出す。ページ枠の中身を1参照ずつ書き出して数える（LRU はヒットしたら「最近使った」側へ並べ直す）。',
  levels:{
    1(){ const refs = refString(8), r = pageFaults(refs, 3, 'FIFO');
      return { q:`ページ枠が3つの主記憶で、ページを ${refs.join(', ')} の順に参照する。置換方式が FIFO のとき、ページフォールトは何回発生するか（最初の読込みも数える。最初はすべて空き）。`, type:'num', ans:r.faults, keys:'num', unit:'回', p:{refs, f:3, algo:'FIFO', init:true}, steps:r.log.concat(`ページフォールト ${r.faults} 回`) }; },
    2(){ const refs = refString(10), r = pageFaults(refs, 3, 'LRU');
      return { q:`ページ枠が3つの主記憶で、ページを ${refs.join(', ')} の順に参照する。置換方式が LRU のとき、ページフォールトは何回発生するか（最初の読込みも数える。最初はすべて空き）。`, type:'num', ans:r.faults, keys:'num', unit:'回', p:{refs, f:3, algo:'LRU', init:true}, steps:r.log.concat(`ページフォールト ${r.faults} 回`) }; },
    3(){ const f = P([3, 4]), algo = P(['FIFO', 'LRU']), refs = refString(12), r = pageFaults(refs, f, algo), rep = r.faults - Math.min(f, new Set(refs).size);
      return { q:`ページ枠が${f}つの主記憶で、ページを ${refs.join(', ')} の順に参照する。置換方式が ${algo} のとき、ページの置換え（追い出し）は何回発生するか。最初はすべて空きで、空き枠への読込みは置換えに数えない。`, type:'num', ans:rep, keys:'num', unit:'回', p:{refs, f, algo, init:false}, steps:r.log.concat(`追い出しが起きた回数 ${rep} 回`) }; },
    4(){ let refs, a, b; do{ refs = refString(14); a = pageFaults(refs, 3, 'FIFO'); b = pageFaults(refs, 3, 'LRU'); }while(a.faults === b.faults);
      return { q:`ページ枠が3つの主記憶で、ページを ${refs.join(', ')} の順に参照する。FIFO と LRU のページフォールト回数の差（大きい方−小さい方）はいくつか（最初の読込みも数える）。`, type:'num', ans:Math.abs(a.faults - b.faults), keys:'num', unit:'回', p:{refs},
        steps:[`FIFO：${a.faults}回`, `LRU：${b.faults}回`, `差＝${Math.abs(a.faults-b.faults)}`, '― FIFO の経過 ―'].concat(a.log, '― LRU の経過 ―', b.log) }; },
  } });

theme({ id:'raid', field:'コンピュータシステム', name:'RAIDの実効容量・稼働率', star:false,
  hint:'RAID0＝全台の合計、RAID1＝半分、RAID5＝(n−1)台分（1台分がパリティ）、RAID6＝(n−2)台分、RAID10＝半分。ホットスペアは容量に入らない。RAID5 は「全台正常」か「1台だけ故障」なら動く → aⁿ＋n×aⁿ⁻¹×(1−a)。',
  levels:{
    1(){ const lv = P([0, 1]), n = lv === 1 ? 2 : R(2, 4), c = P([1, 2, 4, 8]);
      return { q:`容量 ${c}Tバイトのディスク ${n} 台で RAID${lv} を構成した。実効容量は何Tバイトか。`, type:'num', ans:lv === 0 ? n*c : c, keys:'num', unit:'Tバイト', p:{lv, n, c},
        steps:[lv === 0 ? `RAID0（ストライピング）は全台の合計：${n}×${c}` : `RAID1（ミラーリング）は同じ内容を2台に書くので1台分：${c}`] }; },
    2(){ const n = R(3, 8), c = P([1, 2, 4, 8, 12]);
      return { q:`容量 ${c}Tバイトのディスク ${n} 台で RAID5 を構成した。実効容量は何Tバイトか。`, type:'num', ans:(n-1)*c, keys:'num', unit:'Tバイト', p:{lv:5, n, c},
        steps:[`RAID5 は1台分がパリティ：(${n}−1)×${c}＝${(n-1)*c}`] }; },
    3(){ const kind = R(0, 2), c = P([2, 4, 8]);
      if(kind === 0){ const n = R(4, 8); return { q:`容量 ${c}Tバイトのディスク ${n} 台で RAID6 を構成した。実効容量は何Tバイトか。`, type:'num', ans:(n-2)*c, keys:'num', unit:'Tバイト', p:{kind, n, c}, steps:[`RAID6 は2台分がパリティ：(${n}−2)×${c}`] }; }
      if(kind === 1){ const n = P([4, 6, 8]); return { q:`容量 ${c}Tバイトのディスク ${n} 台で RAID10（RAID1＋0）を構成した。実効容量は何Tバイトか。`, type:'num', ans:n/2*c, keys:'num', unit:'Tバイト', p:{kind, n, c}, steps:[`ミラーするので半分：${n}÷2×${c}`] }; }
      const n = R(5, 9); return { q:`容量 ${c}Tバイトのディスク ${n} 台のうち1台をホットスペアにし、残りで RAID5 を構成した。実効容量は何Tバイトか。`, type:'num', ans:(n-2)*c, keys:'num', unit:'Tバイト', p:{kind, n, c}, steps:[`ホットスペアを除いて ${n-1} 台`, `RAID5 なので (${n-1}−1)×${c}＝${(n-2)*c}`] }; },
    4(){ const n = R(3, 5), a = P([0.9, 0.95, 0.98, 0.99]), v = Math.pow(a, n) + n * Math.pow(a, n-1) * (1 - a);
      return { q:`稼働率 ${a} のディスク ${n} 台で RAID5 を構成した。RAID5 はディスクが1台故障しても動作を続けられる。ディスク装置全体の稼働率を小数第4位まで求めよ（第5位を四捨五入）。`, type:'num', ans:rnd(v,4), dp:4, keys:'num', p:{n, a},
        steps:[`全台正常：${a}^${n}＝${F(Math.pow(a,n),6)}`, `どれか1台だけ故障：${n}×${a}^${n-1}×${F(1-a,2)}＝${F(n*Math.pow(a,n-1)*(1-a),6)}`, `合計＝${F(v,6)} → ${F(rnd(v,4),4)}`] }; },
  } });

theme({ id:'availability', field:'コンピュータシステム', name:'稼働率（MTBF・直列・並列）', star:true,
  hint:'稼働率＝MTBF÷(MTBF＋MTTR)。直列＝かけ算（全部動く必要）。並列＝1−(1−a)(1−b)（どれか動けばよい）。3台中2台以上＝a³＋3a²(1−a)。直列システムのMTBFは 1÷(1/MTBF₁＋1/MTBF₂)。',
  levels:{
    1(){ const total = P([100, 200, 250, 400, 500, 1000]), mttr = P([2, 4, 5, 8, 10, 20, 25].filter(x => x <= total*0.2)), mtbf = total - mttr;
      return { q:`MTBF が ${F(mtbf)}時間、MTTR が ${mttr}時間の装置の稼働率は何%か（小数第2位まで）。`, type:'num', ans:rnd(mtbf/total*100,2), dp:2, keys:'num', unit:'%', p:{mtbf, mttr},
        steps:[`${F(mtbf)}÷(${F(mtbf)}＋${mttr})＝${F(mtbf/total,4)}`, `×100＝${F(mtbf/total*100,2)}%`] }; },
    2(){ const A = [0.8, 0.85, 0.9, 0.95, 0.98, 0.99], kind = R(0, 1);
      if(kind === 0){ const n = R(2, 3), as = Array.from({length:n}, () => P(A)), v = as.reduce((x,y)=>x*y, 1);
        return { q:`稼働率が ${as.join('、')} の装置を直列に接続したシステムの稼働率を求めよ（小数第4位まで）。`, type:'num', ans:rnd(v,4), dp:4, keys:'num', p:{kind, as},
          steps:[`直列はかけ算：${as.join('×')}＝${F(v,6)}`] }; }
      const a = P(A), b = P(A), v = 1 - (1-a)*(1-b);
      return { q:`稼働率 ${a} の装置と稼働率 ${b} の装置を並列に接続したシステムの稼働率を求めよ（小数第4位まで）。`, type:'num', ans:rnd(v,4), dp:4, keys:'num', p:{kind, as:[a,b]},
        steps:[`両方止まる確率＝(1−${a})×(1−${b})＝${F((1-a)*(1-b),6)}`, `1−${F((1-a)*(1-b),6)}＝${F(v,6)}`] }; },
    3(){ let a, b, c, v, all; do{ a = P([0.8,0.85,0.9,0.95]); b = P([0.8,0.85,0.9,0.95]); c = P([0.9,0.95,0.98,0.99]); v = (1-(1-a)*(1-b))*c; all = 1-(1-a)*(1-b)*(1-c); }while(rnd(all,4) >= 0.99995);
      return { q:`稼働率 ${a} の装置Aと稼働率 ${b} の装置Bを並列に接続し、その後ろに稼働率 ${c} の装置Cを直列に接続した。システム全体の稼働率を小数第4位まで求めよ。`, type:'num', ans:rnd(v,4), dp:4, keys:'num', p:{a, b, c},
        fig:'avail',
        steps:[`並列部分＝1−(1−${a})(1−${b})＝${F(1-(1-a)*(1-b),6)}`, `×${c}＝${F(v,6)}`] }; },
    4(){ if(Math.random() < 0.5){ const a = P([0.8, 0.9, 0.95]), c = P([0.95, 0.98, 0.99]), two = 3*a*a - 2*a*a*a, v = two * c;
        return { q:`稼働率 ${a} の装置3台のうち2台以上が動いていれば動作する部分に、稼働率 ${c} の装置を直列に接続した。システム全体の稼働率を小数第4位まで求めよ。`, type:'num', ans:rnd(v,4), dp:4, keys:'num', p:{kind:0, a, c},
          steps:[`3台とも動く：${a}³＝${F(a*a*a,6)}`, `ちょうど2台：3×${a}²×${F(1-a,2)}＝${F(3*a*a*(1-a),6)}`, `2台以上＝${F(two,6)}`, `×${c}＝${F(v,6)}`] }; }
      const m1 = P([200, 300, 400, 600]), m2 = P([300, 600, 1200]), m = 1 / (1/m1 + 1/m2);
      return { q:`MTBF が ${m1}時間の装置と ${m2}時間の装置を直列に接続した。どちらかが故障するとシステムが止まる。システム全体の MTBF は何時間か（小数第1位まで）。`, type:'num', ans:rnd(m,1), dp:1, keys:'num', unit:'時間', p:{kind:1, m1, m2},
        steps:[`故障率を足す：1/${m1}＋1/${m2}＝${F(1/m1+1/m2,6)}`, `MTBF＝1÷${F(1/m1+1/m2,6)}＝${F(m,2)}時間`] }; },
  } });

theme({ id:'queue', field:'コンピュータシステム', name:'待ち行列（M/M/1）', star:false,
  hint:'利用率 ρ＝到着率×平均サービス時間。平均待ち時間 Wq＝ρ÷(1−ρ)×平均サービス時間。平均応答時間＝Wq＋平均サービス時間。平均待ち行列長 Lq＝ρ²÷(1−ρ)。ρは1未満でないと行列が無限に伸びる。',
  levels:{
    1(){ const ts = P([2, 3, 4, 5, 6, 10, 12, 20, 30]), rho = P([0.4, 0.5, 0.6, 0.75, 0.8, 0.9]), perH = rho * 3600 / ts;
      if(perH !== Math.round(perH)) return null;
      return { q:`1件の処理に平均 ${ts}秒かかる窓口に、1時間あたり平均 ${F(perH)}件の客が来る。窓口の利用率はいくつか（小数第2位まで）。`, type:'num', ans:rho, dp:2, keys:'num', p:{ts, perH},
        steps:[`到着率＝${F(perH)}÷3,600 件/秒`, `ρ＝${F(perH)}×${ts}÷3,600＝${F(rho,2)}`] }; },
    2(){ const ts = P([2, 4, 5, 6, 10, 12, 20]), rho = P([0.5, 0.6, 0.75, 0.8, 0.9]), wq = rho/(1-rho)*ts;
      return { q:`平均サービス時間 ${ts}秒、利用率 ${rho} の M/M/1 待ち行列で、平均待ち時間は何秒か（小数第1位まで）。`, type:'num', ans:rnd(wq,1), dp:1, keys:'num', unit:'秒', p:{ts, rho},
        steps:[`Wq＝ρ÷(1−ρ)×Ts＝${rho}÷${F(1-rho,2)}×${ts}＝${F(wq,2)}秒`] }; },
    3(){ const kind = R(0, 1), ts = P([2, 4, 5, 10]), rho = P([0.5, 0.6, 0.75, 0.8, 0.9]);
      if(kind === 0){ const w = rho/(1-rho)*ts + ts;
        return { q:`平均サービス時間 ${ts}秒、利用率 ${rho} の M/M/1 待ち行列で、到着してから処理が終わるまでの平均応答時間は何秒か（小数第1位まで）。`, type:'num', ans:rnd(w,1), dp:1, keys:'num', unit:'秒', p:{kind, ts, rho},
          steps:[`待ち時間＝${rho}÷${F(1-rho,2)}×${ts}＝${F(w-ts,2)}`, `応答時間＝待ち＋サービス＝${F(w,2)}秒`] }; }
      const lq = rho*rho/(1-rho);
      return { q:`利用率 ${rho} の M/M/1 待ち行列で、サービスを待っている客の平均人数（平均待ち行列長）は何人か（小数第2位まで）。`, type:'num', ans:rnd(lq,2), dp:2, keys:'num', unit:'人', p:{kind, rho},
        steps:[`Lq＝ρ²÷(1−ρ)＝${F(rho*rho,4)}÷${F(1-rho,2)}＝${F(lq,3)}`] }; },
    4(){ const ts = P([3, 4, 5, 6, 10, 12, 15]), k = P([1, 2, 3, 4]), wq = ts * k;
      const rho = wq / (wq + ts), perH = rho * 3600 / ts;
      if(Math.abs(perH - Math.round(perH)) > 1e-9) return null;
      return { q:`平均サービス時間 ${ts}秒の M/M/1 待ち行列で、平均待ち時間を ${wq}秒以下にしたい。1時間あたりの到着件数は最大何件までにすればよいか。`, type:'num', ans:perH, keys:'num', unit:'件', p:{ts, wq},
        steps:[`ρ÷(1−ρ)×${ts}≦${wq} → ρ÷(1−ρ)≦${k}`, `ρ≦${k}÷(1＋${k})＝${F(rho,4)}`, `到着率≦ρ÷Ts＝${F(rho,4)}÷${ts}件/秒 → ×3,600＝${F(perH)}件/時`] }; },
  } });

/* ══════════ ネットワーク ══════════ */
theme({ id:'pipeline', field:'コンピュータシステム', name:'パイプライン・並列化（アムダール）', star:false,
  hint:'パイプラインの処理時間＝（段数＋命令数−1）×1段の時間。最初の1命令だけ段数分かかり、その後は1段ごとに1命令ずつ終わる。分岐で止まる分は後から足す。並列化の効果（アムダールの法則）＝1÷（並列化できない割合＋並列化できる割合÷台数）。',
  levels:{
    1(){ const k = R(4, 8), n = R(5, 30);
      return { q:`${k}段のパイプラインで、各段の処理に1クロックかかる。命令の流れが乱れないとき、${n}個の命令をすべて実行し終えるまでに何クロックかかるか。`, type:'num', ans:k + n - 1, keys:'num', unit:'クロック', p:{k, n},
        steps:[`最初の命令が終わるまで ${k}クロック`, `残り ${n-1}命令は1クロックに1つずつ`, `${k}＋${n-1}＝${k+n-1}`] }; },
    2(){ const k = R(4, 6), n = P([10, 20, 50, 100]), t = P([2, 2.5, 4, 5]);
      return { q:`1段の処理時間が ${t}ナノ秒の ${k}段パイプラインで、${n}個の命令を実行する。乱れがないとき、全体の処理時間は何ナノ秒か。`, type:'num', ans:rnd((k + n - 1) * t, 1), dp:1, keys:'num', unit:'ns', p:{k, n, t},
        steps:[`クロック数＝${k}＋${n}−1＝${k+n-1}`, `${k+n-1}×${t}＝${F((k+n-1)*t,1)}ns`] }; },
    3(){ const f = P([50, 60, 70, 75, 80, 90, 95]), c = P([2, 4, 8, 16]), sp = 1 / ((100 - f) / 100 + f / 100 / c);
      if(isHalf(sp, 2)) return null;
      return { q:`処理時間の ${f}% は並列化でき、残りは並列化できないプログラムを ${c}個のコアで実行する。1コアの場合に比べて何倍速くなるか（小数第2位まで）。`, type:'num', ans:rnd(sp, 2), dp:2, keys:'num', unit:'倍', p:{f, c},
        steps:[`処理時間の割合＝${(100-f)/100}＋${f/100}÷${c}＝${F((100-f)/100 + f/100/c, 4)}`, `1÷${F((100-f)/100 + f/100/c, 4)}＝${F(sp, 3)}倍`] }; },
    4(){ const k = R(4, 6), n = P([20, 30, 40, 50]), m = R(2, 6), st = R(1, 3);
      return { q:`${k}段のパイプライン（1段1クロック）で ${n}個の命令を実行する。途中で分岐が ${m}回成立し、そのたびにパイプラインが ${st}クロック止まる。全体で何クロックかかるか。`, type:'num', ans:k + n - 1 + m * st, keys:'num', unit:'クロック', p:{k, n, m, st},
        steps:[`乱れがない場合＝${k}＋${n}−1＝${k+n-1}`, `止まる分＝${m}×${st}＝${m*st}`, `合計＝${k+n-1+m*st}`] }; },
  } });

theme({ id:'transfer', field:'ネットワーク', name:'伝送時間', star:true,
  hint:'伝送時間＝データ量（ビット）÷（回線速度×伝送効率）。バイト→ビットは×8。k＝10³、M＝10⁶。逆算するときも同じ式を変形するだけ。',
  levels:{
    1(){ const size = P([10, 20, 25, 50, 100, 125, 200, 250, 500]), sp = P([10, 20, 50, 100, 200, 1000]), t = size*8/sp;
      return { q:`${size}Mバイトのデータを、伝送速度 ${F(sp)}Mビット/秒 の回線で送るのにかかる時間は何秒か（伝送効率は100%、小数第1位まで）。`, type:'num', ans:rnd(t,1), dp:1, keys:'num', unit:'秒', p:{size, sp},
        steps:[`${size}×8＝${size*8}Mビット`, `÷${F(sp)}＝${F(t,2)}秒`] }; },
    2(){ const size = P([24, 30, 45, 60, 75, 90, 120, 150, 240, 300, 600]), sp = P([10, 20, 50, 100]), e = P([50, 60, 75, 80, 90]), t = size*8/(sp*e/100);
      return { q:`${size}Mバイトのファイルを、伝送速度 ${sp}Mビット/秒・伝送効率 ${e}% の回線で送るのにかかる時間は何秒か（小数第1位まで）。`, type:'num', ans:rnd(t,1), dp:1, keys:'num', unit:'秒', p:{size, sp, e},
        steps:[`実効速度＝${sp}×${e/100}＝${F(sp*e/100,2)}Mビット/秒`, `${size}×8＝${size*8}Mビット ÷${F(sp*e/100,2)}＝${F(t,2)}秒`] }; },
    3(){ const sp = P([10, 20, 50, 100]), e = P([50, 60, 75, 80, 90]), t = P([4, 8, 10, 16, 20, 30, 40]), size = sp*e/100*t/8;
      if(Math.abs(size - rnd(size,1)) > 1e-9) return null;
      return { q:`伝送速度 ${sp}Mビット/秒 の回線で ${F(size)}Mバイトのデータを送ったところ ${t}秒かかった。この回線の伝送効率は何%か。`, type:'num', ans:e, keys:'num', unit:'%', p:{sp, size, t},
        steps:[`実際に送れた速さ＝${F(size)}×8÷${t}＝${F(size*8/t,2)}Mビット/秒`, `効率＝${F(size*8/t,2)}÷${sp}×100＝${e}%`] }; },
    4(){ const data = P([200, 400, 600, 800, 1000]), hdr = P([40, 50, 100, 200]), sp = P([64, 128, 256, 512, 1000]), e = P([50, 60, 75, 80]);
      const bitsPer = (data + hdr) * 8, perSec = sp*1000*e/100 / bitsPer, perH = Math.floor(perSec * 3600 + 1e-9);
      return { q:`1件あたり ${data}バイトのデータに ${hdr}バイトの制御情報を付けて送る。伝送速度 ${sp}kビット/秒・伝送効率 ${e}% の回線で、1時間に最大何件送れるか（1件未満は切り捨て）。`, type:'num', ans:perH, keys:'num', unit:'件', p:{data, hdr, sp, e},
        steps:[`1件＝(${data}＋${hdr})×8＝${F(bitsPer)}ビット`, `実効速度＝${F(sp*1000)}×${e/100}＝${F(sp*1000*e/100)}ビット/秒`, `1秒に ${F(perSec,4)}件 ×3,600＝${F(perSec*3600,2)} → ${F(perH)}件`] }; },
  } });

const ipStr = (a, b, c, d) => [a, b, c, d].join('.');
theme({ id:'subnet', field:'ネットワーク', name:'サブネット・IPアドレス', star:true,
  hint:'/n のホスト部は 32−n ビット → 割り当てられるのは 2^(32−n)−2 個（全0と全1を除く）。ネットワークアドレス＝IPとマスクの AND（区切りの先頭）、ブロードキャスト＝区切りの末尾。/26 なら第4オクテットが64ずつ。',
  levels:{
    1(){ const n = R(20, 29), h = 32 - n;
      return { q:`/${n} のネットワークで、ホストに割り当てられるIPアドレスは最大いくつか。`, type:'num', ans:Math.pow(2,h) - 2, keys:'num', unit:'個', p:{n},
        steps:[`ホスト部＝32−${n}＝${h}ビット → ${F(Math.pow(2,h))}通り`, `全0（ネットワーク）と全1（ブロードキャスト）を除いて ${F(Math.pow(2,h)-2)}`] }; },
    2(){ const n = R(25, 29), blk = Math.pow(2, 32-n), x = R(0, 255), y = R(1, 254), net = Math.floor(y/blk)*blk;
      return { q:`IPアドレス 192.168.${x}.${y}/${n} が属するネットワークのネットワークアドレスを答えよ。`, type:'str', ans:ipStr(192,168,x,net), keys:'ip', norm:'exact', p:{x, y, n},
        steps:[`/${n} → 第4オクテットは ${blk} ずつの区切り（マスク 255.255.255.${256-blk}）`, `${y} を含む区切り：${net}〜${net+blk-1}`, `先頭が ネットワークアドレス：192.168.${x}.${net}`] }; },
    3(){ if(Math.random() < 0.5){ const hosts = R(5, 2000); let h = 2; while(Math.pow(2,h) - 2 < hosts) h++;
        return { q:`ホストが ${F(hosts)} 台あるネットワークに割り当てる。全台にアドレスを割り当てられる範囲で、ネットワークを最も小さくするときのプレフィックス長（/n の n）はいくつか。`, type:'num', ans:32 - h, keys:'num', p:{hosts},
          steps:[`2^h−2≧${hosts} となる最小の h：2^${h-1}−2＝${Math.pow(2,h-1)-2} ＜ ${hosts} ≦ 2^${h}−2＝${Math.pow(2,h)-2}`, `n＝32−${h}＝${32-h}`] }; }
      const n = R(25, 29), blk = Math.pow(2, 32-n), x = R(0, 255), y = R(1, 254), net = Math.floor(y/blk)*blk;
      return { q:`IPアドレス 10.${x}.20.${y}/${n} が属するネットワークのブロードキャストアドレスを答えよ。`, type:'str', ans:ipStr(10,x,20,net+blk-1), keys:'ip', norm:'exact', p:{x, y, n, bc:true},
        steps:[`/${n} → 第4オクテットは ${blk} ずつ`, `${y} を含む区切り：${net}〜${net+blk-1}`, `末尾がブロードキャスト：10.${x}.20.${net+blk-1}`] }; },
    4(){ if(Math.random() < 0.5){ const k = R(2, 5), parts = Math.pow(2, k), j = R(2, parts), blk = 256 / parts, x = R(0, 255), start = (j-1)*blk;
        return { q:`192.168.${x}.0/24 を、同じ大きさの ${parts} 個のサブネットに分割した。アドレスの小さい方から ${j} 番目のサブネットのブロードキャストアドレスを答えよ。`, type:'str', ans:ipStr(192,168,x,start+blk-1), keys:'ip', norm:'exact', p:{x, parts, j},
          steps:[`${parts}個に分ける → 1つ ${blk} アドレス（/${24+k}）`, `${j}番目は ${start}〜${start+blk-1}`, `ブロードキャスト：192.168.${x}.${start+blk-1}`] }; }
      const a = R(0, 255), b = R(0, 255), c = R(0, 255);
      let d = R(0, 255); while(d === c) d = R(0, 255);
      const diff = c ^ d; let common = 0; for(let i = 7; i >= 0; i--){ if(diff & (1 << i)) break; common++; }
      return { q:`IPアドレス 172.${a}.${c}.${b} と 172.${a}.${d}.${b} の両方を含むネットワークのうち、最も小さいもののプレフィックス長（/n の n）はいくつか。`, type:'num', ans:16 + common, keys:'num', p:{a, b, c, d},
        steps:[`第1・第2オクテットは同じ（16ビット共通）`, `第3オクテット：${bin(c,8)} と ${bin(d,8)} → 先頭から ${common} ビット一致`, `n＝16＋${common}＝${16+common}`] }; },
  } });

/* ══════════ マネジメント ══════════ */
// 作業網：A〜（先行作業・日数）を作り、最早開始・最遅開始・余裕を求める
function makeNet(n){
  const L = 'ABCDEFGH'.slice(0, n).split(''), acts = [];
  L.forEach((name, i) => {
    let pre = [];
    if(i > 0){ const cands = L.slice(Math.max(0, i - 3), i); pre = shuf(cands.slice()).slice(0, i >= 3 && Math.random() < 0.4 ? 2 : 1).sort(); }
    if(i === 1 && Math.random() < 0.5) pre = [];
    acts.push({name, pre, d:R(1, 9)});
  });
  return acts;
}
function solveNet(acts){
  const es = {}, ef = {};
  acts.forEach(a => { es[a.name] = Math.max(0, ...a.pre.map(p => ef[p])); ef[a.name] = es[a.name] + a.d; });
  const T = Math.max(...acts.map(a => ef[a.name])), lf = {}, ls = {};
  acts.slice().reverse().forEach(a => {
    const succ = acts.filter(b => b.pre.includes(a.name));
    lf[a.name] = succ.length ? Math.min(...succ.map(b => ls[b.name])) : T;
    ls[a.name] = lf[a.name] - a.d;
  });
  const crit = acts.filter(a => ls[a.name] === es[a.name]).map(a => a.name);
  // 最長経路の本数（クリティカルパスが1本か）
  const ways = {}; acts.forEach(a => {
    if(es[a.name] !== ls[a.name]){ ways[a.name] = 0; return; }
    const pc = a.pre.filter(p => ef[p] === es[a.name] && es[p] === ls[p]);
    ways[a.name] = a.pre.length === 0 ? (es[a.name] === 0 ? 1 : 0) : pc.reduce((s, p) => s + ways[p], 0);
  });
  const paths = acts.filter(a => ef[a.name] === T && !acts.some(b => b.pre.includes(a.name))).reduce((s, a) => s + ways[a.name], 0);
  return {T, es, ef, ls, lf, crit, paths};
}
const netTable = acts => ({ head:['作業','先行作業','所要日数'], rows:acts.map(a => [a.name, a.pre.length ? a.pre.join('、') : '—', a.d + '日']) });

theme({ id:'arrow', field:'マネジメント', name:'アローダイアグラム（クリティカルパス）', star:true,
  hint:'最早開始日を前から（先行作業の終了の最大）、最遅開始日を後ろから（後続作業の開始の最小−自分の日数）求める。両者が等しい作業をつないだ経路がクリティカルパスで、その合計日数が全体の所要日数。余裕日数＝最遅開始−最早開始。',
  levels:{
    1(){ const acts = makeNet(4), s = solveNet(acts);
      return { q:`表の作業からなるプロジェクトの、最短の所要日数は何日か。`, table:netTable(acts), type:'num', ans:s.T, keys:'num', unit:'日', p:{acts},
        steps:acts.map(a => `${a.name}：開始 ${s.es[a.name]} 日目 → 終了 ${s.ef[a.name]}`).concat(`最も遅い終了＝${s.T}日`) }; },
    2(){ const acts = makeNet(R(6, 7)), s = solveNet(acts);
      return { q:`表の作業からなるプロジェクトの、最短の所要日数は何日か。`, table:netTable(acts), type:'num', ans:s.T, keys:'num', unit:'日', p:{acts},
        steps:acts.map(a => `${a.name}：最早開始 ${s.es[a.name]}・終了 ${s.ef[a.name]}`).concat(`全体＝${s.T}日`) }; },
    3(){ let acts, s; do{ acts = makeNet(R(6, 7)); s = solveNet(acts); }while(s.paths !== 1);
      return { q:`表の作業からなるプロジェクトのクリティカルパス上の作業を、作業名を順に並べて答えよ（例：ACF）。`, table:netTable(acts), type:'str', ans:s.crit.join(''), keys:'abc', letters:acts.map(a=>a.name).join(''), norm:'expr', p:{acts},
        steps:acts.map(a => `${a.name}：最早 ${s.es[a.name]}／最遅 ${s.ls[a.name]}${s.es[a.name] === s.ls[a.name] ? '（余裕0）' : ''}`).concat(`余裕0の作業：${s.crit.join('→')}（${s.T}日）`) }; },
    4(){ let acts, s, x; do{ acts = makeNet(R(7, 8)); s = solveNet(acts); x = acts.filter(a => s.ls[a.name] - s.es[a.name] >= 2); }while(!x.length);
      if(Math.random() < 0.5){ const t = P(x);
        return { q:`表の作業からなるプロジェクトで、作業 ${t.name} の余裕日数（全体の日数を延ばさずに遅らせられる日数）は何日か。`, table:netTable(acts), type:'num', ans:s.ls[t.name] - s.es[t.name], keys:'num', unit:'日', p:{acts, t:t.name, mode:'float'},
          steps:[`全体＝${s.T}日`, `${t.name}：最早開始 ${s.es[t.name]}・最遅開始 ${s.ls[t.name]}`, `余裕＝${s.ls[t.name]}−${s.es[t.name]}＝${s.ls[t.name]-s.es[t.name]}日`] }; }
      const c = P(acts.filter(a => s.crit.includes(a.name) && a.d >= 3)) || acts.find(a => s.crit.includes(a.name));
      const k = Math.min(c.d - 1, R(2, 4)), acts2 = acts.map(a => a.name === c.name ? Object.assign({}, a, {d:a.d - k}) : a), s2 = solveNet(acts2);
      return { q:`表の作業からなるプロジェクトで、作業 ${c.name} を ${k} 日短縮した。全体の所要日数は何日になるか。`, table:netTable(acts), type:'num', ans:s2.T, keys:'num', unit:'日', p:{acts, t:c.name, k, mode:'crash'},
        steps:[`短縮前：${s.T}日（クリティカルパス ${s.crit.join('→')}）`, `${c.name} を ${c.d}→${c.d-k}日にして計算し直す`, `短縮後：${s2.T}日（別の経路が新たにクリティカルになることがある）`] }; },
  } });

theme({ id:'evm', field:'マネジメント', name:'EVM（出来高管理）', star:false,
  hint:'PV＝計画した出来高、EV＝実際の出来高、AC＝実際にかかったコスト。SV＝EV−PV（マイナスなら遅れ）、CV＝EV−AC（マイナスならコスト超過）。SPI＝EV÷PV、CPI＝EV÷AC。完成時総コスト見積 EAC＝BAC÷CPI。',
  levels:{
    1(){ const pv = R(20, 80) * 10, ev = pv + R(-15, 10) * 10, ac = ev + R(-10, 15) * 10, which = P(['SV', 'CV']);
      return { q:`現時点で PV＝${pv}万円、EV＝${ev}万円、AC＝${ac}万円 である。${which === 'SV' ? 'スケジュール差異 SV' : 'コスト差異 CV'} は何万円か。`, type:'num', ans:which === 'SV' ? ev - pv : ev - ac, keys:'num', unit:'万円', p:{pv, ev, ac, which},
        steps:[which === 'SV' ? `SV＝EV−PV＝${ev}−${pv}＝${ev-pv}` : `CV＝EV−AC＝${ev}−${ac}＝${ev-ac}`] }; },
    2(){ const pv = R(20, 80) * 10, ev = pv + R(-15, 10) * 10, ac = ev + R(-10, 15) * 10, which = P(['SPI', 'CPI']);
      return { q:`現時点で PV＝${pv}万円、EV＝${ev}万円、AC＝${ac}万円 である。${which} はいくつか（小数第2位まで）。`, type:'num', ans:rnd(which === 'SPI' ? ev/pv : ev/ac, 2), dp:2, keys:'num', p:{pv, ev, ac, which},
        steps:[which === 'SPI' ? `SPI＝EV÷PV＝${ev}÷${pv}＝${F(ev/pv,3)}` : `CPI＝EV÷AC＝${ev}÷${ac}＝${F(ev/ac,3)}`] }; },
    3(){ const bac = P([500, 800, 1000, 1200, 2000]), ev = R(20, 60) * 10, ac = ev + R(-5, 20) * 10, eac = bac / (ev / ac);
      return { q:`総予算 BAC＝${F(bac)}万円のプロジェクトで、現時点の EV＝${ev}万円、AC＝${ac}万円 である。今のコスト効率が最後まで続くとき、完成時総コスト見積り EAC は何万円か（小数第1位まで）。`, type:'num', ans:rnd(eac,1), dp:1, keys:'num', unit:'万円', p:{bac, ev, ac},
        steps:[`CPI＝${ev}÷${ac}＝${F(ev/ac,4)}`, `EAC＝BAC÷CPI＝${F(bac)}÷${F(ev/ac,4)}＝${F(eac,2)}`] }; },
    4(){ if(Math.random() < 0.5){ const bac = P([600, 800, 1000, 1500]), ev = R(20, 50) * 10, ac = ev + R(1, 15) * 10, eac = bac*ac/ev, vac = bac - eac;
        if(isHalf(vac, 1)) return null;
        return { q:`BAC＝${F(bac)}万円、EV＝${ev}万円、AC＝${ac}万円 のプロジェクトで、今のコスト効率が最後まで続く場合の完成時差異 VAC（BAC−EAC）は何万円か（小数第1位まで）。`, type:'num', ans:rnd(vac,1), dp:1, keys:'num', unit:'万円', p:{kind:0, bac, ev, ac},
          steps:[`CPI＝${ev}÷${ac}`, `EAC＝${F(bac)}×${ac}÷${ev}＝${F(eac,2)}`, `VAC＝${F(bac)}−${F(eac,2)}＝${F(vac,2)}（マイナス＝予算超過見込み）`] }; }
      const months = P([6, 8, 10, 12]), pv = R(20, 50) * 10, spi = P([0.8, 0.75, 0.9, 0.6]), ev = pv * spi, fin = months / spi;
      return { q:`計画期間 ${months}か月のプロジェクトで、現時点の PV＝${pv}万円、EV＝${F(ev)}万円 である。今の進み具合が最後まで続くとき、完了までに全体で何か月かかる見込みか（小数第1位まで）。`, type:'num', ans:rnd(fin,1), dp:1, keys:'num', unit:'か月', p:{kind:1, months, pv, ev},
        steps:[`SPI＝${F(ev)}÷${pv}＝${spi}`, `見込み期間＝${months}÷${spi}＝${F(fin,2)}か月`] }; },
  } });

theme({ id:'effort', field:'マネジメント', name:'工数・人月', star:false,
  hint:'工数（人月）＝人数×月数。期間＝工数÷人数。規模÷生産性＝工数。途中で人を増やしたら「残りの工数÷（新しい1か月あたりの処理量）」。工程ごとに人数が違うときは工程ごとに期間を出して足す。',
  levels:{
    1(){ const n = R(2, 8), m = R(2, 12), w = n * m, n2 = P([2, 3, 4, 5, 6, 8, 10, 12].filter(x => x !== n));
      return { q:`${n}人で ${m}か月かかる作業を ${n2}人で行うと何か月かかるか（生産性は同じ、小数第1位まで）。`, type:'num', ans:rnd(w/n2,1), dp:1, keys:'num', unit:'か月', p:{n, m, n2},
        steps:[`工数＝${n}×${m}＝${w}人月`, `${w}÷${n2}＝${F(w/n2,2)}か月`] }; },
    2(){ const ks = P([20, 30, 40, 50, 60, 80, 100]), pr = P([1, 2, 2.5, 4, 5]), ppl = P([2, 3, 4, 5]), w = ks / pr;
      return { q:`開発規模 ${ks}kステップのプログラムを、1人月あたり ${pr}kステップの生産性で ${ppl}人で開発する。期間は何か月か（小数第1位まで）。`, type:'num', ans:rnd(w/ppl,1), dp:1, keys:'num', unit:'か月', p:{ks, pr, ppl},
        steps:[`工数＝${ks}÷${pr}＝${F(w,2)}人月`, `÷${ppl}人＝${F(w/ppl,2)}か月`] }; },
    3(){ const W = P([24, 30, 36, 40, 48, 60]), a = R(2, 4), m = R(1, 3), b = R(1, 3), r = P([0.5, 0.6, 0.8]), done = a * m;
      if(done >= W) return null;
      const rest = (W - done) / (a + b * r);
      return { q:`工数 ${W}人月の作業を ${a}人で始め、${m}か月後に、既存要員の ${r*100}% の生産性の要員を ${b}人追加した。追加後、残りの作業は何か月で終わるか（小数第1位まで）。`, type:'num', ans:rnd(rest,1), dp:1, keys:'num', unit:'か月', p:{W, a, m, b, r},
        steps:[`最初の ${m}か月で ${a}×${m}＝${done}人月`, `残り ${W-done}人月`, `追加後の1か月の処理量＝${a}＋${b}×${r}＝${F(a+b*r,2)}人月`, `${W-done}÷${F(a+b*r,2)}＝${F(rest,2)}か月`] }; },
    4(){ const W = P([60, 80, 100, 120]), pc = P([[20,50,30],[30,40,30],[25,45,30],[20,40,40]]), ppl = [R(2,5), R(4,10), R(3,6)];
      const ms = pc.map((p,i) => W * p/100 / ppl[i]), tot = ms.reduce((a,b)=>a+b,0);
      return { q:`総工数 ${W}人月の開発を、設計・製造・テストの順に行う。工数の配分と各工程の要員数が表のとおりのとき、全体の期間は何か月か（工程は重ならない、小数第1位まで）。`, type:'num', ans:rnd(tot,1), dp:1, keys:'num', unit:'か月',
        table:{ head:['工程','工数の割合','要員数'], rows:['設計','製造','テスト'].map((n,i)=>[n, pc[i]+'%', ppl[i]+'人']) }, p:{W, pc, ppl},
        steps:['設計','製造','テスト'].map((n,i)=>`${n}：${W}×${pc[i]/100}÷${ppl[i]}＝${F(ms[i],3)}か月`).concat(`合計＝${F(tot,3)}か月`) }; },
  } });

const FP_W = [['外部入力', 4], ['外部出力', 5], ['外部照会', 4], ['内部論理ファイル', 10], ['外部インタフェースファイル', 7]];
theme({ id:'fp', field:'マネジメント', name:'ファンクションポイント', star:false,
  hint:'未調整FP＝Σ（機能の個数×重み）。調整後FP＝未調整FP×(0.65＋0.01×総影響度)。工数＝FP×（1FPあたりの工数）。',
  levels:{
    1(){ const i = R(0, 4), j = (i + R(1, 4)) % 5, a = R(2, 12), b = R(2, 12);
      return { q:`${FP_W[i][0]}（重み ${FP_W[i][1]}）が ${a}個、${FP_W[j][0]}（重み ${FP_W[j][1]}）が ${b}個のシステムの、未調整ファンクションポイントはいくつか。`, type:'num', ans:a*FP_W[i][1] + b*FP_W[j][1], keys:'num', p:{i, j, a, b},
        steps:[`${a}×${FP_W[i][1]}＋${b}×${FP_W[j][1]}＝${a*FP_W[i][1]+b*FP_W[j][1]}`] }; },
    2(){ const cnt = FP_W.map(() => R(1, 15)), u = cnt.reduce((s,c,i)=>s + c*FP_W[i][1], 0);
      return { q:`表のファンクション数と重みのシステムの、未調整ファンクションポイントはいくつか。`, type:'num', ans:u, keys:'num',
        table:{ head:['ファンクション','個数','重み'], rows:FP_W.map((w,i)=>[w[0], cnt[i], w[1]]) }, p:{cnt},
        steps:[cnt.map((c,i)=>`${c}×${FP_W[i][1]}`).join('＋') + `＝${u}`] }; },
    3(){ const u = R(10, 60) * 5, tdi = R(10, 45), fp = u * (0.65 + 0.01 * tdi);
      return { q:`未調整ファンクションポイントが ${u}、システム特性の総影響度が ${tdi} のとき、調整後のファンクションポイントはいくつか（調整係数＝0.65＋0.01×総影響度、小数第1位まで）。`, type:'num', ans:rnd(fp,1), dp:1, keys:'num', p:{u, tdi},
        steps:[`調整係数＝0.65＋0.01×${tdi}＝${F(0.65+0.01*tdi,2)}`, `${u}×${F(0.65+0.01*tdi,2)}＝${F(fp,2)}`] }; },
    4(){ const cnt = FP_W.map(() => R(1, 10)), u = cnt.reduce((s,c,i)=>s + c*FP_W[i][1], 0), tdi = R(15, 40), hpf = P([4, 5, 6, 8, 10]), ppl = P([2, 3, 4, 5]);
      const fp = u * (0.65 + 0.01*tdi), pm = fp * hpf / 160, months = pm / ppl;
      return { q:`表のファンクション数・重みで、総影響度 ${tdi} のシステムを開発する。1FPあたり ${hpf}人時、1人月＝160人時、要員 ${ppl}人のとき、開発期間は何か月か（小数第1位まで）。`, type:'num', ans:rnd(months,1), dp:1, keys:'num', unit:'か月',
        table:{ head:['ファンクション','個数','重み'], rows:FP_W.map((w,i)=>[w[0], cnt[i], w[1]]) }, p:{cnt, tdi, hpf, ppl},
        steps:[`未調整FP＝${u}`, `調整後FP＝${u}×${F(0.65+0.01*tdi,2)}＝${F(fp,2)}`, `工数＝${F(fp,2)}×${hpf}÷160＝${F(pm,3)}人月`, `÷${ppl}人＝${F(months,3)}か月`] }; },
  } });

theme({ id:'estimate', field:'マネジメント', name:'三点見積り・コミュニケーション経路', star:false,
  hint:'三点見積り（PERT）＝（楽観値＋4×最可能値＋悲観値）÷6。単純平均（÷3）ではない。コミュニケーション経路の数＝n(n−1)÷2。増えた本数は前後の差。',
  levels:{
    1(){ const n = R(4, 15);
      return { q:`メンバーが ${n}人のプロジェクトで、2人の組ごとに1本のコミュニケーション経路があると考える。経路は何本か。`, type:'num', ans:n * (n - 1) / 2, keys:'num', unit:'本', p:{kind:0, n},
        steps:[`${n}×${n-1}÷2＝${n*(n-1)/2}`] }; },
    2(){ const o = R(2, 6), m = o + R(1, 5), pe = m + R(3, 12), e = (o + 4 * m + pe) / 6;
      if(isHalf(e, 1)) return null;
      return { q:`ある作業の楽観値が ${o}日、最可能値が ${m}日、悲観値が ${pe}日である。三点見積り（PERT）で求めた所要日数は何日か（小数第1位まで）。`, type:'num', ans:rnd(e, 1), dp:1, keys:'num', unit:'日', p:{o, m, pe},
        steps:[`(${o}＋4×${m}＋${pe})÷6`, `＝${o + 4*m + pe}÷6＝${F(e, 3)}`] }; },
    3(){ const a = R(3, 8), b = a + R(2, 7), f = x => x * (x - 1) / 2;
      return { q:`プロジェクトのメンバーが ${a}人から ${b}人に増えた。コミュニケーション経路は何本増えるか。`, type:'num', ans:f(b) - f(a), keys:'num', unit:'本', p:{kind:1, a, b},
        steps:[`${b}人：${b}×${b-1}÷2＝${f(b)}`, `${a}人：${a}×${a-1}÷2＝${f(a)}`, `差＝${f(b) - f(a)}`] }; },
    4(){ const ts = [0, 1, 2].map(() => { const o = R(2, 5), m = o + R(1, 4), pe = m + R(2, 10); return [o, m, pe]; });
      const e = ts.reduce((s, t) => s + (t[0] + 4 * t[1] + t[2]) / 6, 0);
      if(isHalf(e, 1)) return null;
      return { q:`表の3つの作業を A→B→C の順に続けて行う。各作業を三点見積り（PERT）で見積もると、全体の所要日数は何日か（小数第1位まで）。`, type:'num', ans:rnd(e, 1), dp:1, keys:'num', unit:'日',
        table:{ head:['作業','楽観値','最可能値','悲観値'], rows:ts.map((t, i) => ['ABC'[i], t[0] + '日', t[1] + '日', t[2] + '日']) }, p:{ts},
        steps:ts.map((t, i) => `${'ABC'[i]}：(${t[0]}＋4×${t[1]}＋${t[2]})÷6＝${F((t[0] + 4*t[1] + t[2]) / 6, 3)}`).concat(`合計＝${F(e, 3)}日`) }; },
  } });

theme({ id:'sla', field:'マネジメント', name:'SLA（許容停止時間・稼働率）', star:false,
  hint:'許容停止時間＝サービス時間の合計×（1−稼働率）。30日は 43,200分。稼働率＝（サービス時間−停止時間）÷サービス時間。直列につながるシステムの稼働率は積。',
  levels:{
    1(){ const a = P([99, 99.5, 99.8, 99.9, 99.95]), days = P([28, 30, 31]), d = days * 24 * 60 * (100 - a) / 100;
      if(isHalf(d, 1)) return null;
      return { q:`24時間運用で稼働率 ${a}% を約束したサービスがある。${days}日間の月に許される停止時間は最大で何分か（小数第1位まで）。`, type:'num', ans:rnd(d, 1), dp:1, keys:'num', unit:'分', p:{a, days},
        steps:[`${days}×24×60＝${F(days*1440)}分`, `${F(days*1440)}×${F((100-a)/100, 4)}＝${F(d, 2)}分`] }; },
    2(){ const d = R(5, 400), a = (43200 - d) / 43200 * 100;
      if(isHalf(a, 2)) return null;
      return { q:`30日間（24時間運用）で、サービスが合計 ${d}分停止した。この月の稼働率は何%か（小数第2位まで）。`, type:'num', ans:rnd(a, 2), dp:2, keys:'num', unit:'%', p:{d},
        steps:[`30日＝43,200分`, `(43,200−${d})÷43,200＝${F(a / 100, 5)}`, `＝${F(a, 3)}%`] }; },
    3(){ const h = P([8, 10, 12]), days = P([20, 22]), a = P([99, 99.5, 99.8]), d = h * 60 * days * (100 - a) / 100;
      return { q:`平日の ${h}時間だけ提供するサービスで、1か月の提供日数は ${days}日である。稼働率 ${a}% を約束するとき、1か月の許容停止時間は何分か（小数第1位まで）。`, type:'num', ans:rnd(d, 1), dp:1, keys:'num', unit:'分', p:{h, days, a},
        steps:[`サービス時間＝${h}×60×${days}＝${h*60*days}分`, `${h*60*days}×${F((100-a)/100, 3)}＝${F(d, 2)}分`] }; },
    4(){ const a1 = P([99.9, 99.8, 99.5]), a2 = P([99.9, 99.95, 99.5]), tot = a1 / 100 * a2 / 100, d = 43200 * (1 - tot);
      if(isHalf(d, 1)) return null;
      return { q:`稼働率 ${a1}% のWebサーバと ${a2}% のDBサーバが直列につながり、両方が動いているときだけサービスを提供できる。30日間で見込まれる停止時間は何分か（小数第1位まで）。`, type:'num', ans:rnd(d, 1), dp:1, keys:'num', unit:'分', p:{a1, a2},
        steps:[`全体の稼働率＝${a1/100}×${a2/100}＝${F(tot, 6)}`, `43,200×(1−${F(tot, 6)})＝${F(d, 2)}分`] }; },
  } });

/* ══════════ ストラテジ ══════════ */
theme({ id:'breakeven', field:'ストラテジ', name:'損益分岐点', star:true,
  hint:'変動費率＝変動費÷売上高。損益分岐点売上高＝固定費÷(1−変動費率)。目標利益を出す売上高＝(固定費＋目標利益)÷(1−変動費率)。数量で考えるなら 固定費÷(単価−1個あたり変動費)。',
  levels:{
    1(){ const v = P([0.4, 0.5, 0.6, 0.75, 0.8]), be = P([400, 500, 600, 800, 1000, 1200]), f = be * (1 - v);
      return { q:`固定費 ${F(f)}万円、変動費率 ${v} の企業の損益分岐点売上高は何万円か。`, type:'num', ans:be, keys:'num', unit:'万円', p:{f, v},
        steps:[`${F(f)}÷(1−${v})＝${F(f)}÷${F(1-v,2)}＝${be}`] }; },
    2(){ const v = P([0.4, 0.5, 0.6, 0.75, 0.8]), be = P([400, 500, 600, 800, 1000]), s = be + P([200, 400, 500, 1000]), f = be*(1-v), V = s*v;
      if(V !== Math.round(V) || f !== Math.round(f)) return null;
      return { q:`売上高 ${F(s)}万円、変動費 ${F(V)}万円、固定費 ${F(f)}万円の企業の損益分岐点売上高は何万円か。`, type:'num', ans:be, keys:'num', unit:'万円', p:{s, V, f},
        steps:[`変動費率＝${F(V)}÷${F(s)}＝${v}`, `${F(f)}÷${F(1-v,2)}＝${be}`] }; },
    3(){ const v = P([0.4, 0.5, 0.6, 0.75, 0.8]), f = P([100, 120, 150, 200, 300]), pr = P([50, 60, 100, 150, 200]), s = (f + pr) / (1 - v);
      if(Math.abs(s - rnd(s,1)) > 1e-9) return null;
      return { q:`固定費 ${f}万円、変動費率 ${v} の企業が、${pr}万円の利益を出すために必要な売上高は何万円か。`, type:'num', ans:s, dp:1, keys:'num', unit:'万円', p:{f, v, pr},
        steps:[`(${f}＋${pr})÷(1−${v})＝${f+pr}÷${F(1-v,2)}＝${F(s,1)}`] }; },
    4(){ if(Math.random() < 0.5){ const p = P([500, 800, 1000, 1200, 1500, 2000]), c = p * P([0.4, 0.5, 0.6, 0.75]), q0 = P([1000, 2000, 2500, 4000, 5000]), f = (p - c) * q0, up = P([50, 100, 200]);
        const q1 = f / (p + up - c);
        return { q:`販売単価 ${F(p)}円、1個あたりの変動費 ${F(c)}円、固定費 ${F(f)}円 の製品がある。単価を ${up}円値上げしたとき、損益分岐点の販売数量は何個になるか（1個未満は切り上げ）。`, type:'num', ans:Math.ceil(q1 - 1e-9), keys:'num', unit:'個', p:{kind:0, p, c, f, up},
          steps:[`値上げ後の1個あたり利益（限界利益）＝${F(p+up)}−${F(c)}＝${F(p+up-c)}円`, `${F(f)}÷${F(p+up-c)}＝${F(q1,3)} → ${F(Math.ceil(q1-1e-9))}個`, `（値上げ前は ${F(q0)}個）`] }; }
      const v = P([0.5, 0.6, 0.75]), f = P([200, 300, 400, 600]), be = f/(1-v), s = be * P([1.25, 1.5, 2, 2.5]), mos = (s - be) / s * 100;
      return { q:`売上高 ${F(s)}万円、固定費 ${f}万円、変動費率 ${v} の企業の安全余裕率（(売上高−損益分岐点売上高)÷売上高）は何%か（小数第1位まで）。`, type:'num', ans:rnd(mos,1), dp:1, keys:'num', unit:'%', p:{kind:1, s, f, v},
        steps:[`損益分岐点＝${f}÷${F(1-v,2)}＝${F(be)}`, `(${F(s)}−${F(be)})÷${F(s)}×100＝${F(mos,2)}%`] }; },
  } });

theme({ id:'finance', field:'ストラテジ', name:'財務指標・減価償却', star:false,
  hint:'営業利益率＝営業利益÷売上高。ROI＝利益÷投資額。定額法の償却額＝(取得価額−残存価額)÷耐用年数。定率法は「期首の帳簿価額×償却率」を毎年くり返す。正味現在価値＝Σ（各年の収入×現価係数）−投資額。',
  levels:{
    1(){ const s = P([500, 800, 1000, 1200, 2000, 5000]), r = P([2, 4, 5, 6, 8, 10, 12, 15, 20]), op = s * r / 100;
      return { q:`売上高 ${F(s)}万円、営業利益 ${F(op)}万円 の企業の売上高営業利益率は何%か。`, type:'num', ans:r, dp:1, keys:'num', unit:'%', p:{s, op},
        steps:[`${F(op)}÷${F(s)}×100＝${r}%`] }; },
    2(){ if(Math.random() < 0.5){ const inv = P([200, 400, 500, 800, 1000]), r = P([5, 8, 10, 12.5, 15, 20, 25]), prof = inv * r / 100;
        return { q:`${F(inv)}万円を投資して、${F(prof)}万円の利益が出た。ROI（投資利益率）は何%か。`, type:'num', ans:r, dp:1, keys:'num', unit:'%', p:{kind:0, inv, prof},
          steps:[`${F(prof)}÷${F(inv)}×100＝${r}%`] }; }
      const cost = P([100, 200, 300, 500, 600]), res = P([0, 10, 20, 50].filter(x => x < cost)), y = P([4, 5, 8, 10]);
      return { q:`取得価額 ${cost}万円、残存価額 ${res}万円、耐用年数 ${y}年 の設備を定額法で償却する。毎年の減価償却費は何万円か（小数第1位まで）。`, type:'num', ans:rnd((cost-res)/y,1), dp:1, keys:'num', unit:'万円', p:{kind:1, cost, res, y},
        steps:[`(${cost}−${res})÷${y}＝${F((cost-res)/y,2)}`] }; },
    3(){ const cost = P([100, 200, 400, 500, 1000]), r = P([0.2, 0.25, 0.4, 0.5]), n = R(2, 4);
      let bv = cost; const lines = []; for(let i = 1; i < n; i++){ const dep = bv * r; lines.push(`${i}年目：${F(bv,2)}×${r}＝${F(dep,2)} → 残り ${F(bv-dep,2)}`); bv -= dep; }
      const ans = bv * r;
      return { q:`取得価額 ${cost}万円の設備を、償却率 ${r} の定率法で償却する。${n}年目の減価償却費は何万円か（小数第1位まで）。`, type:'num', ans:rnd(ans,1), dp:1, keys:'num', unit:'万円', p:{cost, r, n},
        steps:lines.concat(`${n}年目：${F(bv,2)}×${r}＝${F(ans,2)}`) }; },
    4(){ const I = P([300, 500, 800, 1000]), cf = [R(10, 40)*10, R(10, 40)*10, R(10, 40)*10], k = P([[0.95, 0.91, 0.86],[0.93, 0.87, 0.82],[0.91, 0.83, 0.75]]);
      const pv = cf.reduce((s,c,i)=>s + c*k[i], 0), npv = pv - I;
      if(isHalf(npv, 1)) return null;
      return { q:`${I}万円を投資すると、1〜3年目に表の収入が見込める。表の現価係数を使って求めた正味現在価値（NPV）は何万円か（小数第1位まで。マイナスもあり得る）。`, type:'num', ans:rnd(npv,1), dp:1, keys:'num', unit:'万円',
        table:{ head:['年','収入','現価係数'], rows:[1,2,3].map(i=>[i+'年目', cf[i-1]+'万円', k[i-1]]) }, p:{I, cf, k},
        steps:[`現在価値の合計＝${cf.map((c,i)=>`${c}×${k[i]}`).join('＋')}＝${F(pv,2)}`, `NPV＝${F(pv,2)}−${I}＝${F(npv,2)}`] }; },
  } });

theme({ id:'inventory', field:'ストラテジ', name:'在庫評価・発注量', star:false,
  hint:'発注点＝1日の使用量×調達期間＋安全在庫。先入先出法は古いものから払い出したとみなす。移動平均法は仕入れのたびに平均単価を出し直す。経済的発注量（EOQ）＝√(2×年間需要量×1回の発注費用÷1個の年間保管費用)。',
  levels:{
    1(){ const d = R(5, 50), L = R(2, 10), ss = R(0, 10) * 10;
      return { q:`1日の平均使用量が ${d}個、発注から納品までの調達期間が ${L}日、安全在庫が ${ss}個の部品の発注点は何個か。`, type:'num', ans:d*L + ss, keys:'num', unit:'個', p:{d, L, ss},
        steps:[`${d}×${L}＋${ss}＝${d*L+ss}`] }; },
    2(){ const q1 = R(5, 20)*10, p1 = R(10, 30)*10, q2 = R(5, 20)*10, p2 = p1 + R(1, 5)*10, out = R(5, Math.floor((q1+q2)/10) - 1)*10;
      if(out >= q1 + q2) return null;
      const rem = q1 + q2 - out, fromLot1 = Math.max(0, q1 - out), fromLot2 = rem - fromLot1, val = fromLot1*p1 + fromLot2*p2;
      return { q:`期首在庫はなく、単価 ${p1}円で ${q1}個、次に単価 ${p2}円で ${q2}個を仕入れた後、${out}個を払い出した。先入先出法による期末在庫の評価額は何円か。`, type:'num', ans:val, keys:'num', unit:'円', p:{q1, p1, q2, p2, out},
        steps:[`古い方（${p1}円）から払い出す`, `残り ${rem}個のうち ${p1}円が ${fromLot1}個、${p2}円が ${fromLot2}個`, `${fromLot1}×${p1}＋${fromLot2}×${p2}＝${F(val)}`] }; },
    3(){ const q0 = R(5, 15)*10, p0 = R(10, 20)*10, q1 = R(5, 15)*10, p1 = R(10, 30)*10, o1 = R(1, Math.floor((q0+q1)/10) - 1)*10, q2 = R(5, 15)*10, p2 = R(10, 30)*10;
      const avg1 = (q0*p0 + q1*p1) / (q0+q1), left = q0 + q1 - o1, avg2 = (left*avg1 + q2*p2) / (left+q2), val = (left + q2) * avg2;
      return { q:`期首在庫 ${q0}個（単価 ${p0}円）に、単価 ${p1}円で ${q1}個を仕入れ、${o1}個を払い出し、さらに単価 ${p2}円で ${q2}個を仕入れた。移動平均法による期末在庫の評価額は何円か（小数第1位まで）。`, type:'num', ans:rnd(val,1), dp:1, keys:'num', unit:'円', p:{q0, p0, q1, p1, o1, q2, p2},
        steps:[`1回目の平均単価＝(${q0}×${p0}＋${q1}×${p1})÷${q0+q1}＝${F(avg1,3)}`, `払出し後 ${left}個`, `2回目の平均単価＝(${left}×${F(avg1,3)}＋${q2}×${p2})÷${left+q2}＝${F(avg2,3)}`, `期末＝${left+q2}×${F(avg2,3)}＝${F(val,2)}`] }; },
    4(){ let D, S, H, q; do{ q = R(2, 30) * 10; H = P([10, 20, 25, 40, 50, 100]); S = P([500, 1000, 2000, 2500, 5000]); D = q*q*H/(2*S); }while(D !== Math.round(D) || D < 500 || D > 50000);
      return { q:`年間需要量 ${F(D)}個、1回の発注費用 ${F(S)}円、1個あたりの年間保管費用 ${H}円 のとき、経済的発注量は何個か。`, type:'num', ans:q, keys:'num', unit:'個', p:{D, S, H},
        steps:[`√(2×${F(D)}×${F(S)}÷${H})＝√${F(2*D*S/H)}＝${q}`] }; },
  } });

theme({ id:'decision', field:'ストラテジ', name:'期待値・意思決定・ゲーム理論', star:false,
  hint:'期待値＝Σ（利益×確率）。マクシミン＝各案の最悪を比べて最大のもの（慎重）。マクシマックス＝各案の最良を比べて最大（楽観）。ミニマックスリグレット＝各状況で「最良との差（後悔）」を出し、各案の最大後悔が最小のもの。',
  levels:{
    1(){ const pr = P([[50,50],[60,40],[70,30],[30,70],[40,60],[20,80]]), g = [R(-5, 20)*10, R(-5, 20)*10], ev = g.reduce((s,x,i)=>s + x*pr[i]/100, 0);
      return { q:`ある投資は、確率 ${pr[0]}% で ${g[0]}万円、確率 ${pr[1]}% で ${g[1]}万円 の利益になる。利益の期待値は何万円か。`, type:'num', ans:ev, dp:1, keys:'num', unit:'万円', p:{pr, g},
        steps:[`${g[0]}×${pr[0]/100}＋${g[1]}×${pr[1]/100}＝${F(ev)}`] }; },
    2(){ const pr = P([[20,50,30],[30,40,30],[25,50,25],[40,40,20],[10,60,30]]), g = ['A','B','C'].map(() => [R(-5, 30)*10, R(-5, 30)*10, R(-5, 30)*10]);
      const evs = g.map(r => r.reduce((s,x,i)=>s + x*pr[i]/100, 0)), best = Math.max(...evs);
      if(evs.filter(e => Math.abs(e - best) < 1e-9).length > 1) return null;
      return { q:`3つの案の利益が市場の状況ごとに表のとおりで、各状況の確率は 好況 ${pr[0]}%・普通 ${pr[1]}%・不況 ${pr[2]}% である。期待値が最も大きい案の期待値は何万円か。`, type:'num', ans:best, dp:1, keys:'num', unit:'万円',
        table:{ head:['案','好況','普通','不況'], rows:g.map((r,i)=>['ABC'[i]].concat(r.map(x=>x+'万円'))) }, p:{pr, g},
        steps:evs.map((e,i)=>`${'ABC'[i]}：${g[i].map((x,j)=>`${x}×${pr[j]/100}`).join('＋')}＝${F(e)}`).concat(`最大は ${F(best)}`) }; },
    3(){ const g = ['A','B','C'].map(() => [R(-5, 30)*10, R(-5, 30)*10, R(-5, 30)*10]), crit = P(['マクシミン', 'マクシマックス']);
      const score = g.map(r => crit === 'マクシミン' ? Math.min(...r) : Math.max(...r)), best = Math.max(...score);
      if(score.filter(s => s === best).length > 1) return null;
      const ans = 'ABC'[score.indexOf(best)];
      return { q:`3つの案の利益（万円）が状況ごとに表のとおりで、各状況の起こる確率はわからない。${crit}原理で選ぶ案はどれか。`, type:'str', ans, keys:'abc', letters:'ABC', norm:'expr',
        table:{ head:['案','状況1','状況2','状況3'], rows:g.map((r,i)=>['ABC'[i]].concat(r)) }, p:{g, crit},
        steps:g.map((r,i)=>`${'ABC'[i]}：${crit === 'マクシミン' ? '最悪' : '最良'}＝${score[i]}`).concat(`最大の ${best} → 案${ans}`) }; },
    4(){ const g = ['A','B','C','D'].map(() => [R(-5, 30)*10, R(-5, 30)*10, R(-5, 30)*10]);
      const colMax = [0,1,2].map(j => Math.max(...g.map(r => r[j]))), reg = g.map(r => r.map((x,j) => colMax[j] - x)), worst = reg.map(r => Math.max(...r)), best = Math.min(...worst);
      if(worst.filter(w => w === best).length > 1) return null;
      const ans = 'ABCD'[worst.indexOf(best)];
      return { q:`4つの案の利益（万円）が状況ごとに表のとおりである。ミニマックスリグレット原理（最大の後悔が最も小さい案を選ぶ）で選ぶ案はどれか。`, type:'str', ans, keys:'abc', letters:'ABCD', norm:'expr',
        table:{ head:['案','状況1','状況2','状況3'], rows:g.map((r,i)=>['ABCD'[i]].concat(r)) }, p:{g},
        steps:[`各状況の最良：${colMax.join('、')}`].concat(g.map((r,i)=>`${'ABCD'[i]} の後悔：${reg[i].join('、')} → 最大 ${worst[i]}`), `最大後悔が最小の ${best} → 案${ans}`) }; },
  } });

/* ══════════ 公開 ══════════ */
const LEVELS = [
  {lv:1, name:'初級',       target:45,  desc:'公式をそのまま当てはめる'},
  {lv:2, name:'中級',       target:75,  desc:'1〜2段の計算'},
  {lv:3, name:'上級',       target:90,  desc:'試験レベル（本番の1問平均は90秒）'},
  {lv:4, name:'アポカリプス', target:150, desc:'試験でもたまにしか出ない。これがスラスラ解ければ本番は余裕'},
];

// 1問作る。null を返した生成器は引き直す（条件に合う数値が出るまで）
function makeDrill(themeId, lv){
  const th = T.find(t => t.id === themeId);
  if(!th) throw new Error('テーマがありません: ' + themeId);
  for(let i = 0; i < 200; i++){
    const g = th.levels[lv]();
    if(!g) continue;
    if(g.type === 'num' && !Number.isFinite(g.ans)) continue;
    return Object.assign({theme:th.id, lv, keys:'num'}, g);
  }
  throw new Error('問題を生成できませんでした: ' + themeId + ' Lv' + lv);
}

// 入力の正規化と採点
function toHalf(s){ return String(s).replace(/[０-９Ａ-Ｚａ-ｚ．／]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)); }
function parseNum(s){
  s = toHalf(s).replace(/[,\s，]/g, '').replace(/[−ー－‐]/g, '-').replace(/[%％]$/, '');
  if(!s) return NaN;
  if(/^-?\d+(\.\d+)?\/-?\d+(\.\d+)?$/.test(s)){ const [a, b] = s.split('/').map(Number); return b ? a / b : NaN; }
  if(!/^-?(\d+\.?\d*|\.\d+)$/.test(s)) return NaN;
  return Number(s);
}
function normStr(s, norm){
  s = toHalf(s).toUpperCase().replace(/\s+/g, '');
  if(norm === 'radix'){
    s = s.replace(/^0+(?=[0-9A-F])/, '');
    if(s.includes('.')) s = s.replace(/0+$/, '').replace(/\.$/, '');
    if(s.startsWith('.')) s = '0' + s;
    return s || '0';
  }
  if(norm === 'expr') return s.replace(/[*＊X]/g, '×').replace(/[\/／]/g, '÷').replace(/[-ー－]/g, '−').replace(/[→,、＋]/g, m => m === '＋' ? '+' : '');
  return s;
}
function checkDrill(g, input){
  if(g.type === 'num'){
    const x = parseNum(input);
    if(!Number.isFinite(x)) return false;
    const tol = (g.dp != null ? 0.5 * Math.pow(10, -g.dp) : 0) + 1e-9;
    return Math.abs(x - g.ans) <= tol || (!!g.frac && Math.abs(x - g.ans) <= 5e-5);
  }
  return normStr(input, g.norm) === normStr(g.ans, g.norm);
}
function ansText(g){
  if(g.type !== 'num') return g.ans;
  if(g.frac){ for(let d = 1; d <= 100000; d++){ const n = g.ans * d; if(Math.abs(n - Math.round(n)) < 1e-9) return frac(Math.round(n), d) + (d > 1 ? `（≒${F(g.ans, 4)}）` : ''); } }
  return F(g.ans, g.dp != null ? g.dp : 6);
}

window.DRILL = { themes:T, levels:LEVELS, make:makeDrill, check:checkDrill, ansText, parseNum, normStr, fmt:F,
                 _internal:{huffman, pageFaults, solveNet, comb} };
})();
