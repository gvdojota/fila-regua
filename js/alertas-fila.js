(function () {
  const CHAVE_FILA = window.NaReguaConfig?.chaves?.fila || 'naregua_fila_v2';
  const EVENTO_FILA = window.NaReguaConfig?.eventoFila || 'naregua:fila-alterada';
  let timerVerificacao = null;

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

  function ehItemAtivo(item) {
    if (!item) return false;
    const status = normalizar(item.status);
    if (['saiu', 'cancelado', 'atendido', 'finalizado', 'removido'].includes(status)) {
      return false;
    }
    return true;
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
    }

    window.NaReguaAlerta?.disparar?.({
      titulo,
      mensagem,
      tipo: 'fila',
      tag: eventId
    });
  }

  function verificarMinhaPosicao() {
    const bloqueioSession = Number(sessionStorage.getItem('naregua_saiu_fila_em') || 0);
    const bloqueioLocal = Number(localStorage.getItem('naregua_saiu_fila_em') || 0);
    const ultimoBloqueio = Math.max(bloqueioSession, bloqueioLocal);
    if (Date.now() - ultimoBloqueio < 15000) return;

    const sessao = obterSessaoAtiva();
    if (!sessao) return;

    if (sessao.visitante === true || sessao.perfil === 'visitante') return;
    if (sessao.perfil !== 'cliente') return;

    const fila = lerFila().filter(ehItemAtivo);
    if (!fila.length) return;

    const meuItem = fila.find((item) => ehMeuRegistro(item, sessao));
    if (!meuItem) return;

    if (Number(meuItem.entrouEm || 0) <= ultimoBloqueio) return;

    const barbeiroId = normalizar(meuItem.barbeiroId || 'barb-1');
    const filaBarbeiro = fila.filter(
      (i) => normalizar(i.barbeiroId || 'barb-1') === barbeiroId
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

  function agendarVerificacao() {
    clearTimeout(timerVerificacao);
    timerVerificacao = setTimeout(verificarMinhaPosicao, 500);
  }

  document.addEventListener(EVENTO_FILA, agendarVerificacao);
  document.addEventListener('naregua:estado-alterado', agendarVerificacao);
  document.addEventListener('naregua:sessao-alterada', agendarVerificacao);
  window.addEventListener('storage', (ev) => {
    if (ev.key === CHAVE_FILA) agendarVerificacao();
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', agendarVerificacao);
  } else {
    agendarVerificacao();
  }

  window.NaReguaAlertasFila = {
    verificar: agendarVerificacao
  };
})();