// ═══════════════════════════════════════════════════════════
//  engine-calc.js — 計算ドリル（数値が毎回変わる計算問題）
//
//  作問ルール第2項「計算問題は毎回異なる数値セットを使う」を、
//  静的データではなくプログラムで満たす。出題のたびに数値を引き直し、
//  正解と「よくある間違い方」から誤答を作る。AIは呼ばない。
//
//  engine.js の後、engine-study.js の前に読み込む。
//  cert.js の features.calc が true の資格だけで出題される（calcBank()）。
//
//  【生成器の形】CALC_GENS に {id, c, d, name, gen} を並べる
//    id   … 安定ID（学習記録 calcStats・srs のキー。振り直さない）
//    c    … QCAT のカテゴリID（弱点診断の集計先）
//    d    … 難易度 1=易 2=中 3=難
//    gen()… {q, ans, wrong:[誤答3つ], e, fig?} を返す
//  makeCalcQuestion() が「4つの選択肢がすべて異なる」まで引き直し、
//  正解を index 0 に置いた問題オブジェクトにする（表示順は出題側でシャッフル）。
// ═══════════════════════════════════════════════════════════

function calcRnd(a, b){ return a + Math.floor(Math.random() * (b - a + 1)); }
function calcPick(arr){ return arr[Math.floor(Math.random() * arr.length)]; }

// 四捨五入。0.94525 のような「ちょうど5」が浮動小数点誤差で切り捨てられないよう、
// わずかに足してから丸める（扱う値はすべて正の数）
function calcRound(x, dp){
  const p = Math.pow(10, dp || 0);
  return Math.round(x * p + 1e-7) / p;
}

// 小数を dp 桁で丸め、末尾の0を落として桁区切りを付ける
function calcFmt(x, dp){
  const p = Math.pow(10, dp || 0);
  const r = calcRound(x, dp);
  const parts = String(r).split('.');
  parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return parts.join('.');
}

// 稼働率の構成図（A・B並列 → C直列）
function calcFigAvail(){
  return `<svg viewBox="0 0 360 130" width="360" role="img" aria-label="装置Aと装置Bを並列に接続し、その後ろに装置Cを直列に接続した構成図">
  <g fill="none" stroke="currentColor" stroke-width="1.6">
    <path d="M10 65H40M40 35V95M40 35H70M40 95H70M150 35H180M150 95H180M180 35V95M180 65H220M300 65H350"/>
    <rect x="70" y="18" width="80" height="34" rx="6"/>
    <rect x="70" y="78" width="80" height="34" rx="6"/>
    <rect x="220" y="48" width="80" height="34" rx="6" stroke="var(--orange)"/>
  </g>
  <g fill="currentColor" font-size="15" font-weight="700" text-anchor="middle">
    <text x="110" y="40">A</text><text x="110" y="100">B</text><text x="260" y="70">C</text>
  </g>
</svg>`;
}

