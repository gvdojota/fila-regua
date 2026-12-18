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

  const estadoAlerta =
    window.__naReguaEstadoAlerta ||
    (window.__naReguaEstadoAlerta = {
      ultimoProximo: {},
      ultimoChamado: {},
      disparoProx: {}
    });

  function norm(v) {
    return String(v || '').trim().toLowerCase();
  }

  function obterIdItem(item) {
    return String(item?.clienteId || item?.id || '').trim();
  }

  function obterBarbItem(item) {
    return norm(item?.barbeiroId || 'barb-1') || 'barb-1';
  }

  function mesmaPessoa(item, sessao) {
    if (!item || !sessao) return false;
    if (sessao.perfil === 'barbeiro' || sessao.perfil === 'admin') return false;

    const idItem = obterIdItem(item);
    const idSessao = String(sessao.id || '').trim();
    if (idItem && idSessao && idItem === idSessao) return true;

    if (item.visitante && sessao.visitante && sessao.nome) {
      const barbSessao = norm(localStorage.getItem('naregua_cliente_barbearia_id_v2') || '');
      const barbOk = !barbSessao || barbSessao === obterBarbItem(item);
      return barbOk && norm(item.nome) === norm(sessao.nome);
    }

    const usuarioItem = norm(item.usuario);
    const usuarioSessao = norm(sessao.usuario);
    if (
      usuarioItem &&
      usuarioSessao &&
      usuarioItem !== 'visitante' &&
      usuarioItem === usuarioSessao
    ) {
      return true;
    }

    return false;
  }

  function deduplicarAlerta(mapa, chave, agora, janelaMs = 2500) {
    const anterior = mapa[chave];
    if (anterior && agora - anterior < janelaMs) return false;
    mapa[chave] = agora;
    return true;
  }

  function normalizarFila(lista) {
    const porBarb = new Map();
    if (!Array.isArray(lista)) return porBarb;

    lista.forEach((item) => {
      const barbId = obterBarbItem(item);
      if (!porBarb.has(barbId)) porBarb.set(barbId, []);
      porBarb.get(barbId).push(item);
    });

    return porBarb;
  }

  const setItemOriginal = Storage.prototype.setItem;
  let aplicandoDaNuvem = false;

  // 1. Envia alterações locais para o Firestore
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

  // 2. Ouve o Firestore em tempo real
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

              if (Array.isArray(antes) && Array.isArray(depois) && sessao) {
                const agora = Date.now();
                const mapaAntes = normalizarFila(antes);
                const mapaDepois = normalizarFila(depois);
                const idsDepois = new Set(depois.map(obterIdItem).filter(Boolean));

                // 1) Quem saiu da fila por barbearia (chamado para a cadeira)
                let euFuiChamado = false;
                mapaAntes.forEach((filaAntes, barbId) => {
                  const filaDepois = mapaDepois.get(barbId) || [];
                  const idsBarbDepois = new Set(filaDepois.map(obterIdItem).filter(Boolean));
                  const chamado = filaAntes.find((item) => {
                    const id = obterIdItem(item);
                    return id ? !idsBarbDepois.has(id) : false;
                  });

                  if (chamado && mesmaPessoa(chamado, sessao)) {
                    const chaveChamado = `${barbId}:${obterIdItem(chamado)}`;
                    if (deduplicarAlerta(estadoAlerta.ultimoChamado, chaveChamado, agora)) {
                      euFuiChamado = true;
                      delete estadoAlerta.ultimoProximo[barbId];
                      window.NaReguaAlerta?.disparar?.({
                        titulo: 'Sua vez chegou!',
                        mensagem: `${chamado.nome || 'Cliente'}, pode ir para a cadeira!`,
                        tipo: 'fila',
                        tag: 'naregua-cadeira'
                      });
                    }
                  }
                });

                // Limpa "próximo" salvo se o cliente já não está na fila global
                Object.keys(estadoAlerta.ultimoProximo).forEach((barbId) => {
                  const salvo = estadoAlerta.ultimoProximo[barbId];
                  if (salvo?.id && !idsDepois.has(salvo.id)) {
                    delete estadoAlerta.ultimoProximo[barbId];
                  }
                });

                // 2) Quem assumiu o posto de próximo por barbearia
                mapaDepois.forEach((filaDepois, barbId) => {
                  const filaAntes = mapaAntes.get(barbId) || [];
                  const proximoPosicao =
                    filaDepois.length >= 2 ? filaDepois[1] : filaDepois[0];
                  if (!proximoPosicao) return;

                  const idProximo = obterIdItem(proximoPosicao);
                  if (!idProximo) return;

                  const anteriorBarb = estadoAlerta.ultimoProximo[barbId];
                  const mudouDeCliente = !anteriorBarb || anteriorBarb.id !== idProximo;
                  const houveMovimento =
                    filaAntes.length !== filaDepois.length ||
                    obterIdItem(filaAntes[0]) !== obterIdItem(filaDepois[0]) ||
                    obterIdItem(filaAntes[1]) !== obterIdItem(filaDepois[1]);

                  if (mudouDeCliente && houveMovimento) {
                    estadoAlerta.ultimoProximo[barbId] = { id: idProximo, ts: agora };

                    if (mesmaPessoa(proximoPosicao, sessao)) {
                      const chaveProx = `${barbId}:${idProximo}`;
                      if (deduplicarAlerta(estadoAlerta.disparoProx, chaveProx, agora)) {
                        setTimeout(() => {
                          window.NaReguaAlerta?.disparar?.({
                            titulo: 'Você é o próximo da fila!',
                            mensagem: `${proximoPosicao.nome || 'Cliente'}, prepara-te que já vai ser a tua vez.`,
                            tipo: 'fila',
                            tag: 'naregua-proximo'
                          });
                        }, euFuiChamado ? 1800 : 0);
                      }
                    }
                  }
                });
              }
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