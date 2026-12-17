/* ============================================================
   lint-terms.js — 用語の出し方の検査（2026-12-17）

   単語カード（SAMPLE）と、用語を扱う問題（QQ・SCENARIO_Q・MULTI_Q・PSEUDO_Q）について、
   「知識ではなく作り方のせいで解けない／解けてしまう」ものを機械的に拾う。
   ルールは _tools/作問ルール.md の「9. 用語カードと用語問題」。

   使い方:
     node _tools/lint-terms.js            … 全資格の件数（CLF を除く）
     node _tools/lint-terms.js fe -v      … FE の該当カード・問題を全部表示
     node _tools/lint-terms.js fe --strict … 1件でもあれば終了コード1（validate から呼ぶ）

   検査
     T1 答えもれ   … 表の用語（括弧の外・括弧内の別名）が裏の説明に出ている
     T2 複数用語   … 表が「AとB」「A・B」「A／B」「A vs B」など、2つ以上の用語を1枚にしている
     T3 表が長い   … 表の用語が長い（説明文になっている）。日本語16文字超、または24文字超で日本語が8文字超
     T4 裏が短い/長い … 説明が 25 文字未満（決め手が無い）または 150 文字超（覚える単位が大きすぎる）
     T5 総称       … 表が「〜の種類」「〜の主な図」など総称で、裏が一覧（1つずつのカードに分ける）
     Q1 正解もれ   … 問題文に正解の選択肢がそのまま出ている（用語を選ぶ問題で、問題文に答えが書いてある）
     Q2 複数用語の選択肢 … 用語を選ぶ問題の選択肢が「AとB」（組合せを問う問題は除く）
     Q3 手がかり語 … 問題文の特徴的な語（カタカナ3字以上・漢字2字以上・英字3字以上）を、正解の選択肢だけが
                     含んでいて誤答には1つも無い。知識が無くても語の一致で選べてしまう
   ============================================================ */
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const CERTS = ['itpass','fe','ap','aws/saa','aws/soa','aws/sap','aws/scs'];   // CLF は合格済みで対象外
// SAP の単語帳は「表＝要件の状況、裏＝解決策」の設計パターン帳。用語カードの規則は当てはめない（問題の検査はする）
const PATTERN_DECK = ['aws/sap'];

function load(rel){
  const win = {};
  const src = fs.readFileSync(path.join(ROOT, rel, 'data.js'), 'utf8');
  new Function('window', src + `;window.__d={SAMPLE:typeof SAMPLE!=='undefined'?SAMPLE:{},
    QQ:typeof QQ!=='undefined'?QQ:[], SCENARIO_Q:typeof SCENARIO_Q!=='undefined'?SCENARIO_Q:[],
    MULTI_Q:typeof MULTI_Q!=='undefined'?MULTI_Q:[], PSEUDO_Q:typeof PSEUDO_Q!=='undefined'?PSEUDO_Q:[]};`)(win);
  return win.__d;
}

const norm = s => String(s || '').normalize('NFKC').toLowerCase().replace(/\s+/g, '');
// 表の用語を「本体」と「括弧内の別名」に分ける。例：排他的論理和（XOR） → 本体 排他的論理和・別名 XOR
function termParts(term){
  const t = String(term).normalize('NFKC');
  const alias = [];
  const main = t.replace(/[（(]([^）)]*)[）)]/g, (_, a) => { a.split(/[、,／/・]/).forEach(x => alias.push(x.trim())); return ''; }).trim();
  return {main, alias: alias.filter(Boolean)};
}
// 複数の用語を1枚にしているか。
//   「と」「・」は前後がどちらも2文字以上のときだけ（「ド・モルガン」「ことば」を誤検知しない）
//   「/」は英字どうしの間なら1語（TCP/IP・CSMA/CD・P/L）
function isCompound(main){
  const m = String(main);
  if(/ vs |vs\.|⇔|↔|、/i.test(m)) return true;   // 「＆」は M&A・バックアップ＆リストア のような1語に使うので見ない
  if(/[^A-Za-z0-9]\/|\/[^A-Za-z0-9]|／/.test(m)) return true;
  const split2 = sep => { const p = m.split(sep); return p.length >= 2 && p.every(x => x.length >= 2); };
  if(split2('・') || split2('と')) return true;
  return false;
}
// 表が「〜の種類」「〜の主な図」のような総称で、裏が一覧になっている
const UMBRELLA = /(?:の種類|の分類|の構成要素|の主な.+|の基本構文|の使い分け|の形態|の段階|の[0-9０-９一二三四五六七八九]+(?:分類|形態|要素|種類))$/;
// 説明に出てはいけない語（2文字以上。英字1語の略称は3文字以上）
function leakWords(term){
  const {main, alias} = termParts(term);
  const words = [main, ...alias];
  // 「AとB」の各部分も（複数用語カードの片方が説明に出ているケース）
  if(isCompound(main)) main.split(/と|・|／| vs /).forEach(x => words.push(x.trim()));
  return [...new Set(words.filter(w => {
    const n = norm(w);
    if(/^[a-z0-9]+$/.test(n)) return n.length >= 3;
    return n.length >= 2;
  }))];
}

