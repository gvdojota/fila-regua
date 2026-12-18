(function () {
  function obterIniciais(nome) {
    const partes = String(nome || '').trim().split(/\s+/).filter(Boolean);
    if (!partes.length) return 'NR';
    if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
    return (partes[0][0] + partes[partes.length - 1][0]).toUpperCase();
  }

  function iconeConfigSvg() {
    return `
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="3"></circle>
        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path>
      </svg>
    `;
  }

  function renderizarCabecalho() {
    const slot = document.getElementById('topoApp') || document.getElementById('slot-cabecalho');
    if (!slot) return;

    const sessao = window.NaReguaCorpo?.obterSessao?.() || null;
    const statusLoja = window.NaReguaCorpo?.obterStatusLoja?.(
      sessao?.perfil === 'barbeiro' ? (sessao?.barbeiroId || sessao?.id) : 'barb-1'
    );
    const aberta = statusLoja ? statusLoja.aberta !== false : true;

    if (!sessao) {
      slot.innerHTML = `
        <div class="cabecalho-inner">
          <div class="cabecalho-linha-topo">
            <div class="cabecalho-marca">
              <img src="./img/logo.jpeg" alt="Na Régua" class="cabecalho-logo" onerror="this.remove()" />
              <h1 class="cabecalho-titulo">Na Régua</h1>
              <span class="cabecalho-status ${aberta ? '' : 'fechada'}">${aberta ? 'Aberta' : 'Fechada'}</span>
            </div>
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
      <div class="cabecalho-inner">
        <div class="cabecalho-linha-topo">
          <div class="cabecalho-marca">
            <img src="./img/logo.jpeg" alt="Na Régua" class="cabecalho-logo" onerror="this.remove()" />
            <h1 class="cabecalho-titulo">Na Régua</h1>
            <span class="cabecalho-status ${aberta ? '' : 'fechada'}">${aberta ? 'Aberta' : 'Fechada'}</span>
          </div>
          <div class="cabecalho-acoes-topo">
            <button type="button" id="btnSairTopo" class="badge-perfil-topo">Sair</button>
            <button type="button" id="btnConfigTopo" class="btn-config-topo" title="Configuração" aria-label="Configuração">
              ${iconeConfigSvg()}
            </button>
          </div>
        </div>

        <div class="cabecalho-barra-acoes">
          <div class="cabecalho-grupo-icones">
            <button
              type="button"
              id="btnNotifTopo"
              class="icone-acao-topo ${notifAtiva ? 'ativa' : ''}"
              title="${notifAtiva ? 'Notificações ativadas (clique para desativar)' : 'Notificações desativadas (clique para ativar)'}"
              aria-pressed="${notifAtiva ? 'true' : 'false'}"
            >
              <span>${notifAtiva ? '🔔' : '🔕'}</span>
              <span>${notifAtiva ? 'ON' : 'OFF'}</span>
            </button>
            <button
              type="button"
              id="btnInboxTopo"
              class="icone-acao-topo ${naoLidasCaixa ? 'ativa' : ''}"
              title="Caixa de entrada de notificações"
            >
              <span>📥</span>
              <span>${naoLidasCaixa ? naoLidasCaixa : ''}</span>
            </button>
            <button type="button" id="btnAtualizarTopo" class="icone-acao-topo" title="Atualizar">
              <span>🔄</span>
            </button>
          </div>

          <button type="button" id="btnContaTopo" class="badge-perfil-topo" data-nivel="${perfil}" title="Sua Conta">
            <span class="badge-avatar-sigla">${iniciais}</span>
            <span>${nomeExibido}</span>
          </button>
        </div>
      </div>
    `;

    document.getElementById('btnSairTopo')?.addEventListener('click', () => {
      window.NaReguaCorpo?.sair?.();
    });

    document.getElementById('btnConfigTopo')?.addEventListener('click', () => {
      window.NaReguaRodape?.ativarAba?.('aba-config');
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
