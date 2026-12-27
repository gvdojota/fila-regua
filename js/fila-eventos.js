(function () {
  function garantirTicketId(item) {
    if (!item || typeof item !== 'object') return item;
    if (item.ticketId) return item;
    const barb = String(item.barbeiroId || 'barb-1').trim().toLowerCase();
    const cid = String(item.clienteId || item.id || item.nome || 'cli')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '');
    const ts = Number(item.entrouEm) || Date.now();
    return {
      ...item,
      ticketId: `${barb}-${cid}-${ts}`
    };
  }

  function verificarDelegada() {
    if (typeof window.NaReguaNotificacoesFila?.verificar === 'function') {
      window.NaReguaNotificacoesFila.verificar();
    }
  }

  window.NaReguaFilaEventos = {
    garantirTicketId,
    verificar: verificarDelegada
  };

  window.NaReguaAlertasFila = {
    verificar: verificarDelegada
  };
})();