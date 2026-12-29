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
  const auth = firebase.auth ? firebase.auth() : null;
  const COLECAO = 'naregua_estado';
  const CHAVE_CONTAS = 'naregua_contas_v2';
  const CHAVE_EXCLUIDAS = 'naregua_contas_excluidas_v1';

  const CHAVES_LEITURA_PUBLICA = [
    'naregua_lojas_publicas_v1',
    'naregua_fila_v2',
    'naregua_status_loja_v2',
    'naregua_store_status_v2',
    'naregua_pix_barbeiros_v1',
    'naregua_pix_loja_v2',
    'naregua_pix_por_barbearia_v1',
    'naregua_barbearias_aprovadas_v1',
    'naregua_cadeiras_v1'
  ];

  // naregua_contas_v2 fica apenas como cache local espelhado de `usuarios`
  const CHAVES_AUTENTICADAS = [
    'naregua_clientes_planos_v1',
    'naregua_solicitacoes_barbeiro_v1',
    CHAVE_EXCLUIDAS,
    'naregua_historico_barbeiro_v2',
    'naregua_catalogo_barbeiro_v2',
    'naregua_promocoes_barbeiro_v2',
    'naregua_pix_admin_v1',
    'naregua_suporte_admin_v2',
    'naregua_bonus_cortes_v2'
  ];

  const CHAVES_SYNC = [...CHAVES_LEITURA_PUBLICA, ...CHAVES_AUTENTICADAS];

  const setItemOriginal = Storage.prototype.setItem;
  let aplicandoDaNuvem = false;
  let usuarioAutenticado = auth ? auth.currentUser : null;
  let quotaEsgotada = false;
  let unsubUsuarios = null;
  let fonteUsuariosAtiva = false;

  const listenersAtivos = new Map();
  const chavesBloqueadas = new Set();
  const timersUpload = new Map();
  const ultimoValorEnviado = new Map();

  function podeEscreverChave(chave) {
    if (quotaEsgotada) return false;
    if (chave === CHAVE_CONTAS) return false; // fonte da verdade: coleção `usuarios`
    if (!CHAVES_SYNC.includes(chave)) return false;
    if (chavesBloqueadas.has(chave)) return false;
    if (chave === 'naregua_fila_v2') return true;
    return Boolean(usuarioAutenticado);
  }

  function podeEscutarChave(chave) {
    if (quotaEsgotada) return false;
    if (chavesBloqueadas.has(chave)) return false;
    if (CHAVES_LEITURA_PUBLICA.includes(chave)) return true;
    return Boolean(usuarioAutenticado);
  }

  function temUidFirebase(c) {
    if (typeof window.NaReguaFirebaseGuard?.temUidFirebase === 'function') {
      return window.NaReguaFirebaseGuard.temUidFirebase(c);
    }
    return Boolean(c && (c.firebaseUid || c.id));
  }

  function obterExcluidasSet() {
    try {
      const raw = JSON.parse(localStorage.getItem(CHAVE_EXCLUIDAS) || '[]');
      return new Set(
        (Array.isArray(raw) ? raw : [])
          .map((v) => String(v || '').trim().toLowerCase())
          .filter(Boolean)
      );
    } catch (_) {
      return new Set();
    }
  }

  function gravarCacheContas(lista) {
    const normalizada = (Array.isArray(lista) ? lista : [])
      .filter((c) => c && temUidFirebase(c))
      .map((c) => ({ ...c, syncFirebase: true }));

    const serializada = JSON.stringify(normalizada);
    const atual = localStorage.getItem(CHAVE_CONTAS);
    if (atual !== serializada) {
      aplicandoDaNuvem = true;
      setItemOriginal.call(localStorage, CHAVE_CONTAS, serializada);
      aplicandoDaNuvem = false;
      document.dispatchEvent(new CustomEvent('naregua:estado-alterado'));
    }
    atualizarLojasPublicas(serializada);
  }

  function pararTodosListeners() {
    listenersAtivos.forEach((unsub) => {
      try { unsub(); } catch (_) {}
    });
    listenersAtivos.clear();
    if (unsubUsuarios) {
      try { unsubUsuarios(); } catch (_) {}
      unsubUsuarios = null;
    }
    fonteUsuariosAtiva = false;
  }

  function pararListener(chave) {
    const unsub = listenersAtivos.get(chave);
    if (typeof unsub === 'function') {
      try {
        unsub();
      } catch (_) {}
    }
    listenersAtivos.delete(chave);
  }

  function tratarErroFirestore(chave, err) {
    if (!err) return;
    if (err.code === 'resource-exhausted') {
      quotaEsgotada = true;
      pararTodosListeners();
      timersUpload.forEach((t) => clearTimeout(t));
      timersUpload.clear();
      console.warn('Quota diária do Firestore esgotada. Sincronização pausada.');
      return;
    }
    if (err.code === 'permission-denied') {
      chavesBloqueadas.add(chave);
      pararListener(chave);
      console.warn('Permissão negada no Firestore para:', chave);
      return;
    }
    console.error('Erro Firestore:', chave, err);
  }

  function executarUpload(chave, valor) {
    if (!podeEscreverChave(chave)) return;
    const strVal = String(valor);
    if (ultimoValorEnviado.get(chave) === strVal) return;

    ultimoValorEnviado.set(chave, strVal);
    try {
      db.collection(COLECAO)
        .doc(chave)
        .set({
          valor: strVal,
          atualizadoEm: firebase.firestore.FieldValue.serverTimestamp()
        })
        .catch((err) => {
          ultimoValorEnviado.delete(chave);
          tratarErroFirestore(chave, err);
        });
    } catch (err) {
      ultimoValorEnviado.delete(chave);
      console.error('Erro sync upload:', err);
    }
  }

  function subirParaNuvem(chave, valor) {
    if (!podeEscreverChave(chave)) return;
    const strVal = String(valor);
    if (ultimoValorEnviado.get(chave) === strVal) return;

    const timerAnterior = timersUpload.get(chave);
    if (timerAnterior) clearTimeout(timerAnterior);

    const novoTimer = setTimeout(() => {
      timersUpload.delete(chave);
      executarUpload(chave, strVal);
    }, 800);

    timersUpload.set(chave, novoTimer);
  }

  function atualizarLojasPublicas(contasRaw) {
    try {
      const contas = JSON.parse(contasRaw || '[]');
      if (!Array.isArray(contas)) return;
      const lojasPublicas = contas
        .filter((c) => c && c.perfil === 'barbeiro' && temUidFirebase(c))
        .map((c) => ({
          id: String(c.barbeiroId || c.id || '').trim().toLowerCase(),
          nome: c.barbearia || c.nome || c.usuario || 'Barbearia',
          expiraEm: Number(c.expiraEm) || 0,
          suspensa: Boolean(c.suspensa) || (Number(c.expiraEm) > 0 && Date.now() >= Number(c.expiraEm))
        }))
        .filter((b) => b.id);

      const serializada = JSON.stringify(lojasPublicas);
      aplicandoDaNuvem = true;
      setItemOriginal.call(localStorage, 'naregua_lojas_publicas_v1', serializada);
      aplicandoDaNuvem = false;
      subirParaNuvem('naregua_lojas_publicas_v1', serializada);
    } catch (_) {}
  }

  async function forcarSyncContas() {
    if (!usuarioAutenticado || quotaEsgotada) return;
    try {
      const snap = await db.collection('usuarios').get();
      const contasDaNuvem = snap.docs.map((doc) => ({
        id: doc.id,
        firebaseUid: doc.id,
        ...doc.data()
      }));
      gravarCacheContas(contasDaNuvem);
    } catch (err) {
      tratarErroFirestore('usuarios', err);
    }
  }

  function marcarContaExcluidaNaNuvem(chavesParaExcluir) {
    const novas = (Array.isArray(chavesParaExcluir) ? chavesParaExcluir : [chavesParaExcluir])
      .map((v) => String(v || '').trim().toLowerCase())
      .filter(Boolean);
    if (!novas.length) return;

    const uniao = obterExcluidasSet();
    novas.forEach((k) => uniao.add(k));
    const serializada = JSON.stringify(Array.from(uniao));

    aplicandoDaNuvem = true;
    setItemOriginal.call(localStorage, CHAVE_EXCLUIDAS, serializada);
    aplicandoDaNuvem = false;

    subirParaNuvem(CHAVE_EXCLUIDAS, serializada);
    forcarSyncContas();
  }

  Storage.prototype.setItem = function (chave, valor) {
    const anterior = this.getItem(chave);
    const novoValor = String(valor);
    setItemOriginal.call(this, chave, novoValor);

    if (aplicandoDaNuvem || !podeEscreverChave(chave)) return;
    if (anterior === novoValor) return;

    subirParaNuvem(chave, novoValor);
  };

  function iniciarListener(chave) {
    if (listenersAtivos.has(chave)) return;
    if (!podeEscutarChave(chave)) return;

    const unsubscribe = db
      .collection(COLECAO)
      .doc(chave)
      .onSnapshot(
        (doc) => {
          if (!doc.exists) return;
          const dados = doc.data();
          if (!dados || typeof dados.valor !== 'string') return;

          // Quando `usuarios` está ativo, ignora snapshot legado de contas
          if (chave === CHAVE_CONTAS && fonteUsuariosAtiva) return;

          ultimoValorEnviado.set(chave, dados.valor);
          const atualLocal = localStorage.getItem(chave);

          if (chave === CHAVE_EXCLUIDAS) {
            const uniao = obterExcluidasSet();
            try {
              const nuvemArr = JSON.parse(dados.valor || '[]');
              if (Array.isArray(nuvemArr)) {
                nuvemArr.forEach((k) => {
                  const limpo = String(k || '').trim().toLowerCase();
                  if (limpo) uniao.add(limpo);
                });
              }
            } catch (_) {}
            const mesclada = JSON.stringify(Array.from(uniao));
            if (atualLocal !== mesclada) {
              aplicandoDaNuvem = true;
              setItemOriginal.call(localStorage, chave, mesclada);
              aplicandoDaNuvem = false;
            }
            if (mesclada !== dados.valor) {
              subirParaNuvem(chave, mesclada);
            }
            return;
          }

          if (atualLocal === dados.valor) return;

          aplicandoDaNuvem = true;
          setItemOriginal.call(localStorage, chave, dados.valor);
          aplicandoDaNuvem = false;

          document.dispatchEvent(new CustomEvent('naregua:estado-alterado'));
          if (chave === 'naregua_fila_v2') {
            document.dispatchEvent(new CustomEvent('naregua:fila-alterada'));
          }
          if (chave.includes('pix')) {
            document.dispatchEvent(new CustomEvent('naregua:pix-atualizado'));
          }
        },
        (err) => tratarErroFirestore(chave, err)
      );

    listenersAtivos.set(chave, unsubscribe);
  }

  function iniciarListenerUsuarios() {
    if (unsubUsuarios || !usuarioAutenticado || quotaEsgotada) return;
    unsubUsuarios = db.collection('usuarios').onSnapshot(
      (snapshot) => {
        fonteUsuariosAtiva = true;
        const contasDaNuvem = snapshot.docs.map((doc) => ({
          id: doc.id,
          firebaseUid: doc.id,
          ...doc.data()
        }));
        gravarCacheContas(contasDaNuvem);
      },
      (err) => tratarErroFirestore('usuarios', err)
    );
  }

  function sincronizarListenersPorSessao() {
    CHAVES_SYNC.forEach((chave) => {
      if (podeEscutarChave(chave)) {
        iniciarListener(chave);
      } else {
        pararListener(chave);
      }
    });
  }

  sincronizarListenersPorSessao();

  if (auth) {
    auth.onAuthStateChanged((user) => {
      usuarioAutenticado = user || null;
      chavesBloqueadas.clear();
      sincronizarListenersPorSessao();

      if (usuarioAutenticado) {
        iniciarListenerUsuarios();
      } else {
        if (unsubUsuarios) {
          try { unsubUsuarios(); } catch (_) {}
          unsubUsuarios = null;
        }
        fonteUsuariosAtiva = false;
      }

      document.dispatchEvent(
        new CustomEvent('naregua:auth-alterado', { detail: { user: usuarioAutenticado } })
      );
    });
  }

  window.NaReguaAuth = {
    entrarAdmin(email, senha) {
      if (!auth) return Promise.reject(new Error('Firebase Auth indisponível.'));
      return auth.signInWithEmailAndPassword(String(email || '').trim(), String(senha || ''));
    },
    sairAdmin() {
      if (!auth) return Promise.resolve();
      return auth.signOut();
    },
    usuarioAtual() {
      return usuarioAutenticado;
    },
    estaAutenticado() {
      return Boolean(usuarioAutenticado);
    }
  };

  window.NaReguaSync = {
    db,
    auth,
    chaves: [...CHAVES_SYNC, CHAVE_CONTAS],
    chavesAutenticadas: CHAVES_AUTENTICADAS,
    forcarSyncContas,
    marcarContaExcluidaNaNuvem
  };
})();