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

  const CHAVES_AUTENTICADAS = [
    'naregua_contas_v2',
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

  const listenersAtivos = new Map();
  const chavesBloqueadas = new Set();
  const timersUpload = new Map();
  const ultimoValorEnviado = new Map();

  function podeEscreverChave(chave) {
    if (quotaEsgotada) return false;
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

  function chavesConta(c) {
    if (!c || typeof c !== 'object') return [];
    return [c.id, c.firebaseUid, c.email, c.usuario, c.barbeiroId]
      .map((v) => String(v || '').trim().toLowerCase())
      .filter(Boolean);
  }

  function chaveUnicaConta(c) {
    const ks = chavesConta(c);
    return ks[0] || '';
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

  function mesclarExcluidas(localRaw, nuvemRaw) {
    try {
      const localArr = JSON.parse(localRaw || '[]');
      const nuvemArr = JSON.parse(nuvemRaw || '[]');
      const uniao = new Set(
        [...(Array.isArray(nuvemArr) ? nuvemArr : []), ...(Array.isArray(localArr) ? localArr : [])]
          .map((v) => String(v || '').trim().toLowerCase())
          .filter(Boolean)
      );
      const nuvemLen = Array.isArray(nuvemArr)
        ? new Set(nuvemArr.map((v) => String(v || '').trim().toLowerCase()).filter(Boolean)).size
        : 0;
      return {
        valor: JSON.stringify(Array.from(uniao)),
        precisaSubir: uniao.size > nuvemLen
      };
    } catch (_) {
      return { valor: nuvemRaw, precisaSubir: false };
    }
  }

  function marcarContaExcluidaNaNuvem(chavesParaExcluir) {
    const novas = (Array.isArray(chavesParaExcluir) ? chavesParaExcluir : [chavesParaExcluir])
      .map((v) => String(v || '').trim().toLowerCase())
      .filter(Boolean);
    if (!novas.length) return;
    const set = obterExcluidasSet();
    novas.forEach((k) => set.add(k));
    const serializada = JSON.stringify(Array.from(set));
    aplicandoDaNuvem = true;
    setItemOriginal.call(localStorage, CHAVE_EXCLUIDAS, serializada);
    aplicandoDaNuvem = false;
    subirParaNuvem(CHAVE_EXCLUIDAS, serializada);
    forcarSyncContas();
  }

  function mesclarContas(localRaw, nuvemRaw) {
    try {
      const excluidas = obterExcluidasSet();
      const localArr = JSON.parse(localRaw || '[]');
      const nuvemArr = JSON.parse(nuvemRaw || '[]');
      if (!Array.isArray(localArr) || !Array.isArray(nuvemArr)) {
        return { valor: nuvemRaw, precisaSubir: false };
      }

      const mapa = new Map();
      let removeuDaNuvem = false;

      nuvemArr.forEach((c) => {
        if (!c) return;
        if (chavesConta(c).some((k) => excluidas.has(k))) {
          removeuDaNuvem = true;
          return;
        }
        const k = chaveUnicaConta(c);
        if (k) mapa.set(k, c);
      });

      let precisaSubir = removeuDaNuvem;
      localArr.forEach((c) => {
        if (!c) return;
        if (chavesConta(c).some((k) => excluidas.has(k))) return;
        const k = chaveUnicaConta(c);
        if (!k) return;
        if (!mapa.has(k)) {
          mapa.set(k, { ...c, syncFirebase: true });
          precisaSubir = true;
        }
      });

      const mesclada = Array.from(mapa.values());
      return {
        valor: JSON.stringify(mesclada),
        precisaSubir
      };
    } catch (_) {
      return { valor: nuvemRaw, precisaSubir: false };
    }
  }

  function pararTodosListeners() {
    listenersAtivos.forEach((unsub) => {
      try { unsub(); } catch (_) {}
    });
    listenersAtivos.clear();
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
        .filter((c) => c && c.perfil === 'barbeiro')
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

  function forcarSyncContas() {
    const atual = localStorage.getItem('naregua_contas_v2');
    if (!atual) return;
    const excluidas = obterExcluidasSet();
    try {
      const parsed = JSON.parse(atual);
      const filtrada = Array.isArray(parsed)
        ? parsed.filter((c) => !chavesConta(c).some((k) => excluidas.has(k)))
        : parsed;
      const serializada = JSON.stringify(filtrada);
      aplicandoDaNuvem = true;
      setItemOriginal.call(localStorage, 'naregua_contas_v2', serializada);
      aplicandoDaNuvem = false;
      subirParaNuvem('naregua_contas_v2', serializada);
      atualizarLojasPublicas(serializada);
    } catch (_) {
      subirParaNuvem('naregua_contas_v2', atual);
      atualizarLojasPublicas(atual);
    }
  }

  Storage.prototype.setItem = function (chave, valor) {
    const anterior = this.getItem(chave);
    const novoValor = String(valor);
    setItemOriginal.call(this, chave, novoValor);

    if (aplicandoDaNuvem || !podeEscreverChave(chave)) return;
    if (anterior === novoValor) return;

    subirParaNuvem(chave, novoValor);
    if (chave === 'naregua_contas_v2') {
      atualizarLojasPublicas(novoValor);
    }
  };

  function iniciarListener(chave) {
    if (listenersAtivos.has(chave)) return;
    if (!podeEscutarChave(chave)) return;

    const unsubscribe = db
      .collection(COLECAO)
      .doc(chave)
      .onSnapshot(
        (doc) => {
          if (!doc.exists) {
            if (usuarioAutenticado && chave !== 'naregua_cadeiras_v1') {
              const localExistente = localStorage.getItem(chave);
              if (localExistente && localExistente !== '[]' && localExistente !== '{}' && podeEscreverChave(chave)) {
                subirParaNuvem(chave, localExistente);
              }
            }
            return;
          }

          const dados = doc.data();
          if (!dados || typeof dados.valor !== 'string') return;

          ultimoValorEnviado.set(chave, dados.valor);
          const atualLocal = localStorage.getItem(chave);

          if (chave === CHAVE_EXCLUIDAS) {
            const res = mesclarExcluidas(atualLocal || '[]', dados.valor);
            if (atualLocal !== res.valor) {
              aplicandoDaNuvem = true;
              setItemOriginal.call(localStorage, chave, res.valor);
              aplicandoDaNuvem = false;
            }
            if (res.precisaSubir) {
              subirParaNuvem(chave, res.valor);
            }
            return;
          }

          if (chave === 'naregua_contas_v2') {
            const res = mesclarContas(atualLocal || '[]', dados.valor);
            if (atualLocal !== res.valor) {
              aplicandoDaNuvem = true;
              setItemOriginal.call(localStorage, chave, res.valor);
              aplicandoDaNuvem = false;
              atualizarLojasPublicas(res.valor);
              document.dispatchEvent(new CustomEvent('naregua:estado-alterado'));
            }
            if (res.precisaSubir) {
              subirParaNuvem(chave, res.valor);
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
        const contasAtuais = localStorage.getItem('naregua_contas_v2');
        if (contasAtuais) {
          atualizarLojasPublicas(contasAtuais);
        }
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
    chaves: CHAVES_SYNC,
    chavesAutenticadas: CHAVES_AUTENTICADAS,
    forcarSyncContas,
    marcarContaExcluidaNaNuvem
  };
})();