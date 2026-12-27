(function () {
  function iniciarApp() {
    const sessao = window.NaReguaCorpo?.obterSessao?.() || null;
    const perfilInicial =
      sessao?.perfil || window.NaReguaPerfis?.obterPerfil?.() || 'cliente';

    window.NaReguaPerfis?.definirPerfil?.(perfilInicial);
    window.NaReguaCorpo?.montar?.();
    window.NaReguaCabecalho?.renderizar?.();
    window.NaReguaRodape?.renderizar?.();
    window.NaReguaCliente?.renderizar?.();
    window.NaReguaBarbeiro?.renderizar?.();
    window.NaReguaAdmin?.renderizar?.();
    window.NaReguaAdminContas?.montar?.();
    window.NaReguaPix?.renderizar?.();
    window.NaReguaPix?.sincronizar?.();
    window.NaReguaUX?.montarFooterDev?.();
    window.NaReguaUX?.montarCardsPromoCliente?.();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', iniciarApp);
  } else {
    iniciarApp();
  }

  const eventoSessao =
    window.NaReguaConfig?.eventoSessao || 'naregua:sessao-alterada';
  const eventoEstado =
    window.NaReguaConfig?.eventoEstado || 'naregua:estado-alterado';

  document.addEventListener(eventoSessao, iniciarApp);
  document.addEventListener(eventoEstado, () => {
    window.NaReguaAdminContas?.montar?.();
    window.NaReguaPix?.renderizar?.();
    window.NaReguaUX?.atualizarTicker?.();
    window.NaReguaUX?.montarCardsPromoCliente?.();
    window.NaReguaUX?.montarFooterDev?.();
  });
  document.addEventListener('naregua:pwa-pronto', () => {
    window.NaReguaUX?.montarBannerPwa?.();
  });
})();