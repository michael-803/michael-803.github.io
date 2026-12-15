// ═══════════════════════════════════════════════════════════
//  engine-study.js — 「今日の学習」タブ
//
//    ・間隔反復（SRS）… 出題形式を問わず、1問・1枚ごとに次の復習日を持つ
//    ・弱点討伐       … 間違えた／まぐれだった／苦手カードだけを集中して出す
//    ・ミックス       … 単語帳・四択・シナリオ・科目B・計算を混ぜて出す
//    ・計算ドリル     … engine-calc.js の生成器（毎回数値が変わる）
//    ・今日のクエストと連続学習日数
//
//  出題・採点・復習日の計算はすべてブラウザ内で完結する（AIを呼ばない）。
//
//  読み込み順：engine.js → engine-formats.js → engine-pseudo.js
//              → engine-calc.js → engine-study.js → boot.js
//  cert.js の features.study が true の資格だけでタブが出る。
//
//  【保存する項目】boot.js の PERSIST_DEFAULTS に登録済み
//    srs      … { '<形式>:<ID>': {b:箱, d:次の復習日, l:間違えた回数, u:討伐対象, s:最終学習日} }
//                日付は「ローカル時刻の1970-01-01からの日数」。形式は fc/quiz/scenario/pseudo/multi/calc
//    studyLog … { 'YYYY-MM-DD': {n:解答数, ok:正解数, fc:…, quiz:…} }（直近120日）
//    calcStats… 計算ドリルの成績（engine-calc.js）
//
//  【既存タブとの関係】単語帳・科目A・シナリオ・科目B・複数選択の記録関数を
//  包み、どのタブで解いても SRS と学習ログが更新されるようにしている。
//  既存の成績（quizStats など）・誤答プールの挙動は一切変えていない。
// ═══════════════════════════════════════════════════════════

TAB_FEATURE.study = 'study';

// ─── 日付 ──────────────────────────────────────────────────
function studyDay(){
  const d = new Date();
  return Math.floor((d.getTime() - d.getTimezoneOffset() * 60000) / 86400000);
}
function studyDayStr(n){ return new Date(n * 86400000).toISOString().slice(0, 10); }

// ─── 間隔反復 ──────────────────────────────────────────────
// 箱ごとの復習間隔（日）。学習計画の表に合わせている：
//   間違えた → 翌日（同じセッション内でも最後にもう一度出す）
//   まぐれ（自信なし） → 翌日 ／ 初めて正解 → 3日後
//   続けて正解 → 7日 → 14日 → 30日
const SRS_IV = [0, 1, 3, 7, 14, 30];
const SRS_SOLID = 3;   // この箱以上（7日以上あけて覚えている）を「定着」と数える

function srsGet(key){ return (state.srs || {})[key]; }

function srsGrade(key, grade){
  if(!state.srs) state.srs = {};
  const t = studyDay();
  const prev = state.srs[key];
  const e = prev ? Object.assign({}, prev) : {b:0, d:t, l:0, u:0};
  if(grade === 'ng'){
    e.b = 0; e.d = t + 1; e.l = (e.l || 0) + 1; e.u = 1;
  }else if(grade === 'unsure'){
    e.b = 1; e.d = t + SRS_IV[1]; e.u = 1;
  }else{
    e.b = prev ? Math.min((e.b || 0) + 1, SRS_IV.length - 1) : 2;
    e.d = t + SRS_IV[e.b]; e.u = 0;
  }
  e.s = t;
  state.srs[key] = e;
  if(grade !== 'unsure') studyLogAdd(key.split(':')[0], grade === 'ok');
}

// ─── 学習ログ（クエスト・連続日数） ─────────────────────────
function studyLogAdd(kind, ok){
  if(!state.studyLog) state.studyLog = {};
  const k = studyDayStr(studyDay());
  const L = state.studyLog[k] || (state.studyLog[k] = {n:0, ok:0});
  L.n++; if(ok) L.ok++;
  L[kind] = (L[kind] || 0) + 1;
}
function studyLogToday(){ return (state.studyLog || {})[studyDayStr(studyDay())] || {n:0, ok:0}; }
function studyStreak(){
  const log = state.studyLog || {};
  let t = studyDay();
  if(!(log[studyDayStr(t)] || {}).n) t--;           // 今日まだ解いていなくても昨日までの連続は数える
  let n = 0;
  while((log[studyDayStr(t)] || {}).n){ n++; t--; }
  return n;
}
function pruneStudyLog(){
  const log = state.studyLog || {};
  const limit = studyDayStr(studyDay() - 120);
  let changed = false;
  Object.keys(log).forEach(k => { if(k < limit){ delete log[k]; changed = true; } });
  return changed;
}

