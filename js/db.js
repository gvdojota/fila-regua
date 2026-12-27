(function () {
  const COLECAO = 'naregua_estado';
  const EVENTO_SYNC = 'naregua:db-atualizado';

  const cacheMemoria = new Map();
  const listeners = new Map();

  function obterFirestore() {
    if (window.NaReguaSync?.db) return window.NaReguaSync.db;
    if (window.firebase && typeof firebase.firestore === 'function' && firebase.apps?.length) {
      return firebase.firestore();
    }
    return null;
  }

  function lerCacheLocal(chave, fallback = null) {
    if (cacheMemoria.has(chave)) return cacheMemoria.get(chave);
    try {
      const raw = localStorage.getItem(chave);
      if (raw === null) return fallback;
      const parsed = JSON.parse(raw);
      cacheMemoria.set(chave, parsed);
      return parsed;
    } catch (_) {
      return fallback;
    }
  }

  function escreverCacheLocal(chave, valor) {
    cacheMemoria.set(chave, valor);
    try {
      localStorage.setItem(chave, JSON.stringify(valor));
    } catch (_) {}
  }

  async function ler(chave, fallback = null) {
    const local = lerCacheLocal(chave, fallback);
    const db = obterFirestore();
    if (!db) return local;

    try {
      const doc = await db.collection(COLECAO).doc(chave).get();
      if (!doc.exists) return local;
      const data = doc.data();
      if (!data || typeof data.valor !== 'string') return local;
      const parsed = JSON.parse(data.valor);
      escreverCacheLocal(chave, parsed);
      return parsed;
    } catch (_) {
      return local;
    }
  }

  async function salvar(chave, valor) {
    escreverCacheLocal(chave, valor);
    const db = obterFirestore();
    if (!db) return false;

    const temAuth = window.firebase?.auth?.()?.currentUser;
    if (!temAuth) return false;

    try {
      await db.collection(COLECAO).doc(chave).set(
        {
          valor: JSON.stringify(valor),
          atualizadoEm: firebase.firestore.FieldValue.serverTimestamp()
        },
        { merge: true }
      );
      document.dispatchEvent(new CustomEvent(EVENTO_SYNC, { detail: { chave, valor } }));
      return true;
    } catch (err) {
      console.warn('NaReguaDB salvar falhou (mantido no cache local):', chave, err);
      return false;
    }
  }

  function escutar(chave, callback) {
    const db = obterFirestore();
    if (!db || typeof callback !== 'function') return () => {};

    if (listeners.has(chave)) {
      try { listeners.get(chave)(); } catch (_) {}
    }

    const unsub = db
      .collection(COLECAO)
      .doc(chave)
      .onSnapshot(
        (doc) => {
          if (!doc.exists) return;
          const data = doc.data();
          if (!data || typeof data.valor !== 'string') return;
          try {
            const parsed = JSON.parse(data.valor);
            escreverCacheLocal(chave, parsed);
            callback(parsed);
            document.dispatchEvent(new CustomEvent(EVENTO_SYNC, { detail: { chave, valor: parsed } }));
          } catch (_) {}
        },
        (err) => {
          console.warn('NaReguaDB escutar erro:', chave, err);
        }
      );

    listeners.set(chave, unsub);
    return () => {
      try { unsub(); } catch (_) {}
      listeners.delete(chave);
    };
  }

  window.NaReguaDB = {
    colecao: COLECAO,
    ler,
    salvar,
    escutar,
    lerCacheLocal,
    escreverCacheLocal
  };
})();