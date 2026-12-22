/* ============================================================
   verify-pseudo.js — 科目B（擬似言語）の問題を、問題文のコードそのまま実行して確かめる

   node _tools/verify-pseudo.js [fe|ap]   （既定は fe）

   仕組み（pseudo-run.js）
     ・空欄 [[a]] の問題：選択肢を1つずつ埋めて実行し、テストを全部通るのが「正解の選択肢だけ」か調べる。
       別の選択肢でも通るなら「正解が2つある問題」として NG。
     ・値を答える問題：実行した結果が正解の選択肢と一致し、ほかの選択肢とは一致しないかを調べる。
   自然文の処理（「pw に英字が含まれる」など）を含む問題は実行できないので、SPEC に manual と理由を書く。
   SPEC が無い問題は NG（新しい問題を足したら、ここに確かめ方を1つ足す）。
   ============================================================ */
'use strict';
const fs = require('fs');
const path = require('path');
const {compile, norm, Unsupported} = require('./pseudo-run.js');

const rel = process.argv.slice(2).find(a => !a.startsWith('-')) || 'fe';
// --mutate：正解の番号をわざと1つずらし、この検査が全部 NG にできるかを確かめる（検査そのものの自己テスト）
const MUTATE = process.argv.includes('--mutate');
const ROOT = path.join(__dirname, '..');
const w = {};
new Function('window', fs.readFileSync(path.join(ROOT, rel, 'data.js'), 'utf8') + ';window.P = typeof PSEUDO_Q !== "undefined" ? PSEUDO_Q : null;')(w);
// 科目B（擬似言語）が無い資格（例：AP はまだ午後読解だけ）は、落ちずに「対象なし」で終える（2026-12-22）
if(!w.P){ console.log(rel + '：擬似言語の問題（PSEUDO_Q）が無いので、確かめる対象がありません'); process.exit(0); }
const BANK = MUTATE ? w.P.map(q => Object.assign({}, q, {a: (q.a + 1) % q.o.length})) : w.P;

/* テストの書き方
   fill: [[式, 期待値], …]   空欄の問題。式は prog を受け取る関数か、関数呼び出しの文字列
   value: p => 値             値を答える問題。値は選択肢の表記（norm 後）と比べる
   manual: '理由'             実行できない（自然文の処理を含む）。人が確かめた
   invalid: [i, …]            記法として誤り（IPA の擬似言語に無い書き方）なので、動いても誤答とする選択肢 */