// ─── 出題形式の一覧 ────────────────────────────────────────
// label は cert.js の CERT.study.labels で上書きできる（FE なら quiz を「科目A」に）
function studyLabel(k, fallback){
  return ((CERT.study || {}).labels || {})[k] || fallback;
}
const STUDY_KINDS = [
  { k:'fc', feat:'flashcards', label:()=>studyLabel('fc','単語帳'),
    items:()=>buildCards().map(c=>({key:'fc:'+c.id, kind:'fc', id:c.id, cat:c.catId.replace(/^cat_/,''), card:c})),
    seen:id=>!!(state.fcStats||{})[id] },
  { k:'quiz', feat:'quiz', label:()=>studyLabel('quiz','四択'),
    items:()=>QQ.map(q=>({key:'quiz:'+q.id, kind:'quiz', id:q.id, cat:q.c, q})),
    seen:id=>!!((state.quizStats||{}).answered||{})[id] },
  { k:'scenario', feat:'scenario', label:()=>studyLabel('scenario','シナリオ'),
    items:()=>SCENARIO_Q.map(q=>({key:'scenario:'+q.id, kind:'scenario', id:q.id, cat:q.c, q})),
    seen:id=>!!((state.scenarioStats||{}).answered||{})[id] },
  { k:'pseudo', feat:'pseudo', label:()=>studyLabel('pseudo','擬似言語'),
    items:()=>(typeof pseudoBank === 'function' ? pseudoBank() : []).map(q=>({key:'pseudo:'+q.id, kind:'pseudo', id:q.id, cat:q.c, q})),
    seen:id=>!!((state.pseudoStats||{}).answered||{})[id] },
  { k:'multi', feat:'multi', label:()=>studyLabel('multi','複数選択'),
    items:()=>buildMultiQuestions().map(q=>({key:'multi:'+q.id, kind:'multi', id:q.id, cat:q.c, q})),
    seen:id=>!!((state.multiStats||{}).answered||{})[id] },
  { k:'calc', feat:'calc', label:()=>studyLabel('calc','計算'),
    items:()=>(typeof calcBank === 'function' ? calcBank() : []).map(g=>({key:'calc:'+g.id, kind:'calc', id:g.id, cat:g.c, gen:g})),
    seen:id=>!!(((state.calcStats||{}).answered)||{})[id] },
];
function studyKindDef(k){ return STUDY_KINDS.find(x=>x.k===k); }
function studyEnabledKinds(){ return STUDY_KINDS.filter(x=>hasFeature(x.feat)).map(x=>x.k); }

// 出題対象として選んでいる形式（端末ごとの好み。保存できなくても動く）
let studyKindSel = null;
function studyKindsSelected(){
  const enabled = studyEnabledKinds();
  if(!studyKindSel){
    let saved = null;
    try{ saved = JSON.parse(localStorage.getItem('studyKinds:' + CERT.id) || 'null'); }catch(e){}
    studyKindSel = new Set(Array.isArray(saved) ? saved.filter(k=>enabled.includes(k)) : enabled);
    if(!studyKindSel.size) studyKindSel = new Set(enabled);
  }
  return enabled.filter(k=>studyKindSel.has(k));
}
function toggleStudyKind(k){
  studyKindsSelected();
  if(studyKindSel.has(k)){ if(studyKindSel.size > 1) studyKindSel.delete(k); }
  else studyKindSel.add(k);
  try{ localStorage.setItem('studyKinds:' + CERT.id, JSON.stringify([...studyKindSel])); }catch(e){}
  renderStudyHome();
}

function studyItems(kinds){
  const out = [];
  kinds.forEach(k=>{ const d = studyKindDef(k); if(d && hasFeature(d.feat)) d.items().forEach(it=>out.push(it)); });
  return out;
}
function studySeen(it){ return !!srsGet(it.key) || studyKindDef(it.kind).seen(it.id); }

// 弱点討伐の対象：誤答プール・まぐれ・苦手カード（どのタブで記録されたものも含む）
function studyBossKeys(){
  const keys = new Set();
  Object.entries(state.srs || {}).forEach(([k, e])=>{ if(e && e.u) keys.add(k); });
  const pools = {quiz:'quizStats', scenario:'scenarioStats', pseudo:'pseudoStats', multi:'multiStats', calc:'calcStats'};
  Object.entries(pools).forEach(([kind, sk])=>{
    ((state[sk] || {}).wrong || []).forEach(id=>keys.add(kind + ':' + id));
  });
  Object.entries(state.fcStats || {}).forEach(([id, s])=>{ if(s && s.ng > s.ok) keys.add('fc:' + id); });
  return keys;
}

// 形式ごとの山から順番に1つずつ取る（同じ形式が続かないようにする）
function studyRoundRobin(items, n){
  const buckets = {};
  items.forEach(it=>{ (buckets[it.kind] = buckets[it.kind] || []).push(it); });
  const lists = Object.values(buckets);
  const out = [];
  while(out.length < n && lists.some(l=>l.length)){
    shuffled(lists).forEach(l=>{ if(out.length < n && l.length) out.push(l.shift()); });
  }
  return out;
}

