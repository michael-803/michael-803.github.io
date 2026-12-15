// ═══════════════════════════════════════════════════════════
//  engine-drill.js — 「計算」タブ（数字を自分で入力して答える計算特訓）
//
//  問題は drill-gens.js（window.DRILL）が毎回作る。ここは画面と記録だけ。
//  features.drill が true の資格で有効。index.html に tab-drill / tabcontent-drill
//  （中に drill-layout）と、drill-gens.js → engine-drill.js の <script> が必要。
//
//  記録：state.drillStats['<テーマid>:<レベル>'] = {n, ok, r, t}
//    r … 直近10回の正誤（'1'/'0' の文字列。右が新しい）
//    t … 直近10回の正解までの秒数（正解した回だけ）
//  「クリア」＝直近5回のうち4回以上正解、かつ正解の平均時間が目標時間以内。
// ═══════════════════════════════════════════════════════════

TAB_FEATURE.drill = 'drill';

const DRILL_LV_KEY = () => 'drillLv:' + CERT.id;
let drillLv = 1;
try{ drillLv = Number(localStorage.getItem(DRILL_LV_KEY())) || 1; }catch(e){}
let drillSess = null;
let drillTick = null;

function drillStat(themeId, lv){ return ((state.drillStats || {})[themeId + ':' + lv]) || null; }
function drillLevel(lv){ return DRILL.levels.find(l => l.lv === lv); }
function drillTheme(id){ return DRILL.themes.find(t => t.id === id); }

// 直近5回の正答数・平均時間・クリア判定
function drillSummary(themeId, lv){
  const s = drillStat(themeId, lv);
  if(!s || !s.n) return {n:0, cleared:false, acc5:null, avg:null};
  const r5 = s.r.slice(-5), ok5 = r5.split('1').length - 1;
  const ts = (s.t || []).slice(-5), avg = ts.length ? ts.reduce((a, b) => a + b, 0) / ts.length : null;
  const cleared = r5.length >= 5 && ok5 >= 4 && avg !== null && avg <= drillLevel(lv).target;
  return {n:s.n, ok:s.ok, cleared, acc5:ok5 / r5.length, r5, avg};
}

function drillRecord(g, ok, sec){
  if(!state.drillStats) state.drillStats = {};
  const k = g.theme + ':' + g.lv;
  const s = state.drillStats[k] || (state.drillStats[k] = {n:0, ok:0, r:'', t:[]});
  s.n++; if(ok) s.ok++;
  s.r = (s.r + (ok ? '1' : '0')).slice(-10);
  if(ok){ s.t = (s.t || []).concat(Math.round(sec)).slice(-10); }
  if(typeof studyLogAdd === 'function') studyLogAdd('drill', ok);
  save();
}

// ─── ホーム ─────────────────────────────────────────────────
function renderDrillHome(){
  const el = document.getElementById('drill-layout');
  if(!el) return;
  stopDrillTick();
  drillSess = null;
  const L = drillLevel(drillLv);
  const fields = [];
  DRILL.themes.forEach(t => { if(!fields.includes(t.field)) fields.push(t.field); });
  const cleared = DRILL.themes.filter(t => drillSummary(t.id, drillLv).cleared).length;
  const clearedAll = DRILL.levels.map(l => DRILL.themes.filter(t => drillSummary(t.id, l.lv).cleared).length);

  el.innerHTML = `
  <div class="drill-home">
    <div class="drill-hero">
      <div class="drill-hero-title">計算特訓</div>
      <div class="drill-hero-sub">数字は毎回変わる。答えは自分で打ち込む。選択肢からの消去法は使えない。</div>
    </div>

    <div class="drill-lv-row" role="tablist" aria-label="難易度">
      ${DRILL.levels.map((l, i) => `<button class="drill-lv lv${l.lv}${l.lv === drillLv ? ' on' : ''}" role="tab" aria-selected="${l.lv === drillLv}" onclick="setDrillLv(${l.lv})">
        <span class="drill-lv-name">${l.name}</span><span class="drill-lv-clr">${clearedAll[i]}/${DRILL.themes.length}</span></button>`).join('')}
    </div>
    <div class="drill-lv-desc">${escHtml(L.desc)}　<span class="drill-dim">目標 1問 ${L.target}秒</span></div>

    <div class="drill-acts">
      <button class="study-act primary" onclick="startDrill('mix')"><span class="study-act-title">ランダム10問</span><span class="study-act-sub">全テーマから・${L.name}</span></button>
      <button class="study-act" onclick="startDrill('star')"><span class="study-act-title">★頻出だけ10問</span><span class="study-act-sub">よく出るテーマ</span></button>
      <button class="study-act boss" onclick="startDrill('weak')" ${drillWeakThemes().length ? '' : 'disabled'}><span class="study-act-title">苦手10問</span><span class="study-act-sub">${drillWeakThemes().length ? '正答率の低いテーマ' : 'まだ記録がない'}</span></button>
    </div>

    <div class="study-sec-title">テーマを選んで5問 <span class="drill-dim">${L.name}クリア ${cleared}/${DRILL.themes.length}</span></div>
    ${fields.map(f => `
      <div class="drill-field">${escHtml(f)}</div>
      <div class="drill-grid">
        ${DRILL.themes.filter(t => t.field === f).map(t => drillThemeCard(t)).join('')}
      </div>`).join('')}
    <p class="drill-note">「クリア」＝直近5回で4問以上正解し、正解の平均時間が目標以内。アポカリプスを全部クリアできれば、本番の計算問題は見た瞬間に解ける。</p>
  </div>`;
}

