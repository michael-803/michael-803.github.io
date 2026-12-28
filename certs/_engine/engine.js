// ═══════════════════════════════════════════════════════════
//  AWS Study Deck — engine.js（資格非依存の共通エンジン）
//
//  このファイルは資格固有の情報を一切持たない。資格ごとの差分は
//  以下の2つから供給される。読み込み順は cert.js → data.js → engine.js。
//
//   ・window.CERT … cert.js。資格ID・表示名・保存先・機能トグル・
//                   弱点診断の処方箋・道場ラボ名
//   ・データ契約 … data.js。以下のグローバルを同名で定義すること
//                   SAMPLE / FC_CATS_DEF / QCAT / QQ / SCENARIO_Q /
//                   MULTI_Q / ORDER_Q / MATCH_Q / CHEATSHEETS
//
//  由来：CLF-C02版 app.js v6。詳細は ../CLAUDE.md 第II部を参照。
// ═══════════════════════════════════════════════════════════

// ─── 資格定義の正規化 ──────────────────────────────────────
// cert.js が無くても落ちないよう既定値で埋める。
const CERT = Object.assign({
  id:'unknown', name:'AWS Study Deck', doc:'notebook',
  prescriptions:{}, labNames:{}
}, window.CERT || {});

// 機能トグル。CLAUDE.md 第11節の機能マトリクスに対応する。
// 既定は「CLF-C02が持っていた機能を全部ON、新形式はOFF」。
CERT.features = Object.assign({
  flashcards:true, quiz:true, multi:true, scenario:true,
  weak:true, cheatsheet:true, mock:true, dojo:true,
  ordering:false, matching:false
}, (window.CERT || {}).features || {});

function hasFeature(k){ return CERT.features[k] === true; }

// ─── STATE ────────────────────────────────────────────────
let state = {
  customCards: {},                 // {カテゴリID: [{id,term,def}]}
  cardEdits: {},                   // { 'B0001': {term, def} } — 組み込みカードの上書き
  hiddenCards: [],                 // ['B0001', ...] — 論理削除された組み込みカード（復活可能）
  fcStats: {},                     // { cardId: {ok, ng} }
  fcTabState: {},                  // 旧形式（移行専用。以後はfcProgressを使う）
  fcProgress: {},                  // { '<catId|_all_|_weak_>': {orderIds,pos,shuffled,reverse,answeredIds} }
  fcLastKey: null,                 // 最後に見ていたビュー（起動時にそこへ復帰）
  quiz: {selectedCatId:null, session:null},
  quizStats: {answered:{}, wrong:[]},
  scenario: {selectedCatId:null, session:null},
  scenarioStats: {answered:{}, wrong:[]},
  multi: {selectedCatId:null, session:null},
  multiStats: {answered:{}, wrong:[]},
  multiQEdits: {},                 // { 'MS001': {q,o,a,n} } — 組み込み複数選択問題の上書き
  hiddenMultiQ: [],                // ['MS001', ...] — 論理削除された組み込み複数選択問題
  customMultiQ: [],                // ユーザーが追加した複数選択問題
  ordering: {selectedCatId:null, session:null},   // 順序問題（CLAUDE.md 14-2節）
  orderingStats: {answered:{}, wrong:[]},
  matching: {selectedCatId:null, session:null},   // マッチング問題（CLAUDE.md 14-2節）
  matchingStats: {answered:{}, wrong:[]},
  pseudo: {selectedCatId:null, session:null},     // 擬似言語（FE科目B。engine-pseudo.js）
  pseudoStats: {answered:{}, wrong:[]},
  resultCtx: null,
};

const FC_CATS = Object.keys(SAMPLE);

// カテゴリ安定ID ⇔ 表示名（現在の名称）の対応。
// customCards・activeCatの永続化はIDで行い、日本語名が変わっても崩れないようにする。
const CAT_NAME_TO_ID = {}; const CAT_ID_TO_NAME = {};
function rebuildCatMaps(){
  Object.keys(CAT_NAME_TO_ID).forEach(k=>{ delete CAT_NAME_TO_ID[k]; });
  Object.keys(CAT_ID_TO_NAME).forEach(k=>{ delete CAT_ID_TO_NAME[k]; });
  FC_CATS.length = 0; Object.keys(SAMPLE).forEach(k=>FC_CATS.push(k));
  FC_CATS_DEF.forEach(c=>{ CAT_NAME_TO_ID[c.name]=c.id; CAT_ID_TO_NAME[c.id]=c.name; });
}
rebuildCatMaps();
// Firestoreは "__xxx__" 形式のフィールド名を予約済みとして拒否するため、
// 単一アンダースコアの _all_ / _weak_ を使う（fcProgressのキーとして保存されるため）。
const CAT_ALL  = '_all_';
const CAT_WEAK = '_weak_';

// ─── 単語カード：データセット ──────────────────────────────
// カード: {id, cat(表示名), catId(安定ID), term, meaning}
// 組み込みカードには cardEdits（上書き）・hiddenCards（論理削除）を適用する
function buildCards(){
  const cards = [];
  FC_CATS_DEF.forEach(({id:catId, name})=>{
    (SAMPLE[name]||[]).forEach((c)=>{
      if((state.hiddenCards||[]).includes(c.id)) return;
      const ov = (state.cardEdits||{})[c.id];
      cards.push({id:c.id, cat:name, catId, term:(ov&&ov.term)||c.term, meaning:(ov&&ov.def)||c.def, builtin:true});
    });
    (state.customCards[catId]||[]).forEach(c=>{
      cards.push({id:`c::${c.id}`, cat:name, catId, term:c.term, meaning:c.def, builtin:false, rawId:c.id});
    });
  });
  return cards;
}
function cardById(id){ return deck.find(c=>c.id===id) || buildCards().find(c=>c.id===id); }

// ─── 単語カード：セッション状態 ────────────────────────────
// currentKey: カテゴリID or CAT_ALL('全カテゴリ') or CAT_WEAK('苦手のみ')
let currentKey = CAT_ALL;
let reverseMode = false;
let deck = [];
let order = [];
let pos = 0;
let flipped = false;

const stats = new Proxy({}, {   // stats[card.id] → state.fcStats へ透過
  get(_, k){ return state.fcStats[k]; },
  set(_, k, v){ state.fcStats[k] = v; return true; },
  has(_, k){ return k in state.fcStats; },
});

function currentCards(){ return buildCards(); }
function isWeak(card){
  const s = stats[card.id];
  return s && s.ng > s.ok;
}
function weakCount(){
  return currentCards().filter(isWeak).length;
}

// ─── カテゴリ複数選択（CLAUDE.md 14-3節） ───────────────────
// fcProgress のキー設計。1件だけ選んだときは現行キーとまったく同じに
// なるため、既存の学習進捗がそのまま引き継がれる。
//   0件 → '_all_' ／ 1件 → そのカテゴリID ／ 2件以上 → 'm:' + ソート済みIDを'+'連結
// IDをソートしてから連結するので、選ぶ順番が違っても同じキーになる（進捗が分裂しない）。
// Firestoreの予約語（'__x__'形式）を避けるため、接頭辞は単一アンダースコアのまま。
const MULTI_PREFIX = 'm:';
const MAX_MULTI_PROGRESS = 10;   // 'm:'キーの保持上限。9カテゴリなら組み合わせは最大511通りある

function isMultiKey(key){ return typeof key === 'string' && key.startsWith(MULTI_PREFIX); }

// キー → カテゴリID配列。全カテゴリ・苦手のみは空配列を返す。
function catsFromKey(key){
  if(isMultiKey(key)) return key.slice(MULTI_PREFIX.length).split('+').filter(Boolean);
  if(key === CAT_ALL || key === CAT_WEAK) return [];
  return [key];
}
// カテゴリID配列 → キー。存在しないIDは捨てる（カテゴリ定義が変わっても壊れない）
function keyFromCats(cats){
  const uniq = [...new Set(cats)].filter(id => CAT_ID_TO_NAME[id]).sort();
  if(uniq.length === 0) return CAT_ALL;
  if(uniq.length === 1) return uniq[0];
  return MULTI_PREFIX + uniq.join('+');
}

// 保存されているキーが、現在の資格のカテゴリ定義と食い違っていないか確かめる。
// 資格をまたいで紛れ込んだキーや、カテゴリ定義を変えた後の古いキーを弾く。
// これが無いと、存在しないカテゴリを復元して「0枚」の画面になってしまう。
function sanitizeKey(key){
  if(key === CAT_ALL || key === CAT_WEAK) return key;
  const cats = catsFromKey(key).filter(id => CAT_ID_TO_NAME[id]);
  return cats.length ? keyFromCats(cats) : CAT_ALL;
}

// 現在の資格に存在しないカテゴリを含む進捗を捨てる（起動時に一度だけ）
function pruneUnknownProgress(){
  const prog = state.fcProgress || {};
  let changed = false;
  Object.keys(prog).forEach(k=>{
    if(k === CAT_ALL || k === CAT_WEAK) return;
    const cats = catsFromKey(k);
    if(!cats.length || !cats.every(id => CAT_ID_TO_NAME[id])){ delete prog[k]; changed = true; }
  });
  if(state.fcLastKey){
    const fixed = sanitizeKey(state.fcLastKey);
    if(fixed !== state.fcLastKey){ state.fcLastKey = fixed; changed = true; }
  }
  return changed;
}

// 'm:'キーが際限なく増えないよう、最終利用が古いものから削除する。
// 単一カテゴリ・_all_・_weak_ は削除対象にしない。
function pruneMultiProgress(){
  const prog = state.fcProgress || {};
  const keys = Object.keys(prog).filter(isMultiKey);
  if(keys.length <= MAX_MULTI_PROGRESS) return false;
  keys.sort((a,b) => (prog[b].usedAt||0) - (prog[a].usedAt||0));   // 新しい順に並べ
  keys.slice(MAX_MULTI_PROGRESS).forEach(k => { delete prog[k]; }); // 溢れた分を捨てる
  return true;
}

// ─── デッキ計算（キー単位：カテゴリ / 複数カテゴリ / 全カテゴリ / 苦手のみ） ─
function computeDeck(key){
  const all = currentCards();
  if(key === CAT_WEAK) return all.filter(isWeak);
  if(key === CAT_ALL)  return all;
  const cats = new Set(catsFromKey(key));
  return all.filter(c => cats.has(c.catId));
}

// ─── キーごとの進捗（カテゴリ別・確定仕様） ────────────────
function getProgress(key){
  if(!state.fcProgress) state.fcProgress = {};
  if(!state.fcProgress[key]){
    state.fcProgress[key] = { orderIds:[], pos:0, shuffled:false, reverse:false, answeredIds:[] };
  }
  return state.fcProgress[key];
}
function persistProgress(){
  const prog = getProgress(currentKey);
  prog.orderIds = order.map(i => deck[i] ? deck[i].id : null).filter(Boolean);
  prog.pos = pos;
  prog.reverse = reverseMode;
  state.fcLastKey = currentKey;
  save();
}
// 一枚「わかる/わからない」を押すたびに記録。デッキ全問に答えたら自動リセット（確定仕様）
function markAnswered(cardId){
  const prog = getProgress(currentKey);
  if(!prog.answeredIds.includes(cardId)) prog.answeredIds.push(cardId);
  if(deck.length > 0 && prog.answeredIds.length >= deck.length){
    prog.answeredIds = [];
  }
}

function selectView(key){
  if(key === currentKey) return;
  persistProgress();
  enterKey(key);
}
function toggleWeakView(){
  selectView(currentKey === CAT_WEAK ? CAT_ALL : CAT_WEAK);
}

// ─── カテゴリ選択の操作（CLAUDE.md 14-3節） ──────────────────
// スマホではカテゴリチップが6段・233pxを占め、カードと「わかる／わからない」が
// 画面外へ押し出されてしまう。そこで狭い画面では折りたたみ、見出しをタップして
// 開く形にする（PCでは常に開いたまま。CSS側で出し分ける）。
let catPickerOpen = false;
function toggleCatPicker(){ catPickerOpen = !catPickerOpen; renderFc(); }

// チップを押したとき：そのカテゴリの選択を入れる／外す
function toggleCatSelection(catId){
  const cats = new Set(catsFromKey(currentKey));
  if(cats.has(catId)) cats.delete(catId); else cats.add(catId);
  selectView(keyFromCats([...cats]));
}
// 選択をすべて解除（＝全カテゴリに戻す）
function clearCatSelection(){ selectView(CAT_ALL); }

function enterKey(key){
  currentKey = key;
  const prog = getProgress(key);
  prog.usedAt = Date.now();            // LRU剪定の判定に使う
  if(isMultiKey(key)) pruneMultiProgress();
  deck = computeDeck(key);
  reverseMode = !!prog.reverse;

  const idToIndex = {};
  deck.forEach((c, i) => { idToIndex[c.id] = i; });
  let restored = (prog.orderIds||[]).map(id => idToIndex[id]).filter(i => i !== undefined);
  const already = new Set(restored);
  deck.forEach((c, i) => { if(!already.has(i)) restored.push(i); });  // 新規カードは末尾へ
  order = restored;
  pos = Math.min(prog.pos || 0, Math.max(order.length - 1, 0));
  flipped = false;
  renderFc();
}

// ─── シャッフルのトグル化（2026-08-24 仕様変更・CLAUDE.md 29節） ──────
// 押しても進捗（今いる位置）を失わない。
//   すでに通過したカード … 順番も位置もそのまま据え置く
//   これから出るカード   … OFF→ON でシャッフル／ON→OFF で本来の順に戻す
//   そのうち回答済みのもの … 後ろへ回す（未回答を先に出す）
// pos は動かさないので、カウンタは 61/151 のように続きから進む。
//
// 旧仕様は「未回答を全部シャッフルして pos=0 へ」だったが、
// ←→ でめくっていただけのカードは未回答扱いのため、
// シャッフルを押すと全体が混ざって1枚目に戻ってしまっていた。
function toggleShuffle(){
  if(deck.length === 0) return;
  const prog = getProgress(currentKey);
  const answeredSet = new Set(prog.answeredIds || []);
  const naturalOrder = deck.map((_, i) => i);

  const head  = order.slice(0, pos);   // 通過済み（進捗）。触らない
  const ahead = order.slice(pos);      // これから出るぶん

  // 残りが実質ない＝一周した。次の周として全体を組み直す
  if(ahead.length <= 1){
    order = prog.shuffled ? naturalOrder.slice() : shuffled(naturalOrder.slice());
    prog.shuffled = !prog.shuffled;
    prog.answeredIds = [];
    pos = 0; flipped = false;
    persistProgress();
    renderFc();
    toast(ico('repeat')+' 一周しました！最初から出題します');
    return;
  }

  // これから出るぶんを「未回答 → 回答済み」に分ける
  let rest, done;
  if(!prog.shuffled){
    rest = shuffled(ahead.filter(i => !answeredSet.has(deck[i].id)));
    done = ahead.filter(i => answeredSet.has(deck[i].id));
    prog.shuffled = true;
    toast(ico('shuffle')+' 残り'+rest.length+'枚をシャッフルしました');
  } else {
    const aheadSet = new Set(ahead);
    const natural  = naturalOrder.filter(i => aheadSet.has(i));   // 本来の並びに戻す
    rest = natural.filter(i => !answeredSet.has(deck[i].id));
    done = natural.filter(i =>  answeredSet.has(deck[i].id));
    prog.shuffled = false;
    toast('残り'+rest.length+'枚を順番どおりに戻しました');
  }

  order = head.concat(rest, done);
  flipped = false;                     // pos はそのまま＝進捗を維持する
  persistProgress();
  renderFc();
}

