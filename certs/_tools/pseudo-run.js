/* ============================================================
   pseudo-run.js — IPA 擬似言語（基本情報 科目B）の小さな実行器

   目的：科目Bの問題のコードを「書いてあるとおりに」動かし、正解の選択肢を機械で確かめる。
         解説や正解を写した JS を別に書くと、写し間違いを見逃す。問題文のコードそのものを実行する。
   使い方：const {compile} = require('./pseudo-run.js');
           const prog = compile(code, {a:'選択肢の式', ...});   // [[a]] などの空欄を埋める
           prog.call('sumOdd', 9)  → 戻り値 ／ prog.main() → {ret, out}

   対応する書き方（IPA「擬似言語の記述形式」の範囲のうち、問題で使うもの）
     ○型: 名前(型: 引数, …)          関数・手続の宣言（型を省くと手続）
     大域: 型: 名前 ← 式             大域変数
     型: 名前 ← 式 ／ 型: a, b, c    変数の宣言（整数型への代入は小数点以下を切り捨てる）
     名前 ← 式 ／ 配列[i] ← 式 ／ 配列[i, j] ← 式 ／ 名前.項目 ← 式
     if (条件) ／ elseif (条件) ／ else ／ endif
     while (条件) ／ endwhile ／ do … while (条件)
     for (i を A から B まで C ずつ増やす|減らす) ／ endfor
     return 式 ／ Xの末尾 に Y を追加する ／ … を出力する
     式：＋ － × ÷ mod ＝ ≠ ＜ ＞ ≦ ≧ and or not、A ÷ B の商、Xの要素数、Xの文字数、
         Xの値、(式) の結果、{1, 2, 3}（配列は要素番号1から）、Xの文字列表現、未定義
   自然文の行（「pw に英字が含まれる」など）は実行できないので Unsupported を投げる。
   ============================================================ */
'use strict';

class Unsupported extends Error {}

const RESERVED = new Set(['in','new','delete','var','function','class','switch','case','default','this',
  'typeof','with','yield','let','const','void','instanceof','catch','finally','try','throw','export','import','super','enum','await','static']);
const TYPE = '(?:整数型|実数型|文字列型|文字型|論理型)(?:の配列|の二次元配列|の配列の配列)?';
const reDecl = new RegExp('^(' + TYPE + ')\\s*:\\s*(.+)$');
const reFunc = new RegExp('^○\\s*(?:(' + TYPE + ')\\s*:\\s*)?([A-Za-z_][A-Za-z0-9_]*)\\s*\\((.*)\\)\\s*$');

function renameId(name){ return RESERVED.has(name) ? '_' + name : name; }

/* 式を JS に直す */
function expr(s){
  let t = String(s).trim();
  if(!t) return t;
  // 文字列リテラルを退避
  const strs = [];
  t = t.replace(/"([^"]*)"/g, (_, x) => { strs.push(x); return '\u0001' + (strs.length - 1) + '\u0001'; });
  if(/[ぁ-んァ-ヶ一-龯]/.test(t.replace(/の要素数|の文字数|の値|の結果|の商|の文字列表現|未定義|の末尾/g, ''))){
    throw new Unsupported('自然文を含む式: ' + s);
  }
  t = t.replace(/[（]/g, '(').replace(/[）]/g, ')').replace(/[，]/g, ',');
  t = t.replace(/未定義/g, 'undefined');
  t = t.replace(/\s*の結果/g, '').replace(/の値/g, '');
  // X ÷ Y の商（X・Y は括弧の塊か、名前・添字・数）
  const atom = '(\\((?:[^()]|\\([^()]*\\))*\\)|[A-Za-z0-9_.\\[\\]]+)';
  t = t.replace(new RegExp(atom + '\\s*÷\\s*' + atom + '\\s*の商', 'g'), 'Math.trunc(($1) / ($2))');
  t = t.replace(/÷/g, '/');
  const ref = '([A-Za-z_][A-Za-z0-9_.]*(?:\\[[^\\]]*\\])*|\\((?:[^()]|\\((?:[^()]|\\([^()]*\\))*\\))*\\))';   // 名前・添字つき・括弧の塊
  t = t.replace(new RegExp(ref + 'の(?:要素数|文字数)', 'g'), '__len($1)');
  t = t.replace(new RegExp(ref + 'の文字列表現', 'g'), 'String($1)');
  t = t.replace(/＋/g, '+').replace(/[－−]/g, '-').replace(/×/g, '*')
       .replace(/≦/g, '<=').replace(/≧/g, '>=').replace(/≠/g, '!=').replace(/＝/g, '==')
       .replace(/＜/g, '<').replace(/＞/g, '>');
  // ビット演算（IPA の擬似言語の記号）：∧ 論理積・∨ 論理和・⊕ 排他的論理和。<< >> は論理シフト（2026-12-22）
  t = t.replace(/∧/g, '&').replace(/∨/g, '|').replace(/⊕/g, '^').replace(/>>/g, '>>>');
  t = t.replace(/\bmod\b/g, '%').replace(/\band\b/g, '&&').replace(/\bor\b/g, '||').replace(/\bnot\b/g, '!');
  // 2次元の添字 a[i, j] → a[i][j]
  t = t.replace(/\[([^\[\],]+),\s*([^\[\]]+)\]/g, '[$1][$2]');
  // 配列リテラル {…} → __arr(…)
  t = t.replace(/\{/g, '__arr(').replace(/\}/g, ')');
  // 予約語と同じ名前を避ける
  t = t.replace(/[A-Za-z_][A-Za-z0-9_]*/g, (w, off, all) => (all[off - 1] === '.' ? w : renameId(w)));
  t = t.replace(/\u0001(\d+)\u0001/g, (_, i) => JSON.stringify(strs[+i]));
  return t;
}