const CALC_GENS = [
  /* ── 基礎理論 ─────────────────────────────── */
  { id:'bin2dec', c:'theory', d:1, name:'2進数 → 10進数',
    gen(){
      const v = calcRnd(33, 250);
      const b = v.toString(2).padStart(8, '0');
      if(b.split('1').length - 1 < 3) return null;   // 1が少なすぎると暗算で即答でき、誤答に0が出る
      const rev = parseInt(b.split('').reverse().join(''), 2);
      const k = calcRnd(0, 6);
      const flip = v ^ (1 << k);
      const half = v >> 1;
      const terms = b.split('').map((bit, i) => bit === '1' ? String(1 << (7 - i)) : null).filter(Boolean);
      return {
        q:`2進数 ${b} を10進数で表すといくつか。符号なし整数として解釈する。`,
        ans:String(v), wrong:[String(rev), String(flip), String(half)],
        e:`各桁の重みは左から 128・64・32・16・8・4・2・1 です。1が立っている桁の重みを足すと ${terms.join('＋')}＝${v} になります。`+
          `${rev} はビット列を右から読んだ（重みを逆にした）値、${flip} は1桁ぶん重みを読み違えた値、${half} は重みを1桁ずらして（最下位を2として）数えた値です。`,
      };
    } },

  { id:'dec2hex', c:'theory', d:1, name:'10進数 → 16進数',
    gen(){
      const v = calcRnd(160, 255);
      const q = Math.floor(v / 16), r = v % 16;
      const H = n => n.toString(16).toUpperCase();
      const ans = H(q) + H(r);
      return {
        q:`10進数 ${v} を16進数で表したものはどれか。`,
        ans, wrong:[H(r) + H(q), `${q}${H(r)}`, H(q - 1) + H(r)],
        e:`${v}÷16＝${q} 余り ${r} です。商 ${q} は16進の「${H(q)}」、余り ${r} は「${H(r)}」なので ${ans} になります。`+
          `「${q}${H(r)}」は商を10進数のまま書いた誤り、「${H(r) + H(q)}」は上位と下位の桁を逆にした誤り、「${H(q - 1) + H(r)}」は商を1小さく見積もった誤りです。`,
      };
    } },

  { id:'twos', c:'theory', d:2, name:'2の補数（負の数）',
    gen(){
      const n = calcRnd(2, 120);
      const b8 = x => x.toString(2).padStart(8, '0');
      const pos = b8(n), ones = b8(255 - n), twos = b8(256 - n), sm = b8(128 + n);
      return {
        q:`10進数の −${n} を、8ビットの2の補数表現で表したものはどれか。`,
        ans:twos, wrong:[ones, sm, pos],
        e:`まず ${n} を2進数にすると ${pos} です。全ビットを反転すると ${ones}（これが1の補数）、さらに1を加えた ${twos} が2の補数です。`+
          `${ones} は1を加え忘れた1の補数、${sm} は最上位の符号ビットだけ1にして絶対値を並べた「符号と絶対値」表現、${pos} は正の ${n} そのものです。`,
      };
    } },

  /* ── システム構成要素・信頼性 ─────────────── */
  { id:'avail', c:'system', d:2, name:'稼働率（並列＋直列）',
    gen(){
      const A = [0.8, 0.85, 0.9, 0.95, 0.98];
      const a = calcPick(A), b = calcPick(A), c = calcPick([0.9, 0.95, 0.98, 0.99]);
      const par = 1 - (1 - a) * (1 - b);
      const f = x => calcRound(x, 4).toFixed(4);
      // 「1.0000」になる誤答は一目で除外できてしまう（作問ルール第6項）ので引き直す
      if(f(1 - (1 - a) * (1 - b) * (1 - c)) === '1.0000') return null;
      return {
        q:`図のように、稼働率 ${a} の装置Aと稼働率 ${b} の装置Bを並列に接続し、その後ろに稼働率 ${c} の装置Cを直列に接続した。システム全体の稼働率はいくらか（小数第5位を四捨五入）。`,
        fig:calcFigAvail(),
        ans:f(par * c),
        wrong:[f(a * b * c), f(1 - (1 - a) * (1 - b) * (1 - c)), f(1 - (1 - a * b) * (1 - c))],
        e:`並列部分は「どちらか一方が動けばよい」ので 1−(1−${a})×(1−${b})＝${f(par)}。これにCを直列でかけて ${f(par)}×${c}＝${f(par * c)} です。`+
          `${f(a * b * c)} は全部を直列とみなした値、${f(1 - (1 - a) * (1 - b) * (1 - c))} は全部を並列とみなした値、${f(1 - (1 - a * b) * (1 - c))} はAとBを直列・Cを並列と逆に読んだ値です。`,
      };
    } },

  { id:'mtbf', c:'system', d:1, name:'MTBF・MTTRから稼働率',
    gen(){
      const total = calcPick([100, 200, 250, 400, 500, 1000, 2000]);
      const mttr = calcPick([2, 4, 5, 8, 10, 20, 25, 40, 50].filter(x => x <= total * 0.2));
      const mtbf = total - mttr;
      const pct = x => calcFmt(x * 100, 2) + '%';
      return {
        q:`ある装置のMTBF（平均故障間隔）が ${calcFmt(mtbf)} 時間、MTTR（平均修復時間）が ${mttr} 時間である。この装置の稼働率は何%か（小数第3位を四捨五入）。`,
        ans:pct(mtbf / total),
        wrong:[pct(mttr / total), pct((mtbf - mttr) / mtbf), pct(mtbf / (total + mttr))],
        e:`稼働率＝MTBF÷(MTBF＋MTTR)＝${calcFmt(mtbf)}÷${calcFmt(total)}＝${pct(mtbf / total)} です。`+
          `${pct(mttr / total)} は止まっている時間の割合（MTTRを分子にした取り違え）、${pct((mtbf - mttr) / mtbf)} はMTBFを分母にした誤り、${pct(mtbf / (total + mttr))} はMTTRを二重に足した誤りです。`,
      };
    } },

  /* ── ネットワーク ─────────────────────────── */
  { id:'transfer', c:'network', d:2, name:'伝送時間（伝送効率あり）',
    gen(){
      const SIZES = [20,24,30,36,45,48,60,72,75,90,96,100,120,150,180,200,240,300,360,450,500,600,750,900,1000,1200,1500];
      for(let t = 0; t < 50; t++){
        const speed = calcPick([10, 20, 50, 100, 200, 1000]);
        const eff = calcPick([50, 60, 75, 80, 90]);
        const size = calcPick(SIZES);
        const sec = size * 8 * 100 / (speed * eff);
        if(Math.abs(sec - Math.round(sec)) > 1e-9 || sec < 2 || sec > 900) continue;
        const s = x => calcFmt(x, 1) + '秒';
        return {
          q:`${calcFmt(size)}Mバイトのファイルを、伝送速度 ${calcFmt(speed)}Mビット/秒、伝送効率 ${eff}% の回線で送信するのに必要な時間は何秒か。ここで1バイト＝8ビットとする。`,
          ans:s(sec),
          wrong:[s(size * 100 / (speed * eff)), s(size * 8 / speed), s(size * 8 * eff / 100 / speed)],
          e:`実際に使える速度は ${calcFmt(speed)}×${eff / 100}＝${calcFmt(speed * eff / 100, 2)}Mビット/秒。ファイルは ${calcFmt(size)}×8＝${calcFmt(size * 8)}Mビットなので ${calcFmt(size * 8)}÷${calcFmt(speed * eff / 100, 2)}＝${s(sec)} です。`+
            `${s(size * 100 / (speed * eff))} はバイトをビットに直し忘れた値、${s(size * 8 / speed)} は伝送効率を考えなかった値、${s(size * 8 * eff / 100 / speed)} は伝送効率を割らずに掛けてしまった値です。`,
        };
      }
      return null;
    } },

  { id:'subnet', c:'network', d:2, name:'サブネット（ホスト数・ネットワークアドレス）',
    gen(){
      if(Math.random() < 0.5){
        // ネットワークアドレスを求める型
        const n = calcRnd(25, 29), block = Math.pow(2, 32 - n);
        const x = calcRnd(0, 255), y = calcRnd(1, 254);
        const net = Math.floor(y / block) * block, bc = net + block - 1;
        if(y === net || y === bc || net + block > 255) return null;
        const ip = v => `192.168.${x}.${v}`;
        const maskLast = 256 - block;
        return {
          q:`IPアドレス ${ip(y)}/${n} のホストが属するネットワークの、ネットワークアドレスはどれか。`,
          ans:ip(net), wrong:[ip(bc), ip(0) === ip(net) ? ip(net + 2 * block) : ip(0), ip(net + block)],
          e:`/${n} のサブネットマスクは 255.255.255.${maskLast} で、第4オクテットは ${block} ずつの区切りになります。${y} を含む区切りは ${net}〜${bc} なので、ネットワークアドレスは先頭の ${ip(net)} です（${y} と ${maskLast} のビットごとのANDでも同じ値）。`+
            `${ip(bc)} はその区切りの末尾＝ブロードキャストアドレス、${ip(net + block)} は次のネットワークの先頭、`+
            `${ip(0) === ip(net) ? ip(net + 2 * block) + ' は2つ先のネットワークの先頭' : ip(0) + ' は /24 とみなして第4オクテットを0にしただけの値'}です。`,
        };
      }
      const n = calcRnd(22, 29);
      const h = 32 - n, pow = Math.pow(2, h);
      const maskInt = (0xFFFFFFFF << h) >>> 0;
      const mask = [24, 16, 8, 0].map(sh => (maskInt >>> sh) & 255).join('.');
      return {
        q:`サブネットマスクが ${mask}（/${n}）のネットワークで、ホストに割り当てられるIPアドレスは最大いくつか。`,
        ans:calcFmt(pow - 2),
        wrong:[calcFmt(pow), calcFmt(pow - 1), calcFmt(pow / 2 - 2)],
        e:`ホスト部は 32−${n}＝${h}ビットなので ${calcFmt(pow)}通り。ただしホスト部がすべて0（ネットワークアドレス）とすべて1（ブロードキャストアドレス）は割り当てられないので ${calcFmt(pow)}−2＝${calcFmt(pow - 2)} です。`+
          `${calcFmt(pow)} は2つを引き忘れた値、${calcFmt(pow - 1)} は1つしか引いていない値、${calcFmt(pow / 2 - 2)} はホスト部を1ビット少なく数えた値です。`,
      };
    } },

  /* ── コンピュータ構成要素 ─────────────────── */
  { id:'cache', c:'compute', d:2, name:'実効アクセス時間（キャッシュ）',
    gen(){
      const c = calcPick([5, 10, 20]);
      const m = calcPick([50, 60, 80, 100, 120, 200]);
      const h = calcPick([0.8, 0.85, 0.9, 0.95, 0.98]);
      const miss = Math.round((1 - h) * 100) / 100;
      const ns = x => calcFmt(x, 2) + 'ナノ秒';
      return {
        q:`キャッシュメモリのアクセス時間が ${c}ナノ秒、主記憶のアクセス時間が ${m}ナノ秒、キャッシュのヒット率が ${h} のとき、実効アクセス時間は何ナノ秒か。`,
        ans:ns(h * c + miss * m),
        wrong:[ns(h * m + miss * c), ns((c + m) / 2), ns(h * c)],
        e:`実効アクセス時間＝ヒット率×キャッシュ＋(1−ヒット率)×主記憶＝${h}×${c}＋${miss}×${m}＝${calcFmt(h * c, 2)}＋${calcFmt(miss * m, 2)}＝${ns(h * c + miss * m)} です。`+
          `${ns(h * m + miss * c)} はヒット率をかける相手を逆にした値、${ns((c + m) / 2)} はヒット率を無視して単純に平均した値、${ns(h * c)} はミスしたときの主記憶の時間を足し忘れた値です。`,
      };
    } },

  { id:'mips', c:'compute', d:2, name:'CPUの性能（MIPS）',
    gen(){
      for(let t = 0; t < 50; t++){
        const clk = calcPick([1, 1.2, 1.6, 2, 2.4, 2.5, 3, 3.2, 4]);
        const cpi = calcPick([2, 4, 5, 8]);
        const mhz = Math.round(clk * 1000);
        const mips = mhz / cpi;
        if(mips !== Math.floor(mips)) continue;
        return {
          q:`クロック周波数 ${clk}GHz のCPUで、1命令の実行に平均 ${cpi} クロックを要する。このCPUの性能は何MIPSか。`,
          ans:calcFmt(mips) + 'MIPS',
          wrong:[calcFmt(mhz * cpi) + 'MIPS', calcFmt(mhz) + 'MIPS', calcFmt(clk / cpi, 3) + 'MIPS'],
          e:`${clk}GHz＝${calcFmt(mhz)}MHz なので、1秒間に ${calcFmt(mhz)}百万クロック動きます。1命令に ${cpi} クロックかかるので ${calcFmt(mhz)}÷${cpi}＝${calcFmt(mips)}百万命令/秒、つまり ${calcFmt(mips)}MIPS です。`+
            `${calcFmt(mhz * cpi)} はCPIで割らずに掛けた値、${calcFmt(mhz)} はCPIを考えなかった値、${calcFmt(clk / cpi, 3)} はGHzをMHzに直し忘れた値です。`,
        };
      }
      return null;
    } },

  /* ── マルチメディア ───────────────────────── */
  { id:'image', c:'ui', d:1, name:'画像のデータ量',
    gen(){
      const [w, hgt] = calcPick([[640,480],[800,600],[1024,768],[1280,720],[1600,1200],[1920,1080]]);
      const bits = calcPick([8, 16, 24]);
      const comp = calcPick([2, 4, 5, 10]);
      const mb = w * hgt * bits / 8 / comp / 1e6;
      const f = x => calcFmt(x, 3) + 'Mバイト';
      return {
        q:`${calcFmt(w)}×${calcFmt(hgt)}画素、1画素あたり ${bits}ビットの画像を、データ量が 1/${comp} になるように圧縮した。圧縮後のデータ量は約何Mバイトか。ここで1Mバイト＝10⁶バイトとする。`,
        ans:f(mb),
        wrong:[f(mb * 8), f(mb * comp), f(mb / comp)],
        e:`圧縮前は ${calcFmt(w)}×${calcFmt(hgt)}×${bits}÷8＝${calcFmt(w * hgt * bits / 8)}バイト。これを 1/${comp} にして ${f(mb)} です。`+
          `${f(mb * 8)} はビットをバイトに直し忘れた値、${f(mb * comp)} は圧縮を忘れた値、${f(mb / comp)} は圧縮率を2回かけてしまった値です。`,
      };
    } },

  /* ── ストラテジ（会計） ───────────────────── */
  { id:'breakeven', c:'strategy', d:2, name:'損益分岐点売上高',
    gen(){
      for(let t = 0; t < 80; t++){
        const be = calcPick([400, 500, 600, 800, 1000, 1200, 1500, 2000]);
        const v = calcPick([0.4, 0.5, 0.6, 0.75, 0.8]);
        const s = be + calcPick([200, 400, 500, 1000]);
        const F = Math.round(be * (1 - v) * 100) / 100;
        const V = Math.round(s * v * 100) / 100;
        if(F !== Math.floor(F) || V !== Math.floor(V)) continue;
        const man = x => calcFmt(x, 1) + '万円';
        return {
          q:`売上高 ${calcFmt(s)}万円、変動費 ${calcFmt(V)}万円、固定費 ${calcFmt(F)}万円の企業がある。損益分岐点売上高は何万円か。`,
          ans:man(be),
          wrong:[man(F / v), man(F + V), man(s - F)],
          e:`変動費率＝変動費÷売上高＝${calcFmt(V)}÷${calcFmt(s)}＝${v}。損益分岐点売上高＝固定費÷(1−変動費率)＝${calcFmt(F)}÷${calcFmt(1 - v, 2)}＝${man(be)} です。`+
            `${man(F / v)} は(1−変動費率)ではなく変動費率で割った値、${man(F + V)} は固定費と変動費を足しただけの総費用、${man(s - F)} は売上高から固定費を引いただけの値です。`,
        };
      }
      return null;
    } },
];

