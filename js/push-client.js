(function () {
  const VAPID_PUBLIC_KEY = 'BHgkdc1r9HrlQlwja5avtp91SGteuhSXqypBPq-fRCrYyldio964dfhECBYMgzepD7gzjQByml9VKZ_CKzMSMPg';
  const API_PUSH_URL = 'https://na-regua-pix-api-v1.vercel.app/api/push';

  function urlBase64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const rawData = atob(base64);
    return Uint8Array.from([...rawData].map((c) => c.charCodeAt(0)));
  }

  async function ativarPush() {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) return null;
    if (!window.NaReguaSync?.db) return null;

    const perm = await Notification.requestPermission();
    if (perm !== 'granted') return null;

    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY)
      });
    }

    const sessao = window.NaReguaCorpo?.obterSessao?.();
    const idUsuario = String(sessao?.barbeiroId || sessao?.clienteId || sessao?.id || '').trim().toLowerCase();
    if (!idUsuario) return sub;

    await window.NaReguaSync.db
      .collection('naregua_push_subs')
      .doc(idUsuario)
      .set({
        idUsuario,
        perfil: sessao?.perfil || 'cliente',
        subscription: sub.toJSON(),
        atualizadoEm: Date.now()
      });

    return sub;
  }

  async function enviarPushParaUsuario(idUsuario, titulo, mensagem, tag = 'naregua-push') {
    if (!window.NaReguaSync?.db || !idUsuario) return;
    try {
      const doc = await window.NaReguaSync.db
        .collection('naregua_push_subs')
        .doc(String(idUsuario).trim().toLowerCase())
        .get();
      if (!doc.exists) return;

      const sub = doc.data()?.subscription;
      if (!sub) return;

      await fetch(API_PUSH_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subscriptions: [sub], titulo, mensagem, tag })
      });
    } catch (err) {
      console.warn('Falha ao disparar push:', err);
    }
  }

  async function garantirPushAtivo() {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    try {
      await ativarPush();
    } catch (_) {}
  }

  document.addEventListener('naregua:sessao-alterada', garantirPushAtivo);
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(garantirPushAtivo, 1500));
  } else {
    setTimeout(garantirPushAtivo, 1500);
  }

  window.NaReguaPush = { ativar: ativarPush, enviar: enviarPushParaUsuario };
})();