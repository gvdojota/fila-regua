(function () {
  const ABAS_POR_PERFIL = {
    cliente: [
      { id: 'aba-cliente', icone: '✅', rotulo: 'Check-in', catalogo: 'checkin' },
      { id: 'aba-cliente', icone: '⏳', rotulo: 'Fila', catalogo: 'fila' }
    ],
    barbeiro: [
      { id: 'aba-barbeiro', icone: '⏳', rotulo: 'Fila', catalogo: 'fila' },
      { id: 'aba-barbeiro', icone: '📊', rotulo: 'Relatório', catalogo: 'relatorio' },
      { id: 'aba-barbeiro', icone: '🛠️', rotulo: 'Gestão', catalogo: 'gestao' }
    ],
    admin: [
      { id: 'aba-admin', icone: '🛠️', rotulo: 'Admin', catalogo: 'catalogo' },
      { id: 'aba-admin', icone: '📊', rotulo: 'Relatório', catalogo: 'relatorio' },
      { id: 'aba-admin', icone: '🛟', rotulo: 'Suporte', catalogo: 'suporte' }
    ]
  };

  function ativarAba(abaId, opts = {}) {
    const sessao = window.NaReguaCorpo?.obterSessao?.();
    if (!sessao) return;

    const abas = ABAS_POR_PERFIL[sessao.perfil] || ABAS_POR_PERFIL.cliente;
    const permitidas = [...abas.map((a) => a.id), 'aba-notificacoes', 'aba-inbox', 'aba-config'];
    const alvo = permitidas.includes(abaId) ? abaId : abas[0].id;

    document.querySelectorAll('.secao-perfil').forEach((sec) => {
      sec.classList.toggle('oculto', sec.id !== alvo);
    });

    const catalogo = opts.catalogo || abas[0].catalogo;
    if (sessao.perfil === 'cliente' && alvo === 'aba-cliente') {
      window.NaReguaCliente?.definirCatalogo?.(catalogo);
    }
    if (sessao.perfil === 'barbeiro' && alvo === 'aba-barbeiro') {
      window.NaReguaBarbeiro?.definirCatalogo?.(catalogo);
    }
    if (sessao.perfil === 'admin' && alvo === 'aba-admin') {
      window.NaReguaAdmin?.definirCatalogo?.(catalogo);
    }

    document.querySelectorAll('.rodape-btn').forEach((btn) => {
      const bate = btn.dataset.aba === alvo && btn.dataset.catalogo === catalogo;
      btn.classList.toggle('ativo', bate);
    });
  }

  function renderizarRodape() {
    const slot = document.getElementById('rodapeApp') || document.getElementById('slot-footer');
    if (!slot) return;
    const sessao = window.NaReguaCorpo?.obterSessao?.();
    if (!sessao) {
      slot.classList.add('oculto');
      slot.innerHTML = '';
      return;
    }

    slot.classList.remove('oculto');
    const abas = ABAS_POR_PERFIL[sessao.perfil] || ABAS_POR_PERFIL.cliente;

    slot.innerHTML = `
      <nav class="rodape-nav" aria-label="Navegação por catálogo">
        ${abas
          .map(
            (aba, i) => `
          <button
            type="button"
            class="rodape-btn ${i === 0 ? 'ativo' : ''}"
            data-aba="${aba.id}"
            data-catalogo="${aba.catalogo}"
          >
            <span>${aba.icone}</span>
            <span>${aba.rotulo}</span>
          </button>
        `
          )
          .join('')}
      </nav>
    `;

    slot.querySelectorAll('.rodape-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        ativarAba(btn.dataset.aba, { catalogo: btn.dataset.catalogo });
      });
    });

    ativarAba(abas[0].id, { catalogo: abas[0].catalogo });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', renderizarRodape);
  } else {
    renderizarRodape();
  }
  document.addEventListener('naregua:perfil-alterado', renderizarRodape);
  document.addEventListener('naregua:sessao-alterada', renderizarRodape);
  window.NaReguaRodape = { renderizar: renderizarRodape, ativarAba };
})();
