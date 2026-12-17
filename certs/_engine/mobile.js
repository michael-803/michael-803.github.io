// ============================================================
// スマホ向けの共通設定（2026-12-16）。全ページの <head> で読む。
//  1) 拡大を止める
//     iPhone の Safari は viewport の user-scalable=no を無視する（iOS 10 以降）。
//     ・2本指の拡大：Safari 独自の gesturestart / gesturechange を止める＋2本指の touchmove を止める
//     ・ダブルタップの拡大：CSS の touch-action:manipulation（app.css）
//     ・入力欄に触れたときの自動拡大：viewport の maximum-scale=1 と、入力欄の文字を 16px 以上に
//  2) ホーム画面から開いたとき（ブラウザの枠なし）に html.standalone を付ける
//  3) 新しい版を公開したら「更新があります」を出す（2026-12-17）
//     ホーム画面版には再読み込みボタンが無く、古い JS のまま使い続けると新しいデータを上書きする事故になる
//     （CLAUDE.md 地雷6）。画面に戻ってきたときと30分ごとに、このページの HTML を取り直して
//     ?v= の版数が今と違えば、画面下に「更新」ボタンを出す。押すまでは何もしない（解いている途中を壊さない）
//  4) スマホで問題を解いたあと、解説が画面の下に隠れていたら見える位置までスクロールする
//     次の問題に移ったときは、問題の頭が画面の上に隠れていたら頭まで戻す（問題文が変わったときだけ）
// ============================================================
(function(){
  var stop = function(e){ if(e.cancelable) e.preventDefault(); };
  document.addEventListener('gesturestart', stop, {passive:false});
  document.addEventListener('gesturechange', stop, {passive:false});
  document.addEventListener('gestureend', stop, {passive:false});
  document.addEventListener('touchmove', function(e){ if(e.touches && e.touches.length > 1) stop(e); }, {passive:false});
  try{
    if(window.navigator.standalone === true || (window.matchMedia && matchMedia('(display-mode: standalone)').matches))
      document.documentElement.classList.add('standalone');
  }catch(e){}

  // ── 3) 更新のお知らせ ──
  var shown = false, lastCheck = 0;
  function currentVersions(){
    var set = {};
    var els = document.querySelectorAll('script[src],link[href]');
    for(var i = 0; i < els.length; i++){
      var v = els[i].getAttribute('src') || els[i].getAttribute('href') || '';
      if(/\?v=\d+/.test(v)) set[v] = 1;
    }
    return set;
  }
  function showUpdate(){
    if(shown || !document.body) return;
    shown = true;
    var bar = document.createElement('div');
    bar.setAttribute('role', 'status');
    bar.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:calc(16px + env(safe-area-inset-bottom));z-index:300;display:flex;align-items:center;gap:10px;'
      + 'background:#2F3542;border:1px solid #FF9900;border-radius:12px;padding:8px 8px 8px 16px;box-shadow:0 10px 30px rgba(0,0,0,.5);font-size:13px;color:#E8EAF0;width:max-content;max-width:calc(100% - 24px);font-family:inherit;';
    bar.innerHTML = '<span style="white-space:nowrap">新しい版があります</span>'
      + '<button type="button" style="background:#FF9900;color:#111;border:none;border-radius:8px;font-weight:700;padding:9px 14px;font-size:13px;cursor:pointer;white-space:nowrap;">更新する</button>'
      + '<button type="button" aria-label="閉じる" style="background:none;border:none;color:#9AA3B2;padding:6px 8px;font-size:15px;cursor:pointer;">✕</button>';
    var bs = bar.getElementsByTagName('button');
    bs[0].onclick = function(){ location.reload(); };
    bs[1].onclick = function(){ bar.parentNode && bar.parentNode.removeChild(bar); };
    document.body.appendChild(bar);
  }
  function checkUpdate(){
    if(shown || !window.fetch || location.protocol === 'file:') return;
    var now = Date.now();
    if(now - lastCheck < 60 * 1000) return;           // 1分に1回まで
    lastCheck = now;
    fetch(location.pathname + '?_=' + now, {cache:'no-store'}).then(function(r){ return r.ok ? r.text() : ''; }).then(function(html){
      if(!html) return;
      var cur = currentVersions(), re = /(?:src|href)="([^"]+\?v=\d+)"/g, m, stale = false;
      while((m = re.exec(html))){ if(!cur[m[1]]){ stale = true; break; } }
      if(stale) showUpdate();
    }).catch(function(){});
  }
  document.addEventListener('visibilitychange', function(){ if(document.visibilityState === 'visible') checkUpdate(); });
  setInterval(checkUpdate, 30 * 60 * 1000);
  window.addEventListener('load', function(){ setTimeout(function(){ lastCheck = 0; checkUpdate(); }, 4000); });

  // ── 4) 解説を見える位置へ ──
  function revealExplain(ex){
    if(!(window.innerWidth <= 680) || !ex.getBoundingClientRect) return;
    setTimeout(function(){
      var r = ex.getBoundingClientRect();
      if(r.top > window.innerHeight * 0.62){ try{ ex.scrollIntoView({block:'start'}); }catch(e){ ex.scrollIntoView(); } }   // smooth だと描き直しで途中止めになることがあった
    }, 60);
  }
  var lastStem = '';
  function stemOf(sess){
    var c = sess.querySelector('.quiz-card, .drill-q') || sess;
    return (c.textContent || '').replace(/\s+/g, '').slice(0, 80);
  }
  function revealQuestion(sess){
    if(!(window.innerWidth <= 680)) return;
    var stem = stemOf(sess);
    if(stem === lastStem) return;          // 同じ問題の描き直し（複数選択で1つ選んだ等）では動かさない
    lastStem = stem;
    setTimeout(function(){
      var r = sess.getBoundingClientRect();
      if(r.top < 0){ try{ sess.scrollIntoView({block:'start'}); }catch(e){} }
    }, 30);
  }
  if(window.MutationObserver){
    var mo = new MutationObserver(function(list){
      for(var i = 0; i < list.length; i++){
        var m = list[i];
        if(m.type === 'attributes'){
          var t = m.target;
          if(t.classList && t.classList.contains('quiz-explain') && t.classList.contains('show') && !(m.oldValue || '').match(/\bshow\b/)) return revealExplain(t);
        }else if(m.addedNodes){
          for(var j = 0; j < m.addedNodes.length; j++){
            var n = m.addedNodes[j];
            if(!n.querySelector) continue;
            var ex = (n.matches && n.matches('.quiz-explain.show')) ? n : n.querySelector('.quiz-explain.show');
            if(ex){ var ss = ex.closest && ex.closest('.quiz-session'); if(ss) lastStem = stemOf(ss); return revealExplain(ex); }
            var sess = (n.matches && n.matches('.quiz-session')) ? n : n.querySelector('.quiz-session');
            if(sess) return revealQuestion(sess);
          }
        }
      }
    });
    document.addEventListener('DOMContentLoaded', function(){
      mo.observe(document.body, {subtree:true, childList:true, attributes:true, attributeFilter:['class'], attributeOldValue:true});
    });
  }
})();
