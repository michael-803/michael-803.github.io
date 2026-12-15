/* ============================================================
   cert-status.js — 資格ごとの進捗（未着手・学習中・合格済み・保留）

   資格ロードマップで編集し、トップ（certs/index.html）のバッジにも出す。
   2026-12-15 までは localStorage（roadmapStatusOverrides）だけに保存していたため、
   別の端末には反映されず、iPhone の Safari ではしばらく開かないと消えていた。
   → Firestore の app/cert-status（?ns=dev なら app/cert-status-dev）に保存する。
     localStorage は読み込みが速い控えとして残す。

   キーは roadmap/data.js の ROADMAP_CERTS の id。
   保存形式：{ s: { '<id>': '<状態>' }, t: 更新時刻(ms) }
   ============================================================ */
window.CertStatus = (function(){
  const LS_KEY = 'roadmapStatusOverrides';
  const OPTIONS = ['未着手', '学習中', '合格済み', '保留'];
  const ns = /[?&]ns=dev\b/.test(location.search) ? '-dev' : '';
  const DOC = 'cert-status' + ns;
  let fs = null, ref = null;
  let cache = normalize(lsGet());

  function lsGet(){ try{ return JSON.parse(localStorage.getItem(LS_KEY) || '{}') || {}; }catch(e){ return {}; } }
  function lsSet(o){ try{ localStorage.setItem(LS_KEY, JSON.stringify(o)); }catch(e){} }
  // 古いデータの「取得済み」は「合格済み」にそろえる（選択肢にないため）
  function normalize(o){
    const out = {};
    Object.keys(o || {}).forEach(k => { const v = o[k] === '取得済み' ? '合格済み' : o[k]; if(OPTIONS.includes(v)) out[k] = v; });
    return out;
  }

  async function connect(){
    if(ref) return true;
    if(!window.FIREBASE_CONFIG) return false;
    const appMod = await import('https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js');
    fs = await import('https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js');
    const app = appMod.getApps().find(a => a.name === 'certstatus') || appMod.initializeApp(window.FIREBASE_CONFIG, 'certstatus');
    ref = fs.doc(fs.getFirestore(app), 'app', DOC);
    return true;
  }

  /* クラウドから読み、onChange(状態) を呼ぶ。別端末の変更もリアルタイムで届く。
     クラウドが空で、この端末に以前の編集が残っていれば、それをクラウドへ移す。 */
  async function load(onChange){
    try{
      if(!await connect()) return cache;
      const snap = await fs.getDoc(ref);
      const remote = snap.exists() ? normalize((snap.data() || {}).s) : null;
      if(remote && Object.keys(remote).length){
        cache = remote;
      }else if(Object.keys(cache).length){
        await fs.setDoc(ref, {s:cache, t:Date.now()}, {merge:true});
      }
      lsSet(cache);
      if(onChange){
        fs.onSnapshot(ref, s => {
          if(!s.exists()) return;
          const d = normalize((s.data() || {}).s);
          if(JSON.stringify(d) === JSON.stringify(cache)) return;
          cache = d; lsSet(cache); onChange(get());
        });
      }
    }catch(e){
      console.warn('進捗をクラウドから読めませんでした（この端末の控えで表示します）', e);
    }
    return get();
  }

  function get(){ return Object.assign({}, cache); }

  async function set(id, status){
    if(!OPTIONS.includes(status)) return;
    cache[id] = status;
    lsSet(cache);
    try{
      if(await connect()) await fs.setDoc(ref, {s:{[id]:status}, t:Date.now()}, {merge:true});
    }catch(e){
      console.warn('進捗をクラウドに保存できませんでした（この端末には保存済み）', e);
      throw e;
    }
  }

  return {OPTIONS, load, get, set, normalize, docName:DOC};
})();
