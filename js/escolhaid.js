(function () {
  const CHAVE_BARBEARIA_ID = 'naregua_cliente_barbearia_id_v2';
  const CHAVE_EXIGIR_ID = 'naregua_cliente_exigir_id_v2';

  function lerJson(chave, fallback) {
    try {
      const raw = localStorage.getItem(chave);
      return raw ? JSON.parse(raw) : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function salvarJson(chave, valor) {
    try {
      localStorage.setItem(chave, JSON.stringify(valor));
    } catch (_) {}
  }

  function normalizar(v) {
    return String(v || '').trim().toLowerCase().replace(/^@+/, '');
  }

  function obterBarbeiros() {
    const contas = window.NaReguaCorpo?.lerContas?.() || [];
    const mapa = new Map();

    contas
      .filter((c) => c && c.perfil === 'barbeiro')
      .forEach((c) => {
        const id = normalizar(c.barbeiroId || c.id);
        if (!id || mapa.has(id)) return;
        mapa.set(id, {
          id,
          nome: String(c.nome || c.usuario || id).trim()
        });
      });

    return Array.from(mapa.values());
  }

  function exigirEscolhaParaSessao(sessao) {
    if (!sessao || sessao.perfil !== 'cliente') return false;
    const barbeiros = obterBarbeiros();
    if (!barbeiros.length) return false;

    const forcar = localStorage.getItem(CHAVE_EXIGIR_ID) === 'true';
    // Se o usuário clicou em "Trocar ID", SEMPRE abre a tela de troca
    if (forcar) return true;

    // Se não clicou em trocar e só existe 1 barbearia, seleciona direto
    if (barbeiros.length === 1) {
      salvarJson(CHAVE_BARBEARIA_ID, barbeiros[0].id);
      localStorage.setItem(CHAVE_EXIGIR_ID, 'false');
      return false;
    }

    const idSalvo = normalizar(lerJson(CHAVE_BARBEARIA_ID, ''));
    if (!idSalvo) return true;
    return !barbeiros.some((b) => b.id === idSalvo);
  }

  function marcarExigirEscolha(exigir = true) {
    if (exigir) {
      localStorage.setItem(CHAVE_EXIGIR_ID, 'true');
      salvarJson(CHAVE_BARBEARIA_ID, '');
    } else {
      localStorage.setItem(CHAVE_EXIGIR_ID, 'false');
    }
  }

  function confirmarBarbeariaId(idOuNome) {
    const limpo = normalizar(idOuNome);
    const barbeiros = obterBarbeiros();
    const existe = barbeiros.find(
      (b) => b.id === limpo || normalizar(b.nome) === limpo
    );
    if (!existe) return null;

    salvarJson(CHAVE_BARBEARIA_ID, existe.id);
    localStorage.setItem(CHAVE_EXIGIR_ID, 'false');
    document.dispatchEvent(
      new CustomEvent('naregua:id-barbearia-confirmado', { detail: { barbeiroId: existe.id } })
    );
    return existe;
  }

  function garantirEstiloNatalino() {
    if (document.getElementById('estiloEscolhaIdNatal')) return;
    const style = document.createElement('style');
    style.id = 'estiloEscolhaIdNatal';
    style.textContent = `
      @keyframes escolhaIdGradiente {
        0%, 100% { background-position: 0% 50%; }
        50% { background-position: 100% 50%; }
      }
      @keyframes escolhaIdFloco {
        0% { transform: translateY(-14px) rotate(0deg); opacity: 0.25; }
        50% { opacity: 0.95; }
        100% { transform: translateY(165px) rotate(220deg); opacity: 0.08; }
      }
      .escolha-id-natal {
        position: relative;
        overflow: hidden;
        border: 1px solid rgba(250, 204, 21, 0.55) !important;
        background: linear-gradient(135deg, rgba(127, 29, 29, 0.42), rgba(17, 24, 39, 0.95), rgba(20, 83, 45, 0.42)) !important;
        background-size: 240% 240%;
        animation: escolhaIdGradiente 7s ease infinite;
      }
      .escolha-id-flocos {
        position: absolute;
        inset: 0;
        pointer-events: none;
        overflow: hidden;
      }
      .escolha-id-flocos span {
        position: absolute;
        top: -14px;
        font-size: 1rem;
        animation: escolhaIdFloco 4.8s linear infinite;
      }
      .escolha-id-titulo {
        position: relative;
        z-index: 1;
        margin: 0;
        font-weight: 900;
        background: linear-gradient(90deg, #fde047, #fca5a5, #86efac, #fde047);
        background-size: 220% auto;
        -webkit-background-clip: text;
        background-clip: text;
        color: transparent;
        animation: escolhaIdGradiente 4s linear infinite;
      }
    `;
    document.head.appendChild(style);
  }

  function renderizarNaSecao(sec) {
    const sessao = window.NaReguaCorpo?.obterSessao?.();
    if (!sec || !exigirEscolhaParaSessao(sessao)) return false;

    garantirEstiloNatalino();
    const barbeiros = obterBarbeiros();

    sec.innerHTML = `
      <article class="cartao-corpo escolha-id-natal">
        <div class="escolha-id-flocos" aria-hidden="true">
          <span style="left:8%;animation-delay:0s;">❄️</span>
          <span style="left:26%;animation-delay:1.1s;">🎄</span>
          <span style="left:50%;animation-delay:2.2s;">✨</span>
          <span style="left:74%;animation-delay:0.6s;">❄️</span>
          <span style="left:91%;animation-delay:1.8s;">🎅</span>
        </div>
        <h2 class="escolha-id-titulo">🎄 Pesquisar ID da Barbearia</h2>
        <p style="position:relative;z-index:1;">
          Digite ou escolha o <strong>ID (ou nome) da barbearia</strong> para liberar o check-in e o PIX.
        </p>

        <form id="formEscolhaIdNatal" class="auth-form" style="position:relative;z-index:1;margin-top:14px;">
          <label class="auth-campo">
            <span>Pesquisar ID</span>
            <input
              type="search"
              id="inputEscolhaIdNatal"
              list="datalistEscolhaIds"
              placeholder="ex: para"
              autocomplete="off"
              required
            />
            <datalist id="datalistEscolhaIds">
              ${barbeiros.map((b) => `<option value="${b.id}">${b.nome}</option>`).join('')}
            </datalist>
          </label>
          <div id="erroEscolhaIdNatal" class="auth-erro"></div>
          <button type="submit" class="auth-submit">🎄 Confirmar ID e ir para Check-in</button>
        </form>

        <div style="position:relative;z-index:1;margin-top:12px;">
          <small>IDs disponíveis:</small>
          <div id="chipsEscolhaIdNatal" class="subfiltros-barra" style="margin-top:6px;"></div>
        </div>
      </article>
    `;

    const input = document.getElementById('inputEscolhaIdNatal');
    const chips = document.getElementById('chipsEscolhaIdNatal');
    const erro = document.getElementById('erroEscolhaIdNatal');

    function atualizarChips() {
      if (!chips) return;
      const termo = normalizar(input?.value);
      const filtrados = termo
        ? barbeiros.filter(
            (b) => b.id.includes(termo) || normalizar(b.nome).includes(termo)
          )
        : barbeiros;
      const lista = filtrados.length ? filtrados : barbeiros;
      chips.innerHTML = lista
        .map(
          (b) => `<button type="button" class="subfiltro-chip" data-id="${b.id}">${b.nome} (${b.id})</button>`
        )
        .join('');
      chips.querySelectorAll('[data-id]').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (input) input.value = btn.dataset.id || '';
          if (erro) erro.textContent = '';
        });
      });
    }

    input?.addEventListener('input', atualizarChips);
    atualizarChips();

    document.getElementById('formEscolhaIdNatal')?.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const confirmado = confirmarBarbeariaId(input?.value);
      if (!confirmado) {
        if (erro) {
          erro.textContent = `ID não encontrado. Use: ${barbeiros.map((b) => `${b.nome} (${b.id})`).join(', ')}.`;
        }
        return;
      }
      window.NaReguaCliente?.definirCatalogo?.('checkin');
      window.NaReguaCliente?.renderizar?.();
    });

    return true;
  }

  document.addEventListener('naregua:sessao-alterada', (ev) => {
    const sessao = ev?.detail?.sessao || window.NaReguaCorpo?.obterSessao?.();
    if (!exigirEscolhaParaSessao(sessao)) return;
    const sec = document.getElementById('aba-cliente');
    if (!sec) return;
    window.NaReguaRodape?.ativarAba?.('aba-cliente', { catalogo: 'checkin' });
    renderizarNaSecao(sec);
  });

  window.NaReguaEscolhaId = {
    exigirParaSessao: exigirEscolhaParaSessao,
    marcarExigir: marcarExigirEscolha,
    confirmar: confirmarBarbeariaId,
    renderizarNaSecao
  };
})();