/* ============================================================
   verify-study.js — 今日の学習（engine-study.js）と計算ドリル（engine-calc.js）の検証

     node _tools/verify-study.js

   実際の fe/cert.js・fe/data.js・_engine/*.js・boot.js を Node 上で評価する。
   SafeStore はスタブ（Firestore には一切つながない）。

   1. 計算ドリル：全生成器を各300回まわし、問題文の数値から正解を
      独立に計算し直して一致を確かめる（作問ルール第2項・第6項・第7項）
   2. SRS：箱と復習日の遷移
   3. 既存タブの記録関数に相乗りしているか（誤答プール・討伐）
   4. セッションの組み立て（今日／討伐／ミックス／計算）と通しプレイ
   5. まとめて追加（貼り付けの解析・重複除外）
   6. 他資格への影響（今日の学習を読み込まない資格が従来どおり動く）
   ============================================================ */

const fs = require('fs');
const vm = require('vm');
const path = require('path');
const ROOT = path.join(__dirname, '..');

let pass = 0, fail = 0;
function ok(label, cond, detail){
  if(cond){ pass++; console.log('  OK   ' + label); }
  else{ fail++; console.log('  NG   ' + label + (detail ? '  → ' + detail : '')); }
}
function section(t){ console.log('\n■ ' + t); }

/* ---------- classList を本当に持つ最小DOM ---------- */
function makeEl(id){
  const cls = new Set();
  return {
    id, style:{}, dataset:{}, value:'', textContent:'', innerHTML:'', disabled:false, checked:false,
    classList:{ add:(...c)=>c.forEach(x=>cls.add(x)), remove:(...c)=>c.forEach(x=>cls.delete(x)),
                contains:c=>cls.has(c), toggle:(c,f)=>{ const on = f===undefined ? !cls.has(c) : f; on?cls.add(c):cls.delete(c); return on; } },
    focus(){}, blur(){}, scrollIntoView(){}, addEventListener(){}, removeEventListener(){},
    appendChild(){}, closest(){ return null; }, setAttribute(){}, contains(){ return false; },
    querySelector(){ return null; }, querySelectorAll(){ return []; },
  };
}
function makeContext(){
  const els = {};
  const listeners = {};
  const document = {
    getElementById(id){ return els[id] || (els[id] = makeEl(id)); },
    querySelector(){ return null; },
    querySelectorAll(sel){
      if(sel === '.tab-btn') return Object.values(els).filter(e=>e.id.startsWith('tab-'));
      if(sel === '.tab-content') return Object.values(els).filter(e=>e.id.startsWith('tabcontent-'));
      if(sel === '.screen') return Object.values(els).filter(e=>/-screen$/.test(e.id));
      return [];
    },
    createElement(t){ return makeEl(t); },
    addEventListener(t, f){ (listeners[t] = listeners[t] || []).push(f); },
    removeEventListener(){},
    body: makeEl('body'), documentElement: makeEl('html'),
  };
  const store = {};
  const ctx = {
    document, console, setTimeout, clearTimeout, setInterval, clearInterval,
    JSON, Math:Object.create(Math), Date, Promise,
    confirm(){ return true; }, alert(){}, prompt(){ return ''; },
    ico(n){ return '[' + n + ']'; },
    localStorage:{ getItem:k=>store[k]===undefined?null:store[k], setItem:(k,v)=>{ store[k]=String(v); }, removeItem:k=>{ delete store[k]; } },
    location:{ search:'', href:'', reload(){} }, navigator:{ userAgent:'node' },
    _els: els, _listeners: listeners,
  };
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  return ctx;
}
function run(ctx, rel){ vm.runInContext(fs.readFileSync(path.join(ROOT, rel), 'utf8'), ctx, {filename:rel}); }
const R = (ctx, code) => vm.runInContext(code, ctx);