function drillThemeCard(t){
  const dots = DRILL.levels.map(l => {
    const s = drillSummary(t.id, l.lv);
    return `<span class="drill-dot${s.cleared ? ' clr' : s.n ? ' tried' : ''}" title="${l.name}"></span>`;
  }).join('');
  const s = drillSummary(t.id, drillLv);
  const meta = s.n ? `直近 ${s.r5.split('1').length - 1}/${s.r5.length}${s.avg !== null ? '・平均' + Math.round(s.avg) + '秒' : ''}` : '未挑戦';
  return `<button class="drill-theme${s.cleared ? ' clr' : ''}" onclick="startDrill('theme','${t.id}')">
    <span class="drill-theme-name">${t.star ? '<span class="drill-star">★</span>' : ''}${escHtml(t.name)}</span>
    <span class="drill-theme-meta"><span class="drill-dots">${dots}</span>${meta}</span>
  </button>`;
}

function setDrillLv(lv){
  drillLv = lv;
  try{ localStorage.setItem(DRILL_LV_KEY(), String(lv)); }catch(e){}
  renderDrillHome();
}

function drillWeakThemes(){
  return DRILL.themes
    .map(t => ({t, s:drillStat(t.id, drillLv)}))
    .filter(x => x.s && x.s.n && (x.s.r.slice(-5).split('0').length - 1) >= 1)
    .sort((a, b) => (a.s.r.slice(-5).split('1').length / a.s.r.slice(-5).length) - (b.s.r.slice(-5).split('1').length / b.s.r.slice(-5).length))
    .map(x => x.t.id);
}

// ─── セッション ─────────────────────────────────────────────
function startDrill(mode, themeId){
  let ids;
  if(mode === 'theme') ids = [themeId, themeId, themeId, themeId, themeId];
  else {
    let pool = mode === 'star' ? DRILL.themes.filter(t => t.star).map(t => t.id)
             : mode === 'weak' ? drillWeakThemes()
             : DRILL.themes.map(t => t.id);
    if(!pool.length) pool = DRILL.themes.map(t => t.id);
    pool = pool.slice().sort(() => Math.random() - 0.5);
    ids = [];
    while(ids.length < 10) ids.push(pool[ids.length % pool.length]);
  }
  drillSess = {
    mode, themeId, lv:drillLv,
    queue: ids.map(id => ({g:DRILL.make(id, drillLv)})),
    pos:0, results:[], input:'', answered:false, hintShown:false, memo:false,
  };
  renderDrillQ();
}

function drillCur(){ return drillSess && drillSess.queue[drillSess.pos]; }

function stopDrillTick(){ if(drillTick){ clearInterval(drillTick); drillTick = null; } }