// ─── セッションの組み立て ──────────────────────────────────
//  today … 復習日が来たもの（古い順）→ 足りなければ未学習を形式ごとに混ぜて追加
//  boss  … 弱点討伐の対象だけ
//  mix   … 全体から形式を混ぜて（未学習を優先）
//  calc  … 計算ドリル（genId を指定すると1種類だけ）
function buildStudyQueue(mode, n, opts){
  opts = opts || {};
  const kinds = opts.kinds || studyKindsSelected();
  const t = studyDay();
  if(mode === 'calc'){
    const gens = opts.genId ? [calcGenById(opts.genId)].filter(Boolean) : calcBank();
    const out = [];
    for(let i = 0; i < n && gens.length; i++){
      const g = opts.genId ? gens[0] : gens[i % gens.length];
      out.push({key:'calc:'+g.id, kind:'calc', id:g.id, cat:g.c, gen:g});
    }
    return opts.genId ? out : shuffled(out);
  }
  const all = studyItems(kinds);
  if(mode === 'boss'){
    const boss = studyBossKeys();
    return shuffled(all.filter(it=>boss.has(it.key))).slice(0, n);
  }
  if(mode === 'today'){
    const due = all.filter(it=>{ const e = srsGet(it.key); return e && e.d <= t; })
                   .sort((a,b)=>srsGet(a.key).d - srsGet(b.key).d)
                   .slice(0, n);
    const fresh = studyRoundRobin(shuffled(all.filter(it=>!studySeen(it))), n - due.length);
    const out = due.concat(fresh);
    if(out.length < n){
      // 未学習も尽きたら、以前に解いたが復習日がまだ付いていないものを足す
      const used = new Set(out.map(it=>it.key));
      const rest = shuffled(all.filter(it=>!used.has(it.key) && !srsGet(it.key)));
      out.push(...studyRoundRobin(rest, n - out.length));
    }
    return shuffled(out);
  }
  // mix
  const unseen = shuffled(all.filter(it=>!studySeen(it)));
  const seen   = shuffled(all.filter(it=> studySeen(it)));
  const first = studyRoundRobin(unseen, Math.ceil(n / 2));
  const second = studyRoundRobin(seen, n - first.length);
  const out = first.concat(second);
  if(out.length < n){
    const used = new Set(out.map(it=>it.key));
    out.push(...studyRoundRobin(all.filter(it=>!used.has(it.key)), n - out.length));
  }
  return shuffled(out);
}

function studyCounts(){
  const kinds = studyKindsSelected();
  const all = studyItems(kinds);
  const t = studyDay();
  const boss = studyBossKeys();
  return {
    due:   all.filter(it=>{ const e = srsGet(it.key); return e && e.d <= t; }).length,
    fresh: all.filter(it=>!studySeen(it)).length,
    boss:  all.filter(it=>boss.has(it.key)).length,
    total: all.length,
  };
}

// ─── クエスト ──────────────────────────────────────────────
// cert.js の CERT.study.quests で資格ごとに決められる。無ければ汎用の3つ。
function studyQuests(){
  const q = (CERT.study || {}).quests;
  if(Array.isArray(q) && q.length) return q;
  return [
    {label:'単語帳を20枚', kinds:['fc'], n:20},
    {label:'問題を10問', kinds:['quiz','scenario','multi','calc'], n:10},
    {label:'弱点を3つ討伐', boss:true, n:3},
  ];
}
function studyQuestProgress(qd){
  const L = studyLogToday();
  if(qd.boss) return L.boss || 0;
  return (qd.kinds || []).reduce((s,k)=>s + (L[k] || 0), 0);
}