// Fisher-Yates。配列をその場で混ぜて返す
function shuffled(arr){
  for(let i = arr.length - 1; i > 0; i--){
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// ─── ナビゲーション ───────────────────────────────────────
function fcNext(){ if(deck.length === 0) return; pos = (pos + 1) % deck.length; flipped = false; persistProgress(); renderFc(); }
function fcPrev(){ if(deck.length === 0) return; pos = (pos - 1 + deck.length) % deck.length; flipped = false; persistProgress(); renderFc(); }
// e を受け取るのは、長い文章をスクロールするためにスクロールバーを
// クリックしたときにカードがめくれてしまうのを避けるため。
// スクロールバーの領域（要素の表示幅より右）でのクリックだけ無視する。
function fcFlip(e){
  if(e && e.target && (e.target.classList.contains('study-term') ||
                       e.target.classList.contains('study-definition'))){
    const el = e.target;
    if(el.scrollHeight > el.clientHeight && e.offsetX >= el.clientWidth) return;
  }
  if(deck.length === 0) return;
  flipped = !flipped;
  const cardEl = document.getElementById('fc-card');
  if(cardEl) cardEl.classList.toggle('flipped', flipped);
  syncKnowButtons();
}
function syncKnowButtons(){
  const ok = document.getElementById('btn-know-ok');
  const ng = document.getElementById('btn-know-ng');
  // 2026-12-15：めくらずに判定してもよい（スワイプと同じ）。ボタンは常に押せる
  if(ok) ok.disabled = false;
  if(ng) ng.disabled = false;
}

// ─── 苦手克服時：1枚だけその場で取り除く（仕様書準拠） ───
function removeCurrentCardFromDeck(){
  if(deck.length === 0) return;
  const oldDeck = deck;
  const removedId = oldDeck[order[pos]].id;

  const newDeck = oldDeck.filter(c => c.id !== removedId);
  const idToNewIndex = {};
  newDeck.forEach((c, i) => { idToNewIndex[c.id] = i; });

  const newOrder = order
    .filter((_, i) => i !== pos)
    .map(deckIdx => idToNewIndex[oldDeck[deckIdx].id]);

  deck = newDeck;
  order = newOrder;
  if(order.length === 0){ pos = 0; }
  else if(pos >= order.length){ pos = 0; }
  // それ以外は pos を変えない → 次のカードが繰り上がって同じ位置に来る
}

// ─── わかる / わからない ───────────────────────────────────
function markKnow(didKnow){
  if(deck.length === 0 || !flipped) return;
  const card = deck[order[pos]];
  if(!stats[card.id]) stats[card.id] = { ok:0, ng:0 };
  if(didKnow) stats[card.id].ok++; else stats[card.id].ng++;
  if(didKnow) fcRound.ok++; else fcRound.ng++;
  const wasLast = pos === order.length - 1;

  markAnswered(card.id);

  const stillWeak = stats[card.id].ng > stats[card.id].ok;
  if(currentKey === CAT_WEAK && didKnow && !stillWeak){
    removeCurrentCardFromDeck();
    flipped = false;
    persistProgress();
    renderFc();
    toast(ico('confetti')+' 苦手を克服！リストから外れました');
  } else if(wasLast && currentKey !== CAT_WEAK && fcView === 'study'){
    // 1周終わり：まとめを出す。次に始めるときは1枚目から
    pos = 0; flipped = false;
    persistProgress();
    fcView = 'done';
    renderFc();
  } else {
    fcNext();
  }
}

// ─── 単語帳「その他の操作」メニュー（⋮） ─────────────────────
function toggleFcMenu(){
  const m = document.getElementById('fc-menu');
  const b = document.getElementById('fc-menu-btn');
  if(!m) return;
  const open = !m.classList.contains('open');
  m.classList.toggle('open', open);
  if(b) b.setAttribute('aria-expanded', String(open));
}
function closeFcMenu(){
  const m = document.getElementById('fc-menu');
  const b = document.getElementById('fc-menu-btn');
  if(m) m.classList.remove('open');
  if(b) b.setAttribute('aria-expanded', 'false');
}
document.addEventListener('click', e=>{
  const wrap = document.getElementById('fc-menu-wrap');
  if(wrap && !wrap.contains(e.target)) closeFcMenu();
});

// ─── 出題方向トグル ───────────────────────────────────────
function toggleReverse(){
  reverseMode = !reverseMode;
  flipped = false;
  persistProgress();
  renderFc();
  toast(reverseMode ? '意味 → 用語 モード' : '用語 → 意味 モード');
}

// ─── 左右スワイプ（2026-12-15 追加・12-16 作り直し） ─────────────────────
// カードを指で左右に払うと判定する（右＝わかる、左＝わからない）。Quizlet と同じ向き。
//   ・指が触れている間はカードが指についてくる。押さえたまま止めても、戻しても離すまで判定しない
//   ・離したとき：カード幅の 28% 以上動いていれば確定。または 40px 以上を勢いよく払っていれば確定
//   ・確定しなければ元の位置へ戻る。ドラッグの後の click（＝めくる）は打ち消す
// ★ iPhone の Safari は、Pointer Events で横に動かすと途中で pointercancel を送ってくる
//   （touch-action:pan-y でも方向を固定してくれない。WebKit bug 203335・232545）。
//   これで「触れると一瞬動いてすぐ戻る」になっていた。指は Touch Events で受け、
//   横と分かった時点から touchmove を preventDefault してブラウザに渡さない。マウスだけ Pointer Events。
// el … 動かす要素（めくる 3D 回転とは別の、外側の箱）。opts.onSwipe(+1|-1)・opts.enabled()
function attachSwipe(el, opts){
  if(!el || el._swipe) return;
  el._swipe = true;
  const LOCK = 8, RATIO = 0.28, FLICK_PX = 40, FLICK_V = 0.45;
  let active = false, sx = 0, sy = 0, dx = 0, dy = 0, axis = null, lastX = 0, lastT = 0, v = 0, armed = 0, busy = false, suppress = false, mouseId = null;
  const tagL = el.querySelector('.swipe-tag.left'), tagR = el.querySelector('.swipe-tag.right');
  const paint = () => {
    const w = el.offsetWidth || 300, k = Math.max(-1, Math.min(1, dx / (w * RATIO)));
    el.style.transform = `translate3d(${dx}px,${Math.max(-30, Math.min(30, dy * 0.15))}px,0) rotate(${dx / w * 12}deg)`;
    if(tagR) tagR.style.opacity = k > 0 ? Math.min(1, k * 1.2) : 0;
    if(tagL) tagL.style.opacity = k < 0 ? Math.min(1, -k * 1.2) : 0;
    el.classList.toggle('swipe-ok', k >= 1);
    el.classList.toggle('swipe-ng', k <= -1);
    const now = k >= 1 ? 1 : k <= -1 ? -1 : 0;
    if(now && now !== armed && navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)){ try{ navigator.vibrate(8); }catch(e){} }
    armed = now;
  };
  const reset = () => {
    el.style.transition = 'transform .28s cubic-bezier(.2,.9,.3,1.15)';
    el.style.transform = '';
    if(tagL) tagL.style.opacity = 0; if(tagR) tagR.style.opacity = 0;
    el.classList.remove('swipe-ok', 'swipe-ng', 'dragging');
    armed = 0;
  };
  const canStart = target => !busy && (!opts.enabled || opts.enabled()) && !target.closest('button, a, input, textarea, select');
  const begin = (x, y) => {
    active = true; sx = lastX = x; sy = y; lastT = performance.now();
    dx = dy = 0; v = 0; axis = null;
    el.style.transition = 'none';
  };
  // 動いた。横と決まったら true（呼び出し側で preventDefault する）
  const move = (x, y) => {
    if(!active) return false;
    dx = x - sx; dy = y - sy;
    if(!axis){
      if(Math.abs(dx) < LOCK && Math.abs(dy) < LOCK) return Math.abs(dx) > Math.abs(dy); // 決まる前も横寄りならブラウザに渡さない
      axis = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
      if(axis === 'y'){ active = false; return false; }      // 縦はスクロールに譲る
      el.classList.add('dragging');
    }
    const now = performance.now();
    if(now - lastT > 0) v = v * 0.3 + ((x - lastX) / (now - lastT)) * 0.7;
    lastX = x; lastT = now;
    paint();
    return true;
  };
  const finish = (cancelled) => {
    if(!active) return;
    active = false;
    if(axis !== 'x') return;
    suppress = true; setTimeout(() => { suppress = false; }, 400);
    const w = el.offsetWidth || 300;
    const recent = performance.now() - lastT < 100 ? v : 0;   // 止めてから離したら勢いは無し
    let dir = 0;
    if(!cancelled){
      if(Math.abs(dx) >= w * RATIO) dir = Math.sign(dx);
      else if(Math.abs(dx) >= FLICK_PX && Math.abs(recent) >= FLICK_V && Math.sign(recent) === Math.sign(dx)) dir = Math.sign(dx);
    }
    if(!dir){ reset(); return; }
    busy = true;
    el.classList.remove('dragging');
    el.style.transition = 'transform .22s ease-out, opacity .22s ease-out';
    el.style.transform = `translate3d(${dir * (window.innerWidth + w)}px,${dy * 0.3}px,0) rotate(${dir * 20}deg)`;
    el.style.opacity = '0';
    setTimeout(() => { busy = false; opts.onSwipe(dir); }, 200);
  };

  // 指（iPhone・Android）
  el.addEventListener('touchstart', e => {
    if(e.touches.length !== 1){ if(active){ finish(true); } return; }
    if(!canStart(e.target)) return;
    begin(e.touches[0].clientX, e.touches[0].clientY);
  }, {passive:true});
  el.addEventListener('touchmove', e => {
    if(!active || e.touches.length !== 1) return;
    if(move(e.touches[0].clientX, e.touches[0].clientY) && e.cancelable) e.preventDefault();
  }, {passive:false});
  el.addEventListener('touchend', e => { if(e.touches.length === 0) finish(false); });
  el.addEventListener('touchcancel', () => finish(true));

  // マウス（PC）。指のときは Touch Events に任せる
  el.addEventListener('pointerdown', e => {
    if(e.pointerType !== 'mouse' || e.button !== 0 || !canStart(e.target)) return;
    mouseId = e.pointerId; begin(e.clientX, e.clientY);
  });
  el.addEventListener('pointermove', e => {
    if(e.pointerType !== 'mouse' || e.pointerId !== mouseId) return;
    if(move(e.clientX, e.clientY)){ try{ el.setPointerCapture(mouseId); }catch(err){} e.preventDefault(); }
  });
  el.addEventListener('pointerup', e => { if(e.pointerId === mouseId){ mouseId = null; finish(false); } });
  el.addEventListener('pointercancel', e => { if(e.pointerId === mouseId){ mouseId = null; finish(true); } });
  // ドラッグ直後の click（めくる）を打ち消す
  el.addEventListener('click', e => { if(suppress){ e.stopPropagation(); e.preventDefault(); suppress = false; } }, true);
}

// ─── わかる／わからない（ボタン・スワイプ・キー共通）と「1つ戻す」 ─────
// 戻すために、記録する前の状態を丸ごと控えておく（今日の学習の間隔反復・学習ログも含む）。
let fcHistory = [];
function fcSnapshot(){
  const card = deck[order[pos]];
  if(!card) return null;
  const dayKey = (typeof studyDayStr === 'function' && typeof studyDay === 'function') ? studyDayStr(studyDay()) : null;
  const copy = v => v === undefined ? undefined : JSON.parse(JSON.stringify(v));
  return {
    key: currentKey, cardId: card.id,
    stat: copy(state.fcStats[card.id]),
    srs: copy((state.srs || {})['fc:' + card.id]),
    dayKey, log: dayKey ? copy((state.studyLog || {})[dayKey]) : undefined,
    prog: copy(getProgress(currentKey)),
    deckIds: deck.map(c => c.id), order: order.slice(), pos, round: Object.assign({}, fcRound),
  };
}
function fcAnswer(didKnow){
  if(fcView !== 'study' || deck.length === 0) return;
  const snap = fcSnapshot();
  flipped = true;              // スワイプはめくらずに判定してよい
  markKnow(didKnow);           // 今日の学習の間隔反復もここで相乗りして記録される
  if(snap){ fcHistory.push(snap); if(fcHistory.length > 30) fcHistory.shift(); }
  syncUndoButton();
}
function fcUndo(){
  const h = fcHistory.pop();
  if(!h){ return; }
  const restore = (obj, k, v) => { if(v === undefined) delete obj[k]; else obj[k] = v; };
  restore(state.fcStats, h.cardId, h.stat);
  if(state.srs) restore(state.srs, 'fc:' + h.cardId, h.srs);
  if(h.dayKey && state.studyLog) restore(state.studyLog, h.dayKey, h.log);
  state.fcProgress[h.key] = h.prog;
  currentKey = h.key;
  const byId = {}; buildCards().forEach(c => { byId[c.id] = c; });
  deck = h.deckIds.map(id => byId[id]).filter(Boolean);
  order = h.order; pos = h.pos; fcRound = h.round;
  reverseMode = !!h.prog.reverse;
  flipped = false; fcView = 'study';
  persistProgress();
  renderFc();
  toast(ico('repeat') + ' 1枚戻しました');
}
function syncUndoButton(){
  const b = document.getElementById('fc-undo');
  if(b) b.disabled = !fcHistory.length;
}

// ─── 単語帳：範囲を選ぶ画面 → 単語帳だけの画面（2026-12-15・Quizlet 型） ─────
// 以前は1画面にカテゴリのチップ・苦手・メニュー・カードを全部並べていて、
// スマホではカードまでが遠く、ごちゃごちゃしていた。
//   'pick'  … 範囲（カテゴリ／苦手だけ）と出し方を選ぶ。カードは出さない
//   'study' … カードとわかる／わからないだけ。✕で範囲選びへ戻る
//   'done'  … 1周終わったときのまとめ
let fcView = 'pick';
let fcPick = null;        // 選んでいるカテゴリID（Set）。null＝まだ触っていない → 前回の範囲を初期値に
let fcPickWeak = false;   // 「苦手だけ」を選んでいるか
let fcPickShuffle = null; // シャッフルするか（null＝前回の設定）
let fcRound = {ok:0, ng:0};

function fcPickInit(){
  if(fcPick) return;
  fcPickWeak = currentKey === CAT_WEAK;
  fcPick = new Set(fcPickWeak ? [] : catsFromKey(currentKey));
}
function fcPickKey(){ return fcPickWeak ? CAT_WEAK : keyFromCats([...fcPick]); }
function fcTogglePickCat(catId){
  fcPickInit();
  fcPickWeak = false;
  if(fcPick.has(catId)) fcPick.delete(catId); else fcPick.add(catId);
  renderFc();
}
function fcPickAll(){ fcPickInit(); fcPickWeak = false; fcPick.clear(); renderFc(); }
function fcPickWeakOnly(){ fcPickInit(); fcPickWeak = !fcPickWeak; renderFc(); }
function fcSetReverse(v){
  const key = fcPickKey();
  getProgress(key).reverse = !!v;
  if(key === currentKey) reverseMode = !!v;
  save(); renderFc();
}
function fcSetShuffle(v){ fcPickShuffle = !!v; renderFc(); }

// 選んだ範囲で始める。resume=true なら前回の続きから、false なら1枚目から
function fcStart(resume){
  fcPickInit();
  const key = fcPickKey();
  persistProgress();
  const prog = getProgress(key);
  const wantShuffle = fcPickShuffle === null ? !!prog.shuffled : fcPickShuffle;
  if(!resume){
    prog.pos = 0;
    prog.answeredIds = [];
    prog.shuffled = wantShuffle;
    const d = computeDeck(key);
    prog.orderIds = (wantShuffle ? shuffled(d.slice()) : d).map(c => c.id);
  }
  fcRound = {ok:0, ng:0};
  fcHistory = [];
  fcView = 'study';
  enterKey(key);   // 中で renderFc() する
  persistProgress();
  const pane = document.getElementById('tabcontent-fc');
  if(pane) pane.scrollIntoView({block:'start'});
}
function fcBackToPicker(){
  if(fcView === 'study') persistProgress();
  fcView = 'pick';
  fcPick = null; fcPickShuffle = null;
  renderFc();
}

function fcRangeName(key){
  if(key === CAT_WEAK) return '苦手だけ';
  if(key === CAT_ALL) return '全カテゴリ';
  return catsFromKey(key).map(id => CAT_ID_TO_NAME[id]).join('・');
}

function renderFcPicker(el){
  fcPickInit();
  const all = currentCards();
  const key = fcPickKey();
  const n = computeDeck(key).length;
  const prog = (state.fcProgress || {})[key];
  const canResume = prog && prog.pos > 0 && (prog.orderIds || []).length && n > 1;
  const rev = !!(prog && prog.reverse);
  const shuf = fcPickShuffle === null ? !!(prog && prog.shuffled) : fcPickShuffle;
  const wc = weakCount();
  const hiddenCount = (state.hiddenCards || []).length;
  const anyCat = fcPick.size > 0;

  const rows = FC_CATS_DEF.map(c => {
    const cards = all.filter(x => x.catId === c.id);
    const tried = cards.filter(x => stats[x.id]);
    const known = tried.filter(x => stats[x.id].ok > stats[x.id].ng).length;
    const weak  = tried.filter(x => stats[x.id].ng > stats[x.id].ok).length;
    const on = !fcPickWeak && fcPick.has(c.id);
    const pct = v => cards.length ? (v / cards.length * 100) : 0;
    return `<button class="fcp-row${on ? ' on' : ''}" onclick="fcTogglePickCat('${escAttr(c.id)}')" aria-pressed="${on}">
      <span class="fcp-check">${on ? '✓' : ''}</span>
      <span class="fcp-name">${escHtml(c.name)}</span>
      <span class="fcp-count">${cards.length}枚</span>
      <span class="fcp-bar" aria-hidden="true"><i class="k" style="width:${pct(known)}%"></i><i class="w" style="width:${pct(weak)}%"></i></span>
      <span class="fcp-sub">覚えた ${known}${weak ? `・苦手 ${weak}` : ''}</span>
    </button>`;
  }).join('');

  const formCatDefault = fcPick.size ? [...fcPick].sort()[0] : FC_CATS_DEF[0].id;
  el.innerHTML = `
  <div class="fc-player fcp">
    <div class="fcp-head">
      <div class="fcp-title">単語帳</div>
      <div class="fcp-total">${all.length}枚</div>
    </div>

    <div class="fcp-sec">範囲を選ぶ</div>
    <div class="fcp-quick">
      <button class="fcp-chip${!fcPickWeak && !anyCat ? ' on' : ''}" onclick="fcPickAll()">全カテゴリ（${all.length}）</button>
      <button class="fcp-chip weak${fcPickWeak ? ' on' : ''}" onclick="fcPickWeakOnly()" ${wc ? '' : 'disabled'}>${ico('flame')} 苦手だけ（${wc}）</button>
    </div>
    <div class="fcp-list${fcPickWeak ? ' dim' : ''}">${rows}</div>
    <div class="fcp-hint">カテゴリはいくつでも選べます。何も選ばなければ全カテゴリ。</div>

    <div class="fcp-sec">出し方</div>
    <div class="fcp-opts">
      <div class="fcp-seg" role="group" aria-label="出題の向き">
        <button class="${rev ? '' : 'on'}" onclick="fcSetReverse(false)">用語 → 意味</button>
        <button class="${rev ? 'on' : ''}" onclick="fcSetReverse(true)">意味 → 用語</button>
      </div>
      <div class="fcp-seg" role="group" aria-label="順番">
        <button class="${shuf ? '' : 'on'}" onclick="fcSetShuffle(false)">順番どおり</button>
        <button class="${shuf ? 'on' : ''}" onclick="fcSetShuffle(true)">${ico('shuffle')} シャッフル</button>
      </div>
    </div>

    <div class="fcp-start">
      ${canResume ? `<button class="btn btn-primary" onclick="fcStart(true)">続きから（${Math.min(prog.pos + 1, n)} / ${n}）</button>
        <button class="btn btn-secondary" onclick="fcStart(false)">最初から始める</button>`
      : `<button class="btn btn-primary" onclick="fcStart(false)" ${n ? '' : 'disabled'}>${n ? `${n}枚で始める` : 'カードがありません'}</button>`}
      <div class="fcp-range">${escHtml(fcRangeName(key))}</div>
    </div>

    <div class="fcp-links">
      <button class="card-action-btn" onclick="openAddForm()">${ico('plus')} カードを追加</button>
      <button class="card-action-btn" onclick="openBulkForm()">${ico('card-stack')} まとめて追加</button>
      <button class="card-action-btn" onclick="openHiddenCards()">${ico('archive')} 非表示（${hiddenCount}）</button>
    </div>
    ${fcFormsHtml(formCatDefault)}
  </div>`;
}

function renderFcDone(el){
  const total = fcRound.ok + fcRound.ng;
  const wc = weakCount();
  el.innerHTML = `
  <div class="fc-player fcp-done">
    <div class="fcp-done-title">1周しました</div>
    <div class="fcp-done-range">${escHtml(fcRangeName(currentKey))}・${deck.length}枚</div>
    <div class="fcp-done-nums">
      <div><b style="color:var(--ok)">${fcRound.ok}</b><span>わかる</span></div>
      <div><b style="color:var(--ng)">${fcRound.ng}</b><span>わからない</span></div>
    </div>
    ${total < deck.length ? `<div class="fcp-hint" style="text-align:center">答えずに飛ばしたカードは数えていません</div>` : ''}
    <div class="fcp-start">
      ${wc ? `<button class="btn btn-primary" onclick="fcPick=new Set();fcPickWeak=true;fcPickShuffle=true;fcStart(false)">${ico('flame')} 苦手だけ復習（${wc}枚）</button>` : ''}
      <button class="btn ${wc ? 'btn-secondary' : 'btn-primary'}" onclick="fcPickInit();fcStart(false)">もう1周</button>
      <button class="btn btn-secondary" onclick="fcBackToPicker()">範囲を選び直す</button>
    </div>
  </div>`;
}

// ─── 単語帳レンダリング ───────────────────────────────────
function renderFc(){
  const el = document.getElementById('fc-container');
  if(!el) return;
  if(fcView === 'pick'){ renderFcPicker(el); return; }
  if(fcView === 'done'){ renderFcDone(el); return; }
  renderFcStudy(el);
  attachSwipe(document.getElementById('fc-swipe'), {
    enabled: () => fcView === 'study' && deck.length > 0,
    onSwipe: dir => fcAnswer(dir > 0),
  });
}
function renderFcStudy(el){
  const wc = weakCount();
  const hiddenCount = (state.hiddenCards||[]).length;
  const prog = getProgress(currentKey);
  const total = deck.length;
  const card = total ? deck[order[pos]] : null;
  const s = card ? (stats[card.id] || {ok:0, ng:0}) : null;

  // ─── カテゴリチップ（CLAUDE.md 14-3節：複数選択） ───────────
  // チップは常にチェックボックスとして振る舞う。タップするたびに、その
  // カテゴリを出題対象に入れる／外す。組み合わせは自由で個数の制限もない
  // （例：AIサービス群＋責任あるAI の2つだけを出題する）。
  //
  // モード切り替え式にしていた時期があるが、「複数選択」ボタンを先に押す
  // 必要があることに気づけず、機能していないように見えるため廃止した。
  const selectedCats = new Set(catsFromKey(currentKey));

  const chips = [{id:CAT_ALL, name:'全カテゴリ'}, ...FC_CATS_DEF].map(c=>{
    // 「全カテゴリ」は選択をすべて解除するボタンとして働く
    if(c.id === CAT_ALL){
      return `<button class="tag-btn${currentKey===CAT_ALL?' selected':''}" onclick="selectView('${escAttr(CAT_ALL)}')">${escHtml(c.name)}</button>`;
    }
    const active = selectedCats.has(c.id);
    return `<button class="tag-btn${active?' selected':''}" onclick="toggleCatSelection('${escAttr(c.id)}')">${active?'☑':'☐'} ${escHtml(c.name)}</button>`;
  }).join('');

  const multiBar = `
    <div class="fc-multi-bar${catPickerOpen?' open':''}">
      ${selectedCats.size === 0
        ? `<span class="fc-multi-count">カテゴリはいくつでも組み合わせられます</span>`
        : `<span class="fc-multi-count"><strong>${selectedCats.size}</strong> カテゴリ・<strong>${deck.length}</strong> 枚を出題中</span>
           <button class="btn-icon" onclick="clearCatSelection()">選択を解除</button>`}
    </div>`;

  // スマホ用の折りたたみ見出し。今なにを選んでいるかを畳んだ状態でも示す。
  const catSummaryText = selectedCats.size === 0
    ? `全カテゴリ（${deck.length}枚）`
    : `${[...selectedCats].map(id=>CAT_ID_TO_NAME[id]).join('・')}（${deck.length}枚）`;
  const catSummary = `
    <button class="fc-cat-summary" onclick="toggleCatPicker()" aria-expanded="${catPickerOpen}">
      <span>${ico('folder')} カテゴリ</span>
      <span class="fc-cat-current">${escHtml(catSummaryText)}</span>
      <span class="fc-cat-caret">${catPickerOpen?'▲':'▼'}</span>
    </button>`;

  const front = card ? (reverseMode ? card.meaning : card.term) : '';
  const back  = card ? (reverseMode ? card.term : card.meaning) : '';
  const frontIsLong = reverseMode;
  const isWeakView = currentKey === CAT_WEAK;
  // 追加フォームの既定カテゴリ。複数選択中は先頭のカテゴリを既定にする。
  const formCatDefault = selectedCats.size ? [...selectedCats].sort()[0] : FC_CATS_DEF[0].id;

  el.innerHTML = `
  <div class="fc-player fc-study">
    <div class="fcs-top">
      <button class="btn-icon fcs-close" onclick="fcBackToPicker()" aria-label="範囲選びに戻る">✕</button>
      <div class="fcs-range">${escHtml(fcRangeName(currentKey))}</div>
      <div class="fc-menu-wrap" id="fc-menu-wrap">
        <button class="btn-icon" onclick="toggleFcMenu()" id="fc-menu-btn" aria-haspopup="true" aria-expanded="false" aria-label="その他の操作">${ico('more')}</button>
        <div class="fc-menu" id="fc-menu" role="menu">
          <button class="fc-menu-item${prog.shuffled?' on':''}" role="menuitem" onclick="closeFcMenu();toggleShuffle()">${ico('shuffle')} 残りをシャッフル${prog.shuffled?'（ON）':''}</button>
          <button class="fc-menu-item${reverseMode?' on':''}" role="menuitem" onclick="closeFcMenu();toggleReverse()">${ico('repeat')} ${reverseMode?'意味→用語':'用語→意味'}</button>
          ${card ? `<div class="fc-menu-divider"></div>
          <button class="fc-menu-item" role="menuitem" onclick="closeFcMenu();editCard(cardById('${escAttr(card.id)}'))">${ico('pencil')} このカードを編集</button>
          <button class="fc-menu-item" role="menuitem" onclick="closeFcMenu();deleteCard(cardById('${escAttr(card.id)}'))">${ico('trash')} このカードを削除</button>` : ''}
        </div>
      </div>
    </div>
    <div class="fcs-prog"><div style="width:${total ? (pos + 1) / total * 100 : 0}%"></div></div>


    ${total === 0 ? `
      <div class="empty-state">
        <div class="empty-icon">${isWeakView ? ico('confetti') : ico('empty-box')}</div>
        <div class="empty-title">${isWeakView ? '苦手カードはありません！' : 'カードがありません'}</div>
        <div class="empty-sub">${isWeakView ? '全ての苦手を克服しました。' : '範囲を選び直すかカードを追加してください。'}</div>
        <button class="btn btn-secondary" style="width:auto" onclick="fcBackToPicker()">範囲を選び直す</button>
      </div>
    ` : `
      <div class="fcs-counts">
        <span class="fcs-cnt ng" title="この周でわからない">${fcRound.ng}</span>
        <span class="fc-counter">${pos+1} / ${total}</span>
        <span class="fcs-cnt ok" title="この周でわかる">${fcRound.ok}</span>
      </div>
      <div class="fc-meta">
        <span class="fc-cat-label">${(currentKey===CAT_ALL||currentKey===CAT_WEAK||String(currentKey).startsWith('m:'))?escHtml(card.cat):''}${card.builtin?'':' ・独自カード'}</span>
        <span class="fc-stats">
          <span style="color:var(--ok)">✓ ${s.ok}</span>
          <span style="color:var(--ng)">✗ ${s.ng}</span>
          ${isWeak(card)?'<span style="color:var(--ng);font-weight:700">'+ico('flame')+' 苦手</span>':''}
        </span>
      </div>

      <div class="study-card-wrap fc-swipe" id="fc-swipe">
        <div class="study-card${flipped?' flipped':''}" id="fc-card" onclick="fcFlip(event)" tabindex="0" role="button" aria-label="カードをめくる">
          <div class="study-face study-front">
            <div class="study-label">${reverseMode?'意味':'用語'}</div>
            <div class="study-term" style="${frontIsLong?'font-size:clamp(16px,4.4vw,21px);font-weight:400;font-family:var(--body);line-height:1.6;':''}">${escHtml(front)}</div>
            <div class="study-tap-hint"><span class="hint-touch">タップでめくる ・ 左右に払って判定</span><span class="hint-key">クリック / Space でめくる ・ 左右にドラッグでも判定</span></div>
          </div>
          <div class="study-face study-back">
            <div class="study-label">${reverseMode?'用語':'意味'}</div>
            <div class="study-definition" style="${frontIsLong?'font-size:clamp(24px,7vw,36px);font-weight:700;font-family:var(--disp);line-height:1.25;':''}">${escHtml(back)}</div>
          </div>
        </div>
        <div class="swipe-tag left">わからない</div>
        <div class="swipe-tag right">わかる</div>
      </div>

      <div class="fc-controls fcs-controls">
        <button class="btn-prev fcs-undo" id="fc-undo" onclick="fcUndo()" aria-label="1つ戻す" title="1つ戻す（Z）" ${fcHistory.length?'':'disabled'}>↶</button>
        <button class="btn-prev fcs-arrow" onclick="fcPrev()" aria-label="前のカード">←</button>
        <button class="btn-study btn-again" id="btn-know-ng" onclick="fcAnswer(false)">✗ わからない</button>
        <button class="btn-study btn-know" id="btn-know-ok" onclick="fcAnswer(true)">わかる ✓</button>
        <button class="btn-prev fcs-arrow" onclick="fcNext()" aria-label="次のカード（判定しない）">→</button>
      </div>
    `}

    ${total > 0 ? `<div class="kbd-hint"><kbd>Space</kbd> めくる ・ <kbd>1</kbd> わからない ・ <kbd>2</kbd> わかる ・ <kbd>Z</kbd> 1つ戻す ・ <kbd>←</kbd><kbd>→</kbd> 移動 ・ <kbd>R</kbd> 反転 ・ <kbd>S</kbd> シャッフル</div>` : ''}

    ${fcFormsHtml(formCatDefault)}
  </div>`;
}

// 追加フォーム（1枚・まとめて）。範囲選びの画面と学習画面の両方に置く
function fcFormsHtml(formCatDefault){
  return `
    <div class="add-card-form" id="add-card-form">
      <div class="form-row">
        <div class="form-group"><label>用語</label><textarea id="new-term" class="ta-term" placeholder="用語（改行できます）"></textarea></div>
        <div class="form-group"><label>意味・説明</label><textarea id="new-def" placeholder="意味・説明（改行できます）"></textarea></div>
      </div>
      <div class="form-group"><label>カテゴリ</label>
        <select id="new-cat">${FC_CATS_DEF.map(c=>`<option value="${escHtml(c.id)}"${formCatDefault===c.id?' selected':''}>${escHtml(c.name)}</option>`).join('')}</select>
      </div>
      <div class="form-actions">
        <button class="btn btn-secondary" onclick="closeAddForm()">キャンセル</button>
        <button class="btn btn-primary" onclick="submitCard()" style="width:auto" id="add-card-btn">追加</button>
      </div>
    </div>

    <div class="add-card-form" id="bulk-card-form">
      <div class="bulk-undo" id="bulk-undo" hidden></div>
      <div class="form-group"><label for="bulk-text">まとめて追加　<span class="bulk-sub">Excel・Word・Googleドキュメントの表や、AIチャットの一覧をそのまま貼り付けられます</span></label>
        <textarea id="bulk-text" class="bulk-text" oninput="renderBulkPreview()" placeholder="用語1&#9;意味1&#10;用語2&#9;意味2&#10;用語3&#9;意味3&#10;&#10;「用語 | 意味」や JSON（[{&quot;term&quot;:&quot;…&quot;,&quot;def&quot;:&quot;…&quot;,&quot;cat&quot;:&quot;カテゴリ名&quot;}]）も読めます"></textarea>
      </div>
      <div class="bulk-seps">
        <fieldset class="bulk-sep" onchange="renderBulkPreview()">
          <legend>用語と意味のあいだ</legend>
          <label><input type="radio" name="bulk-tsep" value="auto" checked> 自動（タブ か ｜）</label>
          <label><input type="radio" name="bulk-tsep" value="tab"> タブ</label>
          <label><input type="radio" name="bulk-tsep" value="comma"> カンマ</label>
          <label class="bulk-custom"><input type="radio" name="bulk-tsep" value="custom" aria-label="用語と意味のあいだを自分で決める">
            <input type="text" id="bulk-tsep-custom" placeholder="カスタム（例：＝）" oninput="bulkPickCustom('bulk-tsep')"></label>
        </fieldset>
        <fieldset class="bulk-sep" onchange="renderBulkPreview()">
          <legend>カードのあいだ</legend>
          <label><input type="radio" name="bulk-csep" value="newline" checked> 改行</label>
          <label><input type="radio" name="bulk-csep" value="semicolon"> セミコロン</label>
          <label class="bulk-custom"><input type="radio" name="bulk-csep" value="custom" aria-label="カードのあいだを自分で決める">
            <input type="text" id="bulk-csep-custom" placeholder="カスタム（空行なら \\n\\n）" oninput="bulkPickCustom('bulk-csep')"></label>
        </fieldset>
        <fieldset class="bulk-sep" onchange="renderBulkPreview()">
          <legend>読み方</legend>
          <label><input type="checkbox" id="bulk-swap"> 用語と意味を入れ替える</label>
          <label><input type="checkbox" id="bulk-header" checked> 1行目が見出し（用語・意味など）なら飛ばす</label>
        </fieldset>
        <div class="form-group bulk-catpick"><label for="bulk-cat">カテゴリ（行で指定が無いもの）</label>
          <select id="bulk-cat" onchange="renderBulkPreview()">${FC_CATS_DEF.map(c=>`<option value="${escHtml(c.id)}"${formCatDefault===c.id?' selected':''}>${escHtml(c.name)}</option>`).join('')}</select>
        </div>
      </div>
      <div class="bulk-preview" id="bulk-preview" aria-live="polite"></div>
      <div class="form-actions">
        <button class="btn btn-secondary" onclick="closeBulkForm()">キャンセル</button>
        <button class="btn btn-primary" onclick="submitBulkCards()" style="width:auto" id="bulk-add-btn">追加</button>
      </div>
    </div>
`;
}

// ─── まとめて追加（2026-12-02） ─────────────────────────────
// 参考書やAIチャットで作った用語リストを、貼り付けて一度に独自カードにする。
// 形式：①1行1枚の「用語[タブ]意味」または「用語 | 意味」（3列目にカテゴリ名を書いてもよい）
//       ②JSON配列 [{term, def, cat}]（cat はカテゴリ名かカテゴリID）
// 同じカテゴリに同じ用語がすでにあるもの（組み込み・独自とも）は追加しない。
function openBulkForm(){
  closeAddForm();
  const f = document.getElementById('bulk-card-form');
  if(f){ f.classList.add('open'); loadBulkPref(); renderBulkUndo(); renderBulkPreview(); const t = document.getElementById('bulk-text'); if(t) t.focus(); }
}
function closeBulkForm(){
  const f = document.getElementById('bulk-card-form');
  if(f) f.classList.remove('open');
}
function resolveCatId(v){
  if(!v) return null;
  v = String(v).trim();
  if(CAT_ID_TO_NAME[v]) return v;
  if(CAT_NAME_TO_ID[v]) return CAT_NAME_TO_ID[v];
  if(CAT_ID_TO_NAME['cat_' + v]) return 'cat_' + v;
  return null;
}
// 区切りの指定（2026-12-20）。termSep: 'auto'|'tab'|'comma'|任意の文字列、cardSep: 'newline'|'semicolon'|任意の文字列
// カスタム欄の \n \t は改行・タブとして扱う
function bulkSepValue(v, kind){
  if(kind === 'term') return v === 'tab' ? '\t' : v === 'comma' ? ',' : v;
  return v === 'newline' ? '\n' : v === 'semicolon' ? ';' : v;
}
function unescSep(s){ return String(s || '').replace(/\\n/g, '\n').replace(/\\t/g, '\t'); }
// 区切り文字で表を読む。"…" で囲まれた欄の中の区切り・改行はそのまま残す（Excel はセル内改行のある欄を "…" で囲んでコピーする）
function splitDelimited(text, fs, rs){
  const rows = []; let row = [], cell = '', i = 0, quoted = false;
  const at = (sep) => sep && text.startsWith(sep, i);
  while(i < text.length){
    const ch = text[i];
    if(quoted){
      if(ch === '"' && text[i+1] === '"'){ cell += '"'; i += 2; continue; }
      if(ch === '"'){ quoted = false; i++; continue; }
      cell += ch; i++; continue;
    }
    if(ch === '"' && cell.trim() === '' && text.indexOf('"', i + 1) > i){ quoted = true; cell = ''; i++; continue; }
    if(rs === '\n' && ch === '\r' && text[i+1] === '\n'){ i++; continue; }
    if(at(fs)){ row.push(cell); cell = ''; i += fs.length; continue; }
    if(at(rs)){ row.push(cell); rows.push(row); row = []; cell = ''; i += rs.length; continue; }
    cell += ch; i++;
  }
  row.push(cell); rows.push(row);
  return rows;
}
// 返り値：[{term, def, cat|null}]。JSONとして読めない場合は null
function parseBulkCards(text, opts){
  opts = opts || {};
  text = String(text || '').trim();
  if(!text) return [];
  const fixNl = s => String(s == null ? '' : s).replace(/\\n/g, '\n').trim();
  if(text[0] === '[' || text[0] === '{'){
    let arr;
    try{ arr = JSON.parse(text); }catch(e){ return null; }
    if(!Array.isArray(arr)) arr = [arr];
    return arr.map(x => x && ({
      term: fixNl(x.term || x['用語']),
      def:  fixNl(x.def || x.meaning || x['意味']),
      cat:  resolveCatId(x.cat || x.category || x['カテゴリ']),
    })).filter(x => x && x.term && x.def);
  }
  const tsep = opts.termSep || 'auto';
  const rs = unescSep(bulkSepValue(opts.cardSep || 'newline', 'card')) || '\n';
  const pickCat = parts => {
    let cat = null;
    if(parts.length >= 3){
      cat = resolveCatId(parts[parts.length - 1]);
      if(cat) parts = parts.slice(0, -1);
    }
    return [parts, cat];
  };
  let table;
  if(tsep === 'auto' && text.indexOf('\t') >= 0){
    // タブを含む＝表計算ソフトや文書の表からのコピー。セル内改行（"…"）も読めるタブ区切りとして扱う
    // タブの無い行は、以前どおり ｜ でも分ける
    table = splitDelimited(text, '\t', rs).map(r => !r.join('').trim() ? null : r.length < 2 ? r[0].split(/\s*[|｜]\s*/) : r);
  }else if(tsep === 'auto'){
    // 以前からの読み方：行ごとにタブ、無ければ ｜ で分ける
    table = text.split(rs).map(line => {
      if(!line.trim()) return null;
      let parts = line.split('\t');
      if(parts.length < 2) parts = line.split(/\s*[|｜]\s*/);
      return parts;
    });
  }else{
    const fs = unescSep(bulkSepValue(tsep, 'term'));
    if(!fs) return [];
    table = splitDelimited(text, fs, rs).map(r => r.join('').trim() ? r : null);
  }
  const joiner = tsep === 'auto' ? (text.indexOf('\t') >= 0 ? ' ' : ' | ') : unescSep(bulkSepValue(tsep, 'term'));
  return table.map(parts => {
    if(!parts || parts.length < 2) return null;
    let cat; [parts, cat] = pickCat(parts);
    return { term: fixNl(parts[0]), def: fixNl(parts.slice(1).join(joiner)), cat };
  }).filter(x => x && x.term && x.def);
}
// 画面で選んだ区切り
function bulkOpts(){
  const val = name => { const r = document.querySelector('input[name="' + name + '"]:checked'); return r ? r.value : null; };
  const custom = id => (document.getElementById(id) || {}).value || '';
  let termSep = val('bulk-tsep') || 'auto', cardSep = val('bulk-csep') || 'newline';
  if(termSep === 'custom') termSep = custom('bulk-tsep-custom');
  if(cardSep === 'custom') cardSep = custom('bulk-csep-custom') || 'newline';
  const chk = id => { const e = document.getElementById(id); return !!(e && e.checked); };
  return { termSep, cardSep, swap: chk('bulk-swap'), header: chk('bulk-header') };
}
// 区切りの選び方はこの端末に覚えておく（学習記録ではないので Firestore には入れない）
const BULK_PREF_KEY = 'studydeck.bulkPref';
function saveBulkPref(){
  try{
    const val = name => { const r = document.querySelector('input[name="' + name + '"]:checked'); return r ? r.value : null; };
    localStorage.setItem(BULK_PREF_KEY, JSON.stringify({
      tsep: val('bulk-tsep'), csep: val('bulk-csep'),
      tcustom: (document.getElementById('bulk-tsep-custom') || {}).value || '',
      ccustom: (document.getElementById('bulk-csep-custom') || {}).value || '',
      swap: !!(document.getElementById('bulk-swap') || {}).checked,
      header: !!(document.getElementById('bulk-header') || {}).checked,
    }));
  }catch(e){}
}
function loadBulkPref(){
  let p = null;
  try{ p = JSON.parse(localStorage.getItem(BULK_PREF_KEY) || 'null'); }catch(e){}
  if(!p) return;
  const setR = (name, v) => { const r = v && document.querySelector('input[name="' + name + '"][value="' + v + '"]'); if(r) r.checked = true; };
  setR('bulk-tsep', p.tsep); setR('bulk-csep', p.csep);
  const setV = (id, v) => { const e = document.getElementById(id); if(e && v != null) e.value = v; };
  setV('bulk-tsep-custom', p.tcustom); setV('bulk-csep-custom', p.ccustom);
  const setC = (id, v) => { const e = document.getElementById(id); if(e && typeof v === 'boolean') e.checked = v; };
  setC('bulk-swap', p.swap); setC('bulk-header', p.header);
}
// 見出し行（「用語｜意味」「term, definition」など）か
const BULK_HEAD_T = /^(用語|単語|英単語|語句|キーワード|term|word|front|表|問題)$/i;
const BULK_HEAD_D = /^(意味|定義|説明|解説|訳|def|definition|meaning|back|裏|答え)$/i;
function isBulkHeader(r){ return !!r && BULK_HEAD_T.test(String(r.term).trim()) && BULK_HEAD_D.test(String(r.def).trim()); }
// 貼り付け → 読み方（入れ替え・見出し）まで反映した行。{rows, skippedHeader}。JSONが壊れていれば rows=null
function bulkRows(text, opts){
  let rows = parseBulkCards(text, opts);
  if(rows === null) return { rows: null, skippedHeader: false };
  let skippedHeader = false;
  if(opts.header && rows.length && isBulkHeader(rows[0])){ rows = rows.slice(1); skippedHeader = true; }
  if(opts.swap) rows = rows.map(r => ({ term: r.def, def: r.term, cat: r.cat }));
  return { rows, skippedHeader };
}
// プレビューで外した行（用語＋意味で覚える。貼り付け直しても同じ行なら外れたまま）
let bulkExcluded = new Set();
const bulkKey = r => r.term + '\u0000' + r.def;
function toggleBulkRow(i, on){
  const r = (window._bulkPlan || [])[i];
  if(!r) return;
  if(on) bulkExcluded.delete(bulkKey(r)); else bulkExcluded.add(bulkKey(r));
  renderBulkPreview();
}
function bulkPickCustom(name){
  const r = document.querySelector('input[name="' + name + '"][value="custom"]');
  if(r) r.checked = true;
  renderBulkPreview();
}
// 追加の計画：行ごとにカテゴリと重複を決める（プレビューと追加で同じ判定を使う）
function bulkPlan(rows, defCat){
  const norm = s => String(s).replace(/\s+/g, '').toLowerCase();
  const all = buildCards();
  const existing = new Set(all.map(c => c.catId + '\u0000' + norm(c.term)));
  const otherCat = {};   // 用語 → それがあるカテゴリ（同じカテゴリでなければ追加はするが、プレビューで知らせる）
  all.forEach(c => { const t = norm(c.term); if(!otherCat[t]) otherCat[t] = c.catId; });
  return rows.map(r => {
    const cat = r.cat || defCat;
    const k = cat + '\u0000' + norm(r.term);
    const dup = existing.has(k);
    existing.add(k);
    const o = otherCat[norm(r.term)];
    return { term: r.term, def: r.def, cat, dup, elsewhere: (!dup && o && o !== cat) ? o : null };
  });
}
function renderBulkPreview(){
  const box = document.getElementById('bulk-preview');
  const btn = document.getElementById('bulk-add-btn');
  if(!box) return;
  const text = (document.getElementById('bulk-text') || {}).value || '';
  const defCat = (document.getElementById('bulk-cat') || {}).value || (FC_CATS_DEF[0] || {}).id;
  const opts = bulkOpts();
  saveBulkPref();
  const { rows, skippedHeader } = bulkRows(text, opts);
  const setBtn = n => { if(btn){ btn.textContent = n ? n + '枚を追加' : '追加'; btn.disabled = !n; } };
  if(rows === null){
    box.innerHTML = '<div class="bulk-pv-head">プレビュー</div><p class="bulk-pv-empty">JSONとして読み取れません。カッコや引用符の閉じ忘れを確かめてください。</p>';
    setBtn(0); return;
  }
  const plan = bulkPlan(rows, defCat).map(r => Object.assign(r, { off: bulkExcluded.has(bulkKey(r)) }));
  window._bulkPlan = plan;
  const add = plan.filter(r => !r.dup && !r.off).length;
  const dup = plan.filter(r => r.dup).length, off = plan.filter(r => r.off && !r.dup).length;
  const notes = [dup ? '重複 ' + dup + '枚は追加しない' : '', off ? '外した ' + off + '枚' : '', skippedHeader ? '1行目は見出しとして飛ばした' : ''].filter(Boolean);
  const MAX = 200;
  box.innerHTML = '<div class="bulk-pv-head">プレビュー <span>' + add + '枚のカード' + (notes.length ? '（' + notes.join('・') + '）' : '') + '</span></div>' +
    (plan.length
      ? '<ol class="bulk-pv-list">' + plan.slice(0, MAX).map((r, i) =>
          '<li class="' + (r.dup ? 'is-dup' : r.off ? 'is-off' : '') + '">' +
          (r.dup ? '<span class="bulk-pv-chk"></span>' : '<input type="checkbox" class="bulk-pv-chk" aria-label="' + escHtml(r.term) + ' を追加する"' + (r.off ? '' : ' checked') + ' onchange="toggleBulkRow(' + i + ', this.checked)">') +
          '<div class="bulk-pv-term">' + escHtml(r.term) + '</div>' +
          '<div class="bulk-pv-def">' + escHtml(r.def) + '</div>' +
          '<div class="bulk-pv-meta">' + escHtml(CAT_ID_TO_NAME[r.cat] || r.cat) + (r.dup ? '・<b>同じ用語があるので追加しない</b>' : '') + (r.elsewhere ? '・「' + escHtml(CAT_ID_TO_NAME[r.elsewhere] || r.elsewhere) + '」にも同じ用語があります' : '') + '</div></li>').join('') + '</ol>' +
        (plan.length > MAX ? '<p class="bulk-pv-empty">ほか ' + (plan.length - MAX) + '枚（表示は先頭' + MAX + '枚まで）</p>' : '')
      : '<p class="bulk-pv-empty">' + (text.trim() ? '用語と意味に分けられる行がありません。上の「用語と意味のあいだ」を貼り付けた形に合わせてください。' : 'まだプレビューするものがありません。') + '</p>');
  setBtn(add);
}
function submitBulkCards(){
  const text = (document.getElementById('bulk-text') || {}).value;
  const defCat = (document.getElementById('bulk-cat') || {}).value || (FC_CATS_DEF[0] || {}).id;
  const rows = bulkRows(text, bulkOpts()).rows;
  if(rows === null){ toast('JSONとして読み取れませんでした','error'); return; }
  if(!rows.length){ toast('追加できる行がありません（区切りの選び方を確かめてください）','error'); return; }
  let added = 0, dup = 0;
  const base = Date.now();
  const addedIds = [];
  bulkPlan(rows, defCat).forEach((r, i) => {
    if(r.dup){ dup++; return; }
    if(bulkExcluded.has(bulkKey(r))) return;
    if(!state.customCards[r.cat]) state.customCards[r.cat] = [];
    const id = base + '-' + i;
    state.customCards[r.cat].push({id, term: r.term, def: r.def});
    addedIds.push([r.cat, id]);
    added++;
  });
  if(added){ lastBulkAdd = { ids: addedIds, at: Date.now() }; bulkExcluded = new Set(); const t = document.getElementById('bulk-text'); if(t) t.value = ''; }
  save();
  closeBulkForm();
  enterKey(currentKey);
  toastAction(`${added}枚を追加しました` + (dup ? `（重複 ${dup}枚は追加せず）` : ''), added ? '取り消す' : null, undoBulkAdd, added ? 'success' : 'error');
}
// 直前のまとめて追加を取り消す（このページを開いているあいだだけ）
let lastBulkAdd = null;
function undoBulkAdd(){
  if(!lastBulkAdd) return;
  let n = 0;
  lastBulkAdd.ids.forEach(([cat, id]) => {
    const arr = state.customCards[cat] || [];
    const i = arr.findIndex(c => c.id === id);
    if(i >= 0){ arr.splice(i, 1); n++; }
  });
  lastBulkAdd = null;
  save();
  enterKey(currentKey);
  renderBulkUndo();
  toast(n + '枚の追加を取り消しました');
}
function renderBulkUndo(){
  const e = document.getElementById('bulk-undo');
  if(!e) return;
  if(!lastBulkAdd){ e.hidden = true; e.innerHTML = ''; return; }
  e.hidden = false;
  e.innerHTML = '前回のまとめて追加：' + lastBulkAdd.ids.length + '枚 <button type="button" class="btn btn-secondary" onclick="undoBulkAdd()">取り消す</button>';
}

// ─── カード編集・削除・追加 ─────────────────────────────────
// editingCard: null（新規） | {kind:'custom', rawId, cat} | {kind:'builtin', id}
let editingCard = null;
function openAddForm(){
  editingCard = null;
  const catSel = document.getElementById('new-cat');
  if(catSel) catSel.disabled = false;
  const f = document.getElementById('add-card-form');
  f.classList.add('open');
  document.getElementById('add-card-btn').textContent = '追加';
  document.getElementById('new-term').focus();
}
function closeAddForm(){
  editingCard = null;
  const catSel = document.getElementById('new-cat');
  if(catSel) catSel.disabled = false;
  const f = document.getElementById('add-card-form');
  if(f) f.classList.remove('open');
}
function submitCard(){
  const term = document.getElementById('new-term').value.trim();
  const def  = document.getElementById('new-def').value.trim();
  const cat  = document.getElementById('new-cat').value;
  if(!term||!def){ toast('用語と意味を入力してください','error'); return; }

  if(editingCard && editingCard.kind === 'builtin'){
    if(!state.cardEdits) state.cardEdits = {};
    state.cardEdits[editingCard.id] = {term, def};
    toast('カードを更新しました ✓');
    editingCard = null;
  } else if(editingCard && editingCard.kind === 'custom'){
    const list = state.customCards[editingCard.cat]||[];
    const c = list.find(x=>String(x.id)===String(editingCard.rawId));
    if(c){
      if(cat !== editingCard.cat){
        // カテゴリ変更：移動
        state.customCards[editingCard.cat] = list.filter(x=>String(x.id)!==String(editingCard.rawId));
        if(!state.customCards[cat]) state.customCards[cat]=[];
        state.customCards[cat].push({id:c.id, term, def});
      }else{
        c.term = term; c.def = def;
      }
      toast('カードを更新しました ✓');
    }
    editingCard = null;
  }else{
    if(!state.customCards[cat]) state.customCards[cat]=[];
    state.customCards[cat].push({id:String(Date.now()), term, def});
    toast('カードを追加しました ✓');
  }
  save();
  closeAddForm();
  // 新規カードを末尾に追加した状態でorderを再構成（既存順は維持）
  enterKey(currentKey);
}
function editCard(card){
  if(!card) return;
  const catSel = document.getElementById('new-cat');
  if(card.builtin){
    editingCard = {kind:'builtin', id:card.id};
    if(catSel){ catSel.value = card.catId; catSel.disabled = true; }
  }else{
    editingCard = {kind:'custom', rawId:card.rawId, cat:card.catId};
    if(catSel){ catSel.value = card.catId; catSel.disabled = false; }
  }
  const f = document.getElementById('add-card-form');
  f.classList.add('open');
  document.getElementById('new-term').value = card.term;
  document.getElementById('new-def').value = card.meaning;
  document.getElementById('add-card-btn').textContent = '更新';
  document.getElementById('new-term').focus();
}
function deleteCard(card){
  if(!card) return;
  if(!confirm('このカードを削除しますか？')) return;
  if(card.builtin){
    if(!state.hiddenCards) state.hiddenCards = [];
    if(!state.hiddenCards.includes(card.id)) state.hiddenCards.push(card.id);
    toast(ico('archive')+' カードを非表示にしました（非表示から復活できます）');
  }else{
    state.customCards[card.catId] = (state.customCards[card.catId]||[]).filter(x=>String(x.id)!==String(card.rawId));
    delete state.fcStats['c::'+card.rawId];
    toast('削除しました');
  }
  save();
  enterKey(currentKey);
}

// ─── 非表示にしたカード（組み込みカードの論理削除・復活） ───
function openHiddenCards(){
  const hidden = state.hiddenCards || [];
  const allBuiltin = FC_CATS_DEF.flatMap(({name})=>SAMPLE[name]||[]);
  const items = hidden.map(id=>allBuiltin.find(c=>c.id===id)).filter(Boolean);
  const listEl = document.getElementById('hidden-cards-list');
  listEl.innerHTML = items.length ? items.map(c=>{
    const ov = (state.cardEdits||{})[c.id];
    const term = (ov&&ov.term) || c.term;
    return `<div style="display:flex;align-items:center;gap:10px;background:var(--card);border:1px solid var(--line);border-radius:var(--rs);padding:10px 12px;margin-bottom:8px;">
      <div style="flex:1;font-size:13px;font-weight:700;">${escHtml(term)}</div>
      <button class="btn btn-secondary" style="width:auto;padding:6px 12px;font-size:12px;" onclick="restoreHiddenCard('${escAttr(c.id)}')">復活</button>
    </div>`;
  }).join('') : '<div style="color:var(--dim);font-size:13px;text-align:center;padding:20px 0;">非表示のカードはありません</div>';
  document.getElementById('hidden-cards-modal').classList.add('open');
}
function closeHiddenCards(){
  const m = document.getElementById('hidden-cards-modal');
  if(m) m.classList.remove('open');
}
function restoreHiddenCard(id){
  state.hiddenCards = (state.hiddenCards||[]).filter(x=>x!==id);
  save();
  openHiddenCards();
  enterKey(currentKey);
}

// ─── HELPERS ──────────────────────────────────────────────
function showScreen(id){
  document.querySelectorAll('.screen').forEach(s=>s.classList.remove('active'));
  document.getElementById(id).classList.add('active');
}
function setSyncState(st){
  const d=document.getElementById('sync-dot'), t=document.getElementById('sync-text');
  if(!d)return;
  d.className='sync-dot'+(st==='syncing'?' syncing':st==='error'?' error':'');
  t.textContent=st==='syncing'?'同期中...':st==='error'?'エラー':'同期済み';
  if(t.parentNode && t.parentNode.classList) t.parentNode.classList.toggle('is-error', st==='error');   // スマホでは同期済みの文字を省き、エラーだけ文字で出す
}
let _tt;
// 操作ボタンつきの通知（押せるよう少し長く出す）
function toastAction(msg, label, fn, type='success'){
  if(!label){ toast(msg, type); return; }
  const e=document.getElementById('toast');
  window._toastFn = fn;
  e.innerHTML = escHtml(msg) + ' <button type="button" class="toast-act" onclick="window._toastFn&&window._toastFn();document.getElementById(\'toast\').className=\'toast\'">' + escHtml(label) + '</button>';
  e.className='toast show has-action '+type;
  clearTimeout(_tt); _tt=setTimeout(()=>{e.className='toast';},7000);
}
// 解答した瞬間に、画面上の「正解・不正解」の数を進める（以前は次の問題を開くまで変わらなかった）
// 形式の表示名。資格の CERT.study.labels（例：FE は quiz='科目A'）が無ければ従来の名前（合格済みの資格の表示は変わらない）
function fmtLabel(kind){
  const L = (typeof CERT !== 'undefined' && CERT.study && CERT.study.labels) || {};
  const def = { fc:'単語帳', quiz:'過去問', scenario:'シナリオ', multi:'複数選択', pseudo:'擬似言語', ordering:'順序', matching:'マッチング' };
  return L[kind] || def[kind] || kind;
}
// その資格で有効な形式の名前（弱点診断の説明に使う）
function enabledFormatNames(){
  const kinds = [['flashcards','fc'],['quiz','quiz'],['scenario','scenario'],['multi','multi'],['pseudo','pseudo'],['ordering','ordering'],['matching','matching']];
  return kinds.filter(([f]) => hasFeature(f)).map(([, k]) => fmtLabel(k));
}
function syncSessCounts(sess){
  if(!sess || typeof document === 'undefined' || !document.querySelectorAll) return;
  document.querySelectorAll('[data-sess="correct"]').forEach(e => { e.textContent = sess.correct; });
  document.querySelectorAll('[data-sess="wrong"]').forEach(e => { e.textContent = sess.wrong; });
}
function toast(msg, type='success'){
  const e=document.getElementById('toast');
  e.innerHTML=msg; e.className='toast show '+type;
  clearTimeout(_tt); _tt=setTimeout(()=>{e.className='toast';},2600);
}
let _saveTimer;
function save(){
  // 連打時の書き込みを軽くまとめる
  clearTimeout(_saveTimer);
  _saveTimer = setTimeout(()=>{ if(window._save) window._save(); }, 400);
}
function escHtml(s){ return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
function escAttr(s){ return String(s).replace(/\\/g,'\\\\').replace(/'/g,"\\'").replace(/"/g,'&quot;'); }

/* ─── 設問の図（SVG） ─────────────────────────────────────
   問題オブジェクトの任意フィールド `fig` にインラインSVG文字列を入れると、
   設問文の下に図として描画する。作問ルール（_tools/作問ルール.md 第1項）で
   「図が必要な問題はテキスト説明で済ませずSVGで実際に図を描く」と
   決めているため、全出題形式で共通して使えるようにここへ置く。

   ★fig は data.js（自分たちが書く静的データ）だけが供給する信頼済みの
     マークアップなので、意図的にエスケープしない。
     ユーザー入力（独自カード・独自問題）には fig を持たせていない。 */
function qFigure(q){
  return (q && q.fig) ? `<div class="q-figure">${q.fig}</div>` : '';
}

/* 設問文の描画。長文（既定130字以上）は .long を付けて体裁を変える。
   CERT.longStem で資格ごとにしきい値を上書きできる（0で常に長文体裁）。
   ★SAP-C02のように1問が数百字になる資格のための仕組み（CLAUDE.md 第43節）。 */
const LONG_STEM_MIN = 130;
function isLongStem(text){
  const min = (typeof CERT !== 'undefined' && typeof CERT.longStem === 'number')
    ? CERT.longStem : LONG_STEM_MIN;
  return String(text || '').length >= min;
}
function qStem(q){
  const t = (q && q.q) || '';
  return '<div class="quiz-question' + (isLongStem(t) ? ' long' : '') + '">'
       + escHtml(t) + '</div>';
}

/* 擬似言語のプログラム（科目B）を等幅で整形して表示する。
   IPA公式の記述形式に従う（fe/擬似言語仕様_IPA公式.md）。
   コード文字列はエスケープする。空欄マーカー [[a]] だけは
   空欄バッジに置き換える。 */
function pseudoCode(code){
  if(!code) return '';
  const html = escHtml(code).replace(/\[\[([a-z])\]\]/g,
    (_,k)=>`<span class="pc-blank">${k}</span>`);
  return `<pre class="pseudo-code">${html}</pre>`;
}

// ─── 件数照合（移行前後で件数が変わっていないことを確認するための集計） ──
function countSnapshot(){
  return {
    builtinCards:  Object.values(SAMPLE).reduce((s,a)=>s+a.length,0),
    quizQuestions: QQ.length,
    customCards:   Object.values(state.customCards||{}).reduce((s,a)=>s+(Array.isArray(a)?a.length:0),0),
    fcStatsEntries: Object.keys(state.fcStats||{}).length,
    quizAnswered:  Object.keys((state.quizStats||{}).answered||{}).length,
    quizWrong:     ((state.quizStats||{}).wrong||[]).length,
  };
}

// ─── KEY MIGRATION (b::cat::index → B####, "0"-"66" → Q001-Q067,
//                    日本語カテゴリ名 → 安定カテゴリID) ──────
function migrateOldKeys(){
  const before = countSnapshot();

  // Build old flashcard key → new stable ID map
  const fcKeyMap = {};
  FC_CATS.forEach(cat=>{
    (SAMPLE[cat]||[]).forEach((c,i)=>{
      fcKeyMap[`b::${cat}::${i}`] = c.id;
    });
  });

  // Build old quiz key → new stable ID map
  const qqKeyMap = {};
  QQ.forEach((q,i)=>{ qqKeyMap[String(i)] = q.id; });

  let changed = false;

  // Migrate fcStats
  const newFcStats = {};
  Object.entries(state.fcStats).forEach(([k,v])=>{
    const mapped = fcKeyMap[k];
    if(mapped){ newFcStats[mapped]=v; changed=true; }
    else newFcStats[k]=v;
  });
  state.fcStats = newFcStats;

  // Migrate quizStats.answered
  const newAnswered = {};
  Object.entries(state.quizStats.answered||{}).forEach(([k,v])=>{
    const mapped = qqKeyMap[k];
    if(mapped){ newAnswered[mapped]=v; changed=true; }
    else newAnswered[k]=v;
  });
  state.quizStats.answered = newAnswered;

  // Migrate quizStats.wrong
  state.quizStats.wrong = (state.quizStats.wrong||[]).map(x=>{
    const mapped = qqKeyMap[String(x)];
    if(mapped){ changed=true; return mapped; }
    return x;
  });

  // Migrate fcTabState orderIds + activeCat（日本語名/「全カテゴリ」→ 安定ID）
  Object.keys(state.fcTabState||{}).forEach(key=>{
    const ts = state.fcTabState[key];
    if(ts && ts.orderIds){
      ts.orderIds = ts.orderIds.map(oldId=>{
        const mapped = fcKeyMap[oldId];
        if(mapped){ changed=true; return mapped; }
        return oldId;
      });
    }
    if(ts && ts.activeCat){
      if(ts.activeCat === '全カテゴリ'){ ts.activeCat = CAT_ALL; changed = true; }
      else if(CAT_NAME_TO_ID[ts.activeCat]){ ts.activeCat = CAT_NAME_TO_ID[ts.activeCat]; changed = true; }
    }
  });

  // Migrate customCards: 日本語カテゴリ名キー → 安定カテゴリID キー
  const newCustomCards = {};
  Object.entries(state.customCards||{}).forEach(([k,v])=>{
    const mapped = CAT_NAME_TO_ID[k];
    const key = mapped || k;
    if(mapped) changed = true;
    newCustomCards[key] = (newCustomCards[key]||[]).concat(v||[]);
  });
  state.customCards = newCustomCards;

  // Migrate fcTabState（旧・タブ単位の進捗）→ fcProgress（新・カテゴリ/苦手のみ単位の進捗）
  if(!state.fcProgress) state.fcProgress = {};
  const oldTab = (state.fcTabState||{}).aws;
  if(oldTab && Object.keys(state.fcProgress).length === 0){
    const key = oldTab.weakOnly ? CAT_WEAK : (oldTab.activeCat || CAT_ALL);
    state.fcProgress[key] = {
      orderIds: oldTab.orderIds || [],
      pos: oldTab.pos || 0,
      shuffled: false,
      reverse: !!oldTab.reverseMode,
      answeredIds: []
    };
    state.fcLastKey = key;
    changed = true;
  }

  if(changed){
    const after = countSnapshot();
    console.log('%cSafeStore 移行 件数照合', 'color:#38BDF8;font-weight:700', { before, after });
    Object.keys(after).forEach(k=>{
      if(before[k] !== after[k]){
        console.warn(`件数不一致: ${k} ${before[k]} → ${after[k]}`);
      }
    });
  }

  return changed;
}

// ─── BOOT ─────────────────────────────────────────────────
function afterLoad(silent){
  const migrated = migrateOldKeys();
  const cleaned  = pruneUnknownProgress(); // 他資格・旧定義のカテゴリキーを除去
  const pruned   = pruneMultiProgress();   // 複数選択キーのLRU剪定（CLAUDE.md 14-3節）
  if(migrated || cleaned || pruned) save();
  applyFeatureToggles();
  // 2026-12-16：右上のホーム・単語帳ボタンは廃止（資格名を押すと資格一覧へ）
  const bh = document.getElementById('btn-home'); if(bh) bh.style.display = 'block';
  document.getElementById('sync-indicator').style.display = 'flex';
  if(!silent){
    showScreen('notebook-screen');
    // 保存された続き（最後に見ていたビュー）から再開。存在しないカテゴリなら全カテゴリへ。
    enterKey(sanitizeKey(state.fcLastKey || CAT_ALL));
  } else {
    if(document.getElementById('notebook-screen').classList.contains('active')
       && document.getElementById('tabcontent-fc').classList.contains('active')){
      // バックグラウンド同期：進行中の並びを壊さないため件数系のみ更新
      renderFc();
    }
  }
  if(!state.quiz.session) renderQuizHome();
}
function goHome(){
  if(state.quiz.session && !confirm('クイズを中断してトップに戻りますか？')) return;
  state.quiz.session = null;
  showScreen('notebook-screen');
  switchTab('fc');
}

// ─── TABS ─────────────────────────────────────────────────
// 横スクロールのタブで、続きがある側に .more-l / .more-r を付ける（app.css で端をぼかす）
function syncTabFade(){
  document.querySelectorAll('.tab-bar').forEach(bar => {
    const max = bar.scrollWidth - bar.clientWidth;
    bar.classList.toggle('more-l', max > 2 && bar.scrollLeft > 2);
    bar.classList.toggle('more-r', max > 2 && bar.scrollLeft < max - 2);
    if(!bar._fade){ bar._fade = true; bar.addEventListener('scroll', syncTabFade, {passive:true}); }
  });
}
if(typeof window.addEventListener === 'function') window.addEventListener('resize', () => syncTabFade());
// タブIDと機能トグルの対応。index.html は全資格共通のテンプレートで、
// 無効な機能のタブはここで間引く。
const TAB_FEATURE = {
  fc:'flashcards', quiz:'quiz', multi:'multi', scenario:'scenario',
  ordering:'ordering', matching:'matching', pseudo:'pseudo',
  weak:'weak', cheatsheet:'cheatsheet'
};

// 起動時に一度だけ呼ぶ。無効な機能のタブ・導線を隠し、資格名を流し込む。
function applyFeatureToggles(){
  Object.entries(TAB_FEATURE).forEach(([tab, feat])=>{
    if(hasFeature(feat)) return;
    const btn  = document.getElementById('tab-'+tab);
    const pane = document.getElementById('tabcontent-'+tab);
    if(btn)  btn.style.display  = 'none';
    if(pane) pane.style.display = 'none';
  });
  // タブ以外の導線（模試リンク・道場リンクなど）は data-feature 属性で制御する
  document.querySelectorAll('[data-feature]').forEach(el=>{
    if(!hasFeature(el.dataset.feature)) el.style.display = 'none';
  });
  document.querySelectorAll('[data-cert-name]').forEach(el=>{ el.textContent = CERT.name; });
  if(CERT.name) document.title = CERT.name + ' Study Deck';
}

function switchTab(t){
  const feat = TAB_FEATURE[t];
  if(feat && !hasFeature(feat)) return;   // 無効な機能へは遷移させない
  const btn  = document.getElementById('tab-'+t);
  const pane = document.getElementById('tabcontent-'+t);
  if(!btn || !pane) return;               // その資格に存在しないタブなら何もしない
  document.querySelectorAll('.tab-btn').forEach(b=>b.classList.remove('active'));
  document.querySelectorAll('.tab-content').forEach(c=>c.classList.remove('active'));
  btn.classList.add('active');
  pane.classList.add('active');
  // スマホ：タブは1段の横スクロール。開いたタブを中央へ寄せ、端のぼかしを更新
  try{ const bar = btn.parentNode; if(bar && bar.scrollWidth > bar.clientWidth) bar.scrollTo({left: btn.offsetLeft - (bar.clientWidth - btn.offsetWidth)/2, behavior:'smooth'}); }catch(e){}
  setTimeout(syncTabFade, 350);
  if(t==='quiz'     && !state.quiz.session)     renderQuizHome();
  if(t==='fc')                                  renderFc();
  if(t==='weak')                                renderWeak();
  if(t==='scenario' && !state.scenario.session) renderScenarioHome();
  if(t==='multi'    && !state.multi.session)    renderMultiHome();
  if(t==='ordering' && !state.ordering.session) renderOrderingHome();
  if(t==='matching' && !state.matching.session) renderMatchingHome();
  if(t==='pseudo'   && !state.pseudo.session)   renderPseudoHome();
  if(t==='cheatsheet')                          renderCheatsheet();
}

// ─── QUIZ STATS ───────────────────────────────────────────
function qid(q){ return q.id; }
function recordAnswer(q, isCorrect){
  const id = q.id;
  const st = state.quizStats;
  if(!st.answered[id]) st.answered[id] = {r:0, w:0};
  if(isCorrect){
    st.answered[id].r++;
    st.wrong = st.wrong.filter(x=>x!==id);
  } else {
    st.answered[id].w++;
    if(!st.wrong.includes(id)) st.wrong.push(id);
  }
  save();
}
function catAccuracy(catId){
  let r=0, w=0;
  QQ.forEach((q)=>{
    if(q.c!==catId) return;
    const a = state.quizStats.answered[q.id];
    if(a){ r+=a.r; w+=a.w; }
  });
  const total = r+w;
  return total ? {pct:Math.round(r/total*100), total} : null;
}
function overallStats(){
  let r=0, w=0;
  Object.values(state.quizStats.answered).forEach(a=>{ r+=a.r; w+=a.w; });
  return {answered:r+w, pct:(r+w)?Math.round(r/(r+w)*100):0, wrongCount:state.quizStats.wrong.length};
}
// 60〜79% は --warn（--orange は資格の表紙の色になったので、正誤の意味には使わない・2026-12-28）
function accColor(p){ return p>=80?'var(--ok)':p>=60?'var(--warn)':'var(--ng)'; }

/* ── タブの入口の「進み具合」（2026-12-28） ──
   解いた問題（1回でも答えたもの）／全問 をマークシートの楕円10個で示し、
   正答率80%未満のカテゴリを低い順に2つまで「弱い分野」として名指しする（押すとそのカテゴリを選ぶ）。
   読むだけで、学習記録には何も書かない。 */
function ovalsHtml(done, total){
  const f = total ? Math.round(Math.min(done, total) / total * 10) : 0;
  return `<span class="ovals" aria-hidden="true">${'<i class="f"></i>'.repeat(f)}${'<i></i>'.repeat(10 - f)}</span>`;
}
function homeProgressHtml(o){
  const ans = (o.stats && o.stats.answered) || {};
  const bank = o.bank || [];
  const seen = bank.filter(q => ans[q.id]).length;
  let r = 0, w = 0;
  bank.forEach(q => { const a = ans[q.id]; if(a){ r += a.r || 0; w += a.w || 0; } });
  const pct = (r + w) ? Math.round(r / (r + w) * 100) : null;
  const wrong = ((o.stats && o.stats.wrong) || []).length;
  const weak = QCAT.filter(c => bank.some(q => q.c === c.id))
    .map(c => ({c, a:o.accFn(c.id)}))
    .filter(x => x.a && x.a.total >= 3 && x.a.pct < 80)
    .sort((x, y) => x.a.pct - y.a.pct).slice(0, 2);
  const weakHtml = !seen ? `<span class="hp-none">まだ解いていません</span>`
    : weak.length ? weak.map(x => `<button class="hp-weak-btn${o.selCat === x.c.id ? ' on' : ''}" onclick="${o.selectFn}('${x.c.id}')">${escHtml(x.c.name)} <b>${x.a.pct}%</b></button>`).join('')
    : `<span class="hp-none">正答率80%未満のカテゴリはありません</span>`;
  return `<div class="home-prog">
    <div class="hp-row">
      <div class="hp-num"><b>${seen}</b><span>／${bank.length}問 解いた</span></div>
      ${ovalsHtml(seen, bank.length)}
    </div>
    <div class="hp-stats"><span>正答率 <b style="color:${pct === null ? 'var(--dim)' : accColor(pct)}">${pct === null ? '—' : pct + '%'}</b></span><span>要復習 <b style="color:${wrong ? 'var(--ng)' : 'var(--dim)'}">${wrong}</b>問</span></div>
    <div class="hp-weak"><span class="hp-weak-lbl">弱い分野</span>${weakHtml}</div>
  </div>`;
}

// ─── 弱点診断（段階3-6：ローカル集計のみ・AI不要） ──────────
function fcCatAccuracy(catId){
  let ok=0, ng=0;
  buildCards().filter(c=>c.catId===catId).forEach(c=>{
    const s = state.fcStats[c.id];
    if(s){ ok+=s.ok||0; ng+=s.ng||0; }
  });
  const total = ok+ng;
  return total ? {pct:Math.round(ok/total*100), total} : null;
}

// 弱点診断で使う資格固有のテキストは cert.js から供給する（CLAUDE.md 10-3節）。
// labNames は道場を持たない資格（AIF-C01など）では空オブジェクトでよい。
const DOJO_LAB_NAME = CERT.labNames || {};
const WEAK_PRESCRIPTIONS = CERT.prescriptions || {};

// 弱点診断の集計対象は2種類ある。
//  ① 単語帳のカテゴリ（FC_CATS_DEF）
//     過去問カテゴリIDは「'cat_' を除いたもの」という命名規約で対応付ける。
//     data.js の QCAT 側もこの規約に合わせること（例 cat_bedrock ⇔ bedrock）。
//  ② 過去問にしか存在しないカテゴリ
//     資格ごとに異なるため cert.js の quizOnlyCats に列挙する。
/* 1カテゴリぶんの成績を、収録している全ての出題形式から集める。
   （2026-08-25 修正）以前は過去問（QQ）と単語帳しか見ておらず、
   シナリオ問題・複数選択・擬似言語（FE科目B）の記録が診断に反映されなかった。
   FEでは科目Bのカテゴリ algo が過去問側に存在しないため、
   科目Bをどれだけ解いても「まだ記録がありません」のままになっていた。

   各形式のエンジンは資格によって読み込まれないことがあるので、
   関数の有無を typeof で確かめてから呼ぶ。 */
function catSources(quizId, fcCatId){
  const out = [];
  const add = (label, acc)=>{ if(acc && acc.total) out.push({label, pct:acc.pct, total:acc.total}); };

  /* ★その資格が有効にしている形式だけを見る。
     機能トグルが false の形式は data.js に問題バンクが無く、
     集計関数を呼ぶと未定義のグローバルを参照して落ちる
     （FEには MULTI_Q が無いため、features.multi を見ずに呼んで実際に落ちた）。 */
  const has = (feat, fn) => hasFeature(feat) && typeof fn === 'function';

  if(fcCatId && hasFeature('flashcards')) add('単語帳', fcCatAccuracy(fcCatId));
  if(hasFeature('quiz')) add(fmtLabel('quiz'), catAccuracy(quizId));
  if(has('scenario', typeof scenarioCatAccuracy !== 'undefined' && scenarioCatAccuracy))
    add('シナリオ', scenarioCatAccuracy(quizId));
  if(has('multi', typeof multiCatAccuracy !== 'undefined' && multiCatAccuracy))
    add('複数選択', multiCatAccuracy(quizId));
  if(has('pseudo', typeof pseudoCatAccuracy !== 'undefined' && pseudoCatAccuracy))
    add(fmtLabel('pseudo'), pseudoCatAccuracy(quizId));
  if(has('ordering', typeof orderingCatAccuracy !== 'undefined' && orderingCatAccuracy))
    add('順序', orderingCatAccuracy(quizId));
  if(has('matching', typeof matchingCatAccuracy !== 'undefined' && matchingCatAccuracy))
    add('マッチング', matchingCatAccuracy(quizId));
  return out;
}

// 出題数で重み付けした平均。記録が無ければ pct は null
function mergeSources(sources){
  const total = sources.reduce((n,s)=>n+s.total, 0);
  if(!total) return {pct:null, total:0};
  const sum = sources.reduce((n,s)=>n + s.pct*s.total, 0);
  return {pct: Math.round(sum/total), total};
}

function weakDiagnosis(){
  const rows = [];
  FC_CATS_DEF.forEach(({id, name})=>{
    // 過去問カテゴリIDは「'cat_' を除いたもの」という命名規約
    const sources = catSources(id.replace('cat_',''), id);
    const m = mergeSources(sources);
    rows.push({ id, name, pct:m.pct, total:m.total, sources });
  });
  (CERT.quizOnlyCats || []).forEach(qid=>{
    const info = QCAT.find(c=>c.id===qid);
    if(!info) return;                    // 定義されていないカテゴリは黙って飛ばす
    const sources = catSources(qid, null);
    const m = mergeSources(sources);
    rows.push({ id:qid, name:info.name, pct:m.pct, total:m.total, sources });
  });
  return rows;
}

/* 弱点診断 → そのカテゴリだけをすぐ練習する（2026-12-22 追加）
   診断を読んだあと、タブを移ってカテゴリを選び直す手間をなくす。問題が1問以上ある形式だけボタンを出す。 */
function weakPracticeKinds(rowId){
  const qc = rowId.replace(/^cat_/, '');
  const has = (feat, bank) => hasFeature(feat) && Array.isArray(bank) && bank.some(q => q.c === qc);
  const kinds = [];
  if(hasFeature('flashcards') && FC_CATS_DEF.some(c => c.id === rowId) && buildCards().some(c => c.catId === rowId)) kinds.push('fc');
  if(has('quiz', typeof QQ !== 'undefined' ? QQ : null)) kinds.push('quiz');
  if(has('scenario', typeof SCENARIO_Q !== 'undefined' ? SCENARIO_Q : null)) kinds.push('scenario');
  if(has('pseudo', typeof pseudoBank === 'function' ? pseudoBank() : null)) kinds.push('pseudo');
  return kinds;
}
function weakActionsHtml(rowId){
  const label = {fc:fmtLabel('fc'), quiz:fmtLabel('quiz'), scenario:fmtLabel('scenario'), pseudo:fmtLabel('pseudo')};
  const kinds = weakPracticeKinds(rowId);
  if(!kinds.length) return '';
  return `<div class="weak-acts">${kinds.map(k =>
    `<button class="btn btn-secondary btn-sm" onclick="weakPractice('${k}','${rowId}')">${escHtml(label[k])}で練習</button>`).join('')}</div>`;
}
function weakPractice(kind, rowId){
  const qc = rowId.replace(/^cat_/, '');
  if(kind === 'fc'){
    switchTab('fc'); fcPickInit(); fcPickWeak = false; fcPick.clear(); fcPick.add(rowId); fcStart(false);
  } else if(kind === 'quiz'){ switchTab('quiz'); startQuiz(qc, true); }
  else if(kind === 'scenario'){ switchTab('scenario'); startScenario(qc, true); }
  else if(kind === 'pseudo'){ switchTab('pseudo'); startPseudo(qc, true); }
  window.scrollTo(0, 0);
}

function renderWeak(){
  const el = document.getElementById('weak-container');
  if(!el) return;
  const rows = weakDiagnosis();
  const answered = rows.filter(r=>r.total > 0).sort((a,b)=>a.pct-b.pct);
  const unanswered = rows.filter(r=>r.total === 0);
  const weakest = answered.slice(0, 3);

  // どの形式の記録が集計に入っているかを内訳で示す（2026-08-25 追加）。
  // 「単語帳だけの数字なのか、科目Bも含むのか」が分かると診断を信用できる。
  const sourceHtml = (r)=>{
    if(!r.sources || !r.sources.length) return '';
    return `<div class="cat-src">${r.sources.map(s=>
      `<span><b style="color:${accColor(s.pct)}">${s.pct}%</b> ${escHtml(s.label)}<i>${s.total}回</i></span>`
    ).join('')}</div>`;
  };

  const rowHtml = (r)=>`
    <div class="category-card" style="cursor:default;">
      <div class="cat-head"><span class="cat-name">${escHtml(r.name)}</span>
        <span class="cat-count">${r.total>0 ? r.total+'回' : '未挑戦'}</span></div>
      ${r.total>0 ? `
        <div class="cat-acc-bar"><div class="cat-acc-fill" style="width:${r.pct}%;background:${accColor(r.pct)}"></div></div>
        <div class="cat-acc-text">正答率 ${r.pct}%</div>
        ${sourceHtml(r)}
      ` : `<div class="cat-acc-text">まだ記録がありません</div>`}
    </div>`;

  const prescriptionHtml = weakest.length ? weakest.map(r=>{
    const rx = WEAK_PRESCRIPTIONS[r.id];
    if(!rx) return '';
    // 道場を持たない資格（features.dojo=false）ではラボ導線を出さない
    const labHtml = (rx.lab && hasFeature('dojo'))
      ? `<br>${ico('belt')} おすすめ道場：<strong>${escHtml(DOJO_LAB_NAME[rx.lab]||rx.lab)}</strong>` : '';
    return `<div class="quiz-card" style="margin-bottom:12px;">
      <div class="quiz-cat-tag">${ico('target')} ${escHtml(r.name)}（正答率 ${r.pct}%）</div>
      <div style="font-size:13.5px;line-height:1.8;">${escHtml(rx.text)}${labHtml}</div>
      ${weakActionsHtml(r.id)}
    </div>`;
  }).join('') : `<div class="empty-sub">まだ十分な学習記録がありません。単語帳や${escHtml(fmtLabel('quiz'))}に取り組むとここに弱点が表示されます。</div>`;

  const os = overallStats();
  const timeHint = weakest.length
    ? `苦手カテゴリ（${weakest.map(r=>r.name).join('・')}）に学習時間の6割程度を配分し、残りは全体の復習に回すのがおすすめです。`
    : `まずは単語帳・${fmtLabel('quiz')}を一通り触って記録を作りましょう。記録が増えるほど診断が正確になります。`;

  el.innerHTML = `
    <div class="quiz-home">
      <div class="quiz-home-title">${ico('target')} 弱点診断</div>
      <div class="quiz-home-sub">収録している全ての形式（${escHtml(enabledFormatNames().join('・'))}）の正答率をカテゴリ別に集計し、重点強化ポイントを提案します。カードの下の内訳で、どの形式の記録が入っているか確認できます。</div>
      <div class="overall-stats">
        <div class="os-chip"><span class="os-num">${os.answered}</span><span class="os-lbl">${escHtml(fmtLabel('quiz'))} 累計解答数</span></div>
        <div class="os-chip"><span class="os-num" style="color:${accColor(os.pct)}">${os.pct}%</span><span class="os-lbl">${escHtml(fmtLabel('quiz'))} 全体正答率</span></div>
      </div>

      <div class="review-bar info">
        <div class="review-label">${ico('clock')} ${escHtml(timeHint)}</div>
      </div>

      <div style="font-family:var(--disp);font-size:14px;font-weight:700;margin:18px 0 10px;">重点強化カテゴリ</div>
      ${prescriptionHtml}

      <div style="font-family:var(--disp);font-size:14px;font-weight:700;margin:18px 0 10px;">カテゴリ別 正答率一覧</div>
      <div class="category-grid">${answered.map(rowHtml).join('')}${unanswered.map(rowHtml).join('')}</div>
    </div>`;
}

// ─── シナリオ問題（段階3-7）────────────────────────────────
// 過去問クイズエンジンとは独立させ、既存の過去問フロー（実データが乗っている）に
// 影響を与えないようにしている。カテゴリ体系はQCATを共用。
function scenarioCatAccuracy(catId){
  let r=0, w=0;
  SCENARIO_Q.forEach((q)=>{
    if(q.c!==catId) return;
    const a = state.scenarioStats.answered[q.id];
    if(a){ r+=a.r; w+=a.w; }
  });
  const total = r+w;
  return total ? {pct:Math.round(r/total*100), total} : null;
}
function scenarioOverallStats(){
  let r=0, w=0;
  Object.values(state.scenarioStats.answered).forEach(a=>{ r+=a.r; w+=a.w; });
  return {answered:r+w, pct:(r+w)?Math.round(r/(r+w)*100):0, wrongCount:state.scenarioStats.wrong.length};
}
function recordScenarioAnswer(q, isCorrect){
  const id = q.id;
  const st = state.scenarioStats;
  if(!st.answered[id]) st.answered[id] = {r:0, w:0};
  if(isCorrect){
    st.answered[id].r++;
    st.wrong = st.wrong.filter(x=>x!==id);
  } else {
    st.answered[id].w++;
    if(!st.wrong.includes(id)) st.wrong.push(id);
  }
  save();
}

function renderScenarioHome(){
  state.scenario.session = null;
  const el = document.getElementById('scenario-layout');
  if(!el) return;
  const selCat = state.scenario.selectedCatId;
  const os = scenarioOverallStats();

  const catCardsHtml = QCAT.map(cat=>{
    const n = SCENARIO_Q.filter(q=>q.c===cat.id).length;
    if(n===0) return '';
    const acc = scenarioCatAccuracy(cat.id);
    const accHtml = acc
      ? `<div class="cat-acc-bar"><div class="cat-acc-fill" style="width:${acc.pct}%;background:${accColor(acc.pct)}"></div></div>
         <div class="cat-acc-text">正答率 ${acc.pct}%（${acc.total}回）</div>`
      : `<div class="cat-acc-text">未挑戦</div>`;
    return `<div class="category-card${selCat===cat.id?' active-cat':''}" onclick="selectScenarioCat('${cat.id}')" role="button" tabindex="0">
      <div class="cat-head"><span class="cat-icon tone-${cat.tone||'orange'}">${ico(cat.icon)}</span><span class="cat-name">${cat.name}</span><span class="cat-count">${n}問</span></div>
      ${accHtml}
    </div>`;
  }).join('');

  const totalQ = SCENARIO_Q.length;
  const selName = selCat ? (QCAT.find(c=>c.id===selCat)||{}).name : '';
  const selCount = selCat ? SCENARIO_Q.filter(q=>q.c===selCat).length : totalQ;


  const reviewHtml = os.wrongCount > 0 ? `
    <div class="review-bar">
      <div class="review-label"><strong>${os.wrongCount} 問</strong>の間違えたシナリオ問題があります。正解するとリストから消えます。</div>
      <button class="btn btn-secondary" onclick="startScenarioWrongReview()">${ico('flame')} 苦手を復習する</button>
    </div>` : '';

  el.innerHTML = `
    <div class="quiz-home">
      <div class="quiz-home-title">${ico('puzzle')} シナリオ問題チャレンジ</div>
      <div class="quiz-home-sub">「〇〇したい場合、どのサービスを使うか」形式の実践的な問題です。カテゴリを選んで学習するか、全問ランダムで挑戦できます。全 ${totalQ} 問収録。</div>
      ${homeProgressHtml({bank:SCENARIO_Q, stats:state.scenarioStats, accFn:scenarioCatAccuracy, selectFn:'selectScenarioCat', selCat})}
      ${reviewHtml}
      <div class="quiz-start-bar">
        <div class="sel-cat-label">${selCat ? `<strong>${selName}</strong>（${selCount}問）を選択中` : `<strong>全カテゴリ</strong>（${totalQ}問）`}</div>
        <select class="qcount-select" id="s-count">
          <option value="10">10問</option>
          <option value="20">20問</option>
          <option value="all" selected>全問</option>
        </select>
        <button class="btn btn-secondary" onclick="startScenario('${selCat||'all'}',false)">${ico('book')} 順番に</button>
        <button class="btn btn-primary" onclick="startScenario('${selCat||'all'}',true)">${ico('shuffle')} ランダム</button>
      </div>
      <div class="category-grid">${catCardsHtml}</div>
    </div>`;
}
function selectScenarioCat(catId){
  state.scenario.selectedCatId = state.scenario.selectedCatId === catId ? null : catId;
  renderScenarioHome();
}
function startScenario(catId, shuffle){
  let qs = catId==='all' ? [...SCENARIO_Q] : SCENARIO_Q.filter(q=>q.c===catId);
  if(shuffle) qs = qs.sort(()=>Math.random()-.5);
  const countSel = document.getElementById('s-count');
  const limit = countSel && countSel.value !== 'all' ? parseInt(countSel.value,10) : qs.length;
  qs = qs.slice(0, limit);
  launchScenarioSession(qs, {catId, shuffle, mode:'normal'});
}
function startScenarioWrongReview(){
  const wrongSet = new Set(state.scenarioStats.wrong);
  let qs = SCENARIO_Q.filter(q=>wrongSet.has(q.id));
  if(!qs.length){ toast(ico('confetti')+' 復習する問題はありません'); return; }
  qs = qs.sort(()=>Math.random()-.5);
  launchScenarioSession(qs, {catId:'wrong', shuffle:true, mode:'review'});
}
function launchScenarioSession(qs, meta){
  if(!qs || !qs.length){ toast('出題できる問題がありません（範囲を変えてください）'); return; }   // 空のまま始めると表示で止まる（2026-12-22）
  state.scenario.session = {questions:qs, index:0, correct:0, wrong:0, wrongThisRun:[], ...meta};
  state.resultCtx = 'scenario';
  renderScenarioSession();
}
function quitScenario(){
  const sess = state.scenario.session;
  if(sess && sess.index > 0 && !confirm('シナリオ問題を終了しますか？（途中の成績も記録されています）')) return;
  renderScenarioHome();
}
function renderScenarioSession(){
  const sess = state.scenario.session;
  const el = document.getElementById('scenario-layout');
  const q = sess.questions[sess.index];
  const total = sess.questions.length;
  const pct = Math.round(sess.index/total*100);
  const catInfo = QCAT.find(c=>c.id===q.c) || {name:q.c, icon:'puzzle'};
  const letters = ['A','B','C','D','E'];
  const isMulti = Array.isArray(q.a);
  const modeTag = sess.mode==='review' ? ico('flame')+' 苦手復習 ／ ' : '';
  // 選択肢の表示順を毎回シャッフル（解答するまでは固定）。判定は常に元のインデックス基準。
  const displayOrder = shuffleIndices(q.o.length);

  el.innerHTML = `
    <div class="quiz-session">
      <div class="qsess-header">
        <div style="font-family:var(--disp);font-weight:700;font-size:15px;">${modeTag}${ico('puzzle')} ${catInfo.name}</div>
        <div style="display:flex;align-items:center;gap:10px;">
          <div class="q-prog-bar"><div class="q-prog-fill" style="width:${pct}%"></div></div>
          <span style="font-size:12px;color:var(--dim);font-family:var(--disp);">${sess.index+1} / ${total}</span>
        </div>
      </div>
      <div style="display:flex;gap:16px;margin-bottom:12px;align-items:center;">
        <div style="text-align:center"><span style="font-family:var(--disp);font-size:16px;font-weight:700;color:var(--ok)" data-sess="correct">${sess.correct}</span><div style="font-size:10.5px;color:var(--dim)">正解</div></div>
        <div style="text-align:center"><span style="font-family:var(--disp);font-size:16px;font-weight:700;color:var(--ng)" data-sess="wrong">${sess.wrong}</span><div style="font-size:10.5px;color:var(--dim)">不正解</div></div>
        <button class="btn btn-secondary" style="width:auto;margin-left:auto;font-size:12px;padding:7px 13px" onclick="quitScenario()">← 終了</button>
      </div>
      <div class="quiz-card">
        <div class="quiz-cat-tag">${ico('puzzle')} ${catInfo.name}${isMulti?' ／ 複数選択':''}</div>
        ${qStem(q)}
        ${qFigure(q)}
        <div class="quiz-choices" id="scenario-choices">
          ${displayOrder.map((origIdx,pos)=>`
            <button class="quiz-choice" id="sc-${origIdx}" onclick="selectScenarioAnswer(${origIdx})">
              <div class="choice-letter">${letters[pos]}</div>
              <div>${escHtml(q.o[origIdx])}</div>
            </button>`).join('')}
        </div>
        ${isMulti ? `<div style="margin-top:13px;display:flex;justify-content:flex-end"><button class="btn btn-primary" id="scenario-multi-submit" style="width:auto;display:none" onclick="submitScenarioMulti()">回答する</button></div>` : ''}
        <div class="quiz-explain" id="scenario-explain"></div>
      </div>
      <div class="quiz-nav" id="scenario-nav" style="display:none;">
        <button class="btn btn-primary" style="width:auto" onclick="nextScenarioQuestion()" id="next-s-btn">次の問題 →</button>
      </div>
      <div class="kbd-hint"><kbd>A</kbd>〜<kbd>D</kbd> または <kbd>1</kbd>〜<kbd>4</kbd> で回答 ・ <kbd>Enter</kbd> で次へ</div>
    </div>`;
  if(isMulti) window._scenarioMultiSelected = [];
  window._scenarioAnswered = false;
  window._scenarioOrder = displayOrder;
}
function selectScenarioAnswer(idx){
  const sess = state.scenario.session;
  if(!sess || window._scenarioAnswered) return;
  const q = sess.questions[sess.index];
  const isMulti = Array.isArray(q.a);
  const btn = document.getElementById('sc-'+idx);
  if(!btn || btn.disabled) return;

  if(isMulti){
    const pos2 = window._scenarioMultiSelected.indexOf(idx);
    if(pos2===-1){ window._scenarioMultiSelected.push(idx); btn.classList.add('selected-multi'); }
    else{ window._scenarioMultiSelected.splice(pos2,1); btn.classList.remove('selected-multi'); }
    const submitBtn = document.getElementById('scenario-multi-submit');
    if(submitBtn) submitBtn.style.display = window._scenarioMultiSelected.length>0 ? 'block' : 'none';
    return;
  }

  window._scenarioAnswered = true;
  document.querySelectorAll('#scenario-choices .quiz-choice').forEach(b=>b.disabled=true);
  const correct = idx === q.a;
  btn.classList.add(correct?'correct':'wrong');
  if(!correct) document.getElementById('sc-'+q.a).classList.add('correct');
  if(correct) sess.correct++; else { sess.wrong++; sess.wrongThisRun.push(q.id); }
  syncSessCounts(sess);
  recordScenarioAnswer(q, correct);
  showScenarioExplain(q.e);
}
function submitScenarioMulti(){
  const sess = state.scenario.session;
  if(!sess || window._scenarioAnswered) return;
  const q = sess.questions[sess.index];
  window._scenarioAnswered = true;
  const selected = window._scenarioMultiSelected.slice().sort((a,b)=>a-b);
  const correct = q.a.slice().sort((a,b)=>a-b);
  const isCorrect = JSON.stringify(selected) === JSON.stringify(correct);
  document.querySelectorAll('#scenario-choices .quiz-choice').forEach(b=>b.disabled=true);
  selected.forEach(i=>document.getElementById('sc-'+i).classList.add(isCorrect?'correct':'wrong'));
  correct.forEach(i=>document.getElementById('sc-'+i).classList.add('correct'));
  if(isCorrect) sess.correct++; else { sess.wrong++; sess.wrongThisRun.push(q.id); }
  syncSessCounts(sess);
  recordScenarioAnswer(q, isCorrect);
  document.getElementById('scenario-multi-submit').style.display = 'none';
  showScenarioExplain(q.e);
}
function showScenarioExplain(text){
  const ex = document.getElementById('scenario-explain');
  ex.textContent = text;
  ex.classList.add('show');
  const nav = document.getElementById('scenario-nav');
  nav.style.display = 'flex';
  const btn = document.getElementById('next-s-btn');
  if(btn) btn.focus({preventScroll:true});
}
function nextScenarioQuestion(){
  const sess = state.scenario.session;
  sess.index++;
  if(sess.index >= sess.questions.length){
    state.lastScenarioRun = {catId:sess.catId, shuffle:sess.shuffle, mode:sess.mode, wrongThisRun:sess.wrongThisRun.slice()};
    showResultScreen(sess.correct, sess.correct+sess.wrong);
    state.scenario.session = null;
  } else renderScenarioSession();
}

// ─── 複数選択問題（段階3-7追加分） ──────────────────────────
// 択一式のQQ/SCENARIO_Qとは別の、チェックボックス複数選択専用エンジン。
/* 複数選択問題のバンク。資格によっては data.js に MULTI_Q が無いので、
   直接参照せずここを通す（engine-formats.js の orderingBank() と同じ流儀）。
   2026-08-25：機能トグルを見ずに呼ぶと落ちる作りだったため導入した。 */
function multiBank(){ return (typeof MULTI_Q !== 'undefined' && Array.isArray(MULTI_Q)) ? MULTI_Q : []; }

// 組み込み問題(MULTI_Q)はcardEdits/hiddenCardsと同じ要領でmultiQEdits/hiddenMultiQを
// 重ねて編集・非表示にできる。customMultiQでユーザー独自の複数選択問題も追加できる。
// Fisher-Yates。[0..n-1]をシャッフルした配列を返す（選択肢の表示順シャッフル用）。
function shuffleIndices(n){
  const arr = Array.from({length:n}, (_,i)=>i);
  for(let i = arr.length - 1; i > 0; i--){
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
function buildMultiQuestions(){
  const out = [];
  multiBank().forEach(q=>{
    if((state.hiddenMultiQ||[]).includes(q.id)) return;
    const ov = (state.multiQEdits||{})[q.id];
    out.push(ov ? Object.assign({}, q, ov, {builtin:true}) : Object.assign({}, q, {builtin:true}));
  });
  (state.customMultiQ||[]).forEach(q=>out.push(Object.assign({}, q, {builtin:false})));
  return out;
}
function multiCatAccuracy(catId){
  let r=0, w=0;
  buildMultiQuestions().forEach((q)=>{
    if(q.c!==catId) return;
    const a = state.multiStats.answered[q.id];
    if(a){ r+=a.r; w+=a.w; }
  });
  const total = r+w;
  return total ? {pct:Math.round(r/total*100), total} : null;
}
function multiOverallStats(){
  let r=0, w=0;
  Object.values(state.multiStats.answered).forEach(a=>{ r+=a.r; w+=a.w; });
  return {answered:r+w, pct:(r+w)?Math.round(r/(r+w)*100):0, wrongCount:state.multiStats.wrong.length};
}
function recordMultiAnswer(q, isCorrect){
  const id = q.id;
  const st = state.multiStats;
  if(!st.answered[id]) st.answered[id] = {r:0, w:0};
  if(isCorrect){
    st.answered[id].r++;
    st.wrong = st.wrong.filter(x=>x!==id);
  } else {
    st.answered[id].w++;
    if(!st.wrong.includes(id)) st.wrong.push(id);
  }
  save();
}

function renderMultiHome(){
  state.multi.session = null;
  const el = document.getElementById('multi-layout');
  if(!el) return;
  const all = buildMultiQuestions();
  const selCat = state.multi.selectedCatId;
  const os = multiOverallStats();
  const hiddenCount = (state.hiddenMultiQ||[]).length;

  const catCardsHtml = QCAT.map(cat=>{
    const n = all.filter(q=>q.c===cat.id).length;
    if(n===0) return '';
    const acc = multiCatAccuracy(cat.id);
    const accHtml = acc
      ? `<div class="cat-acc-bar"><div class="cat-acc-fill" style="width:${acc.pct}%;background:${accColor(acc.pct)}"></div></div>
         <div class="cat-acc-text">正答率 ${acc.pct}%（${acc.total}回）</div>`
      : `<div class="cat-acc-text">未挑戦</div>`;
    return `<div class="category-card${selCat===cat.id?' active-cat':''}" onclick="selectMultiCat('${cat.id}')" role="button" tabindex="0">
      <div class="cat-head"><span class="cat-icon tone-${cat.tone||'orange'}">${ico(cat.icon)}</span><span class="cat-name">${cat.name}</span><span class="cat-count">${n}問</span></div>
      ${accHtml}
    </div>`;
  }).join('');

  const totalQ = all.length;
  const selName = selCat ? (QCAT.find(c=>c.id===selCat)||{}).name : '';
  const selCount = selCat ? all.filter(q=>q.c===selCat).length : totalQ;


  const reviewHtml = os.wrongCount > 0 ? `
    <div class="review-bar">
      <div class="review-label"><strong>${os.wrongCount} 問</strong>の間違えた複数選択問題があります。正解するとリストから消えます。</div>
      <button class="btn btn-secondary" onclick="startMultiWrongReview()">${ico('flame')} 苦手を復習する</button>
    </div>` : '';

  el.innerHTML = `
    <div class="quiz-home">
      <div class="quiz-home-title">${ico('ballot')} 複数選択問題チャレンジ</div>
      <div class="quiz-home-sub">本番試験にある「〇つ選択してください」形式の問題です。チェックボックスで複数選択して回答します。全 ${totalQ} 問収録。</div>
      ${homeProgressHtml({bank:all, stats:state.multiStats, accFn:multiCatAccuracy, selectFn:'selectMultiCat', selCat})}
      ${reviewHtml}
      <div class="quiz-start-bar">
        <div class="sel-cat-label">${selCat ? `<strong>${selName}</strong>（${selCount}問）を選択中` : `<strong>全カテゴリ</strong>（${totalQ}問）`}</div>
        <select class="qcount-select" id="m-count">
          <option value="10">10問</option>
          <option value="20">20問</option>
          <option value="all" selected>全問</option>
        </select>
        <button class="btn btn-secondary" onclick="startMulti('${selCat||'all'}',false)">${ico('book')} 順番に</button>
        <button class="btn btn-primary" onclick="startMulti('${selCat||'all'}',true)">${ico('shuffle')} ランダム</button>
      </div>
      <div style="display:flex;gap:8px;margin-bottom:14px;">
        <button class="btn btn-secondary" style="width:auto" onclick="openMultiForm()">＋ 問題を追加</button>
        <button class="btn btn-secondary" style="width:auto" onclick="openHiddenMultiQ()">${ico('archive')} 非表示（${hiddenCount}）</button>
      </div>
      <div class="category-grid">${catCardsHtml}</div>
    </div>

    <div class="add-card-form" id="multi-form">
      <div class="form-group"><label>問題文</label><textarea id="mf-q" placeholder="例: 〜な場合、正しいものを選択してください。（2つ選択してください。）" style="min-height:60px;"></textarea></div>
      <div class="form-group"><label>カテゴリ</label>
        <select id="mf-cat">${QCAT.map(c=>`<option value="${c.id}">${escHtml(c.name)}</option>`).join('')}</select>
      </div>
      <div class="form-group">
        <label>正解の数</label>
        <select id="mf-mode" onchange="document.getElementById('mf-n-row').style.display=this.value==='fixed'?'block':'none'">
          <option value="fixed">〇つ選択してください（数を指定）</option>
          <option value="all">すべて選択してください（数を明示しない）</option>
        </select>
      </div>
      <div class="form-group" id="mf-n-row"><label>正解の数</label><input type="text" id="mf-n" placeholder="例: 2"></div>
      <div class="form-group"><label>選択肢（正解にはチェック。空欄の行は無視されます。最大6つ）</label>
        ${[0,1,2,3,4,5].map(i=>`
          <div style="display:flex;gap:8px;align-items:center;margin-bottom:6px;">
            <input type="checkbox" id="mf-correct-${i}" style="width:auto;flex-shrink:0;">
            <input type="text" id="mf-opt-${i}" placeholder="選択肢${String.fromCharCode(65+i)}" style="flex:1;">
          </div>`).join('')}
      </div>
      <div class="form-group"><label>解説</label><textarea id="mf-e" placeholder="正解の理由の解説"></textarea></div>
      <div class="form-actions">
        <button class="btn btn-secondary" onclick="closeMultiForm()">キャンセル</button>
        <button class="btn btn-primary" onclick="submitMultiForm()" style="width:auto" id="mf-submit-btn">追加</button>
      </div>
    </div>

    <div class="cs-card" id="hidden-multi-list" style="display:none;"></div>`;
}
function selectMultiCat(catId){
  state.multi.selectedCatId = state.multi.selectedCatId === catId ? null : catId;
  renderMultiHome();
}
function startMulti(catId, shuffle){
  let qs = buildMultiQuestions();
  qs = catId==='all' ? qs : qs.filter(q=>q.c===catId);
  if(shuffle) qs = qs.sort(()=>Math.random()-.5);
  const countSel = document.getElementById('m-count');
  const limit = countSel && countSel.value !== 'all' ? parseInt(countSel.value,10) : qs.length;
  qs = qs.slice(0, limit);
  if(!qs.length){ toast('問題がありません','error'); return; }
  launchMultiSession(qs, {catId, shuffle, mode:'normal'});
}
function startMultiWrongReview(){
  const wrongSet = new Set(state.multiStats.wrong);
  let qs = buildMultiQuestions().filter(q=>wrongSet.has(q.id));
  if(!qs.length){ toast(ico('confetti')+' 復習する問題はありません'); return; }
  qs = qs.sort(()=>Math.random()-.5);
  launchMultiSession(qs, {catId:'wrong', shuffle:true, mode:'review'});
}
function launchMultiSession(qs, meta){
  if(!qs || !qs.length){ toast('出題できる問題がありません（範囲を変えてください）'); return; }   // 空のまま始めると表示で止まる（2026-12-22）
  state.multi.session = {questions:qs, index:0, correct:0, wrong:0, wrongThisRun:[], ...meta};
  state.resultCtx = 'multi';
  renderMultiSession();
}
function quitMulti(){
  const sess = state.multi.session;
  if(sess && sess.index > 0 && !confirm('複数選択問題を終了しますか？（途中の成績も記録されています）')) return;
  renderMultiHome();
}
function renderMultiSession(){
  const sess = state.multi.session;
  const el = document.getElementById('multi-layout');
  const q = sess.questions[sess.index];
  const total = sess.questions.length;
  const pct = Math.round(sess.index/total*100);
  const catInfo = QCAT.find(c=>c.id===q.c) || {name:q.c, icon:'ballot'};
  const letters = ['A','B','C','D','E','F'];
  const modeTag = sess.mode==='review' ? ico('flame')+' 苦手復習 ／ ' : '';
  const countHint = q.n ? `（${q.n}つ選択してください）` : '（正しいものをすべて選択してください）';
  // 選択肢の表示順を毎回シャッフル（解答するまでは固定・renderMultiSessionは新しい設問に
  // 移るときだけ呼ばれるため、回答中に並びが変わることはない）。
  // 正誤判定・DOM要素IDは常に元のインデックス基準（q.o/q.aのインデックス）で行い、
  // 表示位置には依存しない。displayOrder[表示位置] = 元のインデックス。
  const displayOrder = shuffleIndices(q.o.length);

  el.innerHTML = `
    <div class="quiz-session">
      <div class="qsess-header">
        <div style="font-family:var(--disp);font-weight:700;font-size:15px;">${modeTag}${ico('ballot')} ${catInfo.name}</div>
        <div style="display:flex;align-items:center;gap:10px;">
          <div class="q-prog-bar"><div class="q-prog-fill" style="width:${pct}%"></div></div>
          <span style="font-size:12px;color:var(--dim);font-family:var(--disp);">${sess.index+1} / ${total}</span>
        </div>
      </div>
      <div style="display:flex;gap:16px;margin-bottom:12px;align-items:center;">
        <div style="text-align:center"><span style="font-family:var(--disp);font-size:16px;font-weight:700;color:var(--ok)" data-sess="correct">${sess.correct}</span><div style="font-size:10.5px;color:var(--dim)">正解</div></div>
        <div style="text-align:center"><span style="font-family:var(--disp);font-size:16px;font-weight:700;color:var(--ng)" data-sess="wrong">${sess.wrong}</span><div style="font-size:10.5px;color:var(--dim)">不正解</div></div>
        <button class="btn btn-secondary" style="width:auto;margin-left:auto;font-size:12px;padding:7px 13px" onclick="quitMulti()">← 終了</button>
      </div>
      <div class="quiz-card">
        <div class="quiz-cat-tag">${ico('ballot')} ${catInfo.name} ／ 複数選択${countHint}${q.verify?' ／ <span style="color:var(--orange)">'+ico('warning')+' 要確認</span>':''}</div>
        ${qStem(q)}
        <div class="quiz-choices" id="multi-choices">
          ${displayOrder.map((origIdx,pos)=>`
            <button class="quiz-choice" id="mc-${origIdx}" onclick="toggleMultiChoice(${origIdx})">
              <div class="choice-letter">${letters[pos]}</div>
              <div>${escHtml(q.o[origIdx])}</div>
            </button>`).join('')}
        </div>
        <div style="margin-top:13px;display:flex;justify-content:flex-end">
          <button class="btn btn-primary" id="multi-answer-submit" style="width:auto;" onclick="submitMultiAnswer()">回答する</button>
        </div>
        <div class="quiz-explain" id="multi-explain"></div>
        <div style="text-align:center;margin-top:10px;">
          <button class="card-action-btn" onclick="editMultiQuestion('${escAttr(q.id)}')">${ico('pencil')} 編集</button>
          <button class="card-action-btn del" onclick="deleteMultiQuestion('${escAttr(q.id)}')">${ico('trash')} 削除</button>
        </div>
      </div>
      <div class="quiz-nav" id="multi-nav" style="display:none;">
        <button class="btn btn-primary" style="width:auto" onclick="nextMultiQuestion()" id="next-m-btn">次の問題 →</button>
      </div>
    </div>`;
  window._multiSelected = [];
  window._multiAnswered = false;
}
function toggleMultiChoice(idx){
  if(window._multiAnswered) return;
  const btn = document.getElementById('mc-'+idx);
  if(!btn) return;
  const pos = window._multiSelected.indexOf(idx);
  if(pos===-1){ window._multiSelected.push(idx); btn.classList.add('selected-multi'); }
  else{ window._multiSelected.splice(pos,1); btn.classList.remove('selected-multi'); }
}
function submitMultiAnswer(){
  const sess = state.multi.session;
  if(!sess || window._multiAnswered) return;
  if(window._multiSelected.length === 0){ toast('少なくとも1つ選択してください','error'); return; }
  const q = sess.questions[sess.index];
  window._multiAnswered = true;
  const selected = window._multiSelected.slice().sort((a,b)=>a-b);
  const correct = q.a.slice().sort((a,b)=>a-b);
  const isCorrect = JSON.stringify(selected) === JSON.stringify(correct);
  document.querySelectorAll('#multi-choices .quiz-choice').forEach(b=>b.disabled=true);
  selected.forEach(i=>document.getElementById('mc-'+i).classList.add(isCorrect?'correct':(correct.includes(i)?'correct':'wrong')));
  correct.forEach(i=>document.getElementById('mc-'+i).classList.add('correct'));
  if(isCorrect) sess.correct++; else { sess.wrong++; sess.wrongThisRun.push(q.id); }
  syncSessCounts(sess);
  recordMultiAnswer(q, isCorrect);
  document.getElementById('multi-answer-submit').style.display = 'none';
  const ex = document.getElementById('multi-explain');
  ex.textContent = q.e;
  ex.classList.add('show');
  const nav = document.getElementById('multi-nav');
  nav.style.display = 'flex';
  const btn = document.getElementById('next-m-btn');
  if(btn) btn.focus({preventScroll:true});
}
function nextMultiQuestion(){
  const sess = state.multi.session;
  sess.index++;
  if(sess.index >= sess.questions.length){
    state.lastMultiRun = {catId:sess.catId, shuffle:sess.shuffle, mode:sess.mode, wrongThisRun:sess.wrongThisRun.slice()};
    showResultScreen(sess.correct, sess.correct+sess.wrong);
    state.multi.session = null;
  } else renderMultiSession();
}

// ─── 複数選択問題：編集・追加・非表示 ───────────────────────
let editingMultiQ = null;   // null | {kind:'builtin', id} | {kind:'custom', id}
function openMultiForm(){
  editingMultiQ = null;
  const f = document.getElementById('multi-form');
  if(!f) return;
  f.classList.add('open');
  document.getElementById('mf-submit-btn').textContent = '追加';
  document.getElementById('mf-q').focus();
}
function closeMultiForm(){
  editingMultiQ = null;
  const f = document.getElementById('multi-form');
  if(f) f.classList.remove('open');
}
function submitMultiForm(){
  const qText = document.getElementById('mf-q').value.trim();
  const cat = document.getElementById('mf-cat').value;
  const mode = document.getElementById('mf-mode').value;
  const nVal = parseInt(document.getElementById('mf-n').value, 10);
  const eText = document.getElementById('mf-e').value.trim();
  const opts = [], correct = [];
  for(let i=0;i<6;i++){
    const t = document.getElementById('mf-opt-'+i).value.trim();
    if(!t) continue;
    const isCorrect = document.getElementById('mf-correct-'+i).checked;
    if(isCorrect) correct.push(opts.length);
    opts.push(t);
  }
  if(!qText || opts.length < 2){ toast('問題文と2つ以上の選択肢を入力してください','error'); return; }
  if(correct.length === 0){ toast('正解を少なくとも1つチェックしてください','error'); return; }
  const n = mode==='fixed' && nVal ? nVal : null;
  if(n && correct.length !== n){ toast(`正解の数（${n}）とチェックした数（${correct.length}）が一致しません`,'error'); return; }

  if(editingMultiQ && editingMultiQ.kind==='builtin'){
    if(!state.multiQEdits) state.multiQEdits = {};
    state.multiQEdits[editingMultiQ.id] = {q:qText, c:cat, n, o:opts, a:correct, e:eText};
    toast('問題を更新しました ✓');
  } else if(editingMultiQ && editingMultiQ.kind==='custom'){
    const item = (state.customMultiQ||[]).find(x=>x.id===editingMultiQ.id);
    if(item) Object.assign(item, {q:qText, c:cat, n, o:opts, a:correct, e:eText});
    toast('問題を更新しました ✓');
  } else {
    if(!state.customMultiQ) state.customMultiQ = [];
    state.customMultiQ.push({id:'cm::'+Date.now(), q:qText, c:cat, n, o:opts, a:correct, e:eText});
    toast('問題を追加しました ✓');
  }
  save();
  closeMultiForm();
  renderMultiHome();
}
function editMultiQuestion(id){
  const q = buildMultiQuestions().find(x=>x.id===id);
  if(!q) return;
  if(state.multi.session) renderMultiHome();   // セッション画面には編集フォームがないため、先にホーム画面へ戻す
  const f = document.getElementById('multi-form');
  if(f) f.classList.add('open');
  editingMultiQ = {kind:q.builtin?'builtin':'custom', id:q.id};
  document.getElementById('mf-q').value = q.q;
  document.getElementById('mf-cat').value = q.c;
  document.getElementById('mf-mode').value = q.n ? 'fixed' : 'all';
  document.getElementById('mf-n-row').style.display = q.n ? 'block' : 'none';
  document.getElementById('mf-n').value = q.n || '';
  q.o.forEach((t,i)=>{
    document.getElementById('mf-opt-'+i).value = t;
    document.getElementById('mf-correct-'+i).checked = q.a.includes(i);
  });
  for(let i=q.o.length;i<6;i++){
    document.getElementById('mf-opt-'+i).value = '';
    document.getElementById('mf-correct-'+i).checked = false;
  }
  document.getElementById('mf-submit-btn').textContent = '更新';
}
function deleteMultiQuestion(id){
  if(!confirm('この問題を削除しますか？')) return;
  const q = buildMultiQuestions().find(x=>x.id===id);
  if(!q) return;
  if(q.builtin){
    if(!state.hiddenMultiQ) state.hiddenMultiQ = [];
    if(!state.hiddenMultiQ.includes(id)) state.hiddenMultiQ.push(id);
    toast(ico('archive')+' 問題を非表示にしました（非表示から復活できます）');
  } else {
    state.customMultiQ = (state.customMultiQ||[]).filter(x=>x.id!==id);
    delete state.multiStats.answered[id];
    state.multiStats.wrong = state.multiStats.wrong.filter(x=>x!==id);
    toast('削除しました');
  }
  save();
  renderMultiHome();
}
function renderHiddenMultiQList(){
  const hidden = state.hiddenMultiQ || [];
  const items = hidden.map(id=>multiBank().find(q=>q.id===id)).filter(Boolean);
  const box = document.getElementById('hidden-multi-list');
  if(!box) return;
  box.innerHTML = `<h3>${ico('archive')} 非表示にした複数選択問題</h3>` + (items.length ? items.map(q=>`
    <div style="display:flex;align-items:center;gap:10px;background:var(--card);border:1px solid var(--line);border-radius:var(--rs);padding:10px 12px;margin-bottom:8px;">
      <div style="flex:1;font-size:13px;">${escHtml(q.q.slice(0,60))}${q.q.length>60?'…':''}</div>
      <button class="btn btn-secondary" style="width:auto;padding:6px 12px;font-size:12px;" onclick="restoreHiddenMultiQ('${escAttr(q.id)}')">復活</button>
    </div>`).join('') : '<div style="color:var(--dim);font-size:13px;">非表示の問題はありません</div>')
    + `<div class="form-actions" style="margin-top:10px;"><button class="btn btn-secondary" onclick="closeHiddenMultiQ()">閉じる</button></div>`;
}
function openHiddenMultiQ(){
  const box = document.getElementById('hidden-multi-list');
  if(!box) return;
  renderHiddenMultiQList();
  box.style.display = 'block';
}
function closeHiddenMultiQ(){
  const box = document.getElementById('hidden-multi-list');
  if(box) box.style.display = 'none';
}
function restoreHiddenMultiQ(id){
  state.hiddenMultiQ = (state.hiddenMultiQ||[]).filter(x=>x!==id);
  save();
  renderHiddenMultiQList();
}

// ─── チートシート（段階3-8） ───────────────────────────────
// ※資格固有の図解は cert.js の CERT.cheatsheetExtra から供給する。
//   以前ここにあった VPC_DIAGRAM_HTML（AWS専用）は aws/clf/cert.js へ移した。

function renderCheatsheet(){
  const el = document.getElementById('cheatsheet-container');
  if(!el) return;
  const sheetsHtml = CHEATSHEETS.map(cs => `
    <div class="cs-card">
      <h3>${ico(cs.icon||'clipboard')} ${escHtml(cs.title)}</h3>
      <div class="cmp-table-wrap">
        <table class="cmp-table${cs.headers.length >= 3 ? ' cmp-stack' : ''}">
          <thead><tr>${cs.headers.map(h=>`<th>${escHtml(h)}</th>`).join('')}</tr></thead>
          <tbody>${cs.rows.map(r=>`<tr>${r.map((c,i)=>`<td data-label="${escHtml(cs.headers[i] || '')}">${escHtml(c)}</td>`).join('')}</tr>`).join('')}</tbody>
        </table>
      </div>
    </div>`).join('');

  /* 図解は資格ごとに違う（AWSのVPC構成図はCLF-C02専用）。
     以前は VPC構成図を全資格で無条件に描いており、FEやITパスポートの
     チートシートにAWSの図が出ていた（2026-08-25修正）。
     資格固有の図は cert.js の CERT.cheatsheetExtra から供給する。 */
  const extra = CERT.cheatsheetExtra;
  const extraHtml = (extra && extra.html)
    ? `<div class="cs-card">
         <h3>${ico(extra.icon || 'blueprint')} ${escHtml(extra.title || '図解')}</h3>
         ${extra.html}
       </div>`
    : '';

  el.innerHTML = `
    <div class="quiz-home">
      <div class="quiz-home-title">${ico('clipboard')} チートシート</div>
      <div class="quiz-home-sub">試験で混同しやすい項目を並べて比較できます。</div>
      ${extraHtml}
      ${sheetsHtml}
    </div>`;
}

// ─── QUIZ HOME ────────────────────────────────────────────
function renderQuizHome(){
  state.quiz.session = null;
  const el = document.getElementById('quiz-layout');
  const selCat = state.quiz.selectedCatId;
  const os = overallStats();

  const catCardsHtml = QCAT.map(cat=>{
    const n = QQ.filter(q=>q.c===cat.id).length;
    const acc = catAccuracy(cat.id);
    const accHtml = acc
      ? `<div class="cat-acc-bar"><div class="cat-acc-fill" style="width:${acc.pct}%;background:${accColor(acc.pct)}"></div></div>
         <div class="cat-acc-text">正答率 ${acc.pct}%（${acc.total}回）</div>`
      : `<div class="cat-acc-text">未挑戦</div>`;
    return `<div class="category-card${selCat===cat.id?' active-cat':''}" onclick="selectQuizCat('${cat.id}')" role="button" tabindex="0">
      <div class="cat-head"><span class="cat-icon tone-${cat.tone||'orange'}">${ico(cat.icon)}</span><span class="cat-name">${cat.name}</span><span class="cat-count">${n}問</span></div>
      ${accHtml}
    </div>`;
  }).join('');

  const totalQ = QQ.length;
  const selName = selCat ? (QCAT.find(c=>c.id===selCat)||{}).name : '';
  const selCount = selCat ? QQ.filter(q=>q.c===selCat).length : totalQ;


  const reviewHtml = os.wrongCount > 0 ? `
    <div class="review-bar">
      <div class="review-label"><strong>${os.wrongCount} 問</strong>の間違えた問題があります。正解するとリストから消えます。</div>
      <button class="btn btn-secondary" onclick="startWrongReview()">${ico('flame')} 苦手を復習する</button>
    </div>` : '';

  el.innerHTML = `
    <div class="quiz-home">
      <div class="quiz-home-title">${ico('doc-check')} ${escHtml(CERT.quizTitle || (CERT.name + ' 過去問チャレンジ'))}</div>
      <div class="quiz-home-sub">カテゴリを選んで学習するか、全問ランダムで挑戦できます。全 ${totalQ} 問収録。</div>
      ${homeProgressHtml({bank:QQ, stats:state.quizStats, accFn:catAccuracy, selectFn:'selectQuizCat', selCat})}
      ${reviewHtml}
      <div class="quiz-start-bar">
        <div class="sel-cat-label">${selCat ? `<strong>${selName}</strong>（${selCount}問）を選択中` : `<strong>全カテゴリ</strong>（${totalQ}問）`}</div>
        <select class="qcount-select" id="q-count">
          <option value="10">10問</option>
          <option value="20">20問</option>
          <option value="all" selected>全問</option>
        </select>
        <button class="btn btn-secondary" onclick="startQuiz('${selCat||'all'}',false)">${ico('book')} 順番に</button>
        <button class="btn btn-primary" onclick="startQuiz('${selCat||'all'}',true)">${ico('shuffle')} ランダム</button>
      </div>
      <div class="category-grid">${catCardsHtml}</div>
    </div>`;
}
function selectQuizCat(catId){
  state.quiz.selectedCatId = state.quiz.selectedCatId === catId ? null : catId;
  renderQuizHome();
}
function startQuiz(catId, shuffle){
  let qs = catId==='all' ? [...QQ] : QQ.filter(q=>q.c===catId);
  if(shuffle) qs = qs.sort(()=>Math.random()-.5);
  const countSel = document.getElementById('q-count');
  const limit = countSel && countSel.value !== 'all' ? parseInt(countSel.value,10) : qs.length;
  qs = qs.slice(0, limit);
  launchQuizSession(qs, {catId, shuffle, mode:'normal'});
}
function startWrongReview(){
  const wrongSet = new Set(state.quizStats.wrong);
  let qs = QQ.filter(q=>wrongSet.has(q.id));
  if(!qs.length){ toast(ico('confetti')+' 復習する問題はありません'); return; }
  qs = qs.sort(()=>Math.random()-.5);
  launchQuizSession(qs, {catId:'wrong', shuffle:true, mode:'review'});
}
function launchQuizSession(qs, meta){
  if(!qs || !qs.length){ toast('出題できる問題がありません（範囲を変えてください）'); return; }   // 空のまま始めると表示で止まる（2026-12-22）
  state.quiz.session = {questions:qs, index:0, correct:0, wrong:0, wrongThisRun:[], ...meta};
  state.resultCtx = 'quiz';
  renderQuizSession();
}
function quitQuiz(){
  const sess = state.quiz.session;
  if(sess && sess.index > 0 && !confirm('クイズを終了しますか？（途中の成績も記録されています）')) return;
  renderQuizHome();
}
function renderQuizSession(){
  const sess = state.quiz.session;
  const el = document.getElementById('quiz-layout');
  const q = sess.questions[sess.index];
  const total = sess.questions.length;
  const pct = Math.round(sess.index/total*100);
  const catInfo = QCAT.find(c=>c.id===q.c) || {name:q.c, icon:'doc-check'};
  const letters = ['A','B','C','D','E'];
  const isMulti = Array.isArray(q.a);
  const modeTag = sess.mode==='review' ? ico('flame')+' 苦手復習 ／ ' : '';
  // 選択肢の表示順を毎回シャッフル（解答するまでは固定）。判定は常に元のインデックス基準。
  const displayOrder = shuffleIndices(q.o.length);

  el.innerHTML = `
    <div class="quiz-session">
      <div class="qsess-header">
        <div style="font-family:var(--disp);font-weight:700;font-size:15px;">${modeTag}${ico(catInfo.icon)} ${catInfo.name}</div>
        <div style="display:flex;align-items:center;gap:10px;">
          <div class="q-prog-bar"><div class="q-prog-fill" style="width:${pct}%"></div></div>
          <span style="font-size:12px;color:var(--dim);font-family:var(--disp);">${sess.index+1} / ${total}</span>
        </div>
      </div>
      <div style="display:flex;gap:16px;margin-bottom:12px;align-items:center;">
        <div style="text-align:center"><span style="font-family:var(--disp);font-size:16px;font-weight:700;color:var(--ok)" data-sess="correct">${sess.correct}</span><div style="font-size:10.5px;color:var(--dim)">正解</div></div>
        <div style="text-align:center"><span style="font-family:var(--disp);font-size:16px;font-weight:700;color:var(--ng)" data-sess="wrong">${sess.wrong}</span><div style="font-size:10.5px;color:var(--dim)">不正解</div></div>
        <button class="btn btn-secondary" style="width:auto;margin-left:auto;font-size:12px;padding:7px 13px" onclick="quitQuiz()">← 終了</button>
      </div>
      <div class="quiz-card">
        <div class="quiz-cat-tag">${ico(catInfo.icon)} ${catInfo.name}${isMulti?' ／ 複数選択':''}</div>
        ${qStem(q)}
        ${qFigure(q)}
        <div class="quiz-choices" id="quiz-choices">
          ${displayOrder.map((origIdx,pos)=>`
            <button class="quiz-choice" id="qc-${origIdx}" onclick="selectAnswer(${origIdx})">
              <div class="choice-letter">${letters[pos]}</div>
              <div>${escHtml(q.o[origIdx])}</div>
            </button>`).join('')}
        </div>
        ${isMulti ? `<div style="margin-top:13px;display:flex;justify-content:flex-end"><button class="btn btn-primary" id="multi-submit" style="width:auto;display:none" onclick="submitMulti()">回答する</button></div>` : ''}
        <div class="quiz-explain" id="quiz-explain"></div>
      </div>
      <div class="quiz-nav" id="quiz-nav" style="display:none;">
        <button class="btn btn-primary" style="width:auto" onclick="nextQuestion()" id="next-q-btn">次の問題 →</button>
      </div>
      <div class="kbd-hint"><kbd>A</kbd>〜<kbd>D</kbd> または <kbd>1</kbd>〜<kbd>4</kbd> で回答 ・ <kbd>Enter</kbd> で次へ</div>
    </div>`;

  if(isMulti) window._multiSelected = [];
  window._quizAnswered = false;
  window._quizOrder = displayOrder;   // キーボードの A〜D は「表示位置」なので元の番号に引き直す
}
function selectAnswer(idx){
  const sess = state.quiz.session;
  if(!sess || window._quizAnswered) return;
  const q = sess.questions[sess.index];
  const isMulti = Array.isArray(q.a);
  const btn = document.getElementById('qc-'+idx);
  if(!btn || btn.disabled) return;

  if(isMulti){
    const pos2 = window._multiSelected.indexOf(idx);
    if(pos2===-1){ window._multiSelected.push(idx); btn.classList.add('selected-multi'); }
    else{ window._multiSelected.splice(pos2,1); btn.classList.remove('selected-multi'); }
    const submitBtn = document.getElementById('multi-submit');
    if(submitBtn) submitBtn.style.display = window._multiSelected.length>0 ? 'block' : 'none';
    return;
  }

  window._quizAnswered = true;
  document.querySelectorAll('.quiz-choice').forEach(b=>b.disabled=true);
  const correct = idx === q.a;
  btn.classList.add(correct?'correct':'wrong');
  if(!correct) document.getElementById('qc-'+q.a).classList.add('correct');
  if(correct) sess.correct++; else { sess.wrong++; sess.wrongThisRun.push(qid(q)); }
  syncSessCounts(sess);
  recordAnswer(q, correct);
  showExplain(q.e);
}
function submitMulti(){
  const sess = state.quiz.session;
  if(!sess || window._quizAnswered) return;
  const q = sess.questions[sess.index];
  window._quizAnswered = true;
  const selected = window._multiSelected.slice().sort((a,b)=>a-b);
  const correct = q.a.slice().sort((a,b)=>a-b);
  const isCorrect = JSON.stringify(selected) === JSON.stringify(correct);
  document.querySelectorAll('.quiz-choice').forEach(b=>b.disabled=true);
  selected.forEach(i=>document.getElementById('qc-'+i).classList.add(isCorrect?'correct':'wrong'));
  correct.forEach(i=>document.getElementById('qc-'+i).classList.add('correct'));
  if(isCorrect) sess.correct++; else { sess.wrong++; sess.wrongThisRun.push(qid(q)); }
  syncSessCounts(sess);
  recordAnswer(q, isCorrect);
  document.getElementById('multi-submit').style.display = 'none';
  showExplain(q.e);
}
function showExplain(text){
  const ex = document.getElementById('quiz-explain');
  ex.textContent = text;
  ex.classList.add('show');
  const nav = document.getElementById('quiz-nav');
  nav.style.display = 'flex';
  const btn = document.getElementById('next-q-btn');
  if(btn) btn.focus({preventScroll:true});
}
function nextQuestion(){
  const sess = state.quiz.session;
  sess.index++;
  if(sess.index >= sess.questions.length){
    state.lastQuizRun = {catId:sess.catId, shuffle:sess.shuffle, mode:sess.mode, wrongThisRun:sess.wrongThisRun.slice()};
    showResultScreen(sess.correct, sess.correct+sess.wrong);
    state.quiz.session = null;
  } else renderQuizSession();
}

// ─── RESULT（クイズ用） ───────────────────────────────────
// 結果画面は5つの出題形式（過去問・シナリオ・複数選択・順序・マッチング）から
// 共通で使われる。形式ごとの差分をこの表に集約し、分岐の重複をなくしている。
//
// ※CLF-C02版 app.js には、結果画面の「間違えた問題だけ復習」ボタンの表示判定が
//   常に state.lastQuizRun を見ており、シナリオ・複数選択の結果では別形式の履歴で
//   出し分けてしまうバグがあった。この表を使うことで解消している。
const RESULT_CTX = {
  quiz:     { tab:'quiz',     run:()=>state.lastQuizRun,     home:()=>renderQuizHome(),
              start:(c,s)=>startQuiz(c,s),     review:()=>startWrongReview(),
              pool:()=>QQ,                     launch:(qs,m)=>launchQuizSession(qs,m) },
  scenario: { tab:'scenario', run:()=>state.lastScenarioRun, home:()=>renderScenarioHome(),
              start:(c,s)=>startScenario(c,s), review:()=>startScenarioWrongReview(),
              pool:()=>SCENARIO_Q,             launch:(qs,m)=>launchScenarioSession(qs,m) },
  multi:    { tab:'multi',    run:()=>state.lastMultiRun,    home:()=>renderMultiHome(),
              start:(c,s)=>startMulti(c,s),    review:()=>startMultiWrongReview(),
              pool:()=>buildMultiQuestions(),  launch:(qs,m)=>launchMultiSession(qs,m) },
  ordering: { tab:'ordering', run:()=>state.lastOrderingRun, home:()=>renderOrderingHome(),
              start:(c,s)=>startOrdering(c,s), review:()=>startOrderingWrongReview(),
              pool:()=>orderingBank(),         launch:(qs,m)=>launchOrderingSession(qs,m) },
  matching: { tab:'matching', run:()=>state.lastMatchingRun, home:()=>renderMatchingHome(),
              start:(c,s)=>startMatching(c,s), review:()=>startMatchingWrongReview(),
              pool:()=>matchingBank(),         launch:(qs,m)=>launchMatchingSession(qs,m) },
  pseudo:   { tab:'pseudo',   run:()=>state.lastPseudoRun,   home:()=>renderPseudoHome(),
              start:(c,s)=>startPseudo(c,s),   review:()=>startPseudoWrongReview(),
              pool:()=>pseudoBank(),           launch:(qs,m)=>launchPseudoSession(qs,m) },
};
function currentResultCtx(){ return RESULT_CTX[state.resultCtx] || RESULT_CTX.quiz; }

function showResultScreen(correct, total){
  const pct = total>0 ? Math.round(correct/total*100) : 0;
  { const re=document.getElementById('result-emoji'); re.className='result-emoji '+(pct>=80?'tone-ok':pct>=60?'tone-orange':'tone-ng'); re.innerHTML = pct>=80?ico('confetti'):pct>=60?ico('thumbs-up'):ico('dumbbell'); }
  document.getElementById('result-title').textContent = pct>=80?'素晴らしい！':pct>=60?'よく頑張りました！':'もう少し！';
  document.getElementById('result-sub').textContent = `${correct} / ${total} 問正解（${pct}%）`;
  document.getElementById('rb-correct').textContent = correct;
  document.getElementById('rb-wrong').textContent = total - correct;
  document.getElementById('result-pct').textContent = pct+'%';
  const run = currentResultCtx().run();
  const hasWrong = !!(run && run.wrongThisRun && run.wrongThisRun.length > 0);
  const btn = document.getElementById('review-wrong-btn');
  btn.style.display = hasWrong ? 'block' : 'none';
  btn.textContent = '間違えた問題だけ復習';
  const c = document.getElementById('result-circle');
  c.style.strokeDashoffset = 289;
  showScreen('result-screen');
  setTimeout(()=>{ c.style.strokeDashoffset = 289 - (289*pct/100); }, 120);
}
function restartResult(){
  const ctx = currentResultCtx();
  const run = ctx.run();
  showScreen('notebook-screen'); switchTab(ctx.tab);
  if(run){
    if(run.mode==='review') ctx.review();
    else { ctx.home(); ctx.start(run.catId||'all', run.shuffle); }
  } else ctx.home();
}
function reviewWrongFromResult(){
  const ctx = currentResultCtx();
  const run = ctx.run();
  if(!run || !run.wrongThisRun.length) return;
  showScreen('notebook-screen'); switchTab(ctx.tab);
  const set = new Set(run.wrongThisRun);
  const qs = ctx.pool().filter(q=>set.has(q.id)).sort(()=>Math.random()-.5);
  ctx.launch(qs, {catId:'wrong', shuffle:true, mode:'review'});
}
function backFromResult(){
  const ctx = currentResultCtx();
  showScreen('notebook-screen'); switchTab(ctx.tab); ctx.home();
}

// ─── KEYBOARD SHORTCUTS ───────────────────────────────────
document.addEventListener('keydown', e=>{
  const tag = (e.target.tagName||'').toLowerCase();
  if(tag==='input' || tag==='textarea' || tag==='select') return;
  if(!document.getElementById('notebook-screen').classList.contains('active')) return;

  const fcActive = document.getElementById('tabcontent-fc').classList.contains('active');
  const quizActive = document.getElementById('tabcontent-quiz').classList.contains('active');
  const scenarioActive = document.getElementById('tabcontent-scenario').classList.contains('active');

  if(fcActive){
    if(fcView === 'pick'){ if(e.key==='Enter' && !e.target.closest('button')){ e.preventDefault(); fcStart(false); } return; }
    if(fcView !== 'study') return;
    if(e.key==='Escape'){ fcBackToPicker(); return; }
    if(e.code==='Space'){ e.preventDefault(); fcFlip(); }
    else if(e.key==='1') fcAnswer(false);
    else if(e.key==='2') fcAnswer(true);
    else if(e.key.toLowerCase()==='z') fcUndo();
    else if(e.key==='ArrowLeft') fcPrev();
    else if(e.key==='ArrowRight') fcNext();
    else if(e.key.toLowerCase()==='r') toggleReverse();
    else if(e.key.toLowerCase()==='s') toggleShuffle();
    return;
  }

  if(quizActive && state.quiz.session){
    if(e.key==='Enter' && window._quizAnswered){ e.preventDefault(); nextQuestion(); return; }
    const map = {'a':0,'b':1,'c':2,'d':3,'e':4,'1':0,'2':1,'3':2,'4':3,'5':4};
    const idx = map[e.key.toLowerCase()];
    if(idx!==undefined && !window._quizAnswered){
      /* 2026-12-02 修正：選択肢は表示順をシャッフルしているので、押したキー（表示位置）を
         元データの番号に引き直す。以前は元の番号をそのまま渡しており、画面の「A」と違う
         選択肢が選ばれていた。 */
      const orig = (window._quizOrder || [])[idx];
      if(orig !== undefined) selectAnswer(orig);
    }
    return;
  }

  if(scenarioActive && state.scenario.session){
    if(e.key==='Enter' && window._scenarioAnswered){ e.preventDefault(); nextScenarioQuestion(); return; }
    const map = {'a':0,'b':1,'c':2,'d':3,'e':4,'1':0,'2':1,'3':2,'4':3,'5':4};
    const idx = map[e.key.toLowerCase()];
    if(idx!==undefined && !window._scenarioAnswered){
      const orig = (window._scenarioOrder || [])[idx];
      if(orig !== undefined) selectScenarioAnswer(orig);
    }
  }
});
document.addEventListener('keydown', e=>{ if(e.key==='Escape'){ closeAddForm(); closeBulkForm(); closeHiddenCards(); } });