function renderDrillQ(){
  const el = document.getElementById('drill-layout');
  const it = drillCur();
  if(!it){ renderDrillResult(); return; }
  const g = it.g, th = drillTheme(g.theme), L = drillLevel(g.lv);
  drillSess.input = ''; drillSess.answered = false; drillSess.hintShown = false;
  it.t0 = Date.now();
  const total = drillSess.queue.length;
  el.innerHTML = `
  <div class="drill-q">
    <div class="drill-top">
      <button class="btn-icon" onclick="quitDrill()" aria-label="やめる">✕</button>
      <div class="drill-prog"><div style="width:${drillSess.pos / total * 100}%"></div></div>
      <span class="drill-count">${drillSess.pos + 1}/${total}</span>
    </div>
    <div class="drill-tags">
      <span class="drill-tag lv${g.lv}">${L.name}</span>
      <span class="drill-tag">${escHtml(th.name)}</span>
      ${it.retry ? '<span class="drill-tag again">もう一度（数字は変えた）</span>' : ''}
      <span class="drill-timer" id="drill-timer">0秒</span>
    </div>
    <div class="drill-stem">${escHtml(g.q).replace(/\n/g, '<br>')}</div>
    ${g.table ? drillTableHtml(g.table) : ''}
    ${g.fig === 'avail' ? `<div class="q-figure">${typeof calcFigAvail === 'function' ? calcFigAvail() : ''}</div>` : ''}
    <div class="drill-tools">
      <button class="drill-tool" id="drill-hint-btn" onclick="drillHint()">公式ヒント</button>
      <button class="drill-tool" onclick="drillToggleMemo()">メモ</button>
    </div>
    <div class="drill-hint" id="drill-hint" hidden>${escHtml(th.hint)}</div>
    <div class="drill-memo" id="drill-memo" hidden>
      <canvas id="drill-canvas"></canvas>
      <button class="drill-tool drill-memo-clear" onclick="drillMemoClear()">消す</button>
    </div>
    <div id="drill-answer-zone">${drillInputHtml(g)}</div>
  </div>`;
  if(drillSess.memo) drillToggleMemo(true);
  stopDrillTick();
  drillTick = setInterval(() => {
    const t = document.getElementById('drill-timer');
    if(!t || !drillSess || drillSess.answered){ stopDrillTick(); return; }
    const s = Math.floor((Date.now() - it.t0) / 1000);
    t.textContent = s + '秒';
    t.classList.toggle('over', s > L.target);
  }, 500);
}