const A = (p, ...xs) => p.arr(...xs);
const fmt = (p, x) => p.fmt(x);
// 手続が出力した行を / でつなぐ
const printed = (p, name, ...args) => { p.main(); p.call(name, ...args); return p.get('__output').join('/'); };
const SPEC = {fe: {
  P001: {value: p => p.main().out.join('\n')},
  P002: {fill: [[p => p.call('sumOdd', 9), 25], [p => p.call('sumOdd', 10), 25], [p => p.call('sumOdd', 1), 1]]},
  P003: {value: p => p.call('countMatch', A(p, 4, 7, 4, 2, 4), 4)},
  P004: {value: p => p.call('makeArray', A(p, 2, 5, 1, 4))[3]},
  P005: {fill: [[p => p.call('gcd', 48, 18), 6], [p => p.call('gcd', 7, 3), 1], [p => p.call('gcd', 10, 5), 5]]},
  P006: {value: p => p.call('reverse', A(p, 1, 2, 3, 4, 5))[2]},
  P007: {manual: '「pw の各文字を調べ…」が自然文。条件式は and の3つ組だけが要件どおり（人が確認）'},
  P008: {manual: '「アカウントをロックする」が自然文。3回目の失敗で成り立つのは ≧ 3 だけ（人が確認）'},
  P009: {value: p => p.main().out.join('\n')},
  P010: {value: p => p.call('maxOf', A(p, 3, 9, 2, 7))},
  P011: {fill: [[p => p.call('factorial', 5), 120], [p => p.call('factorial', 1), 1], [p => p.call('factorial', 3), 6]]},
  P012: {value: p => p.call('countA', A(p, 'a', 'b', 'a', 'c'))},
  P013: {fill: [[p => fmt(p, p.call('bubbleSort', A(p, 5, 2, 9, 1, 5))), '1, 2, 5, 5, 9'], [p => fmt(p, p.call('bubbleSort', A(p, 3, 1, 2))), '1, 2, 3']]},
  P014: {value: p => p.call('sumArray', A(p, 5, 10, 15))},
  P015: {fill: [[p => p.call('binarySearch', A(p, 1, 3, 5, 7, 9, 11), 9), 5], [p => p.call('binarySearch', A(p, 1, 3, 5, 7, 9, 11), 4), -1], [p => p.call('binarySearch', A(p, 1, 3, 5, 7, 9, 11), 1), 1], [p => p.call('binarySearch', A(p, 1, 3, 5, 7, 9, 11), 11), 6]]},
  P016: {value: p => p.call('reverseSum', A(p, 1, 2, 3))},
  P017: {fill: [[p => printed(p, 'printTriangle', 3), '*/**/***'], [p => printed(p, 'printTriangle', 1), '*']]},
  P018: {value: p => p.call('countUp', A(p, 4, 7, 5, 9, 9))},
  P019: {value: p => p.main().out.join('\n')},
  P020: {fill: [2, 3, 4, 9, 13, 15, 17, 21, 25, 29].map(n => [p => p.call('isPrime', n), [2, 3, 13, 17, 29].includes(n)])},
  P021: {manual: '「操作を許可する」が自然文。管理者 or 所有者（人が確認）'},
  P022: {manual: 'hash() が未定義の関数。計算値と受信値の一致だけが要件どおり（人が確認）'},
  P023: {manual: '「アカウントをロックする」が自然文（人が確認）'},
  P024: {manual: '「pw に英字が含まれる」が自然文（人が確認）'},
  P025: {value: p => p.call('main')},
  P026: {fill: [[p => p.call('countEven', A(p, 1, 2, 3, 4, 6)), 3], [p => p.call('countEven', A(p, 2, 2, 7)), 2]]},
  P027: {fill: [[p => p.call('findIndex', A(p, 5, 3, 5), 5), 1], [p => p.call('findIndex', A(p, 5, 3, 5), 3), 2], [p => p.call('findIndex', A(p, 5, 3, 5), 9), 0]]},
  P028: {fill: [[p => p.call('rowSum', A(p, A(p, 2, 5, 1, 3), A(p, 4, 4, 6, 1), A(p, 7, 2, 2, 5)), 2), 15], [p => p.call('rowSum', A(p, A(p, 2, 5, 1, 3), A(p, 4, 4, 6, 1), A(p, 7, 2, 2, 5)), 3), 16]], invalid: [2]},
  P029: {fill: [[p => { const d = A(p, 5, 2, 9, 1, 5); p.call('selectionSort', d); return fmt(p, d); }, '1, 2, 5, 5, 9'], [p => { const d = A(p, 3, 1, 2); p.call('selectionSort', d); return fmt(p, d); }, '1, 2, 3']]},
  P030: {value: p => p.call('insertPos', A(p, 4, 9, 12, 18, 25), 15)},
  P031: {value: p => p.call('main')},
  P032: {value: p => fmt(p, p.call('merge'))},
  P033: {value: p => p.call('f', 5)},
  P034: {fill: [['a', 'b', 'b', 'a'], ['a', 'b', 'c', 'a'], ['r', 'a', 'c', 'e', 'c', 'a', 'r'], ['a', 'b'], ['a']].map(s => [p => p.call('isPalindrome', A(p, ...s)), s.join('') === [...s].reverse().join('')])},
  P035: {value: p => p.call('main')},
  // while の中身の実行回数は、繰返しの先頭に数える行を差し込んで実際に数える（2026-12-22 に手確認から自動に）
  P036: {value: () => {
    const code = w.P.find(q => q.id === 'P036').code
      .replace('○整数型: binarySearch', '大域: 整数型: __loops ← 0\n\n○整数型: binarySearch')
      .replace(/(\n(\s*)while \(lo ≦ hi\)\n)/, '$1$2  __loops ← __loops ＋ 1\n');
    const p = compile(code, {}); p.main();
    const r = p.call('binarySearch', p.arr(2, 4, 6, 8, 10, 12, 14, 16), 11);
    return p.get('__loops') + '回・戻り値' + r; }},
  P037: {manual: '検証の方針（許可リスト）を問う自然文'}, P038: {manual: 'セッション固定の対策を問う自然文'},
  P039: {manual: 'ディレクトリトラバーサルの対策を問う自然文'}, P040: {manual: '認可の条件を自然文で問う（ド・モルガン）'},
  P041: {manual: 'hash() が未定義。保存値と hash(pw) の比較（人が確認）'}, P042: {manual: 'CSRF トークンの照合を自然文で問う'},

  // ── 2026-12-17 追加分 ──
  P043: {value: p => p.call('main')},
  P044: {fill: [[p => { p.call('enqueue', 10); p.call('enqueue', 20); p.call('enqueue', 30);
                       const a = p.call('dequeue'), b = p.call('dequeue');
                       p.call('enqueue', 40); p.call('enqueue', 50); p.call('enqueue', 60);
                       return [a, b, p.call('dequeue'), p.call('dequeue'), p.call('dequeue'), p.call('dequeue')].join(','); }, '10,20,30,40,50,60']]},
  P045: {value: p => p.call('search', 5)},
  P046: {fill: [[p => { p.call('insertAfter', 2, 'C'); return p.call('listAll'); }, 'ABCD']]},
  P047: {value: p => p.call('insertionSort', A(p, 5, 2, 4, 6, 1, 3))},
  // 呼出し回数は、問題のコードの関数の先頭に「数える1行」を足した版で数える（戻り値は元のコードで求める）
  P048: {value: p => p.call('power', 2, 10), count: ['power', [2, 10], '回・']},
  P049: {value: p => p.call('compress', A(p, 'a', 'a', 'b', 'c', 'c', 'c'))},
  P050: {value: p => fmt(p, p.call('rotate', A(p, A(p, 1, 2, 3), A(p, 4, 5, 6), A(p, 7, 8, 9)), 3)[1])},
  P051: {value: p => { p.main(); p.call('factorize', 60); return p.get('__output').join(', '); }},
  P052: {fill: [[p => p.call('toBinary', 6), '110'], [p => p.call('toBinary', 0), '0'], [p => p.call('toBinary', 11), '1011'], [p => p.call('toBinary', 1), '1']]},
  P053: {fill: [[p => fmt(p, p.call('merge', A(p, 1, 4, 9), A(p, 2, 3))), '1, 2, 3, 4, 9'],
                [p => fmt(p, p.call('merge', A(p, 5), A(p, 1, 2, 7, 8))), '1, 2, 5, 7, 8'],
                [p => fmt(p, p.call('merge', A(p, 1, 2, 3), A(p))), '1, 2, 3']]},
  P054: {fill: [[p => { [15, 8, 22, 6, 13, 5, 12].forEach(k => p.call('add', k)); return fmt(p, p.get('table')); }, '13, 15, 8, 22, 12, 5, 6']]},
  P055: {value: p => { p.main(); p.call('hanoi', 3, 'A', 'B', 'C'); return p.get('__output')[4]; }},
  P056: {value: p => p.call('cross', A(p, A(p, 2, 7, 6), A(p, 9, 5, 1), A(p, 4, 3, 8)), 3)},
  P057: {fill: [['ababc', 'abc', 3], ['abcab', 'cab', 3], ['aaa', 'b', 0], ['xab', 'ab', 2], ['abab', 'abab', 1], ['aab', 'ab', 2]]
                 .map(([t, pat, want]) => [p => p.call('find', A(p, ...t), A(p, ...pat)), want])},
  P058: {fill: [[2024, true], [2023, false], [1900, false], [2000, true], [2100, false], [2400, true]].map(([y, w]) => [p => p.call('isLeap', y), w])},
  P059: {manual: '情報セキュリティの事例問題（コードなし）'}, P060: {manual: '情報セキュリティの事例問題（コードなし）'},
  P061: {manual: '情報セキュリティの事例問題（コードなし）'}, P062: {manual: '情報セキュリティの事例問題（コードなし）'},
  P063: {manual: '情報セキュリティの事例問題（コードなし）'},
  P064: {manual: '情報セキュリティの事例問題（コードなし）'},
  P065: {manual: '情報セキュリティの事例問題（コードなし）'},
  P066: {manual: '情報セキュリティの事例問題（コードなし）'},
  P067: {manual: '情報セキュリティの事例問題（コードなし）'},
  P068: {manual: '情報セキュリティの事例問題（コードなし）'},
  P069: {manual: '情報セキュリティの事例問題（コードなし）'},
  P070: {manual: '情報セキュリティの事例問題（コードなし）'},
  // 2026-12-22 追加
  P071: {value: p => '{' + fmt(p, p.call('partition', A(p, 5, 8, 2, 9, 1, 6, 4))) + '}'},
  P072: {value: p => { p.main(); [3, 9, 5, 12, 7].forEach(x => p.call('add', x)); return '{' + fmt(p, p.get('heap')) + '}'; }},
  P073: {value: p => printed(p, 'visit', 1).split('/').join(', ')},
  P074: {value: p => printed(p, 'bfs', 1).split('/').join(', ')},
  P075: {fill: [[p => p.call('countPrimes', 30), 10], [p => p.call('countPrimes', 10), 4], [p => p.call('countPrimes', 50), 15], [p => p.call('countPrimes', 2), 1]]},
  P076: {fill: [[p => p.call('ways', 6), 13], [p => p.call('ways', 3), 3], [p => p.call('ways', 4), 5], [p => p.call('ways', 10), 89]]},
  P077: {value: p => printed(p, 'order', 1).split('/').join(', ')},
  P078: {fill: [[p => p.call('countBits', 45), 4], [p => p.call('countBits', 255), 8], [p => p.call('countBits', 0), 0], [p => p.call('countBits', 16), 1]]},
  // 同じプログラムで続けて外す（大域の状態は引き継がれる）：途中・先頭・末尾
  P079: {fill: [[p => { p.main(); p.call('remove', 'C'); return fmt(p, p.get('next')) + '/' + p.get('head'); }, '2, 4, 4, 0/1'],
                [p => { p.call('remove', 'A'); return fmt(p, p.get('next')) + '/' + p.get('head'); }, '2, 4, 4, 0/2'],
                [p => { p.call('remove', 'D'); return fmt(p, p.get('next')) + '/' + p.get('head'); }, '2, 0, 4, 0/2']]},
  P080: {value: p => p.call('countWords', A(p, ' ', 'a', 'b', ' ', ' ', 'c', ' ', 'd', 'e', 'f'))},
  P081: {value: p => p.call('cell', A(p, A(p, 1, 2), A(p, 3, 4)), A(p, A(p, 5, 6), A(p, 7, 8)), 2, 1)},
  P082: {value: p => p.call('fib', 5), count: ['fib', [5], '回・']},
}}[rel] || {};

