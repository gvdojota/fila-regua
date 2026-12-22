(function () {
  const CHAVE_FILA = window.NaReguaConfig?.chaves?.fila || 'naregua_fila_v2';
  const EVENTO_FILA = window.NaReguaConfig?.eventoFila || 'naregua:fila-alterada';
  const CHAVE_BARBEARIA_ID = 'naregua_cliente_barbearia_id_v2';

  const SERVICOS_FALLBACK = [
    { id: 'corte-regua', nome: 'Corte na régua', preco: 30, minutos: 30 },
    { id: 'corte-barba', nome: 'Corte + barba', preco: 45, minutos: 45 },
    { id: 'sombracelha', nome: 'Sombracelha', preco: 15, minutos: 15 },
    { id: 'barba', nome: 'Barba', preco: 20, minutos: 20 },
    { id: 'corte-tinta-preta', nome: 'Corte + Tinta(Preta)', preco: 55, minutos: 45 }
  ];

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

  function lerFila() {
    const lista = lerJson(CHAVE_FILA, []);
    return Array.isArray(lista) ? lista : [];
  }

  function salvarFila(lista) {
    const segura = (Array.isArray(lista) ? lista : []).map((item) =>
      window.NaReguaFilaEventos?.garantirTicketId
        ? window.NaReguaFilaEventos.garantirTicketId(item)
        : item
    );
    salvarJson(CHAVE_FILA, segura);
    document.dispatchEvent(new CustomEvent(EVENTO_FILA, { detail: { fila: segura } }));
  }

  function formatarMoeda(v) {
    return Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  }

  function obterServicosPorBarbeiro(barbeiroId) {
    const id = String(barbeiroId || '').trim().toLowerCase();
    const lista = id ? window.NaReguaBarbeiro?.obterServicosCortes?.(id) : null;
    if (Array.isArray(lista) && lista.length) {
      return lista.map((s) => {
        const base = Math.max(0, Number(s.valor ?? s.preco ?? 0));
        const bonus = Number(s.bonusValor || 0);
        const precoFinal = bonus
          ? s.bonusTipo === 'fixo'
            ? Math.max(0, base + bonus)
            : Math.max(0, base * (1 + Math.min(90, Math.max(-90, bonus)) / 100))
          : base;
        return {
          id: s.id,
          nome: s.nome,
          preco: precoFinal,
          minutos: Math.max(5, Number(s.minutos || 30))
        };
      });
    }
    return SERVICOS_FALLBACK;
  }

  function barbeiroEstaSuspenso(barbeiroId) {
    const id = String(barbeiroId || '').trim().toLowerCase();
    const contas = window.NaReguaCorpo?.lerContas?.() || [];
    const conta = contas.find(
      (c) => c && c.perfil === 'barbeiro' && String(c.barbeiroId || c.id || '').trim().toLowerCase() === id
    );
    if (!conta) return false;
    return Boolean(conta.suspensa) || (Number(conta.expiraEm) > 0 && Date.now() >= Number(conta.expiraEm));
  }

  function removerDaFilaPorSessao(sessao) {
    // Trava para evitar alerta falso de "É a sua vez" logo após sair da fila
    sessionStorage.setItem('naregua_saiu_fila_em', String(Date.now()));

    const filaAtual = lerFila();
    const filtrada = filaAtual.filter((item) => {
      if (sessao?.id && item.clienteId === sessao.id) return false;
      if (
        sessao?.visitante &&
        item.visitante &&
        sessao.nome &&
        String(item.nome).trim().toLowerCase() === String(sessao.nome).trim().toLowerCase()
      ) {
        return false;
      }
      return true;
    });
    salvarFila(filtrada);
  }

  function renderizar(sec, barbeiros, sessao, alvoBarb) {
    if (!sec) return;

    const listaBarbeiros = Array.isArray(barbeiros) ? barbeiros.filter((b) => b && b.id) : [];
    if (!listaBarbeiros.length) {
      sec.innerHTML = `
        <article class="cartao-corpo">
          <h2>Nenhuma loja ativa</h2>
          <p>No momento não há nenhuma barbearia ativa para entrar na fila.</p>
        </article>
      `;
      return;
    }

    const barbPadrao = alvoBarb && alvoBarb.id ? alvoBarb : listaBarbeiros[0];
    const servicosIniciais = obterServicosPorBarbeiro(barbPadrao.id);
    const filaCompleta = lerFila();
    const filaBarbeiro = filaCompleta.filter(
      (i) => String(i.barbeiroId || '').trim().toLowerCase() === String(barbPadrao.id).trim().toLowerCase()
    );
    const jaNaFila = filaCompleta.find(
      (i) =>
        (sessao?.id && i.clienteId === sessao.id) ||
        (i.visitante &&
          sessao?.nome &&
          String(i.nome).trim().toLowerCase() === String(sessao.nome).trim().toLowerCase())
    );

    const barbDaFilaObj = jaNaFila
      ? listaBarbeiros.find(
          (b) => b.id === String(jaNaFila.barbeiroId || barbPadrao.id).trim().toLowerCase()
        )
      : null;
    const nomeBarbFila = barbDaFilaObj?.nome || jaNaFila?.barbeiroNome || barbPadrao.nome;

    sec.innerHTML = `
      <article class="cartao-corpo">
        <div class="cliente-topo-info">
          <h2 style="margin:0;">Modo Visitante · Entrar na Fila</h2>
          <button type="button" id="btnTrocarBarbeariaVisitante" data-acao="trocar-id" aria-label="Trocar barbearia">
            <span>📍</span>
            <span>Trocar barbearia</span>
            <span>⇄</span>
          </button>
        </div>
        <p>Digite o seu nome e escolha o corte para entrar na fila rápido.</p>

        ${
          jaNaFila
            ? `
          <div class="painel-item" style="margin-top:12px;">
            <strong>Já está na fila · ${nomeBarbFila}</strong>
            <span>${jaNaFila.nome} · ${jaNaFila.servicoNome || 'Corte na régua'}</span>
            <div style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap;">
              <button type="button" id="btnVerFilaVisitante" class="btn-acao-sm btn-editar">Ver fila</button>
              <button type="button" id="btnSairFilaVisitante" class="btn-acao-sm btn-remover">Sair da fila</button>
            </div>
          </div>
        `
            : `
          <form id="formVisitanteNome" class="auth-form" style="margin-top:12px;">
            <label class="auth-campo">
              <span>O seu nome</span>
              <input type="text" id="inputNomeVisitante" required placeholder="ex: Lucas" value="${sessao?.nome && sessao.nome !== 'Visitante' ? sessao.nome : ''}" />
            </label>
            <label class="auth-campo">
              <span>Barbearia / Cadeira</span>
              <select id="selectBarbVisitante">
                ${listaBarbeiros
                  .map(
                    (b) =>
                      `<option value="${b.id}" ${b.id === barbPadrao.id ? 'selected' : ''}>${b.nome}${b.suspensa ? ' · Suspensa' : ''}</option>`
                  )
                  .join('')}
              </select>
            </label>
            <label class="auth-campo">
              <span>Serviço / Corte</span>
              <select id="selectServicoVisitante">
                ${servicosIniciais
                  .map(
                    (s) =>
                      `<option value="${s.id}">${s.nome} · ${formatarMoeda(s.preco)} · ~${s.minutos} min</option>`
                  )
                  .join('')}
              </select>
            </label>
            <div id="erroVisitanteFila" class="auth-erro"></div>
            <button type="submit" class="auth-submit">Adicionar nome na fila</button>
          </form>
        `
        }
      </article>

      <article class="cartao-corpo">
        <h2>Fila atual (${filaBarbeiro.length})</h2>
        <ul class="painel-lista">
          ${
            filaBarbeiro.length
              ? filaBarbeiro
                  .map(
                    (item, i) => `
                <li class="painel-item">
                  <strong>#${i + 1} · ${item.nome}</strong>
                  <span>${item.servicoNome || 'Corte na régua'} · ~${item.minutos || 30} min</span>
                </li>
              `
                  )
                  .join('')
              : '<li class="painel-item"><span>Nenhum cliente na fila agora.</span></li>'
          }
        </ul>
      </article>
    `;

    document.getElementById('selectBarbVisitante')?.addEventListener('change', (ev) => {
      const novoBarbId = String(ev.target.value || barbPadrao.id);
      const selServ = document.getElementById('selectServicoVisitante');
      if (!selServ) return;
      const lista = obterServicosPorBarbeiro(novoBarbId);
      selServ.innerHTML = lista
        .map(
          (s) =>
            `<option value="${s.id}">${s.nome} · ${formatarMoeda(s.preco)} · ~${s.minutos} min</option>`
        )
        .join('');
    });

    document.getElementById('btnTrocarBarbeariaVisitante')?.addEventListener('click', () => {
      if (window.NaReguaEscolhaId?.abrirTelaTroca) {
        window.NaReguaEscolhaId.abrirTelaTroca();
      } else {
        window.NaReguaEscolhaId?.marcarExigir?.(true);
        window.NaReguaCliente?.definirCatalogo?.('checkin');
        window.NaReguaCliente?.renderizar?.();
      }
    });

    document.getElementById('btnVerFilaVisitante')?.addEventListener('click', () => {
      window.NaReguaCliente?.definirCatalogo?.('fila');
    });

    document.getElementById('btnSairFilaVisitante')?.addEventListener('click', () => {
      removerDaFilaPorSessao(sessao);
      window.NaReguaCliente?.renderizar?.();
    });

    document.getElementById('formVisitanteNome')?.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const nome = String(document.getElementById('inputNomeVisitante')?.value || '').trim();
      const barbId = String(document.getElementById('selectBarbVisitante')?.value || barbPadrao.id);
      const servId = String(document.getElementById('selectServicoVisitante')?.value || '');
      const erroEl = document.getElementById('erroVisitanteFila');
      if (!nome) {
        if (erroEl) erroEl.textContent = 'Digite o seu nome para entrar na fila.';
        return;
      }

      const barbObj = listaBarbeiros.find((b) => b.id === barbId) || barbPadrao;
      if (barbeiroEstaSuspenso(barbObj.id)) {
        if (erroEl) erroEl.textContent = 'Esta barbearia está suspensa (30 dias expirados). Aguarde a renovação do admin.';
        return;
      }

      const st = window.NaReguaCorpo?.obterStatusLoja?.(barbObj.id);
      if (st && st.aberta === false) {
        if (erroEl) erroEl.textContent = 'Esta barbearia está fechada no momento.';
        return;
      }

      // Limpa trava de saída caso o utilizador volte a entrar na fila
      sessionStorage.removeItem('naregua_saiu_fila_em');

      const clienteId = sessao?.id || `visitante-${Date.now()}`;
      const servicos = obterServicosPorBarbeiro(barbObj.id);
      const servEscolhido = servicos.find((s) => s.id === servId) || servicos[0] || SERVICOS_FALLBACK[0];

      const atual = lerFila().filter((i) => i.clienteId !== clienteId);
      atual.push({
        clienteId,
        nome,
        usuario: 'visitante',
        barbeiroId: barbObj.id,
        barbeiroNome: barbObj.nome,
        servicoId: servEscolhido.id,
        servicoNome: servEscolhido.nome,
        preco: servEscolhido.preco,
        minutos: servEscolhido.minutos,
        visitante: true,
        entrouEm: Date.now()
      });
      salvarFila(atual);
      salvarJson(CHAVE_BARBEARIA_ID, barbObj.id);

      window.NaReguaCorpo?.enviarNotificacao?.({
        destinoPerfil: 'barbeiro',
        barbeiroId: barbObj.id,
        titulo: 'Novo visitante na fila',
        mensagem: `${nome} entrou para ${servEscolhido.nome} (~${servEscolhido.minutos} min).`
      });

      window.NaReguaCliente?.definirCatalogo?.('fila');
      window.NaReguaRodape?.ativarAba?.('aba-cliente', { catalogo: 'fila' });
    });
  }

  window.NaReguaVisitante = { renderizar };
})();