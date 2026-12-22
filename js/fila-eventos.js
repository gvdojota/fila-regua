(function () {
  const CHAVE_FILA = window.NaReguaConfig?.chaves?.fila || 'naregua_fila_v2';
  const EVENTO_FILA = window.NaReguaConfig?.eventoFila || 'naregua:fila-alterada';
  let verificando = false;

  function lerFila() {
    try {
      const raw = localStorage.getItem(CHAVE_FILA);
      const lista = raw ? JSON.parse(raw) : [];
      return Array.isArray(lista) ? lista : [];
    } catch (_) {
      return [];
    }
  }

  function normalizar(v) {
    return String(v || '').trim().toLowerCase();
  }

  function obterSessaoAtiva() {
    const sessao = window.NaReguaCorpo?.obterSessao?.();
    if (sessao) return sessao;
    try {
      return JSON.parse(localStorage.getItem('naregua_sessao_ativa_v2') || 'null');
    } catch (_) {
      return null;
    }
  }

  function ehMeuRegistro(item, sessao) {
    if (!item || !sessao) return false;

    const idsSessao = [sessao.id, sessao.clienteId, sessao.usuario, sessao.email]
      .map(normalizar)
      .filter(Boolean);
    const idsItem = [item.clienteId, item.id, item.usuario, item.email]
      .map(normalizar)
      .filter(Boolean);

    if (idsSessao.some((id) => idsItem.includes(id))) return true;

    if (sessao.nome && item.nome && normalizar(sessao.nome) === normalizar(item.nome)) {
      return true;
    }
    return false;
  }

  function dispararAlertaFila(eventId, titulo, mensagem, barbeiroId, sessao) {
    if (window.NaReguaFilaEventos?.registrarDisparo) {
      if (!window.NaReguaFilaEventos.registrarDisparo(eventId)) return;
    }

    if (typeof window.NaReguaCorpo?.enviarNotificacao === 'function') {
      window.NaReguaCorpo.enviarNotificacao({
        destinoPerfil: 'cliente',
        destinoUsuario: sessao?.usuario || sessao?.email || null,
        barbeiroId: barbeiroId || 'Sistema',
        titulo,
        mensagem,
        tipo: 'fila'
      });
      return;
    }

    window.NaReguaAlerta?.disparar?.({
      titulo,
      mensagem,
      tipo: 'fila',
      tag: eventId
    });
  }

  function verificarMinhaPosicao() {
    if (verificando) return;
    verificando = true;

    try {
      const sessao = obterSessaoAtiva();
      if (!sessao) return;
      if (sessao.perfil && sessao.perfil !== 'cliente' && !sessao.visitante) return;

      const fila = lerFila();
      if (!fila.length) return;

      const barbSessao = normalizar(sessao.barbeiroId || sessao.barbeariaId || '');
      const candidatos = fila.filter((item) => {
        if (!ehMeuRegistro(item, sessao)) return false;
        if (barbSessao && normalizar(item.barbeiroId || '') !== barbSessao) return false;
        return true;
      });

      const meuItem = candidatos[candidatos.length - 1];
      if (!meuItem) return;

      const barbeiroId = normalizar(meuItem.barbeiroId || 'barb-1');
      const filaBarbeiro = fila.filter(
        (i) => normalizar(i.barbeiroId || 'barb-1') === barbeiroId
      );

      const pos = filaBarbeiro.findIndex((item) => item === meuItem);
      if (pos === -1) return;

      const ticket =
        meuItem.ticketId ||
        `${barbeiroId}-${meuItem.clienteId || meuItem.nome}-${meuItem.entrouEm || 0}`;

      if (pos === 0) {
        dispararAlertaFila(
          `vez-${ticket}`,
          '💈✂️ É a sua vez na cadeira!! 🔥',
          `Chegou sua vez na ${meuItem.barbeiroNome || barbeiroId}! Bora dar aquele talento na régua 😎✨`,
          meuItem.barbeiroNome || barbeiroId,
          sessao
        );
        return;
      }

      if (pos === 1) {
        dispararAlertaFila(
          `proximo-${ticket}`,
          'Você é o próximo da fila',
          `Cuidado para não perder a vez!! 🚨 Falta só 1 cliente na ${meuItem.barbeiroNome || barbeiroId} ✂️💨`,
          meuItem.barbeiroNome || barbeiroId,
          sessao
        );
      }
    } finally {
      verificando = false;
    }
  }

  document.addEventListener(EVENTO_FILA, verificarMinhaPosicao);
  document.addEventListener('naregua:sessao-alterada', verificarMinhaPosicao);
  window.addEventListener('storage', (ev) => {
    if (ev.key === CHAVE_FILA) verificarMinhaPosicao();
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', verificarMinhaPosicao);
  } else {
    verificarMinhaPosicao();
  }

  window.NaReguaAlertasFila = {
    verificar: verificarMinhaPosicao
  };
})();