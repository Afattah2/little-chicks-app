// The browser's side of the web version: installing, updates, notifications and photos. Used by lib/data/browser_web.dart.
(() => {
  const ua = navigator.userAgent, ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  // Where the Share button is: Safari 26 hides it behind three dots, older ones show it in the bottom bar, other browsers and iPads have it beside the address.
  const iosKind = () => {
    if (!/Safari\//.test(ua)) return 'ios-inside';
    if (/CriOS|EdgiOS|FxiOS|OPT\//.test(ua) || !/iPhone|iPod/.test(ua)) return 'ios-top';
    return Number(ua.match(/Version\/(\d+)/)?.[1] ?? 0) >= 26 ? 'ios-dots' : 'ios-share';
  };
  const heard = [];
  let to = [], prompt = null, reg = null, applying = false, started = false;
  const tell = (event, kind = '', ref = '') => (to.length ? to.forEach((f) => f(event, kind, ref)) : heard.push([event, kind, ref]));

  // Installing
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); prompt = e; tell('install'); });
  addEventListener('appinstalled', () => { prompt = null; tell('install'); });

  // A pressed notification opens the app at ?open=kind&ref=...
  const q = new URLSearchParams(location.search);
  if (q.get('open')) {
    tell('open', q.get('open'), q.get('ref') ?? '');
    history.replaceState(null, '', location.pathname);
  }

  // New versions: sw.js downloads them completely, then the app chooses a quiet moment to switch.
  const sw = navigator.serviceWorker, ready = () => { if (reg?.waiting && sw.controller) tell('update'); };
  const applyUpdate = () => {
    if (!reg?.waiting || applying) return;
    applying = true;
    reg.waiting.postMessage('use');
  };
  if (sw) {
    sw.addEventListener('controllerchange', () => { if (applying) location.reload(); });
    sw.addEventListener('message', (e) => { if (e.data?.event) tell(e.data.event, e.data.kind, e.data.ref); });
    sw.register('sw.js', { updateViaCache: 'none' }).then((r) => {
      reg = r;
      ready();
      const watch = (w) => w?.addEventListener('statechange', () => { if (w.state === 'installed') ready(); });
      watch(r.installing);
      r.addEventListener('updatefound', () => watch(r.installing));
    }).catch((e) => console.warn('no offline copy', e));
  }
  addEventListener('flutter-first-frame', () => { started = true; document.getElementById('splash')?.remove(); });
  // If a version cannot even start, the next one takes over by itself.
  setInterval(() => { if (!started) applyUpdate(); }, 10000);

  // Photos are kept on the phone for as long as the nursery keeps them.
  const photos = () => caches.open('photos'), at = (name) => `${location.pathname}photo/${name}`;
  const bytesOf = async (blob) => new Uint8Array(await blob.arrayBuffer());

  const worker = () => (sw ? Promise.race([sw.ready, new Promise((r) => setTimeout(r, 20000))]) : undefined);
  const b64 = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

  window.chicks = {
    installed: () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true,
    platform: () => (ios ? iosKind() : /Android/.test(ua) ? 'android' : 'desktop'),
    canInstall: () => !!prompt,
    install: async () => {
      if (!prompt) return false;
      const p = prompt;
      prompt = null;
      await p.prompt();
      return (await p.userChoice).outcome === 'accepted';
    },
    listen: (f) => { to.push(f); for (const h of heard) f(...h); ready(); },
    checkUpdate: async () => { try { await reg?.update(); } catch { /* offline */ } ready(); },
    applyUpdate,

    pushState: () => (sw && 'PushManager' in window && 'Notification' in window ? Notification.permission : 'none'),
    pushOn: async (key, ask) => {
      // Asked first: browsers only allow the question right after a press.
      if (ask && Notification.permission !== 'granted') await Notification.requestPermission();
      if (Notification.permission !== 'granted') return '';
      const r = await worker();
      if (!r) return '';
      let s = await r.pushManager.getSubscription();
      if (s?.options.applicationServerKey && b64(s.options.applicationServerKey) !== key) { await s.unsubscribe(); s = null; }
      s ??= await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
      const { endpoint, keys } = s.toJSON();
      return JSON.stringify({ endpoint, p256dh: keys.p256dh, auth: keys.auth });
    },
    pushOff: async () => { await (await (await sw?.getRegistration())?.pushManager?.getSubscription())?.unsubscribe(); },

    // Drawing the photo again also drops the hidden details phones add, such as where it was taken.
    resize: async (photo, side, quality) => {
      const img = new Image();
      img.src = URL.createObjectURL(new Blob([photo]));
      try {
        await img.decode();
        const k = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight));
        const c = document.createElement('canvas');
        [c.width, c.height] = [img.naturalWidth, img.naturalHeight].map((n) => Math.max(1, Math.round(n * k)));
        const g = c.getContext('2d');
        g.fillStyle = '#fff';
        g.fillRect(0, 0, c.width, c.height);
        g.imageSmoothingQuality = 'high';
        g.drawImage(img, 0, 0, c.width, c.height);
        const blob = await new Promise((done) => c.toBlob(done, 'image/jpeg', quality));
        const out = { bytes: await bytesOf(blob), width: c.width, height: c.height };
        c.width = c.height = 0;
        return out;
      } finally {
        URL.revokeObjectURL(img.src);
      }
    },
    // An installed iPhone app cannot download files, but its share page has "Save Image".
    save: async (jpg, name) => {
      const file = new File([jpg], name, { type: 'image/jpeg' });
      if (ios && navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file] });
          return 'shared';
        } catch (e) {
          if (e.name === 'AbortError') return 'cancelled';
          throw e;
        }
      }
      const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: name });
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      return 'saved';
    },
    photoRead: async (name) => {
      try { const r = await (await photos()).match(at(name)); return r ? await bytesOf(r) : null; } catch { return null; }
    },
    photoWrite: async (name, bytes) => { try { await (await photos()).put(at(name), new Response(bytes)); } catch { /* full */ } },
    photoKeep: async (ids) => {
      try {
        const c = await photos(), keep = new Set(ids);
        for (const k of await c.keys()) if (!keep.has(k.url.split('/').pop().split('.')[0])) await c.delete(k);
      } catch { /* nothing kept */ }
    },
    file: async (path) => {
      const r = await fetch(path);
      if (!r.ok) throw new Error(`${path}: ${r.status}`);
      return bytesOf(r);
    },
  };
})();
