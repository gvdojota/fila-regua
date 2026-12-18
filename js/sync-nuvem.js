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

  const ultimoProximoPorBarb =
    window.__naReguaUltimoProximo || (window.__naReguaUltimoProximo = {});

  function obterIdItem(item) {
    return String(item?.clienteId || item?.id || '').trim();
  }

  function mesmaPessoa(item, sessao) {
    if (!item || !sessao) return false;
    if (sessao.perfil === 'barbeiro' || sessao.perfil === 'admin') return false;

    const idItem = obterIdItem(item);
    const idSessao = String(sessao.id || '').trim();
    if (idItem && idSessao && idItem === idSessao) return true;

    if (item.visitante && sessao.nome) {
      return (
        String(item.nome || '').trim().toLowerCase() ===
        String(sessao.nome || '').trim().toLowerCase()
      );
    }

    const usuarioItem = String(item.usuario || '').trim().toLowerCase();
    const usuarioSessao = String(sessao.usuario || '').trim().toLowerCase();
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

  function normalizarFila(lista) {
    if (!Array.isArray(lista)) return [];
    const porBarb = new Map();

    lista.forEach((item) => {
      const barbId = String(item?.barbeiroId || 'barb-1').trim() || 'barb-1';
      if (!porBarb.has(barbId)) porBarb.set(barbId, []);
      porBarb.get(barbId).push(item);
    });

    return porBarb;
  }

  const setItemOriginal = Storage.prototype.setItem;
  let aplicandoDaNuvem = false;

  // 1. Quando algo é alterado neste dispositivo, envia para a nuvem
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

  // 2. Ouve a nuvem em tempo real. A nuvem SEMPRE manda no app.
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
                const idsDepois = new Set(depois.map(obterIdItem).filter(Boolean));
                const idsAntes = new Set(antes.map(obterIdItem).filter(Boolean));

                // 1) Se EU saí da fila (fui chamado para a cadeira)
                const chamado = antes.find((item) => {
                  const id = obterIdItem(item);
                  return id ? !idsDepois.has(id) : false;
                });

                const euFuiChamado = Boolean(chamado && mesmaPessoa(chamado, sessao));
                if (euFuiChamado) {
                  window.NaReguaAlerta?.disparar?.({
                    titulo: 'Sua vez chegou!',
                    mensagem: `${chamado.nome || 'Cliente'}, pode ir para a cadeira!`,
                    tipo: 'fila',
                    tag: 'naregua-cadeira'
                  });
                }

                // 2) Checa por barbearia quem assumiu a posição de próximo
                const mapaAntes = normalizarFila(antes);
                const mapaDepois = normalizarFila(depois);

                // Limpa registro de "próximo" de quem saiu da fila
                Object.keys(ultimoProximoPorBarb).forEach((barbId) => {
                  const idSalvo = ultimoProximoPorBarb[barbId];
                  if (idSalvo && !idsDepois.has(idSalvo)) {
                    delete ultimoProximoPorBarb[barbId];
                  }
                });

                mapaDepois.forEach((filaDepois, barbId) => {
                  const filaAntes = mapaAntes.get(barbId) || [];

                  // Em cliente.js: [0] = na cadeira, [1] = próximo da fila.
                  // Se a fila tiver só 1 pessoa após chamar alguém, [0] também vira alvo.
                  const proximoPosicao =
                    filaDepois.length >= 2 ? filaDepois[1] : filaDepois[0];
                  if (!proximoPosicao) return;

                  const idProximo = obterIdItem(proximoPosicao);
                  if (!idProximo) return;

                  const eraAntesNaFila = idsAntes.has(idProximo);
                  const jaNotificado = ultimoProximoPorBarb[barbId] === idProximo;

                  if (!jaNotificado && (eraAntesNaFila || filaAntes.length > 0)) {
                    ultimoProximoPorBarb[barbId] = idProximo;

                    if (mesmaPessoa(proximoPosicao, sessao)) {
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