// ─── 既存タブの記録にSRSを相乗りさせる ──────────────────────
// どのタブで解いても復習日と学習ログが進むようにする。元の関数の挙動は変えない。
(function hookRecorders(){
  const wrap = (orig, kind) => function(q, ok){
    const wasBoss = studyBossKeys().has(kind + ':' + q.id);
    const r = orig.apply(this, arguments);
    srsGrade(kind + ':' + q.id, ok ? 'ok' : 'ng');
    if(ok && wasBoss) studyLogBoss();
    return r;
  };
  recordAnswer = wrap(recordAnswer, 'quiz');
  recordScenarioAnswer = wrap(recordScenarioAnswer, 'scenario');
  recordMultiAnswer = wrap(recordMultiAnswer, 'multi');
  if(typeof recordPseudoAnswer === 'function') recordPseudoAnswer = wrap(recordPseudoAnswer, 'pseudo');
  if(typeof recordCalcAnswer === 'function') recordCalcAnswer = wrap(recordCalcAnswer, 'calc');

  // 単語帳タブの「わかる／わからない」
  const _markKnow = markKnow;
  markKnow = function(didKnow){
    if(deck.length && flipped){
      const c = deck[order[pos]];
      if(c){
        const wasBoss = studyBossKeys().has('fc:' + c.id);
        srsGrade('fc:' + c.id, didKnow ? 'ok' : 'ng');
        const r = _markKnow(didKnow);
        const s = state.fcStats[c.id];
        if(didKnow && wasBoss && s && !(s.ng > s.ok)) studyLogBoss();
        return r;
      }
    }
    return _markKnow(didKnow);
  };

  // 弱点診断に計算ドリルの成績も載せる
  const _catSources = catSources;
  catSources = function(quizId, fcCatId){
    const out = _catSources(quizId, fcCatId);
    if(typeof calcCatAccuracy === 'function' && hasFeature('calc')){
      const acc = calcCatAccuracy(quizId);
      if(acc && acc.total) out.push({label:'計算', pct:acc.pct, total:acc.total});
    }
    return out;
  };

  // 起動時：今日の学習タブを最初に開く
  const _afterLoad = afterLoad;
  let booted = false;
  afterLoad = function(silent){
    _afterLoad(silent);
    if(pruneStudyLog()) save();
    if(!hasFeature('study')) return;
    if(!silent && !booted){ booted = true; switchTab('study'); }
    else if(studyTabActive() && !studySess) renderStudyHome();
  };

  const _switchTab = switchTab;
  switchTab = function(t){
    _switchTab(t);
    if(t === 'study' && studyTabActive()){
      if(studySess) renderStudySession(); else renderStudyHome();
    }
  };
})();
function studyLogBoss(){
  if(!state.studyLog) state.studyLog = {};
  const k = studyDayStr(studyDay());
  const L = state.studyLog[k] || (state.studyLog[k] = {n:0, ok:0});
  L.boss = (L.boss || 0) + 1;
}
function studyTabActive(){
  const p = document.getElementById('tabcontent-study');
  return !!(p && p.classList && p.classList.contains('active'));
}

// ─── ホーム ────────────────────────────────────────────────
let studyCount = 20;
function setStudyCount(v){ studyCount = parseInt(v, 10) || 20; }