function calcBank(){ return (typeof hasFeature === 'function' && hasFeature('calc')) ? CALC_GENS : []; }
function calcGenById(id){ return CALC_GENS.find(g => g.id === id) || null; }

// 生成器から問題オブジェクトを作る。4つの選択肢がすべて異なるまで引き直す。
function makeCalcQuestion(g){
  for(let t = 0; t < 60; t++){
    const r = g.gen();
    if(!r) continue;
    const opts = [r.ans].concat(r.wrong);
    if(opts.length !== 4 || new Set(opts).size !== 4) continue;
    if(opts.some(o => o === '' || /NaN|Infinity|undefined/.test(o))) continue;
    return { id:g.id, calc:true, c:g.c, d:g.d, q:r.q, fig:r.fig, o:opts, a:0, e:r.e };
  }
  throw new Error('計算問題を生成できませんでした: ' + g.id);
}

// ─── 成績（弱点診断にも載せる） ─────────────────────────
function recordCalcAnswer(q, isCorrect){
  if(!state.calcStats) state.calcStats = {answered:{}, wrong:[]};
  const st = state.calcStats;
  if(!st.answered) st.answered = {};
  if(!st.wrong) st.wrong = [];
  if(!st.answered[q.id]) st.answered[q.id] = {r:0, w:0};
  if(isCorrect){ st.answered[q.id].r++; st.wrong = st.wrong.filter(x => x !== q.id); }
  else{ st.answered[q.id].w++; if(!st.wrong.includes(q.id)) st.wrong.push(q.id); }
  save();
}
function calcAccuracy(genIds){
  const ans = ((state.calcStats || {}).answered) || {};
  let r = 0, w = 0;
  genIds.forEach(id => { const a = ans[id]; if(a){ r += a.r; w += a.w; } });
  const total = r + w;
  return total ? {pct:Math.round(r / total * 100), total} : null;
}
function calcCatAccuracy(catId){
  return calcAccuracy(calcBank().filter(g => g.c === catId).map(g => g.id));
}
