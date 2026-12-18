// Tab-scoped short session. The backend verifies the user on every project request.
// Do not persist credentials, refresh tokens, project names or parameters.
window.CalcAdmin = (() => {
  'use strict';
  const key = 'calc-templates:admin:v1';
  const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel(key) : null;
  let timer, session;
  try { session = JSON.parse(sessionStorage.getItem(key)); } catch {}
  function clear(notify = false) {
    clearTimeout(timer);
    session = null;
    try { sessionStorage.removeItem(key); } catch {}
    if (notify) channel?.postMessage('logout');
    window.dispatchEvent(new Event('calc-admin-end'));
  }
  function token() {
    return session && Date.now() < session.until ? session.token : '';
  }
  function schedule() {
    clearTimeout(timer);
    if (session) timer = setTimeout(() => clear(), Math.max(0, session.until-Date.now()));
  }
  function begin(data) {
    const ttl = Math.min(3600, Number(data.expires_in) || 3600);
    const until = Math.min(Number(data.expires_at)*1000 || Infinity, Date.now()+ttl*1000);
    session = {token:data.access_token, until:until-5000};
    schedule();
    try { sessionStorage.setItem(key,JSON.stringify(session)); return true; }
    catch { return false; }
  }
  function logout() {
    const t = token();
    clear(true);
    if (t) fetch(window.FEEDBACK_CONFIG.supabaseUrl+'/auth/v1/logout?scope=local',{
      method:'POST',headers:{apikey:window.FEEDBACK_CONFIG.publishableKey, Authorization:'Bearer '+t},
      keepalive:true,cache:'no-store'
    }).catch(()=>{});
  }
  if (channel) channel.onmessage = e=>{if (e.data==='logout') clear();};
  window.addEventListener('pageshow', e=>{
    if (!e.persisted) return;
    let current;
    try { current=sessionStorage.getItem(key); } catch {}
    if (session || current) location.reload();
  });
  if (session && !token()) clear();
  schedule();
  return Object.freeze({begin,token,logout,clear});
})();
