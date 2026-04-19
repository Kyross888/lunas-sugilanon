// ============================================================
//  js/pwa.js — PWA registration + install prompt (FIXED)
//  Fix: dismissal now expires after 3 days (not permanent)
//       + clears old dismissed flag from stale deploys
// ============================================================

(function () {

  // ── Clear stale dismissed flag (expires after 3 days) ────
  const dismissed = localStorage.getItem('pwa_install_dismissed');
  if (dismissed) {
    const threeDays = 3 * 24 * 60 * 60 * 1000;
    if (Date.now() - parseInt(dismissed) > threeDays) {
      localStorage.removeItem('pwa_install_dismissed');
    }
  }

  // ── Register Service Worker ───────────────────────────────
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js', { scope: './' })
        .then(reg => {
          console.log('[PWA] SW registered, scope:', reg.scope);
          setInterval(() => reg.update(), 60_000);
        })
        .catch(err => console.error('[PWA] SW failed:', err));
    });
  }

  // ── Install Prompt ───────────────────────────────────────
  let deferredPrompt = null;

  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    deferredPrompt = e;
    showInstallBanner();
  });

  function showInstallBanner() {
    if (localStorage.getItem('pwa_install_dismissed')) return;
    if (window.matchMedia('(display-mode: standalone)').matches) return;

    const banner = document.createElement('div');
    banner.id = 'pwa-install-banner';
    banner.innerHTML = `
      <div style="
        position:fixed; bottom:20px; left:50%; transform:translateX(-50%);
        background:#fff; border-radius:16px; padding:16px 20px;
        box-shadow:0 8px 32px rgba(79,70,229,0.18);
        display:flex; align-items:center; gap:14px; z-index:99999;
        max-width:360px; width:calc(100% - 40px); border:1.5px solid #e0e7ff;
      ">
        <img src="icons/icon-72x72.png" style="width:44px;height:44px;border-radius:10px;" onerror="this.style.display='none'">
        <div style="flex:1;">
          <div style="font-weight:700;color:#1e293b;font-size:14px;">Install Luna's POS</div>
          <div style="color:#64748b;font-size:12px;margin-top:2px;">Add to home screen for the best experience</div>
        </div>
        <button id="pwa-install-btn" style="
          background:#4f46e5;color:#fff;border:none;border-radius:10px;
          padding:8px 16px;font-weight:700;font-size:13px;cursor:pointer;white-space:nowrap;
        ">Install</button>
        <button id="pwa-dismiss-btn" style="
          background:none;border:none;color:#94a3b8;cursor:pointer;font-size:20px;
          line-height:1;padding:0 0 0 4px;
        ">×</button>
      </div>
    `;
    document.body.appendChild(banner);

    document.getElementById('pwa-install-btn').addEventListener('click', async () => {
      if (!deferredPrompt) return;
      deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      console.log('[PWA] Install outcome:', outcome);
      deferredPrompt = null;
      banner.remove();
    });

    document.getElementById('pwa-dismiss-btn').addEventListener('click', () => {
      banner.remove();
      localStorage.setItem('pwa_install_dismissed', Date.now());
    });
  }

  // ── Offline Order Queue (IndexedDB) ──────────────────────
  window.offlineQueue = {
    async save(orderPayload) {
      const db = await openOfflineDB();
      const tx = db.transaction('pending_orders', 'readwrite');
      tx.objectStore('pending_orders').add({ payload: orderPayload, saved_at: new Date().toISOString() });
      return new Promise((res, rej) => {
        tx.oncomplete = () => res(true);
        tx.onerror    = e  => rej(e.target.error);
      });
    },
    async count() {
      const db    = await openOfflineDB();
      const tx    = db.transaction('pending_orders', 'readonly');
      const store = tx.objectStore('pending_orders');
      return new Promise((res, rej) => {
        const req = store.count();
        req.onsuccess = e => res(e.target.result);
        req.onerror   = e => rej(e.target.error);
      });
    },
    async triggerSync() {
      if ('serviceWorker' in navigator && 'SyncManager' in window) {
        const reg = await navigator.serviceWorker.ready;
        await reg.sync.register('sync-orders');
      }
    }
  };

  function openOfflineDB() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open('lunas_pos_offline', 1);
      req.onupgradeneeded = e => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains('pending_orders')) {
          db.createObjectStore('pending_orders', { keyPath: 'id', autoIncrement: true });
        }
      };
      req.onsuccess = e => resolve(e.target.result);
      req.onerror   = e => reject(e.target.error);
    });
  }

  // ── Online/Offline status ─────────────────────────────────
  function updateOnlineStatus() {
    const isOnline = navigator.onLine;
    let indicator = document.getElementById('pwa-online-status');
    if (!indicator) {
      indicator = document.createElement('div');
      indicator.id = 'pwa-online-status';
      indicator.style.cssText = `
        position:fixed; top:12px; right:12px; z-index:88888;
        padding:6px 12px; border-radius:20px; font-size:12px;
        font-weight:700; display:flex; align-items:center; gap:6px;
        transition: all 0.3s; pointer-events:none;
      `;
      document.body.appendChild(indicator);
    }
    if (isOnline) {
      indicator.style.cssText += 'background:#dcfce7;color:#16a34a;opacity:1;';
      indicator.innerHTML = '● Online';
      setTimeout(() => { indicator.style.opacity = '0'; }, 2000);
    } else {
      indicator.style.cssText += 'background:#fef2f2;color:#dc2626;opacity:1;';
      indicator.innerHTML = '⚠ Offline — changes will sync when reconnected';
    }
  }

  window.addEventListener('online',  updateOnlineStatus);
  window.addEventListener('offline', updateOnlineStatus);

})();
