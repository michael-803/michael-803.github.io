// ============================================================
// スマホ向けの共通設定（2026-12-16）。全ページの <head> で読む。
//  1) 拡大を止める
//     iPhone の Safari は viewport の user-scalable=no を無視する（iOS 10 以降）。
//     ・2本指の拡大：Safari 独自の gesturestart / gesturechange を止める＋2本指の touchmove を止める
//     ・ダブルタップの拡大：CSS の touch-action:manipulation（app.css）
//     ・入力欄に触れたときの自動拡大：viewport の maximum-scale=1 と、入力欄の文字を 16px 以上に
//  2) ホーム画面から開いたとき（ブラウザの枠なし）に html.standalone を付ける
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
})();