function renderStudyHome(){
  const el = document.getElementById('study-layout');
  if(!el) return;
  studySess = null;
  const cnt = studyCounts();
  const today = studyLogToday();
  const streak = studyStreak();
  const kinds = studyKindsSelected();
  const todayPct = today.n ? Math.round(today.ok / today.n * 100) : 0;

  const chips = studyEnabledKinds().map(k=>{
    const on = kinds.includes(k);
    return `<button class="tag-btn${on?' selected':''}" onclick="toggleStudyKind('${k}')">${on?'☑':'☐'} ${escHtml(studyKindDef(k).label())}</button>`;
  }).join('');

  const quests = studyQuests().map(qd=>{
    const v = studyQuestProgress(qd);
    const done = v >= qd.n;
    const w = Math.min(100, Math.round(v / qd.n * 100));
    return `<div class="quest-row${done?' done':''}">
      <span class="quest-check">${done?'✓':''}</span>
      <span class="quest-label">${escHtml(qd.label)}</span>
      <span class="quest-num">${Math.min(v, qd.n)} / ${qd.n}</span>
      <div class="quest-bar"><div style="width:${w}%"></div></div>
    </div>`;
  }).join('');

  // 形式ごとの定着度（学習済み・定着＝7日以上あけても正解できているもの）
  const mastery = studyEnabledKinds().map(k=>{
    const its = studyItems([k]);
    if(!its.length) return '';
    const seen = its.filter(studySeen).length;
    const solid = its.filter(it=>{ const e = srsGet(it.key); return e && e.b >= SRS_SOLID; }).length;
    const ps = Math.round(seen / its.length * 100), pm = Math.round(solid / its.length * 100);
    return `<div class="mastery-row">
      <span class="mastery-name">${escHtml(studyKindDef(k).label())}</span>
      <div class="mastery-bar"><div class="mastery-seen" style="width:${ps}%"></div><div class="mastery-solid" style="width:${pm}%"></div></div>
      <span class="mastery-num">定着 ${solid} ／ 学習 ${seen} ／ 全 ${its.length}</span>
    </div>`;
  }).join('');

  const calcHtml = (typeof calcBank === 'function' && calcBank().length) ? `
    <div class="study-sec-title">${ico('scale')} 計算ドリル <span class="study-sec-sub">毎回ちがう数値で出題されます</span></div>
    <div class="calc-grid">
      <button class="calc-item calc-all" onclick="startStudy('calc')">
        <span class="calc-name">${ico('shuffle')} 全種類をまぜる</span>
        <span class="calc-acc">${studyCount}問</span>
      </button>
      ${calcBank().map(g=>{
        const acc = calcAccuracy([g.id]);
        const cat = (QCAT.find(c=>c.id===g.c) || {}).name || '';
        const boss = studyBossKeys().has('calc:'+g.id);
        return `<button class="calc-item" onclick="startStudy('calc','${g.id}')">
          <span class="calc-name">${boss?ico('flame')+' ':''}${escHtml(g.name)}</span>
          <span class="calc-cat">${escHtml(cat)}</span>
          <span class="calc-acc" style="color:${acc?accColor(acc.pct):'var(--dim)'}">${acc ? acc.pct+'%（'+acc.total+'回）' : '未挑戦'}</span>
        </button>`;
      }).join('')}
    </div>` : '';

  el.innerHTML = `
    <div class="quiz-home">
      <div class="quiz-home-title">${ico('bolt')} 今日の学習</div>
      <div class="quiz-home-sub">復習日が来たものと新しいものを、形式を混ぜて出題します。間違えたものは翌日に、正解を続けたものは 3日→7日→14日→30日 と間をあけて出ます。</div>

      <div class="overall-stats">
        <div class="os-chip"><span class="os-num" style="color:var(--orange)">${streak}日</span><span class="os-lbl">連続学習</span></div>
        <div class="os-chip"><span class="os-num">${today.n}</span><span class="os-lbl">今日の解答数</span></div>
        <div class="os-chip"><span class="os-num" style="color:${today.n?accColor(todayPct):'var(--dim)'}">${today.n?todayPct+'%':'—'}</span><span class="os-lbl">今日の正答率</span></div>
      </div>

      <div class="study-sec-title">${ico('flag')} 今日のクエスト</div>
      <div class="quest-list">${quests}</div>

      <div class="study-sec-title">${ico('target')} 出題する形式</div>
      <div class="quick-tags study-kinds">${chips}</div>

      <div class="study-actions">
        <button class="study-act primary" onclick="startStudy('today')">
          <span class="study-act-title">${ico('bolt')} 今日の学習を始める</span>
          <span class="study-act-sub">復習 ${cnt.due}件 ＋ 新しいもの（未学習 ${cnt.fresh}件）</span>
        </button>
        <button class="study-act boss" onclick="startStudy('boss')" ${cnt.boss?'':'disabled'}>
          <span class="study-act-title">${ico('flame')} 弱点討伐</span>
          <span class="study-act-sub">${cnt.boss ? '間違えた・まぐれ・苦手 '+cnt.boss+'件' : '討伐対象はありません'}</span>
        </button>
        <button class="study-act" onclick="startStudy('mix')">
          <span class="study-act-title">${ico('shuffle')} ミックス</span>
          <span class="study-act-sub">全${cnt.total}件から形式を混ぜて</span>
        </button>
      </div>
      <div class="study-count">1回の出題数
        <select class="qcount-select" onchange="setStudyCount(this.value);renderStudyHome()">
          ${[10,20,30].map(v=>`<option value="${v}"${studyCount===v?' selected':''}>${v}問</option>`).join('')}
        </select>
      </div>

      ${calcHtml}

      <div class="study-sec-title">${ico('bar-chart')} 定着度</div>
      <div class="mastery-list">${mastery}</div>
      <div class="study-legend"><span class="lg-solid"></span>定着（7日以上あけても正解） <span class="lg-seen"></span>学習済み</div>
    </div>`;
}

// ─── セッション ────────────────────────────────────────────
let studySess = null;
const STUDY_MODE_LABEL = {today:'今日の学習', boss:'弱点討伐', mix:'ミックス', calc:'計算ドリル'};

function startStudy(mode, genId){
  const n = mode === 'calc' && genId ? 5 : studyCount;
  const queue = buildStudyQueue(mode, n, {genId});
  if(!queue.length){
    toast(mode === 'boss' ? ico('confetti')+' 討伐対象はありません' : '出題できるものがありません', mode === 'boss' ? 'success' : 'error');
    return;
  }
  const boss = studyBossKeys();
  studySess = {
    mode, genId: genId || null, queue, idx:0, ok:0, ng:0, defeated:0,
    bossAtStart: new Set(queue.filter(it=>boss.has(it.key)).map(it=>it.key)),
    requeued: new Set(), answered:false, revealed:false, picked:[], wasOk:false,
  };
  renderStudySession();
}
function quitStudy(){
  if(studySess && studySess.idx > 0 && !confirm('終了しますか？（ここまでの記録は保存されています）')) return;
  renderStudyHome();
}

// 現在の1問。計算問題は表示するときに数値を引く（同じ問題を描き直しても数値は変えない）
function studyCurrent(){
  const it = studySess.queue[studySess.idx];
  if(it && it.kind === 'calc' && !it.q) it.q = makeCalcQuestion(it.gen);
  return it;
}