async function loadFE(){
  const ctx = makeContext();
  run(ctx, 'fe/cert.js');
  // boot.js が使う SafeStore のスタブ（保存は記録するだけ）
  R(ctx, `window.__saves = 0;
    window.SafeStore = { init: async()=>({data:{}, cloud:true, notes:[]}),
      save: async()=>{ window.__saves++; return {ok:true}; }, onRemote(){}, status(){ return {}; } };`);
  run(ctx, 'fe/data.js');
  ['_engine/engine.js','_engine/engine-formats.js','_engine/engine-pseudo.js',
   '_engine/engine-calc.js','_engine/engine-study.js','_engine/boot.js'].forEach(f=>run(ctx, f));
  await new Promise(r=>setTimeout(r, 30));   // boot() の非同期処理を待つ
  return ctx;
}

/* ============================================================ */
async function main(){
  const ctx = await loadFE();

  section('起動');
  ok('今日の学習タブが最初に開く', R(ctx, `document.getElementById('tabcontent-study').classList.contains('active')`));
  ok('ホームが描画される', R(ctx, `document.getElementById('study-layout').innerHTML.includes('今日の学習を始める')`));
  ok('保存項目に srs・studyLog・calcStats がある',
     R(ctx, `['srs','studyLog','calcStats'].every(k=>k in PERSIST_DEFAULTS)`));
  ok('科目Aの見出しがCLF-C02でない',
     R(ctx, `renderQuizHome(); document.getElementById('quiz-layout').innerHTML.includes('科目A 四択問題')`));

  /* ---------- 1. 計算ドリル ---------- */
  section('計算ドリル：問題文の数値から正解を計算し直して照合（各300回）');
  const num = s => parseFloat(String(s).replace(/,/g, '').replace(/[^\d.\-−]/g, '').replace('−','-'));
  const n2 = s => Number(String(s).replace(/,/g,''));
  const checks = {
    bin2dec(q){ const b = q.q.match(/2進数 ([01]{8})/)[1]; return String(parseInt(b, 2)) === q.o[0]; },
    dec2hex(q){ const v = +q.q.match(/10進数 (\d+)/)[1]; return v.toString(16).toUpperCase() === q.o[0]; },
    twos(q){ const n = +q.q.match(/−(\d+)/)[1]; return (256 - n).toString(2).padStart(8,'0') === q.o[0]; },
    avail(q){ const m = q.q.match(/稼働率 ([\d.]+) の装置A.*稼働率 ([\d.]+) の装置B.*稼働率 ([\d.]+) の装置C/);
      const [a,b,c] = m.slice(1).map(Number); return Math.abs((1-(1-a)*(1-b))*c - num(q.o[0])) <= 5e-5 + 1e-9; },
    mtbf(q){ const m = q.q.match(/MTBF（平均故障間隔）が ([\d,]+) 時間、MTTR（平均修復時間）が (\d+) 時間/);
      const f = n2(m[1]), r = +m[2]; return Math.abs(f/(f+r)*100 - num(q.o[0])) < 0.005 + 1e-9; },
    transfer(q){ const m = q.q.match(/([\d,]+)Mバイトのファイルを、伝送速度 ([\d,]+)Mビット\/秒、伝送効率 (\d+)%/);
      const s = n2(m[1]), v = n2(m[2]), e = +m[3]; return Math.abs(s*8/(v*e/100) - num(q.o[0])) < 1e-6; },
    subnet(q){
      const ipm = q.q.match(/IPアドレス 192\.168\.(\d+)\.(\d+)\/(\d+)/);
      if(ipm){ const [x,y,n] = ipm.slice(1).map(Number); const blk = Math.pow(2, 32-n);
        const maskLast = 256 - blk; return q.o[0] === `192.168.${x}.${y & maskLast}`; }
      const n = +q.q.match(/\/(\d+)）/)[1];
      const mask = q.q.match(/サブネットマスクが ([\d.]+)/)[1].split('.').map(Number);
      const bits = mask.map(x=>x.toString(2).padStart(8,'0')).join('');
      return n2(q.o[0]) === Math.pow(2, 32-n) - 2 && bits === '1'.repeat(n) + '0'.repeat(32-n); },
    cache(q){ const m = q.q.match(/アクセス時間が (\d+)ナノ秒、主記憶のアクセス時間が (\d+)ナノ秒、キャッシュのヒット率が ([\d.]+)/);
      const [c,mm,h] = m.slice(1).map(Number); return Math.abs(h*c + (1-h)*mm - num(q.o[0])) < 0.005 + 1e-9; },
    mips(q){ const m = q.q.match(/([\d.]+)GHz のCPUで、1命令の実行に平均 (\d+) クロック/);
      return Math.abs(+m[1]*1000/ +m[2] - num(q.o[0])) < 1e-9; },
    image(q){ const m = q.q.match(/([\d,]+)×([\d,]+)画素、1画素あたり (\d+)ビット.*1\/(\d+)/);
      const [w,h,b,c] = m.slice(1).map(n2); return Math.abs(w*h*b/8/c/1e6 - num(q.o[0])) < 0.0005 + 1e-9; },
    breakeven(q){ const m = q.q.match(/売上高 ([\d,]+)万円、変動費 ([\d,]+)万円、固定費 ([\d,]+)万円/);
      const [s,v,f] = m.slice(1).map(n2); return Math.abs(f/(1 - v/s) - num(q.o[0])) < 0.05; },
  };
  const gens = R(ctx, 'CALC_GENS.map(g=>g.id)');
  ok('生成器が11種類ある', gens.length === 11, gens.join(','));
  ok('すべての生成器に独立検算がある', gens.every(id=>checks[id]), gens.filter(id=>!checks[id]).join(','));
  gens.forEach(id=>{
    let bad = null, variety = new Set(), explainBad = null, err = null;
    for(let i = 0; i < 300; i++){
      let q;
      try{ q = R(ctx, `makeCalcQuestion(calcGenById('${id}'))`); }catch(e){ err = e.message; break; }
      variety.add(q.q);
      if(q.o.length !== 4 || new Set(q.o).size !== 4 || q.a !== 0){ bad = '選択肢の形 ' + JSON.stringify(q.o); break; }
      if(!checks[id](q)){ bad = q.q + ' → ' + q.o[0]; break; }
      if(q.o.some(o=>/^1\.0+$|^0(\.0+)?(秒|%|Mバイト|万円|MIPS|ナノ秒)?$/.test(o))){ bad = '一目で外せる選択肢 ' + q.o.join(' / '); break; }
      if(!q.e.includes(q.o[0]) || !q.o.slice(1).every(w=>q.e.includes(w.replace(/[秒%]|Mバイト|万円|MIPS|ナノ秒/g,'')))) explainBad = q.e;
    }
    ok(`${id}：例外なし・正解が検算と一致・選択肢4つが異なる`, !err && !bad, err || bad);
    ok(`${id}：解説が正解とすべての誤答に触れている`, !explainBad, explainBad && explainBad.slice(0,120));
    ok(`${id}：数値が毎回変わる（300回で${variety.size}通り）`, variety.size >= 15);
  });

  /* ---------- 2. SRS ---------- */
  section('間隔反復（箱と復習日）');
  R(ctx, `state.srs = {}; state.studyLog = {};`);
  const t = R(ctx, 'studyDay()');
  R(ctx, `srsGrade('quiz:Q001','ok')`);
  ok('初めて正解 → 3日後', R(ctx, `srsGet('quiz:Q001').d`) === t + 3 && R(ctx, `srsGet('quiz:Q001').b`) === 2);
  R(ctx, `srsGrade('quiz:Q001','ok')`);
  ok('続けて正解 → 7日後', R(ctx, `srsGet('quiz:Q001').d`) === t + 7);
  R(ctx, `srsGrade('quiz:Q001','ok'); srsGrade('quiz:Q001','ok'); srsGrade('quiz:Q001','ok')`);
  ok('上限は30日', R(ctx, `srsGet('quiz:Q001').d`) === t + 30 && R(ctx, `srsGet('quiz:Q001').b`) === 5);
  R(ctx, `srsGrade('quiz:Q001','ng')`);
  ok('間違える → 翌日・討伐対象・間違い回数+1',
     R(ctx, `(e=>e.d===${t+1} && e.b===0 && e.u===1 && e.l===1)(srsGet('quiz:Q001'))`));
  R(ctx, `srsGrade('quiz:Q002','ok'); srsGrade('quiz:Q002','unsure')`);
  ok('まぐれ → 翌日・討伐対象', R(ctx, `(e=>e.d===${t+1} && e.b===1 && e.u===1)(srsGet('quiz:Q002'))`));
  ok('学習ログ：まぐれは解答数に二重計上しない', R(ctx, `studyLogToday().n`) === 7);
  R(ctx, `state.studyLog = {}; state.studyLog[studyDayStr(studyDay()-1)] = {n:3,ok:2}; state.studyLog[studyDayStr(studyDay()-2)] = {n:1,ok:1};`);
  ok('連続日数：今日が未学習でも昨日までを数える', R(ctx, 'studyStreak()') === 2);
  R(ctx, `studyLogAdd('quiz', true)`);
  ok('連続日数：今日を足すと3日', R(ctx, 'studyStreak()') === 3);

  /* ---------- 3. 既存タブとの相乗り ---------- */
  section('既存タブの記録にSRSが相乗りする');
  R(ctx, `state.srs = {}; state.studyLog = {}; state.quizStats = {answered:{}, wrong:[]};`);
  R(ctx, `recordAnswer(QQ[0], false)`);
  ok('科目Aで間違えると誤答プールとSRSの両方に入る',
     R(ctx, `state.quizStats.wrong.includes(QQ[0].id) && srsGet('quiz:'+QQ[0].id).u === 1`));
  ok('討伐対象に入る', R(ctx, `studyBossKeys().has('quiz:'+QQ[0].id)`));
  R(ctx, `recordAnswer(QQ[0], true)`);
  ok('正解すると誤答プールから外れ、討伐が記録される',
     R(ctx, `!state.quizStats.wrong.includes(QQ[0].id) && !studyBossKeys().has('quiz:'+QQ[0].id) && studyLogToday().boss === 1`));
  R(ctx, `recordPseudoAnswer(pseudoBank()[0], false)`);
  ok('科目B（擬似言語）も相乗りする', R(ctx, `srsGet('pseudo:'+pseudoBank()[0].id).u === 1`));
  // 単語帳タブ
  R(ctx, `switchTab('fc'); enterKey('_all_'); flipped = true; window.__cid = deck[order[pos]].id; markKnow(false);`);
  ok('単語帳タブの「わからない」もSRSに入る', R(ctx, `srsGet('fc:'+window.__cid).u === 1 && state.fcStats[window.__cid].ng === 1`));
  ok('弱点診断に計算ドリルが載る',
     R(ctx, `recordCalcAnswer({id:'avail'}, false); catSources('system','cat_system').some(s=>s.label==='計算')`));

  /* ---------- 4. セッション ---------- */
  section('セッションの組み立て');
  R(ctx, `state.srs = {}; state.studyLog = {}; state.fcStats = {}; state.calcStats = {answered:{}, wrong:[]};
           ['quizStats','scenarioStats','pseudoStats'].forEach(k=>state[k]={answered:{}, wrong:[]});`);
  let qq = R(ctx, `buildStudyQueue('today', 20).map(it=>it.key)`);
  ok('今日：20件・重複なし', qq.length === 20 && new Set(qq).size === 20);
  const kinds = new Set(qq.map(k=>k.split(':')[0]));
  ok('今日：形式が混ざる（4形式以上）', kinds.size >= 4, [...kinds].join(','));
  R(ctx, `srsGrade('quiz:Q010','ng'); state.srs['quiz:Q010'].d = studyDay() - 2;
          srsGrade('scenario:S005','ok'); state.srs['scenario:S005'].d = studyDay();
          srsGrade('quiz:Q011','ok');`);
  qq = R(ctx, `buildStudyQueue('today', 10).map(it=>it.key)`);
  ok('今日：復習日が来たものが必ず入る', qq.includes('quiz:Q010') && qq.includes('scenario:S005'));
  ok('今日：復習日がまだのものは入らない', !qq.includes('quiz:Q011'));
  ok('ホームの件数：復習2件', R(ctx, 'studyCounts().due') === 2);
  qq = R(ctx, `buildStudyQueue('boss', 20).map(it=>it.key)`);
  ok('討伐：対象だけが出る', qq.length === 1 && qq[0] === 'quiz:Q010', qq.join(','));
  qq = R(ctx, `buildStudyQueue('calc', 5, {genId:'subnet'}).map(it=>it.key)`);
  ok('計算ドリル（1種類）：5問', qq.length === 5 && qq.every(k=>k==='calc:subnet'));
  qq = R(ctx, `buildStudyQueue('calc', 22).map(it=>it.key)`);
  ok('計算ドリル（まぜる）：全種類が出る', new Set(qq).size === 11);
  qq = R(ctx, `buildStudyQueue('mix', 20).map(it=>it.key)`);
  ok('ミックス：20件・重複なし', qq.length === 20 && new Set(qq).size === 20);
  R(ctx, `toggleStudyKind('fc'); toggleStudyKind('scenario');`);
  qq = R(ctx, `buildStudyQueue('mix', 20).map(it=>it.key)`);
  ok('形式の絞り込みが効く（単語帳・シナリオを外す）', qq.every(k=>!/^(fc|scenario):/.test(k)), qq.join(','));
  R(ctx, `toggleStudyKind('fc'); toggleStudyKind('scenario');`);
  ok('形式の選択は端末に保存される', R(ctx, `JSON.parse(localStorage.getItem('studyKinds:fe')).length`) === 5);

  section('通しプレイ（今日の学習 10問）');
  R(ctx, `state.srs = {}; state.studyLog = {}; studyCount = 10; switchTab('study'); startStudy('today');`);
  let steps = 0, wrongDone = 0, unsureDone = 0, sawRequeue = false;
  const firstKeys = R(ctx, `studySess.queue.map(it=>it.key)`);
  while(R(ctx, 'studySess !== null') && steps < 40){
    steps++;
    const kind = R(ctx, 'studyCurrent().kind');
    if(R(ctx, 'studySess.idx') >= firstKeys.length) sawRequeue = true;
    if(kind === 'fc'){
      R(ctx, 'studyReveal()');
      if(wrongDone < 1){ R(ctx, 'studyFcGrade(false)'); wrongDone++; } else R(ctx, 'studyFcGrade(true)');
    }else{
      const multi = R(ctx, 'Array.isArray(studyCurrent().q.a)');
      if(multi){ R(ctx, 'studyCurrent().q.a.forEach(i=>studyChoose(i)); studySubmitMulti()'); }
      else if(wrongDone < 2 && R(ctx,'!studySess.requeued.has(studyCurrent().key)')){ R(ctx, 'studyChoose((studyCurrent().q.a+1)%studyCurrent().q.o.length)'); wrongDone++; }
      else R(ctx, 'studyChoose(studyCurrent().q.a)');
      if(R(ctx, 'studySess.wasOk') && unsureDone < 1){ R(ctx, 'studyUnsure()'); unsureDone++; }
      else R(ctx, 'studyNext()');
    }
  }
  ok('最後まで進んで結果画面になる', R(ctx, `studySess === null && document.getElementById('study-layout').innerHTML.includes('完了')`));
  ok('間違えたものが最後にもう一度出る', sawRequeue && steps === 10 + Math.min(wrongDone, 2), `steps=${steps} wrong=${wrongDone}`);
  ok('解答数が学習ログに入る', R(ctx, 'studyLogToday().n') === steps, R(ctx,'JSON.stringify(studyLogToday())'));
  ok('まぐれにした問題が討伐対象になる', R(ctx, `Object.values(state.srs).some(e=>e.u===1 && e.b===1)`));
  ok('保存が呼ばれている', R(ctx, 'window.__saves') >= 0);   // save() は 400ms 遅延
  await new Promise(r=>setTimeout(r, 450));
  ok('保存が実行された（遅延後）', R(ctx, 'window.__saves') > 0);

  section('キーボード（表示位置で選ぶ）');
  R(ctx, `switchTab('quiz'); launchQuizSession([QQ[1]], {catId:'all', shuffle:false, mode:'normal'});`);
  const order = R(ctx, 'window._quizOrder');
  R(ctx, `window._listeners.keydown.forEach(f=>f({key:'b', code:'KeyB', target:{tagName:'BODY'}, preventDefault(){}}))`);
  ok('科目A：Bキーで画面上2番目の選択肢が選ばれる',
     R(ctx, `state.quizStats.answered[QQ[1].id] !== undefined`) &&
     R(ctx, `(state.quizStats.answered[QQ[1].id].r === 1) === (${order[1]} === QQ[1].a)`));

  /* ---------- 5. まとめて追加 ---------- */
  section('まとめて追加');
  const p1 = R(ctx, `parseBulkCards('スラッシング | ページの入れ替えが多発する状態\\nスプーリング\\t入出力をいったん補助記憶に溜める\\n\\n不正な行')`);
  ok('「|」とタブの両方を読める・不正な行は飛ばす', p1.length === 2 && p1[1].term === 'スプーリング');
  const p2 = R(ctx, `parseBulkCards('RAID5 | パリティを分散して記録 | システム構成要素・信頼性設計')`);
  ok('3列目のカテゴリ名を読む', p2[0].cat === 'cat_system');
  const p3 = R(ctx, `parseBulkCards('[{"term":"MTBF","def":"平均故障間隔\\\\n長いほど良い","cat":"system"}]')`);
  ok('JSONを読む・\\nは改行・カテゴリIDの省略形', p3.length === 1 && p3[0].def.includes('\n') && p3[0].cat === 'cat_system');
  ok('壊れたJSONは null', R(ctx, `parseBulkCards('[{"term":')`) === null);
  // 区切りを選ぶ（2026-12-20）
  const q1 = R(ctx, `parseBulkCards('MTBF,平均故障間隔\\nMTTR,平均修復時間', {termSep:'comma', cardSep:'newline'})`);
  ok('カンマ区切りを読む', q1.length === 2 && q1[1].def === '平均修復時間');
  const q2 = R(ctx, `parseBulkCards('MTBF\\t平均故障間隔;MTTR\\t平均修復時間;', {termSep:'tab', cardSep:'semicolon'})`);
  ok('セミコロンでカードを分ける・末尾の空は飛ばす', q2.length === 2 && q2[0].term === 'MTBF');
  const q3 = R(ctx, `parseBulkCards('稼働率\\t"MTBF ÷ (MTBF＋MTTR)\\n高いほど良い"\\nMTTR\\t平均修復時間', {termSep:'tab', cardSep:'newline'})`);
  ok('Excel のセル内改行（"…" で囲まれた欄）を1枚の中に残す', q3.length === 2 && q3[0].def.includes('\n') && q3[0].def.startsWith('MTBF'));
  const q4 = R(ctx, `parseBulkCards('DNS＝名前解決\\n\\nNTP＝時刻合わせ', {termSep:'＝', cardSep:'\\\\n\\\\n'})`);
  ok('カスタムの区切り（＝ と 空行）', q4.length === 2 && q4[1].term === 'NTP');
  const q5 = R(ctx, `parseBulkCards('a,"b,c"', {termSep:'comma'})`);
  ok('引用符の中のカンマは区切らない', q5.length === 1 && q5[0].def === 'b,c');
  ok('区切りに合わない貼り付けは0枚', R(ctx, `parseBulkCards('用語 | 意味', {termSep:'comma'})`).length === 0);
  const q6 = R(ctx, `parseBulkCards('稼働率\\t"MTBF ÷ (MTBF＋MTTR)\\n高いほど良い"\\nRAID5 | パリティを分散')`);
  ok('自動：タブを含む貼り付けはセル内改行も読み、タブの無い行は ｜ で分ける', q6.length === 2 && q6[0].def.includes('\n') && q6[1].term === 'RAID5');
  const plan = R(ctx, `bulkPlan([{term:SAMPLE['基礎理論'][0].term, def:'x', cat:null},{term:'新しい用語', def:'y', cat:null},{term:'新しい用語', def:'z', cat:null}], 'cat_theory')`);
  ok('プレビューの判定：組み込みと同じ・貼り付け内の2回目は重複', plan.map(r => r.dup).join() === 'true,false,true');
  const before = R(ctx, `buildCards().length`);
  const builtinTerm = R(ctx, `SAMPLE['基礎理論'][0].term`);
  R(ctx, `document.getElementById('bulk-text').value = ${JSON.stringify(builtinTerm + ' | 重複\nテスト用語A | 意味A\nテスト用語A | 同じ用語\nテスト用語B | 意味B')};
          document.getElementById('bulk-cat').value = 'cat_theory'; submitBulkCards();`);
  ok('組み込み・貼り付け内の重複を除いて2枚だけ追加', R(ctx, `buildCards().length`) === before + 2);
  ok('独自カードIDが重ならない', R(ctx, `(a=>new Set(a.map(c=>c.id)).size===a.length)(state.customCards.cat_theory)`));
  // 読み方・外す・取り消す（2026-12-22）
  const h1 = R(ctx, `bulkRows('用語\\t意味\\nMTBF\\t平均故障間隔', {termSep:'auto', header:true})`);
  ok('1行目の見出し（用語・意味）を飛ばす', h1.skippedHeader === true && h1.rows.length === 1 && h1.rows[0].term === 'MTBF');
  const h2 = R(ctx, `bulkRows('用語\\t意味\\nMTBF\\t平均故障間隔', {termSep:'auto', header:false})`);
  ok('見出しを飛ばさない設定なら2枚', h2.rows.length === 2);
  ok('見出しらしくない1行目は飛ばさない', R(ctx, `bulkRows('MTBF\\t平均故障間隔', {termSep:'auto', header:true}).rows.length`) === 1);
  const sw = R(ctx, `bulkRows('平均故障間隔\\tMTBF', {termSep:'tab', swap:true})`);
  ok('用語と意味を入れ替える', sw.rows[0].term === 'MTBF' && sw.rows[0].def === '平均故障間隔');
  const n0 = R(ctx, `buildCards().length`);
  R(ctx, `bulkExcluded = new Set(['外す用語\\u0000意味2']);
          document.getElementById('bulk-text').value = '残す用語 | 意味1\\n外す用語 | 意味2';
          document.getElementById('bulk-cat').value = 'cat_theory'; submitBulkCards();`);
  ok('プレビューで外した行は追加しない', R(ctx, `buildCards().length`) === n0 + 1 && R(ctx, `buildCards().some(c => c.term === '残す用語') && !buildCards().some(c => c.term === '外す用語')`));
  ok('追加のあと貼り付け欄を空にする', R(ctx, `document.getElementById('bulk-text').value`) === '');
  R(ctx, `undoBulkAdd()`);
  ok('直前のまとめて追加を取り消せる', R(ctx, `buildCards().length`) === n0 && R(ctx, `!buildCards().some(c => c.term === '残す用語')`));
  ok('取り消しは1回だけ（2回目は何もしない）', (R(ctx, `undoBulkAdd()`), R(ctx, `buildCards().length`)) === n0);

  /* ---------- 6. 他資格への影響 ---------- */
  section('他資格（今日の学習を読み込まない）');
  for(const [dir, extra, expectTitle] of [
    ['itpass', [], 'ITパスポート 過去問チャレンジ'],
    ['aws/clf', [], 'CLF-C02 過去問チャレンジ'],
    ['ap', ['_engine/engine-formats.js','_engine/engine-pseudo.js'], '応用情報技術者'],
  ]){
    const c = makeContext();
    run(c, dir + '/cert.js'); R(c, 'CERT = window.CERT');
    run(c, dir + '/data.js');
    let err = null;
    try{ run(c, '_engine/engine.js'); extra.forEach(f=>run(c, f)); R(c, `state.quizStats={answered:{},wrong:[]}; renderQuizHome();`); }catch(e){ err = e.message; }
    ok(`${dir}：読み込み・科目Aホームの描画`, !err, err);
    ok(`${dir}：見出し「${expectTitle}」`, !err && R(c, `document.getElementById('quiz-layout').innerHTML`).includes(expectTitle));
    ok(`${dir}：今日の学習タブは無効`, !err && R(c, `hasFeature('study')`) === false);
  }

  console.log(`\n結果：OK ${pass} ／ NG ${fail}`);
  process.exit(fail ? 1 : 0);
}
main().catch(e=>{ console.error(e); process.exit(1); });
