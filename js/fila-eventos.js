(function () {
  function verificarDelegada() {
    if (typeof window.NaReguaNotificacoesFila?.verificar === 'function') {
      window.NaReguaNotificacoesFila.verificar();
    }
  }

  window.NaReguaAlertasFila = {
    verificar: verificarDelegada
  };
})();