function stripComments(code){
  return code.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').map(l => l.replace(/\/\/.*$/, '')).join('\n');
}

function compile(code, fills){
  let src = String(code);
  Object.entries(fills || {}).forEach(([k, v]) => { src = src.split('[[' + k + ']]').join(v); });
  if(/\[\[[a-z]\]\]/.test(src)) throw new Unsupported('埋めていない空欄がある');
  src = stripComments(src);

  const lines = src.split('\n');
  const out = [];          // JS の行
  const stack = [];        // 開いているブロック {kind, indent}
  const intVars = new Set();
  let inFunc = false, mainOpen = false;
  const globals = [];

  const indentOf = l => l.match(/^\s*/)[0].length;
  const closeFunc = () => {
    while(stack.length){ const b = stack.pop(); out.push(b.kind === 'do' ? '} while(false);' : '}'); }
    if(inFunc){ out.push('}'); inFunc = false; }
  };
  const openMain = () => { if(!inFunc && !mainOpen){ out.push('function __main(){'); inFunc = true; mainOpen = true; } };

  function assignTarget(lhs){
    return expr(lhs);
  }
  function emitAssign(lhs, rhs){
    const name = lhs.trim();
    const js = expr(rhs);
    const isInt = intVars.has(name);
    out.push(assignTarget(name) + ' = ' + (isInt ? '__int(' + js + ')' : js) + ';');
  }

  for(let raw of lines){
    const line = raw.trim();
    if(!line) continue;
    const ind = indentOf(raw);
    let m;

    // 関数・手続
    if((m = line.match(reFunc))){
      closeFunc();
      const params = m[3].trim() ? m[3].split(',').map(p => {
        const pm = p.trim().match(new RegExp('^(' + TYPE + ')\\s*:\\s*([A-Za-z_][A-Za-z0-9_]*)$'));
        if(!pm) throw new Unsupported('引数の書き方: ' + p);
        if(pm[1] === '整数型') intVars.add(pm[2]);
        return renameId(pm[2]);
      }) : [];
      out.push('function ' + m[2] + '(' + params.join(', ') + '){');
      inFunc = true;
      continue;
    }
    // 大域変数
    if((m = line.match(/^大域\s*:\s*(.+)$/))){
      const dm = m[1].match(reDecl);
      if(!dm) throw new Unsupported('大域の書き方: ' + line);
      const [, type, rest] = dm;
      const am = rest.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*←\s*(.+)$/);
      const names = am ? [am[1]] : rest.split(',').map(x => x.trim());
      names.forEach(n => { if(type === '整数型') intVars.add(n); });
      globals.push(am ? 'var ' + renameId(am[1]) + ' = ' + expr(am[2]) + ';' : 'var ' + names.map(renameId).join(', ') + ';');
      continue;
    }

    // ブロックの終わり
    if(/^(endif|endwhile|endfor)$/.test(line)){
      const b = stack.pop();
      if(!b) throw new Error('対応しない ' + line);
      out.push('}');
      continue;
    }
    if((m = line.match(/^elseif\s*\((.*)\)$/))){ out.push('} else if (' + expr(m[1]) + ') {'); continue; }
    if(line === 'else'){ out.push('} else {'); continue; }
    if(line === 'do'){ openMain(); out.push('do {'); stack.push({kind:'do', indent:ind}); continue; }
    if((m = line.match(/^while\s*\((.*)\)$/))){
      const top = stack[stack.length - 1];
      if(top && top.kind === 'do' && top.indent === ind){
        stack.pop(); out.push('} while ((' + expr(m[1]) + ') && __tick());');
      }else{
        openMain(); out.push('while ((' + expr(m[1]) + ') && __tick()) {'); stack.push({kind:'while', indent:ind});
      }
      continue;
    }
    if((m = line.match(/^if\s*\((.*)\)$/))){ openMain(); out.push('if (' + expr(m[1]) + ') {'); stack.push({kind:'if', indent:ind}); continue; }
    if((m = line.match(/^for\s*\(\s*([A-Za-z_][A-Za-z0-9_]*)\s*を\s*(.+?)\s*から\s*(.+?)\s*まで\s*(.+?)\s*ずつ(増やす|減らす)\s*\)$/))){
      openMain();
      const v = renameId(m[1]), from = expr(m[2]), to = expr(m[3]), step = expr(m[4]);
      const up = m[5] === '増やす';
      out.push('for (' + v + ' = ' + from + '; (' + v + (up ? ' <= ' : ' >= ') + '(' + to + ')) && __tick(); ' + v + (up ? ' += ' : ' -= ') + '(' + step + ')) {');
      stack.push({kind:'for', indent:ind});
      continue;
    }
    if(/^(for|while|if)\b/.test(line)) throw new Unsupported('制御の書き方: ' + line);

    openMain();
    // 宣言
    if((m = line.match(reDecl))){
      const [, type, rest] = m;
      const am = rest.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*←\s*(.+)$/);
      if(am){
        if(type === '整数型') intVars.add(am[1]);
        out.push('var ' + renameId(am[1]) + ';');
        emitAssign(am[1], am[2]);
      }else{
        const names = rest.split(',').map(x => x.trim());
        names.forEach(n => { if(!/^[A-Za-z_][A-Za-z0-9_]*$/.test(n)) throw new Unsupported('宣言: ' + line); if(type === '整数型') intVars.add(n); });
        out.push('var ' + names.map(renameId).join(', ') + ';');
      }
      continue;
    }
    if((m = line.match(/^return(?:\s+(.+))?$/))){ out.push('return ' + (m[1] ? expr(m[1]) : '') + ';'); continue; }
    if((m = line.match(/^(.+?)の末尾\s*に\s*(.+?)\s*を追加する$/))){
      out.push(expr(m[1]) + '.push(' + expr(m[2]) + ');'); continue;
    }
    if((m = line.match(/^(.+?)\s*を(?:この順に(コンマ|空白)区切りで)?出力する$/))){
      const sep = m[2] === 'コンマ' ? ',' : (m[2] === '空白' ? ' ' : '');
      const parts = m[1].split(/\s+と\s+/).map(expr);
      out.push('__out([' + parts.join(', ') + '].map(__fmt).join(' + JSON.stringify(sep) + '));'); continue;
    }
    if((m = line.match(/^(.+?)\s*←\s*(.+)$/))){ emitAssign(m[1], m[2]); continue; }
    if((m = line.match(/^[A-Za-z_][A-Za-z0-9_]*\s*\(.*\)$/))){ out.push(expr(line) + ';'); continue; }
    throw new Unsupported('実行できない行: ' + line);
  }
  closeFunc();

  const body = [
    'var __steps = 0, __output = [];',
    'function __tick(){ if(++__steps > 2e6) throw new Error("無限ループの疑い"); return true; }',
    'function __int(x){ return (typeof x === "number" && isFinite(x)) ? Math.trunc(x) : x; }',
    // 配列は要素番号1から。範囲外の参照・代入は IPA の擬似言語では誤りなので例外にする（末尾への追加は push）
    'function __arr(){ var t = [undefined]; for(var i = 0; i < arguments.length; i++) t.push(arguments[i]);',
    '  var px = new Proxy(t, { get: function(o, k){ if(k === "push") return function(v){ o.push(v); }; if(typeof k === "string" && /^-?\\d+$/.test(k)){ var n = +k; if(n < 1 || n >= o.length) throw new Error("配列の範囲外を参照: " + n); } return o[k]; },',
    '    set: function(o, k, v){ if(typeof k === "string" && /^-?\\d+$/.test(k)){ var n = +k; if(n < 1 || n >= o.length) throw new Error("配列の範囲外に代入: " + n); } o[k] = v; return true; } });',
    '  return px; }',
    'function __len(x){ if(Array.isArray(x)) return x.length - 1; if(typeof x === "string") return x.length; throw new Error("要素数を取れない値"); }',
    'function __fmt(x){ if(Array.isArray(x)){ var r = []; for(var i = 1; i < x.length; i++) r.push(__fmt(x[i])); return r.join(", "); } return String(x); }',
    'function __out(s){ __output.push(s); }',
  ].concat(globals, out, [
    'return { call: function(__n){ var __f = eval(__n); __steps = 0; return __f.apply(null, [].slice.call(arguments, 1)); },',
    '         main: function(){ __output = []; __steps = 0; var r = (typeof __main === "function") ? __main() : undefined; return {ret:r, out:__output.slice()}; },',
    '         arr: __arr, fmt: __fmt, get: function(__n){ return eval(__n); }, set: function(__n, __v){ eval(__n + " = __v"); } };',
  ]).join('\n');
  let factory;
  try{ factory = new Function(body); }
  catch(e){ const err = new Error('変換後のJSが不正: ' + e.message + '\n' + out.join('\n')); err.js = out.join('\n'); throw err; }
  const prog = factory();
  prog.js = out.join('\n');
  return prog;
}

/* 選択肢の表記を比べられる形にそろえる（−3 → -3、"321" → 321、全角空白など） */
function norm(s){
  return String(s).replace(/[−－]/g, '-').replace(/^"(.*)"$/, '$1').replace(/\s*,\s*/g, ', ').replace(/\s+/g, ' ').trim();
}

module.exports = {compile, expr, norm, Unsupported};
