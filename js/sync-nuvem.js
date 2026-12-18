(function () {
  const firebaseConfig = {
    apiKey: "AIzaSyDuzNMcpP-7JNn4aLOHzeGVvpq8U_noAB0",
    authDomain: "na-regua-f92a6.firebaseapp.com",
    projectId: "na-regua-f92a6",
    storageBucket: "na-regua-f92a6.firebasestorage.app",
    messagingSenderId: "179203562711",
    appId: "1:179203562711:web:9f9ebfa1d74c053f506492",
    measurementId: "G-3W6GPZSW0Q"
  };

  if (!window.firebase || !firebase.firestore) {
    console.warn('Na Régua Sync: SDK do Firebase não carregado.');
    return;
  }

  if (!firebase.apps.length) {
    firebase.initializeApp(firebaseConfig);
  }

  const db = firebase.firestore();
  const COLECAO = 'naregua_estado';

  const CHAVES_SYNC = [
    'naregua_contas_v2',
    'naregua_fila_v2',
    'naregua_status_loja_v2',
    'naregua_historico_barbeiro_v2',
    'naregua_catalogo_barbeiro_v2',
    'naregua_promocoes_barbeiro_v2',
    'naregua_pix_loja_v2',
    'naregua_pix_por_barbearia_v1',
    'naregua_pix_admin_v1',
    'naregua_suporte_admin_v2',
    'naregua_bonus_cortes_v2'
  ];

  const setItemOriginal = Storage.prototype.setItem;
  let aplicandoDaNuvem = false;

  // 1. Envia alterações locais para a nuvem
  Storage.prototype.setItem = function (chave, valor) {
    setItemOriginal.call(this, chave, valor);

    if (aplicandoDaNuvem || !CHAVES_SYNC.includes(chave)) return;

    try {
      db.collection(COLECAO)
        .doc(chave)
        .set({
          valor: String(valor),
          atualizadoEm: firebase.firestore.FieldValue.serverTimestamp()
        })
        .catch((err) => console.error('Erro ao subir para a nuvem:', chave, err));
    } catch (err) {
      console.error('Erro sync upload:', err);
    }
  };

  // 2. Ouve a nuvem em tempo real
  CHAVES_SYNC.forEach((chave) => {
    db.collection(COLECAO)
      .doc(chave)
      .onSnapshot(
        (doc) => {
          if (!doc.exists) {
            const localExistente = localStorage.getItem(chave);
            if (localExistente) {
              db.collection(COLECAO)
                .doc(chave)
                .set({
                  valor: String(localExistente),
                  atualizadoEm: firebase.firestore.FieldValue.serverTimestamp()
                })
                .catch((err) =>
                  console.error('Erro ao inicializar chave na nuvem:', chave, err)
                );
            }
            return;
          }

          const dados = doc.data();
          if (!dados || typeof dados.valor !== 'string') return;

          const atualLocal = localStorage.getItem(chave);
          if (atualLocal === dados.valor) return;

          aplicandoDaNuvem = true;
          setItemOriginal.call(localStorage, chave, dados.valor);
          aplicandoDaNuvem = false;

          if (chave === 'naregua_fila_v2' && atualLocal) {
            try {
              const antes = JSON.parse(atualLocal);
              const depois = JSON.parse(dados.valor);
              const sessao = JSON.parse(
                localStorage.getItem('naregua_sessao_ativa_v2') || 'null'
              );
              window.NaReguaAlertasFila?.avaliar?.(antes, depois, sessao);
            } catch (_) {}
          }

          document.dispatchEvent(new CustomEvent('naregua:estado-alterado'));
          if (chave === 'naregua_fila_v2') {
            document.dispatchEvent(new CustomEvent('naregua:fila-alterada'));
          }
          if (chave.includes('pix')) {
            document.dispatchEvent(new CustomEvent('naregua:pix-atualizado'));
          }
        },
        (err) => console.error('Erro ao escutar a nuvem:', chave, err)
      );
  });

  window.NaReguaSync = { db, chaves: CHAVES_SYNC };
})();