function drillTableHtml(t){
  return `<div class="drill-table-wrap"><table class="drill-table"><thead><tr>${t.head.map(h => `<th>${escHtml(h)}</th>`).join('')}</tr></thead>
    <tbody>${t.rows.map(r => `<tr>${r.map(c => `<td>${escHtml(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}

// テンキーの並び
function drillKeys(g){
  const num = ['7','8','9','4','5','6','1','2','3'];
  switch(g.keys){
    case 'bin':  return ['1','0','.'];
    case 'oct':  return ['7','4','5','6','1','2','3','0','.'];
    case 'hex':  return ['A','B','C','D','E','F','7','8','9','4','5','6','1','2','3','0','.'];
    case 'ip':   return num.concat(['0','.']);
    case 'abc':  return g.letters.split('');
    case 'rpn':  return g.letters.split('').concat(['+','−','×','÷']);
    case 'frac': return num.concat(['−','0','.','/']);
    default:     return num.concat(['−','0','.']);
  }
}

function drillInputHtml(g){
  const keys = drillKeys(g);
  const cols = g.keys === 'bin' ? 3 : g.keys === 'hex' ? 6 : (g.keys === 'abc' || g.keys === 'rpn') ? Math.min(keys.length, 5) : g.keys === 'frac' ? 4 : 3;
  const hint = g.frac ? '分数（3/8）でも小数でも可' : g.dp != null ? `小数第${g.dp}位まで` : g.type === 'str' && g.keys === 'bin' && g.norm === 'exact' ? '桁数どおりに入力' : '';
  return `
    <div class="drill-input-row">
      <div class="drill-display" id="drill-display" aria-live="polite"><span class="drill-ph">答え</span></div>
      ${g.unit ? `<span class="drill-unit">${escHtml(g.unit)}</span>` : ''}
    </div>
    ${hint ? `<div class="drill-input-hint">${hint}</div>` : ''}
    <div class="drill-pad" style="grid-template-columns:repeat(${cols},1fr)">
      ${keys.map(k => `<button class="drill-key" onclick="drillPress('${k}')">${k}</button>`).join('')}
    </div>
    <div class="drill-pad-bottom">
      <button class="drill-key fn" onclick="drillPress('back')" aria-label="1文字消す">⌫</button>
      <button class="drill-key fn" onclick="drillPress('clear')">C</button>
      <button class="drill-key go" onclick="drillSubmit()">答える</button>
    </div>
    <button class="drill-giveup" onclick="drillSubmit(true)">わからない（答えを見る）</button>`;
}

function drillPress(k){
  if(!drillSess || drillSess.answered) return;
  if(k === 'back') drillSess.input = drillSess.input.slice(0, -1);
  else if(k === 'clear') drillSess.input = '';
  else if(drillSess.input.length < 24) drillSess.input += k;
  const d = document.getElementById('drill-display');
  if(d) d.innerHTML = drillSess.input ? escHtml(drillSess.input) : '<span class="drill-ph">答え</span>';
}

function drillHint(){
  const h = document.getElementById('drill-hint');
  if(!h) return;
  h.hidden = !h.hidden;
  if(!h.hidden) drillSess.hintShown = true;
}

function drillSubmit(giveUp){
  if(!drillSess || drillSess.answered) return;
  const it = drillCur(), g = it.g;
  if(!giveUp && !drillSess.input) return;
  const sec = (Date.now() - it.t0) / 1000;
  const ok = !giveUp && DRILL.check(g, drillSess.input);
  drillSess.answered = true;
  stopDrillTick();
  drillRecord(g, ok, sec);
  drillSess.results.push({theme:g.theme, ok, sec, hint:drillSess.hintShown, retry:!!it.retry});
  // 間違えたら、同じテーマ・同じ難易度を数字を変えて最後にもう一度（1回だけ）
  if(!ok && !it.retry) drillSess.queue.push({g:DRILL.make(g.theme, g.lv), retry:true});
  const L = drillLevel(g.lv);
  const zone = document.getElementById('drill-answer-zone');
  zone.innerHTML = `
    <div class="drill-verdict ${ok ? 'ok' : 'ng'}">
      <div class="drill-verdict-head">${ok ? '正解' : giveUp ? '答え' : '不正解'}
        <span class="drill-verdict-time${sec > L.target ? ' over' : ''}">${Math.round(sec)}秒 / 目標${L.target}秒</span></div>
      ${!ok && !giveUp ? `<div class="drill-your">あなたの答え：${escHtml(drillSess.input)}</div>` : ''}
      <div class="drill-ans">正解：<b>${escHtml(DRILL.ansText(g))}</b>${g.unit ? ' ' + escHtml(g.unit) : ''}</div>
    </div>
    <div class="drill-steps">
      <div class="drill-steps-title">解き方</div>
      <ol>${g.steps.map(s => `<li>${escHtml(s).replace(/\n/g, '<br>')}</li>`).join('')}</ol>
      <div class="drill-steps-hint"><b>公式</b>　${escHtml(drillTheme(g.theme).hint)}</div>
    </div>
    <button class="btn btn-primary drill-next" onclick="drillNext()">${drillSess.pos + 1 < drillSess.queue.length ? '次へ' : '結果を見る'}</button>`;
  const h = document.getElementById('drill-hint'); if(h) h.hidden = true;
  const tools = document.querySelector('.drill-tools'); if(tools) tools.style.display = 'none';
  zone.scrollIntoView({behavior:'smooth', block:'start'});
}

function drillNext(){
  if(!drillSess) return;
  drillSess.pos++;
  renderDrillQ();
  const el = document.getElementById('drill-layout');
  if(el) el.scrollIntoView({block:'start'});
}

function quitDrill(){
  stopDrillTick();
  if(drillSess && drillSess.results.length) renderDrillResult();
  else renderDrillHome();
}

function renderDrillResult(){
  stopDrillTick();
  const el = document.getElementById('drill-layout');
  const S = drillSess, L = drillLevel(S.lv);
  const first = S.results.filter(r => !r.retry);
  const ok = first.filter(r => r.ok).length;
  const okTimes = S.results.filter(r => r.ok).map(r => r.sec);
  const avg = okTimes.length ? okTimes.reduce((a, b) => a + b, 0) / okTimes.length : null;
  const fast = first.filter(r => r.ok && r.sec <= L.target).length;
  const byTheme = {};
  S.results.forEach(r => { const b = byTheme[r.theme] || (byTheme[r.theme] = {ok:0, n:0}); b.n++; if(r.ok) b.ok++; });
  const missed = Object.keys(byTheme).filter(k => byTheme[k].ok < byTheme[k].n);
  const nextLv = S.mode === 'theme' && drillSummary(S.themeId, S.lv).cleared && S.lv < 4 ? S.lv + 1 : null;
  drillSess = null;
  el.innerHTML = `
  <div class="drill-result">
    <div class="drill-result-score">${ok}<span>/${first.length}</span></div>
    <div class="drill-result-sub">${L.name}　初見の正解 ${ok}問・うち目標時間内 ${fast}問${avg !== null ? `　正解の平均 ${Math.round(avg)}秒（目標${L.target}秒）` : ''}</div>
    ${missed.length ? `<div class="study-sec-title">取りこぼしたテーマ</div>
      <div class="drill-grid">${missed.map(id => drillThemeCard(drillTheme(id))).join('')}</div>` : '<p class="drill-perfect">全問正解。次は時間を縮めるか、難易度を上げよう。</p>'}
    <div class="drill-result-acts">
      ${nextLv ? `<button class="btn btn-primary" onclick="setDrillLv(${nextLv});startDrill('theme','${S.themeId}')">${drillLevel(nextLv).name}に挑戦</button>` : ''}
      <button class="btn ${nextLv ? 'btn-secondary' : 'btn-primary'}" onclick="startDrill('${S.mode}'${S.themeId ? `,'${S.themeId}'` : ''})">同じ条件でもう一回</button>
      <button class="btn btn-secondary" onclick="renderDrillHome()">計算トップへ</button>
    </div>
  </div>`;
}

// ─── メモ（指で書ける計算用紙） ──────────────────────────────
function drillToggleMemo(forceOpen){
  const box = document.getElementById('drill-memo');
  if(!box) return;
  const open = forceOpen === true ? true : box.hidden;
  box.hidden = !open;
  if(drillSess) drillSess.memo = open;
  if(!open) return;
  const cv = document.getElementById('drill-canvas');
  const ratio = window.devicePixelRatio || 1;
  const w = box.clientWidth || 320, h = 220;
  cv.width = w * ratio; cv.height = h * ratio; cv.style.width = w + 'px'; cv.style.height = h + 'px';
  const ctx = cv.getContext('2d');
  ctx.scale(ratio, ratio);
  ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.strokeStyle = getComputedStyle(document.body).color || '#fff';
  let drawing = false;
  const pt = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  cv.onpointerdown = e => { drawing = true; cv.setPointerCapture(e.pointerId); const [x, y] = pt(e); ctx.beginPath(); ctx.moveTo(x, y); };
  cv.onpointermove = e => { if(!drawing) return; const [x, y] = pt(e); ctx.lineTo(x, y); ctx.stroke(); };
  cv.onpointerup = cv.onpointercancel = () => { drawing = false; };
}
function drillMemoClear(){
  const cv = document.getElementById('drill-canvas');
  if(cv) cv.getContext('2d').clearRect(0, 0, cv.width, cv.height);
}

// ─── キーボード（PC） ───────────────────────────────────────
document.addEventListener('keydown', e => {
  const pane = document.getElementById('tabcontent-drill');
  if(!pane || !pane.classList.contains('active') || !drillSess) return;
  if(e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
  if(drillSess.answered){ if(e.key === 'Enter'){ e.preventDefault(); drillNext(); } return; }
  const g = drillCur().g, keys = drillKeys(g);
  let k = e.key;
  if(k === 'Enter'){ e.preventDefault(); drillSubmit(); return; }
  if(k === 'Backspace'){ e.preventDefault(); drillPress('back'); return; }
  if(k === 'Escape'){ drillPress('clear'); return; }
  if(k === '-') k = '−';
  if(k === '*') k = '×';
  if(k === '/' && g.keys === 'rpn') k = '÷';
  if(k.length === 1) k = k.toUpperCase();
  if(keys.includes(k)){ e.preventDefault(); drillPress(k); }
});

// ─── タブ切替のフック ───────────────────────────────────────
(function hookDrillTab(){
  const _switchTab = switchTab;
  switchTab = function(t){
    const r = _switchTab.apply(this, arguments);
    if(t === 'drill' && hasFeature('drill')){
      const pane = document.getElementById('tabcontent-drill');
      if(pane && pane.classList.contains('active') && !drillSess) renderDrillHome();
    }
    return r;
  };
})();
