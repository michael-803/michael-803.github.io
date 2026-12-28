/* ============================================================
   hub.js — 資格一覧（certs/index.html）の描画（2026-12-28）
   ・CERTS：資格を足したらここに1件。cards／qs は収録数（中身を足したら直す）
   ・進み具合は各資格の学習記録を読むだけ。書き込む関数は呼ばない
   ・状態（学習中・合格済み…）は資格ロードマップの進捗（cert-status.js）に従う
   ============================================================ */


/* 一覧の対象・並び順は資格ロードマップの計画資料（ローカル管理）を唯一の正とする。
   c：表紙の色と形（theme.css の data-cert）、doc：学習記録の保存先（cert.js の CERT.doc）。
   href が null のものはアプリ準備中。 */
const CERTS = [
  { rid:'clf-c02',   c:'clf', short:'CLF', name:'クラウドプラクティショナー', href:'aws/clf/index.html', doc:'notebook',        cards:151, qs:259, phase:'フェーズ0以前' },
  { rid:'itpassport',c:'ip',  short:'IP',  name:'ITパスポート',               href:'itpass/index.html',  doc:'notebook-itpass', cards:204, qs:180, phase:'フェーズ0' },
  { rid:'fe',        c:'fe',  short:'FE',  name:'基本情報技術者',             href:'fe/index.html',      doc:'notebook-fe',     cards:384, qs:281, phase:'フェーズ1' },
  { rid:'saa-c03',   c:'saa', short:'SAA', name:'ソリューションアーキテクト アソシエイト', href:'aws/saa/index.html', doc:'notebook-saa', cards:172, qs:200, phase:'フェーズ1' },
  { rid:'soa-c03',   c:'soa', short:'SOA', name:'クラウドオプス エンジニア アソシエイト',  href:'aws/soa/index.html', doc:'notebook-soa', cards:162, qs:200, phase:'フェーズ1' },
  { rid:'ap',        c:'ap',  short:'AP',  name:'応用情報技術者',             href:'ap/index.html',      doc:'notebook-ap',     cards:368, qs:240, phase:'フェーズ1' },
  { rid:'sap-c02',   c:'sap', short:'SAP', name:'ソリューションアーキテクト プロフェッショナル', href:'aws/sap/index.html', doc:'notebook-sap', cards:150, qs:250, phase:'フェーズ1後半' },
  { rid:'scs-c03',   c:'scs', short:'SCS', name:'セキュリティ スペシャリティ', href:'aws/scs/index.html', doc:'notebook-scs',    cards:66,  qs:106, phase:'フェーズ1後半' },
  { rid:'sc',        short:'SC',  name:'情報処理安全確保支援士', href:null, phase:'フェーズ2' },
  { rid:'sa',        short:'SA',  name:'システムアーキテクト',   href:null, phase:'フェーズ2' },
  { rid:'dop-c02',   short:'DOP', name:'DOP-C02（条件付き）',    href:null, phase:'フェーズ2（条件付き）' },
];

function certStatus(c, ov){
  if(ov[c.rid]) return ov[c.rid];
  const r = (typeof ROADMAP_CERTS !== 'undefined' ? ROADMAP_CERTS : []).find(x => x.id === c.rid);
  const st = r ? r.status : '未着手';
  return st === '取得済み' ? '合格済み' : st;
}

/* ── 進み具合（読むだけ） ──
   覚えた＝単語帳で「わかる」が「わからない」より多いカード（単語帳の「覚えた」と同じ定義）
   解いた＝どの形式でも1回以上答えた問題 */
const PROG_FIELDS = ['quizStats','scenarioStats','multiStats','orderingStats','matchingStats','pseudoStats'];
function dayStr(offset){
  const d = new Date(); const n = Math.floor((d.getTime() - d.getTimezoneOffset() * 60000) / 86400000) + offset;
  return new Date(n * 86400000).toISOString().slice(0, 10);
}
function summarize(d){
  if(!d) return null;
  const fc = d.fcStats || {};
  const known = Object.keys(fc).filter(k => (fc[k].ok || 0) > (fc[k].ng || 0)).length;
  let seen = 0, r = 0, w = 0;
  PROG_FIELDS.forEach(f => {
    const a = (d[f] && d[f].answered) || {};
    Object.keys(a).forEach(k => { seen++; r += a[k].r || 0; w += a[k].w || 0; });
  });
  const log = d.studyLog || {};
  let streak = 0, t = (log[dayStr(0)] || {}).n ? 0 : -1;
  while((log[dayStr(t)] || {}).n){ streak++; t--; }
  const days = Object.keys(log).filter(k => (log[k] || {}).n).sort();
  const last = days.length ? days[days.length - 1] : (d.updatedAt ? String(d.updatedAt).slice(0, 10) : '');
  return { known, seen, acc:(r + w) ? Math.round(r / (r + w) * 100) : null, streak, last, any: known + seen > 0 };
}
const PROG = {};
function readMirrors(){
  CERTS.filter(c => c.doc).forEach(c => {
    try{ const raw = localStorage.getItem('awsStudyDeck:' + c.doc); if(raw) PROG[c.rid] = summarize(JSON.parse(raw)); }catch(e){}
  });
}
async function readCloud(){
  if(!window.FIREBASE_CONFIG) return false;
  const ns = /[?&]ns=dev\b/.test(location.search) ? '-dev' : '';
  const appMod = await import('https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js');
  const fs = await import('https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js');
  const app = appMod.getApps().find(a => a.name === 'hubpeek') || appMod.initializeApp(window.FIREBASE_CONFIG, 'hubpeek');
  const db = fs.getFirestore(app);
  await Promise.all(CERTS.filter(c => c.doc).map(async c => {
    try{
      const snap = await fs.getDoc(fs.doc(db, 'app', c.doc + ns));
      if(snap.exists()) PROG[c.rid] = summarize(snap.data());
    }catch(e){ console.warn('学習記録を読めませんでした', c.doc, e); }
  }));
  return true;
}