function lintCards(SAMPLE){
  const out = [];
  Object.entries(SAMPLE).forEach(([cat, cards]) => cards.forEach(c => {
    const issues = [];
    const {main} = termParts(c.term);
    const def = norm(c.def);
    const leaks = leakWords(c.term).filter(w => def.includes(norm(w)));
    if(leaks.length) issues.push('T1 答えもれ:' + leaks.join('/'));
    if(isCompound(main)) issues.push('T2 複数用語');
    // 英字のサービス名（AWS Application Migration Service など）は長くても1語。日本語の文字数で見る
    // カタカナ語（コンバーティブルリザーブドインスタンス）も1語。ひらがな・漢字の量で見る
    const kanaKanji = (main.match(/[ぁ-ん一-龯々]/g) || []).length;
    if(kanaKanji > 12 || (main.length > 28 && /[ぁ-ん]/.test(main))) issues.push('T3 表が長い');
    if(UMBRELLA.test(main)) issues.push('T5 総称');
    const dl = String(c.def || '').length;
    if(dl < 25) issues.push('T4 裏が短い');
    if(dl > 150) issues.push('T4 裏が長い(' + dl + ')');
    if(issues.length) out.push({id: c.id, cat, term: c.term, def: c.def, issues});
  }));
  return out;
}

