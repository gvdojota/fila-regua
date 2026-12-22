(function () {
  const CHAVE_FILA = window.NaReguaConfig?.chaves?.fila || 'naregua_fila_v2';
  const EVENTO_FILA = window.NaReguaConfig?.eventoFila || 'naregua:fila-alterada';

  function lerFila() {
    try {
      const raw = localStorage.getItem(CHAVE_FILA);
      const lista = raw ? JSON.parse(raw) : [];
      return Array.isArray(lista) ? lista : [];
    } catch (_) {
      return [];
    }
  }

  function ehMeuRegistro(item, sessao) {
    if (!item || !sessao) return false;
    if (sessao.id && item.clienteId === sessao.id) return true;
    if (
      sessao.visitante &&
      item.visitante &&
      sessao.nome &&
      String(item.nome || '').trim().toLowerCase() ===
        String(sessao.nome || '').trim().toLowerCase()
    ) {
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
        destinoUsuario: sessao?.usuario || null,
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
    const sessao = window.NaReguaCorpo?.obterSessao?.();
    if (!sessao || sessao.perfil !== 'cliente') return;

    const fila = lerFila();
    if (!fila.length) return;

    const meuItem = fila.find((item) => ehMeuRegistro(item, sessao));
    if (!meuItem) return;

    const barbeiroId = String(meuItem.barbeiroId || 'barb-1').trim().toLowerCase();
    const filaBarbeiro = fila.filter(
      (i) => String(i.barbeiroId || 'barb-1').trim().toLowerCase() === barbeiroId
    );

    const pos = filaBarbeiro.findIndex((item) => ehMeuRegistro(item, sessao));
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
        '⏳🔥 Você é o próximo da fila!! 👀',
        `Cuidado para não perder a vez!! 🚨 Falta só 1 cliente na ${meuItem.barbeiroNome || barbeiroId} ✂️💨`,
        meuItem.barbeiroNome || barbeiroId,
        sessao
      );
    }
  }

  document.addEventListener(EVENTO_FILA, verificarMinhaPosicao);
  document.addEventListener('naregua:estado-alterado', verificarMinhaPosicao);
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