function renderStudySession(){
  const el = document.getElementById('study-layout');
  if(!el || !studySess) return;
  const s = studySess;
  const it = studyCurrent();
  if(!it){ renderStudyResult(); return; }
  const total = s.queue.length;
  const pctBar = Math.round(s.idx / total * 100);
  const def = studyKindDef(it.kind);
  const catName = it.kind === 'fc' ? it.card.cat : ((QCAT.find(c=>c.id===it.cat) || {}).name || '');
  // バッジは最初に表示したときの状態で固定する（解答して記録が付いても消えないように）
  if(it.badge === undefined){
    const e = srsGet(it.key);
    it.badge = s.bossAtStart.has(it.key) ? 'boss'
             : !e && !def.seen(it.id) ? 'new'
             : e && e.d <= studyDay() ? 'due' : '';
  }
  const badge = it.badge === 'boss' ? `<span class="study-badge boss">${ico('flame')} 討伐対象</span>`
              : it.badge === 'new'  ? `<span class="study-badge new">NEW</span>`
              : it.badge === 'due'  ? `<span class="study-badge due">復習</span>`
              : it.badge === 'again'? `<span class="study-badge boss">もう一度</span>` : '';

  const head = `
    <div class="qsess-header">
      <div style="font-family:var(--disp);font-weight:700;font-size:15px;">${ico(s.mode==='boss'?'flame':s.mode==='calc'?'scale':'bolt')} ${STUDY_MODE_LABEL[s.mode]}</div>
      <div style="display:flex;align-items:center;gap:10px;">
        <div class="q-prog-bar"><div class="q-prog-fill" style="width:${pctBar}%"></div></div>
        <span style="font-size:12px;color:var(--dim);font-family:var(--disp);">${s.idx+1} / ${total}</span>
      </div>
    </div>
    <div style="display:flex;gap:16px;margin-bottom:12px;align-items:center;">
      <div style="text-align:center"><span style="font-family:var(--disp);font-size:16px;font-weight:700;color:var(--ok)">${s.ok}</span><div style="font-size:10.5px;color:var(--dim)">正解</div></div>
      <div style="text-align:center"><span style="font-family:var(--disp);font-size:16px;font-weight:700;color:var(--ng)">${s.ng}</span><div style="font-size:10.5px;color:var(--dim)">不正解</div></div>
      ${s.defeated ? `<div style="text-align:center"><span style="font-family:var(--disp);font-size:16px;font-weight:700;color:var(--orange)">${s.defeated}</span><div style="font-size:10.5px;color:var(--dim)">討伐</div></div>` : ''}
      <button class="btn btn-secondary" style="width:auto;margin-left:auto;font-size:12px;padding:7px 13px" onclick="quitStudy()">← 終了</button>
    </div>`;
  const tag = `<div class="quiz-cat-tag">${escHtml(def.label())}${catName?' ／ '+escHtml(catName):''} ${badge}</div>`;

  if(it.kind === 'fc'){
    const c = it.card;
    el.innerHTML = `<div class="quiz-session">${head}
      <div class="quiz-card study-fc fc-swipe" id="study-fc-swipe" onclick="if(!event.target.closest('button') && studySess && !studySess.revealed) studyReveal()">
        <div class="swipe-tag left">わからない</div>
        <div class="swipe-tag right">わかる</div>
        ${tag}
        <div class="study-fc-term">${escHtml(c.term)}</div>
        ${s.revealed
          ? `<div class="study-fc-def">${escHtml(c.meaning)}</div>
             <div class="fc-controls" style="margin-top:14px;">
               <button class="btn-study btn-again" onclick="studyFcGrade(false)">わからない ✗</button>
               <button class="btn-study btn-know" onclick="studyFcGrade(true)">わかる ✓</button>
             </div>`
          : `<div class="study-fc-hint">意味を頭の中で思い出してから開いてください<span class="hint-touch"><br>タップで答え ・ 右へ払うと わかる ／ 左へ払うと わからない</span></div>
             <div style="text-align:center;margin-top:14px;"><button class="btn btn-primary" style="width:auto" onclick="studyReveal()">答えを見る</button></div>`}
      </div>
      <div class="kbd-hint"><kbd>Space</kbd> 答えを見る ・ <kbd>1</kbd> わからない ・ <kbd>2</kbd> わかる</div>
    </div>`;
    // スマホ：左右に払って判定（答えを開かずに払ってもよい）
    if(typeof attachSwipe === 'function') attachSwipe(document.getElementById('study-fc-swipe'), {
      enabled: () => !!studySess && studyCurrent() && studyCurrent().kind === 'fc',
      onSwipe: dir => { if(!studySess) return; studySess.revealed = true; studyFcGrade(dir > 0); },
    });
    return;
  }

  // 選択式（四択・シナリオ・科目B・複数選択・計算）
  const q = it.q;
  const multi = Array.isArray(q.a);
  if(!s.order) s.order = q.noShuffle ? q.o.map((_,i)=>i) : shuffleIndices(q.o.length);
  const letters = it.kind === 'pseudo' ? ['ア','イ','ウ','エ','オ','カ','キ','ク'] : ['A','B','C','D','E','F','G','H'];
  const correctSet = new Set(multi ? q.a : [q.a]);
  const choiceCls = i => {
    if(!s.answered) return s.picked.includes(i) ? ' selected-multi' : '';
    if(correctSet.has(i)) return ' correct';
    return s.picked.includes(i) ? ' wrong' : '';
  };
  const countHint = multi ? (q.n ? `（${q.n}つ選択）` : '（すべて選択）') : '';

  el.innerHTML = `<div class="quiz-session">${head}
    <div class="quiz-card">
      ${tag}
      ${qStem(q)}
      ${q.note ? `<div class="pseudo-note">${escHtml(q.note)}</div>` : ''}
      ${qFigure(q)}
      ${q.code ? `<div class="pseudo-label">〔プログラム〕</div>${pseudoCode(q.code)}<div class="pseudo-label">解答群${countHint}</div>` : (countHint ? `<div class="pseudo-label">${countHint}</div>` : '')}
      <div class="quiz-choices" id="study-choices">
        ${s.order.map((oi, p)=>`
          <button class="quiz-choice${choiceCls(oi)}" onclick="studyChoose(${oi})" ${s.answered?'disabled':''}>
            <div class="choice-letter">${letters[p]}</div>
            <div>${escHtml(q.o[oi])}</div>
          </button>`).join('')}
      </div>
      ${multi && !s.answered ? `<div style="margin-top:13px;display:flex;justify-content:flex-end"><button class="btn btn-primary" style="width:auto" onclick="studySubmitMulti()">回答する</button></div>` : ''}
      ${s.answered ? `<div class="quiz-explain show">${escHtml(q.e || '')}</div>` : ''}
    </div>
    ${s.answered ? `<div class="quiz-nav study-nav">
      ${s.wasOk ? `<button class="btn btn-secondary" style="width:auto" onclick="studyUnsure()" title="正解したが自信がなかった">まぐれ（M）</button>` : ''}
      <button class="btn btn-primary" style="width:auto" id="study-next" onclick="studyNext()">${s.wasOk ? '自信あり・次へ →' : '次へ →'}</button>
    </div>` : ''}
    <div class="kbd-hint"><kbd>1</kbd>〜<kbd>${s.order.length}</kbd> で回答 ・ <kbd>Enter</kbd> で次へ${s.wasOk && s.answered ? ' ・ <kbd>M</kbd> まぐれ' : ''}</div>
  </div>`;
  if(s.answered){ const b = document.getElementById('study-next'); if(b && b.focus) b.focus({preventScroll:true}); }
}