// 用語を選ぶ問題か：選択肢がどれも短い（20文字以下）
function isTermQuestion(q){ return Array.isArray(q.o) && q.o.length >= 3 && q.o.every(o => String(o).length <= 20); }
// 特徴的な語。よくある語（データ・システム・処理など）は手がかりにならないので除く
const COMMON = new Set(['データ','システム','処理','情報','利用','管理','場合','方式','機能','使用','もの','ため','こと','次の','適切','正しい','説明','記述','どれ','以下','以上','必要','可能','実行','対象','全体','方法','状態','時間','結果','問題','複数','一つ','一方','同じ','異なる','全て','すべて','それぞれ','特定','設定','作成','提供','要件','目的','内容','選択','条件','部分','値','値を','ユーザー','ユーザ','サービス','リソース','アクセス','アカウント','構成','設計','運用','担当','会社','企業','組織','社員','顧客','製品','業務','計画','開発','評価','確認','変更','追加','削除','保存','送信','受信','通信','接続','ネットワーク','サーバ','サーバー','ファイル','プログラム','ソフトウェア','ハードウェア','コスト','費用','最小','最大','自動','手動','効率','安全','セキュリティ','AWS']);
function tokens(s){
  const t = String(s || '').normalize('NFKC');
  const re = /[ァ-ヴー]{3,}|[一-龥々]{2,}|[A-Za-z][A-Za-z0-9-]{2,}/g;
  const out = new Set(); let m;
  while((m = re.exec(t))){ const w = m[0]; if(!COMMON.has(w)) out.add(w.toLowerCase()); }
  return out;
}
function lintQuestions(list, kind){
  const out = [];
  list.forEach(q => {
    if(!q || !Array.isArray(q.o)) return;
    const answers = Array.isArray(q.a) ? q.a : [q.a];
    const stem = norm(q.q);
    const issues = [];
    if(isTermQuestion(q)){
      answers.forEach(ai => {
        const opt = q.o[ai]; if(opt == null) return;
        const {main, alias} = termParts(opt);
        const hit = [main, ...alias].filter(w => { const n = norm(w); return n.length >= 3 && stem.includes(n); });
        if(hit.length) issues.push('Q1 正解もれ:' + hit.join('/'));
      });
      const comboQ = /組合せ|組み合わせ|順に|と.+の(?:正しい|適切な)/.test(q.q);
      if(!comboQ){
        // 用語らしい選択肢（ひらがなが2割未満）だけを見る。説明文の選択肢は対象外
        const termLike = o => { const t = String(o); const h = (t.match(/[ぁ-ん]/g) || []).length; return h / t.length < 0.2 && !/[やのを]/.test(t); };   // 「〜や〜」「〜の〜」は説明文
        const comp = q.o.filter(o => termLike(o) && isCompound(termParts(o).main) && !/[0-9０-９]/.test(o));
        if(comp.length >= 1) issues.push('Q2 複数用語の選択肢:' + comp.join(' | '));
      }
    }
    // Q3：正解だけが問題文の語を含む（複数選択は正解が複数あるので、正解のどれかだけ・誤答ゼロのとき）
    const st = tokens(q.q);
    const share = i => [...tokens(q.o[i])].filter(w => st.has(w));
    const wrongShare = q.o.some((_, i) => !answers.includes(i) && share(i).length);
    if(!wrongShare){
      const hit = [...new Set(answers.flatMap(i => share(i)))];
      if(hit.length) issues.push('Q3 手がかり語:' + hit.join('/'));
    }
    if(issues.length) out.push({id: q.id, kind, q: q.q, o: q.o, a: q.a, issues});
  });
  return out;
}

function run(rel, verbose){
  const d = load(rel);
  const cards = PATTERN_DECK.includes(rel) ? [] : lintCards(d.SAMPLE);
  const qs = [].concat(lintQuestions(d.QQ, '四択'), lintQuestions(d.SCENARIO_Q, 'シナリオ'), lintQuestions(d.MULTI_Q, '複数選択'), lintQuestions(d.PSEUDO_Q, '科目B'));
  const total = Object.values(d.SAMPLE).flat().length;
  const count = tag => cards.filter(c => c.issues.some(i => i.startsWith(tag))).length;
  const qcount = tag => qs.filter(c => c.issues.some(i => i.startsWith(tag))).length;
  console.log(`${rel.padEnd(8)} カード${String(total).padStart(4)}枚  T1答えもれ ${count('T1')}  T2複数用語 ${count('T2')}  T3表が長い ${count('T3')}  T4裏の長さ ${count('T4')}  T5総称 ${count('T5')}  ｜ 問題 Q1正解もれ ${qcount('Q1')}  Q2複数用語 ${qcount('Q2')}  Q3手がかり語 ${qcount('Q3')} / ${d.QQ.length+d.SCENARIO_Q.length+d.MULTI_Q.length+d.PSEUDO_Q.length}問`);
  if(verbose){
    cards.forEach(c => console.log(`  [${c.id}] ${c.term}  …${c.issues.join(' ／ ')}\n      ${c.def}`));
    qs.forEach(q => console.log(`  <${q.kind} ${q.id}> ${q.issues.join(' ／ ')}\n      ${q.q}\n      ${q.o.map((o,i)=> (([].concat(q.a)).includes(i)?'◎':'・')+o).join('  ')}`));
  }
  return cards.length + qs.length;
}

if(require.main === module){
  const args = process.argv.slice(2);
  const verbose = args.includes('-v'), strict = args.includes('--strict');
  const targets = args.filter(a => !a.startsWith('-'));
  let n = 0;
  (targets.length ? targets : CERTS).forEach(rel => { n += run(rel, verbose); });
  if(strict && n) process.exit(1);
}
module.exports = {PATTERN_DECK, lintCards, lintQuestions, termParts, isCompound, leakWords};