/* ── 描画 ── */
const esc = s => String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
function ovals(done, total){
  const f = total ? Math.round(Math.min(done, total) / total * 10) : 0;
  return `<span class="ovals" aria-hidden="true">${'<i class="f"></i>'.repeat(f)}${'<i></i>'.repeat(10 - f)}</span>`;
}
function lastLabel(day){
  if(!day) return '';
  if(day === dayStr(0)) return '今日';
  if(day === dayStr(-1)) return '昨日';
  return day.slice(5).replace('-', '/');
}

function heroHtml(c, st){
  const p = PROG[c.rid] || {known:0, seen:0, acc:null, streak:0, last:''};
  const meta = [st, p.streak ? `連続${p.streak}日` : '', p.last ? `最後に学習 ${lastLabel(p.last)}` : ''].filter(Boolean).join(' ・ ');
  return `<a class="hero" data-cert="${c.c}" href="${c.href}">
    ${HubShapes.svg(c.c)}
    <span class="hero-st">${esc(meta)}</span>
    <span class="hero-code">${c.short}</span>
    <span class="hero-name">${esc(c.name)}</span>
    <span class="hero-prog">
      <span class="hp-line"><span class="hp-k">単語帳</span>${ovals(p.known, c.cards)}<span class="hp-v"><b>${p.known}</b>／${c.cards}枚 覚えた</span></span>
      <span class="hp-line"><span class="hp-k">問題</span>${ovals(p.seen, c.qs)}<span class="hp-v"><b>${p.seen}</b>／${c.qs}問 解いた${p.acc !== null ? `・正答率${p.acc}%` : ''}</span></span>
    </span>
    <span class="hero-go"><span>${p.any ? '続きから学習する' : '学習を始める'}</span><span aria-hidden="true">開く</span></span>
  </a>`;
}
function coverHtml(c, st){
  const p = PROG[c.rid];
  const foot = (p && p.any)
    ? `<span class="cv-st">${esc(st)}</span>${ovals(p.seen, c.qs)}<span class="cv-tot">${p.known}枚・${p.seen}問</span>`
    : `<span class="cv-st">${esc(st)}</span><span class="cv-tot">${c.cards}枚・${c.qs}問</span>`;
  return `<a class="cover${st === '保留' ? ' is-hold' : ''}" data-cert="${c.c}" href="${c.href}">
    ${HubShapes.svg(c.c)}
    <span class="cv-code">${c.short}</span>
    <span class="cv-name">${esc(c.name)}</span>
    <span class="cv-foot">${foot}</span>
  </a>`;
}
function passHtml(c){
  return `<a class="pass" data-cert="${c.c}" href="${c.href}">
    <span class="pass-code">${c.short}</span>
    <span class="pass-name">${esc(c.name)}</span>
    <span class="stamp" aria-label="合格済み">合格</span>
  </a>`;
}

function renderCerts(ov){
  ov = ov || {};
  const apps = CERTS.filter(c => c.href);
  const withSt = apps.map(c => ({c, st:certStatus(c, ov)}));
  const active = withSt.filter(x => x.st === '学習中');
  // 一番大きな表紙：学習中のうち、最後に学習した日が新しいもの（記録が無ければ並び順の先頭）
  const score = x => (PROG[x.c.rid] && PROG[x.c.rid].last) || '';
  const hero = active.slice().sort((a, b) => score(b).localeCompare(score(a)))[0];
  const rest = withSt.filter(x => x !== hero && x.st !== '合格済み');
  const done = withSt.filter(x => x.st === '合格済み');
  const soon = CERTS.filter(c => !c.href);

  document.getElementById('cert-list').innerHTML = `
    <div class="hub-main">${hero ? heroHtml(hero.c, hero.st) : '<p class="hub-empty">学習中の資格はありません。資格ロードマップで「学習中」にすると、ここに大きく出ます。</p>'}</div>
    <div class="hub-side">
      ${rest.length ? `<h2 class="hub-sec">${active.length > 1 ? 'ほかの資格' : '次に受ける'}</h2><div class="hub-grid">${rest.map(x => coverHtml(x.c, x.st)).join('')}</div>` : ''}
      ${done.length ? `<h2 class="hub-sec">合格済み</h2><div class="hub-pass">${done.map(x => passHtml(x.c)).join('')}</div>` : ''}
      ${soon.length ? `<h2 class="hub-sec">アプリ準備中</h2><div class="hub-soon">${soon.map(c => `<span>${esc(c.name)}</span>`).join('')}</div>` : ''}
    </div>`;
}

readMirrors();
renderCerts(CertStatus.get());
CertStatus.load(renderCerts).then(renderCerts);
readCloud().then(ok => { if(ok) renderCerts(CertStatus.get()); }).catch(e => console.warn('学習記録を読めませんでした（この端末の控えで表示しています）', e));
