(function () {
  const estado =
    window.__naReguaEstadoAlertasFila ||
    (window.__naReguaEstadoAlertasFila = {
      ultimoProximoPorBarb: {},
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
      const barbSessao = norm(
        localStorage.getItem('naregua_cliente_barbearia_id_v2') || ''
      );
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

  function deduplicar(mapa, chave, agora, janelaMs = 2500) {
    const anterior = mapa[chave];
    if (anterior && agora - anterior < janelaMs) return false;
    mapa[chave] = agora;
    return true;
  }

  function agruparPorBarbearia(lista) {
    const mapa = new Map();
    if (!Array.isArray(lista)) return mapa;

    lista.forEach((item) => {
      const barbId = obterBarbItem(item);
      if (!mapa.has(barbId)) mapa.set(barbId, []);
      mapa.get(barbId).push(item);
    });

    return mapa;
  }

  function avaliar(antes, depois, sessao) {
    if (!Array.isArray(antes) || !Array.isArray(depois) || !sessao) return;
    if (sessao.perfil === 'barbeiro' || sessao.perfil === 'admin') return;

    const agora = Date.now();
    const mapaAntes = agruparPorBarbearia(antes);
    const mapaDepois = agruparPorBarbearia(depois);
    const idsDepois = new Set(depois.map(obterIdItem).filter(Boolean));

    // 1) Quem saiu da fila por barbearia ("Sua vez chegou!")
    let euFuiChamado = false;
    mapaAntes.forEach((filaAntes, barbId) => {
      const filaDepois = mapaDepois.get(barbId) || [];
      const idsBarbDepois = new Set(filaDepois.map(obterIdItem).filter(Boolean));

      const chamado = filaAntes.find((item) => {
        const id = obterIdItem(item);
        return id ? !idsBarbDepois.has(id) : false;
      });

      if (chamado && mesmaPessoa(chamado, sessao)) {
        const idChamado = obterIdItem(chamado);
        const chaveChamado = `${barbId}:${idChamado}`;

        if (deduplicar(estado.ultimoChamado, chaveChamado, agora)) {
          euFuiChamado = true;
          delete estado.ultimoProximoPorBarb[barbId];

          window.NaReguaAlerta?.disparar?.({
            titulo: 'Sua vez chegou!',
            mensagem: `${chamado.nome || 'Cliente'}, pode ir para a cadeira!`,
            tipo: 'fila',
            tag: 'naregua-cadeira'
          });
        }
      }
    });

    // Limpa registo de "próximo" de quem já não está na fila global
    Object.keys(estado.ultimoProximoPorBarb).forEach((barbId) => {
      const salvo = estado.ultimoProximoPorBarb[barbId];
      if (salvo?.id && !idsDepois.has(salvo.id)) {
        delete estado.ultimoProximoPorBarb[barbId];
      }
    });

    // 2) Quem assumiu o posto de próximo ("Você é o próximo da fila!")
    // Só dispara quando há pelo menos 2 pessoas na fila daquela barbearia
    mapaDepois.forEach((filaDepois, barbId) => {
      if (filaDepois.length < 2) {
        delete estado.ultimoProximoPorBarb[barbId];
        return;
      }

      const filaAntes = mapaAntes.get(barbId) || [];
      const proximo = filaDepois[1];
      const idProximo = obterIdItem(proximo);
      if (!proximo || !idProximo) return;

      const anteriorBarb = estado.ultimoProximoPorBarb[barbId];
      const mudouDeCliente = !anteriorBarb || anteriorBarb.id !== idProximo;
      const houveMovimento =
        filaAntes.length !== filaDepois.length ||
        obterIdItem(filaAntes[0]) !== obterIdItem(filaDepois[0]) ||
        obterIdItem(filaAntes[1]) !== obterIdItem(filaDepois[1]);

      if (mudouDeCliente && houveMovimento) {
        estado.ultimoProximoPorBarb[barbId] = { id: idProximo, ts: agora };

        if (mesmaPessoa(proximo, sessao)) {
          const chaveProx = `${barbId}:${idProximo}`;
          if (deduplicar(estado.disparoProx, chaveProx, agora)) {
            setTimeout(() => {
              window.NaReguaAlerta?.disparar?.({
                titulo: 'Você é o próximo da fila!',
                mensagem: `${proximo.nome || 'Cliente'}, prepara-te que já vai ser a tua vez.`,
                tipo: 'fila',
                tag: 'naregua-proximo'
              });
            }, euFuiChamado ? 1800 : 0);
          }
        }
      }
    });
  }

  window.NaReguaAlertasFila = { avaliar };
})();