(function () {
  const CHAVE_EVENTOS_DISPARADOS = 'naregua_eventos_disparados_v1';
  const LIMITE_EVENTOS = 250;

  function lerMapaEventos() {
    try {
      const raw = localStorage.getItem(CHAVE_EVENTOS_DISPARADOS);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (_) {
      return {};
    }
  }

  function salvarMapaEventos(mapa) {
    try {
      const chaves = Object.keys(mapa);
      if (chaves.length > LIMITE_EVENTOS) {
        const ordenadas = chaves.sort((a, b) => (mapa[a] || 0) - (mapa[b] || 0));
        const cortar = ordenadas.length - LIMITE_EVENTOS;
        for (let i = 0; i < cortar; i++) delete mapa[ordenadas[i]];
      }
      localStorage.setItem(CHAVE_EVENTOS_DISPARADOS, JSON.stringify(mapa));
    } catch (_) {}
  }

  function gerarTicketId(barbeiroId = '') {
    const barb = String(barbeiroId || '').trim().toLowerCase() || 'sem-loja';
    const rand = Math.random().toString(36).slice(2, 8);
    return `tkt-${barb}-${Date.now()}-${rand}`;
  }

  function garantirTicketId(item) {
    if (!item || typeof item !== 'object') return item;
    if (item.ticketId) return item;
    return {
      ...item,
      ticketId: gerarTicketId(item.barbeiroId || '')
    };
  }

  function jaDisparado(eventId) {
    if (!eventId) return false;
    const mapa = lerMapaEventos();
    return Boolean(mapa[eventId]);
  }

  function registrarDisparo(eventId) {
    if (!eventId) return false;
    const mapa = lerMapaEventos();
    if (mapa[eventId]) return false;
    mapa[eventId] = Date.now();
    salvarMapaEventos(mapa);
    return true;
  }

  function dispararUnico({ eventId, titulo, mensagem, tipo = 'fila', tag = 'naregua-fila' }) {
    if (!registrarDisparo(eventId)) return false;
    window.NaReguaAlerta?.disparar?.({
      titulo,
      mensagem,
      tipo,
      tag
    });
    return true;
  }

  function limparEventosAntigos(dias = 7) {
    const corte = Date.now() - dias * 24 * 60 * 60 * 1000;
    const mapa = lerMapaEventos();
    let alterou = false;
    Object.keys(mapa).forEach((k) => {
      if ((mapa[k] || 0) < corte) {
        delete mapa[k];
        alterou = true;
      }
    });
    if (alterou) salvarMapaEventos(mapa);
  }

  window.NaReguaFilaEventos = {
    gerarTicketId,
    garantirTicketId,
    jaDisparado,
    registrarDisparo,
    dispararUnico,
    limparEventosAntigos
  };
})();