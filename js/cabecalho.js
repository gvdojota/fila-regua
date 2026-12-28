(function () {
  function obterIniciais(nome) {
    const partes = String(nome || '').trim().split(/\s+/).filter(Boolean);
    if (!partes.length) return 'NR';
    if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
    return (partes[0][0] + partes[partes.length - 1][0]).toUpperCase();
  }

  function iconeConfigSvg() {
    return `
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="3"></circle>
        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path>
      </svg>
    `;
  }

  function iconeSairSvg() {
    return `
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path>
        <polyline points="16 17 21 12 16 7"></polyline>
        <line x1="21" y1="12" x2="9" y2="12"></line>
      </svg>
    `;
  }

  function iconeSinoSvg() {
    return `
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path>
        <path d="M13.73 21a2 2 0 0 1-3.46 0"></path>
      </svg>
    `;
  }

  function iconeInboxSvg() {
    return `
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <polyline points="22 12 16 12 14 15 10 15 8 12 2 12"></polyline>
        <path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"></path>
      </svg>
    `;
  }

  function iconeAtualizarSvg() {
    return `
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <polyline points="23 4 23 10 17 10"></polyline>
        <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path>
      </svg>
    `;
  }

  function renderizarCabecalho() {
    const slot = document.getElementById('topoApp') || document.getElementById('slot-cabecalho');
    if (!slot) return;

    const sessao = window.NaReguaCorpo?.obterSessao?.() || null;
    const barbeiroIdTopo =
      sessao?.perfil === 'barbeiro' ? (sessao?.barbeiroId || sessao?.id) : 'barb-1';
    const statusLoja = window.NaReguaCorpo?.obterStatusLoja?.(barbeiroIdTopo);
    const aberta = statusLoja ? statusLoja.aberta !== false : true;
    const pausaEstado = window.NaReguaBarbeiro?.obterEstadoPausa?.(barbeiroIdTopo) || { pausada: false };
    const emPausa = aberta && Boolean(pausaEstado.pausada);
    const statusClasse = !aberta ? 'fechada' : emPausa ? 'pausa' : 'aberta';
    const statusTexto = !aberta ? 'Fechada' : emPausa ? 'Em pausa' : 'Aberta';
    const statusEstilo = emPausa
      ? 'style="background:rgba(250,204,21,0.18);color:#facc15;border-color:rgba(250,204,21,0.55);"'
      : '';

    if (!sessao) {
      slot.innerHTML = `
        <div class="nr-header-inner">
          <div class="nr-header-top">
            <div class="nr-brand">
              <div class="nr-logo-wrap">
                <img src="./img/logo.jpeg" alt="Na Régua" class="nr-logo" onerror="this.remove()" />
              </div>
              <div class="nr-brand-text">
                <h1 class="nr-title">Na Régua</h1>
                <span class="nr-subtitle">Fila inteligente</span>
              </div>
            </div>
            <span class="nr-status-pill ${statusClasse}" ${statusEstilo}>
              <i class="nr-dot"></i>${statusTexto}
            </span>
          </div>
        </div>
      `;
      return;
    }

    const perfil = sessao.perfil || 'cliente';
    const nomeExibido = String(sessao.nome || sessao.usuario || 'Usuário').trim();
    const iniciais = obterIniciais(nomeExibido);
    const cfgApp = window.NaReguaCorpo?.obterConfigApp?.() || {};
    const notifAtiva = cfgApp.notificacaoCelular !== false;
    const naoLidasCaixa = window.NaReguaCorpo?.contarNaoLidasCaixa?.(sessao) || 0;

    slot.innerHTML = `
      <div class="nr-header-inner">
        <div class="nr-header-top">
          <div class="nr-brand">
            <div class="nr-logo-wrap">
              <img src="./img/logo.jpeg" alt="Na Régua" class="nr-logo" onerror="this.remove()" />
            </div>
            <div class="nr-brand-text">
              <div class="nr-title-row">
                <h1 class="nr-title">Na Régua</h1>
                <span class="nr-status-pill ${statusClasse}" ${statusEstilo}>
                  <i class="nr-dot"></i>${statusTexto}
                </span>
              </div>
              <span class="nr-subtitle">Fila em tempo real</span>
            </div>
          </div>

          <div class="nr-top-btns">
            <button type="button" id="btnConfigTopo" class="nr-icon-btn" title="Configuração" aria-label="Configuração">
              ${iconeConfigSvg()}
            </button>
            <button type="button" id="btnSairTopo" class="nr-icon-btn nr-icon-btn-sair" title="Sair" aria-label="Sair">
              ${iconeSairSvg()}
            </button>
            <button type="button" id="btnMenuTresPontos" class="nr-icon-btn nr-icon-btn-menu" title="Menu" aria-label="Abrir menu">
              ⋮
            </button>
          </div>
        </div>

        <div class="nr-header-bar">
          <div class="nr-quick-group">
            <button
              type="button"
              id="btnNotifTopo"
              class="nr-chip-btn ${notifAtiva ? 'ativa' : ''}"
              title="${notifAtiva ? 'Notificações ativadas' : 'Notificações desativadas'}"
              aria-pressed="${notifAtiva ? 'true' : 'false'}"
            >
              ${iconeSinoSvg()}
              <span>${notifAtiva ? 'ON' : 'OFF'}</span>
            </button>

            <button
              type="button"
              id="btnInboxTopo"
              class="nr-chip-btn ${naoLidasCaixa ? 'com-badge' : ''}"
              title="Caixa de entrada"
              aria-label="Caixa de entrada"
            >
              ${iconeInboxSvg()}
              ${naoLidasCaixa ? `<span class="nr-badge-count">${naoLidasCaixa}</span>` : ''}
            </button>

            <button
              type="button"
              id="btnAtualizarTopo"
              class="nr-chip-btn"
              title="Atualizar"
              aria-label="Atualizar"
            >
              ${iconeAtualizarSvg()}
            </button>
          </div>

          <button type="button" id="btnContaTopo" class="nr-user-pill" data-nivel="${perfil}" title="Sua Conta">
            <span class="nr-avatar">${iniciais}</span>
            <span class="nr-user-name">${nomeExibido}</span>
          </button>
        </div>
      </div>
    `;

    document.getElementById('btnSairTopo')?.addEventListener('click', () => {
      window.NaReguaCorpo?.sair?.();
    });

    // Toggle: se a aba de Configuração já estiver aberta, clicar novamente fecha e volta para a aba principal
    document.getElementById('btnConfigTopo')?.addEventListener('click', () => {
      const secConfig = document.getElementById('aba-config');
      const configAberta = secConfig && !secConfig.classList.contains('oculto');
      if (configAberta) {
        const abaVoltar =
          sessao.perfil === 'admin'
            ? 'aba-admin'
            : sessao.perfil === 'barbeiro'
              ? 'aba-barbeiro'
              : 'aba-cliente';
        window.NaReguaRodape?.ativarAba?.(abaVoltar);
      } else {
        window.NaReguaRodape?.ativarAba?.('aba-config');
      }
    });

    document.getElementById('btnMenuTresPontos')?.addEventListener('click', () => {
      if (typeof window.NaReguaAbrirDrawer === 'function') {
        window.NaReguaAbrirDrawer();
      }
    });

    document.getElementById('btnContaTopo')?.addEventListener('click', () => {
      window.NaReguaCorpo?.abrirContaModal?.();
    });

    document.getElementById('btnNotifTopo')?.addEventListener('click', async () => {
      await window.NaReguaCorpo?.alternarNotificacoes?.();
    });

    document.getElementById('btnInboxTopo')?.addEventListener('click', () => {
      window.NaReguaCorpo?.marcarCaixaLida?.();
      window.NaReguaRodape?.ativarAba?.('aba-inbox');
    });

    document.getElementById('btnAtualizarTopo')?.addEventListener('click', () => {
      window.NaReguaCorpo?.montar?.();
      window.NaReguaCliente?.renderizar?.();
      window.NaReguaBarbeiro?.renderizar?.();
      window.NaReguaAdmin?.renderizar?.();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', renderizarCabecalho);
  } else {
    renderizarCabecalho();
  }

  document.addEventListener('naregua:perfil-alterado', renderizarCabecalho);
  document.addEventListener('naregua:sessao-alterada', renderizarCabecalho);
  document.addEventListener('naregua:estado-alterado', renderizarCabecalho);
  window.NaReguaCabecalho = { renderizar: renderizarCabecalho };
})();