function studyReveal(){ if(studySess){ studySess.revealed = true; renderStudySession(); } }

function studyFcGrade(ok){
  const s = studySess; if(!s || !s.revealed) return;
  const it = studyCurrent();
  const id = it.card.id;
  if(!state.fcStats[id]) state.fcStats[id] = {ok:0, ng:0};
  if(ok) state.fcStats[id].ok++; else state.fcStats[id].ng++;
  srsGrade(it.key, ok ? 'ok' : 'ng');
  const st = state.fcStats[id];
  studyAfterGrade(it, ok && !(st.ng > st.ok));
  if(ok) s.ok++; else s.ng++;
  save();
  studyAdvance();
}

function studyChoose(oi){
  const s = studySess; if(!s || s.answered) return;
  const it = studyCurrent();
  if(Array.isArray(it.q.a)){
    const p = s.picked.indexOf(oi);
    if(p === -1) s.picked.push(oi); else s.picked.splice(p, 1);
    renderStudySession();
    return;
  }
  s.picked = [oi];
  studyJudge(oi === it.q.a);
}
function studySubmitMulti(){
  const s = studySess; if(!s || s.answered) return;
  if(!s.picked.length){ toast('少なくとも1つ選択してください', 'error'); return; }
  const it = studyCurrent();
  const a = it.q.a.slice().sort((x,y)=>x-y), p = s.picked.slice().sort((x,y)=>x-y);
  studyJudge(JSON.stringify(a) === JSON.stringify(p));
}

// 採点。既存の記録関数を呼ぶので、各タブの成績・誤答プールにもそのまま反映される
function studyJudge(ok){
  const s = studySess;
  const it = studyCurrent();
  s.answered = true; s.wasOk = ok;
  if(ok) s.ok++; else s.ng++;
  const rec = {quiz:recordAnswer, scenario:recordScenarioAnswer, multi:recordMultiAnswer,
               pseudo:(typeof recordPseudoAnswer === 'function' ? recordPseudoAnswer : null),
               calc:recordCalcAnswer}[it.kind];
  const wasBossBefore = studyBossKeys().has(it.key);
  if(rec) rec(it.q, ok);   // ← この中で srsGrade と討伐ログも進む（hookRecorders）
  if(ok && wasBossBefore && s.bossAtStart.has(it.key)){ s.defeated++; toast(ico('flame')+' 討伐しました！'); }
  if(!ok) studyRequeue(it);
  renderStudySession();
}

