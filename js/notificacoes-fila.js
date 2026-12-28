(function () {
  const CHAVE_FILA = window.NaReguaConfig?.chaves?.fila || 'naregua_fila_v2';
  const EVENTO_FILA = window.NaReguaConfig?.eventoFila || 'naregua:fila-alterada';
  const CHAVE_BARBEARIA_ID = 'naregua_cliente_barbearia_id_v2';
  const CHAVE_ESTADO_NOTIF = 'naregua_ultimo_estado_fila_v1';

  let ultimoEstadoMemoria = null;
  let debounceTimer = null;

  function normalizar(v) {
    return String(v || '').trim().toLowerCase();
  }

  function lerFila() {
    try {
      const raw = localStorage.getItem(CHAVE_FILA);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }

  function obterBarbeariaSelecionada() {
    try {
      const raw = localStorage.getItem(CHAVE_BARBEARIA_ID);
      if (!raw) return '';
      const parsed = JSON.parse(raw);
      return normalizar(typeof parsed === 'string' ? parsed : raw);
    } catch (_) {
      return normalizar(localStorage.getItem(CHAVE_BARBEARIA_ID) || '');
    }
  }

  function obterSessao() {
    if (typeof window.NaReguaCorpo?.obterSessao === 'function') {
      const s = window.NaReguaCorpo.obterSessao();
      if (s) return s;
    }
    try {
      return JSON.parse(localStorage.getItem('naregua_sessao_ativa_v2') || 'null');
    } catch (_) {
      return null;
    }
  }

  function lerUltimoEstado() {
    if (ultimoEstadoMemoria) return ultimoEstadoMemoria;
    try {
      const raw = sessionStorage.getItem(CHAVE_ESTADO_NOTIF);
      ultimoEstadoMemoria = raw ? JSON.parse(raw) : null;
    } catch (_) {
      ultimoEstadoMemoria = null;
    }
    return ultimoEstadoMemoria;
  }

  function salvarUltimoEstado(estado) {
    ultimoEstadoMemoria = estado;
    try {
      if (estado) {
        sessionStorage.setItem(CHAVE_ESTADO_NOTIF, JSON.stringify(estado));
      } else {
        sessionStorage.removeItem(CHAVE_ESTADO_NOTIF);
      }
    } catch (_) {}
  }

  function itemAtivo(item) {
    if (!item) return false;
    const st = normalizar(item.status);
    return !['saiu', 'cancelado', 'atendido', 'finalizado', 'removido'].includes(st);
  }

  function chaveItem(item) {
    if (!item) return '';
    if (item.ticketId) return String(item.ticketId);
    const barb = normalizar(item.barbeiroId || 'barb-1');
    const id = normalizar(item.clienteId || item.id || item.nome);
    const entrou = Number(item.entrouEm || 0);
    return `${barb}-${id}-${entrou}`;
  }

  function pertenceSessao(item, sessao) {
    if (!item || !sessao) return false;
    if (sessao.perfil && sessao.perfil !== 'cliente' && sessao.perfil !== 'visitante') {
      return false;
    }

    const sessaoIds = [sessao.id, sessao.clienteId].map(normalizar).filter(Boolean);
    const itemId = normalizar(item.clienteId || item.id);
    if (!sessaoIds.length || !itemId) return false;

    if (sessao.visitante || sessao.perfil === 'visitante') {
      return Boolean(item.visitante) && sessaoIds.includes(itemId);
    }

    return !item.visitante && sessaoIds.includes(itemId);
  }

  function disparar(tag, titulo, mensagem) {
    if (typeof window.NaReguaAlerta?.disparar === 'function') {
      window.NaReguaAlerta.disparar({
        titulo,
        mensagem,
        tipo: 'fila',
        tag
      });
    }

    const sessao = obterSessao();
    const idAlvo = String(sessao?.clienteId || sessao?.id || '').trim().toLowerCase();
    if (idAlvo && typeof window.NaReguaPush?.enviar === 'function') {
      window.NaReguaPush.enviar(idAlvo, titulo, mensagem, tag);
    }
  }

  function verificar() {
    const sessao = obterSessao();
    if (!sessao || (sessao.perfil && sessao.perfil !== 'cliente' && sessao.perfil !== 'visitante')) {
      salvarUltimoEstado(null);
      return;
    }

    const filaAtiva = lerFila().filter(itemAtivo);
    const meuItem = filaAtiva.find((item) => pertenceSessao(item, sessao));

    if (!meuItem) {
      salvarUltimoEstado(null);
      return;
    }

    const barbeiroId = normalizar(meuItem.barbeiroId || 'barb-1');
    const barbSelecionada = obterBarbeariaSelecionada();
    if (barbSelecionada && barbeiroId !== barbSelecionada) {
      salvarUltimoEstado(null);
      return;
    }

    const filaBarbeiro = filaAtiva.filter(
      (item) => normalizar(item.barbeiroId || 'barb-1') === barbeiroId
    );
    const meuTicket = chaveItem(meuItem);
    const pos = filaBarbeiro.findIndex(
      (item) => item === meuItem || chaveItem(item) === meuTicket
    );

    if (pos === -1 || pos > 1) {
      salvarUltimoEstado(null);
      return;
    }

    const anterior = lerUltimoEstado();
    const mudouTicket = !anterior || anterior.ticket !== meuTicket;
    const avancouPosicao = anterior && anterior.ticket === meuTicket && pos < anterior.pos;

    if (!mudouTicket && !avancouPosicao) return;

    salvarUltimoEstado({ ticket: meuTicket, pos, barbeiroId });

    const loja = meuItem.barbeiroNome || barbeiroId;
    if (pos === 0) {
      disparar(
        `fila-vez-${meuTicket}`,
        '💈✂️ É a sua vez na cadeira!! 🔥',
        `Chegou sua vez na ${loja}! Bora dar aquele talento na régua 😎✨`
      );
    } else if (pos === 1) {
      disparar(
        `fila-prox-${meuTicket}`,
        '⏳🔥 Você é o próximo da fila!! 👀',
        `Cuidado para não perder a vez!! 🚨 Falta só 1 cliente na ${loja} ✂️💨`
      );
    }
  }

  function agendar() {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(verificar, 250);
  }

  document.addEventListener(EVENTO_FILA, agendar);
  document.addEventListener('naregua:estado-alterado', agendar);
  document.addEventListener('naregua:sessao-alterada', agendar);
  document.addEventListener('naregua:id-barbearia-confirmado', agendar);
  window.addEventListener('storage', (ev) => {
    if (
      ev.key === CHAVE_FILA ||
      ev.key === CHAVE_BARBEARIA_ID ||
      ev.key === 'naregua_sessao_ativa_v2'
    ) {
      agendar();
    }
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', agendar);
  } else {
    agendar();
  }

  window.NaReguaNotificacoesFila = {
    verificar,
    limparEstado: () => salvarUltimoEstado(null)
  };
})();