let ok = 0, ng = 0, manual = 0;
const NG = (id, msg) => { ng++; if(!MUTATE) console.log(`  NG   ${id}: ${msg}`); };

function fillsOf(o){
  const m = String(o).match(/^a：(.*?) ／ b：(.*)$/);
  return m ? {a: m[1], b: m[2]} : {a: o};
}

function runTests(prog, tests){
  for(const [f, want] of tests){
    let got;
    try{ got = typeof f === 'function' ? f(prog) : prog.get(f); }
    catch(e){ return false; }
    if(norm(got) !== norm(want)) return false;
  }
  return true;
}

for(const q of BANK){
  const s = SPEC[q.id];
  if(!s){ NG(q.id, '確かめ方（SPEC）が無い。verify-pseudo.js に足す'); continue; }
  if(s.manual){ manual++; continue; }
  try{
    if(s.fill){
      const pass = q.o.map((o, i) => {
        if((s.invalid || []).includes(i)) return false;
        let p; try{ p = compile(q.code, fillsOf(o)); }catch(e){ if(e instanceof Unsupported) return false; throw e; }
        return runTests(p, s.fill);
      });
      check(q, pass);
      continue;
    }
    if(s.value){
      const p = compile(q.code, {});
      let got = norm(s.value(p));
      if(s.count){
        const [fn, args, sep] = s.count;
        const counted = q.code.replace(new RegExp('(○[^\\n]*\\b' + fn + '\\([^\\n]*\\n)'), '大域: 整数型: __calls ← 0\n$1  __calls ← __calls ＋ 1\n');
        const p2 = compile(counted, {});
        p2.call(fn, ...args);
        got = norm(p2.get('__calls') + sep + got);
      }
      const hit = q.o.map(o => norm(o) === got);
      if(!hit.some(Boolean)){ NG(q.id, `実行結果 ${got} がどの選択肢とも一致しない`); continue; }
      check(q, hit);
      continue;
    }
    NG(q.id, 'SPEC の書き方が不明');
  }catch(e){
    NG(q.id, (e instanceof Unsupported ? '実行できない：' : '実行エラー：') + e.message.split('\n')[0]);
  }
}


function check(q, pass){
  const idx = pass.map((x, i) => x ? i : -1).filter(i => i >= 0);
  if(idx.length === 1 && idx[0] === q.a){ ok++; return; }
  if(!idx.length) return NG(q.id, `どの選択肢でもテストが通らない（正解は「${q.o[q.a]}」）`);
  if(!idx.includes(q.a)) return NG(q.id, `正解「${q.o[q.a]}」が通らず、「${idx.map(i => q.o[i]).join('」「')}」が通る`);
  NG(q.id, `正解が複数ある：「${idx.map(i => q.o[i]).join('」「')}」がすべて通る`);
}

if(MUTATE){
  console.log(`\n自己テスト：正解をずらした ${ok + ng}問のうち、見逃し ${ok}問（0 なら検査が効いている）`);
  process.exit(ok ? 1 : 0);
}
console.log(`\n${rel} 科目B ${BANK.length}問：実行して確認 OK ${ok} ／ NG ${ng} ／ 実行できず人が確認 ${manual}`);
if(ng) process.exit(1);