// 単語帳の討伐判定と、間違えたものの再出題
function studyAfterGrade(it, defeatedNow){
  const s = studySess;
  if(defeatedNow && s.bossAtStart.has(it.key)){ s.defeated++; studyLogBoss(); toast(ico('flame')+' 討伐しました！'); }
  const e = srsGet(it.key);
  if(e && e.b === 0) studyRequeue(it);
}
// 間違えたものは、同じセッションの最後にもう一度だけ出す（計算は数値を変えて）
function studyRequeue(it){
  const s = studySess;
  if(s.requeued.has(it.key)) return;
  s.requeued.add(it.key);
  const copy = Object.assign({}, it, {badge:'again'});
  if(copy.kind === 'calc') delete copy.q;
  s.queue.push(copy);
}

function studyUnsure(){
  const s = studySess; if(!s || !s.answered || !s.wasOk) return;
  const it = studyCurrent();
  srsGrade(it.key, 'unsure');
  save();
  toast('まぐれとして記録しました（明日もう一度出ます）');
  studyAdvance();
}
function studyNext(){ if(studySess && studySess.answered) studyAdvance(); }
function studyAdvance(){
  const s = studySess;
  s.idx++; s.answered = false; s.revealed = false; s.picked = []; s.wasOk = false; s.order = null;
  if(s.idx >= s.queue.length) renderStudyResult(); else renderStudySession();
}

function renderStudyResult(){
  const el = document.getElementById('study-layout');
  const s = studySess;
  if(!el || !s) return;
  const n = s.ok + s.ng;
  const pct = n ? Math.round(s.ok / n * 100) : 0;
  const quests = studyQuests().map(qd=>{
    const v = studyQuestProgress(qd);
    return `<div class="quest-row${v>=qd.n?' done':''}"><span class="quest-check">${v>=qd.n?'✓':''}</span><span class="quest-label">${escHtml(qd.label)}</span><span class="quest-num">${Math.min(v,qd.n)} / ${qd.n}</span></div>`;
  }).join('');
  const last = {mode:s.mode, genId:s.genId};
  studySess = null;
  el.innerHTML = `
    <div class="quiz-home study-result">
      <div class="result-emoji ${pct>=80?'tone-ok':pct>=60?'tone-orange':'tone-ng'}">${ico(pct>=80?'confetti':pct>=60?'thumbs-up':'dumbbell')}</div>
      <div class="quiz-home-title" style="text-align:center">${STUDY_MODE_LABEL[last.mode]} 完了</div>
      <div class="overall-stats" style="justify-content:center">
        <div class="os-chip"><span class="os-num" style="color:${accColor(pct)}">${pct}%</span><span class="os-lbl">${s.ok} / ${n} 正解</span></div>
        <div class="os-chip"><span class="os-num" style="color:var(--orange)">${s.defeated}</span><span class="os-lbl">討伐した弱点</span></div>
        <div class="os-chip"><span class="os-num">${studyStreak()}日</span><span class="os-lbl">連続学習</span></div>
      </div>
      <div class="quest-list">${quests}</div>
      <div class="result-actions" style="margin-top:16px;">
        <button class="btn btn-primary" onclick="startStudy('${last.mode}'${last.genId?",'"+last.genId+"'":''})">もう一度</button>
        <button class="btn btn-secondary" onclick="renderStudyHome()">今日の学習に戻る</button>
      </div>
    </div>`;
}

// ─── キーボード ────────────────────────────────────────────
document.addEventListener('keydown', e=>{
  if(!studySess || !studyTabActive()) return;
  const tag = ((e.target && e.target.tagName) || '').toLowerCase();
  if(tag === 'input' || tag === 'textarea' || tag === 'select') return;
  const s = studySess;
  const it = s.queue[s.idx];
  if(!it) return;
  if(it.kind === 'fc'){
    if((e.code === 'Space' || e.key === 'Enter') && !s.revealed){ e.preventDefault(); studyReveal(); }
    else if(e.key === '1' && s.revealed) studyFcGrade(false);
    else if(e.key === '2' && s.revealed) studyFcGrade(true);
    return;
  }
  if(s.answered){
    if(e.key === 'Enter'){ e.preventDefault(); studyNext(); }
    else if(e.key.toLowerCase() === 'm') studyUnsure();
    return;
  }
  const n = parseInt(e.key, 10);
  if(n >= 1 && s.order && n <= s.order.length) studyChoose(s.order[n - 1]);
  else if(e.key === 'Enter' && Array.isArray(it.q.a)){ e.preventDefault(); studySubmitMulti(); }
});
