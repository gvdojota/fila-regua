(function () {
  const CHAVE_FILA = window.NaReguaConfig?.chaves?.fila || 'naregua_fila_v2';
  const EVENTO_FILA = window.NaReguaConfig?.eventoFila || 'naregua:fila-alterada';
  const CHAVE_BARBEARIA_ID = 'naregua_cliente_barbearia_id_v2';
  const CHAVE_CADEIRAS = 'naregua_cadeiras_v1';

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

  function obterCadeirasAtivas(barbeiroId) {
    const id = String(barbeiroId || '').trim().toLowerCase();
    const mapa = lerJson(CHAVE_CADEIRAS, {});
    const lista = Array.isArray(mapa?.[id]) ? mapa[id] : [];
    const ativas = lista.filter((c) => c && c.ativa !== false);
    if (ativas.length) {
      return ativas.map((c) => ({
        id: String(c.id || '').trim(),
        nome: String(c.nome || 'Cadeira').trim(),
        ativa: true
      }));
    }
    return [{ id: 'padrao', nome: 'Cadeira 01 · Principal', ativa: true }];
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
    window.NaReguaNotificacoesFila?.limparEstado?.();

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

  function renderizarCardsServicos(lista, servicoAtivoId) {
    const ativoId = servicoAtivoId || lista[0]?.id || '';
    return lista
      .map(
        (s) => `
          <button
            type="button"
            class="nr-servico-card ${s.id === ativoId ? 'ativo' : ''}"
            data-servico-id="${s.id}"
            data-servico-nome="${s.nome}"
            data-servico-meta="${formatarMoeda(s.preco)} · ~${s.minutos} min"
          >
            <span class="nr-servico-nome">${s.nome}</span>
            <span class="nr-servico-meta">${formatarMoeda(s.preco)} · ~${s.minutos} min</span>
          </button>
        `
      )
      .join('');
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
    const cadeiras = obterCadeirasAtivas(barbPadrao.id);
    const servicosIniciais = obterServicosPorBarbeiro(barbPadrao.id);
    const servicoPadrao = servicosIniciais[0] || SERVICOS_FALLBACK[0];
    const filaCompleta = lerFila();
    const filaBarbeiro = filaCompleta.filter(
      (i) => String(i.barbeiroId || '').trim().toLowerCase() === String(barbPadrao.id).trim().toLowerCase()
    );
    const totalEspera = filaBarbeiro.length;
    const tempoEstimado = filaBarbeiro.reduce((acc, item) => acc + Math.max(5, Number(item.minutos || 30)), 0);
    const statusLoja = window.NaReguaCorpo?.obterStatusLoja?.(barbPadrao.id);
    const lojaAberta = statusLoja ? statusLoja.aberta !== false : true;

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
          <h2 style="margin:0;">Modo Visitante · Check-in</h2>
          <button type="button" id="btnTrocarBarbeariaVisitante" class="nr-btn-trocar-barb" data-acao="trocar-id" aria-label="Trocar barbearia">
            <span class="nr-trocar-ico">📍</span>
            <span>Trocar barbearia</span>
            <span class="nr-trocar-seta">⇄</span>
          </button>
        </div>
        <p>Escolha a cadeira e o corte para entrar na fila em poucos segundos.</p>

        <div class="nr-status-grid">
          <div class="nr-status-box">
            <strong>${totalEspera}</strong>
            <span>Na fila</span>
          </div>
          <div class="nr-status-box">
            <strong>~${tempoEstimado} min</strong>
            <span>Espera est.</span>
          </div>
          <div class="nr-status-box">
            <strong>${lojaAberta ? 'Aberta' : 'Fechada'}</strong>
            <span>Status</span>
          </div>
        </div>

        ${
          jaNaFila
            ? `
          <div class="painel-item" style="margin-top:8px;">
            <strong>Você já está na fila · ${nomeBarbFila}</strong>
            <span>${jaNaFila.nome}${jaNaFila.cadeiraNome ? ` · ${jaNaFila.cadeiraNome}` : ''} · ${jaNaFila.servicoNome || 'Corte na régua'}</span>
            <div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap;">
              <button type="button" id="btnVerFilaVisitante" class="btn-chamar">Ver fila</button>
              <button type="button" id="btnSairFilaVisitante" class="btn-acao-sm btn-remover">Sair da fila</button>
            </div>
          </div>
        `
            : `
          <form id="formVisitanteNome" class="auth-form" style="margin-top:6px;">
            <label class="auth-campo">
              <span>O seu nome</span>
              <input type="text" id="inputNomeVisitante" required placeholder="ex: Lucas" value="${sessao?.nome && sessao.nome !== 'Visitante' ? sessao.nome : ''}" />
            </label>
            <label class="auth-campo">
              <span>Cadeira</span>
              <div class="nr-select-wrap">
                <select id="selectCadeiraVisitante">
                  ${cadeiras
                    .map((c) => `<option value="${c.id}" data-nome="${c.nome}">${c.nome}</option>`)
                    .join('')}
                </select>
                <span class="nr-select-chevron">▼</span>
              </div>
            </label>

            <div class="nr-servicos-accordion" id="acordeaoServicosVisitante">
              <button type="button" class="nr-servicos-toggle" id="btnToggleServicosVisitante" aria-expanded="false">
                <div class="nr-servicos-toggle-info">
                  <span class="nr-servicos-toggle-titulo">Serviço / Corte</span>
                  <span class="nr-servicos-toggle-resumo" id="resumoServicoVisitante">${servicoPadrao.nome} · ${formatarMoeda(servicoPadrao.preco)} · ~${servicoPadrao.minutos} min</span>
                </div>
                <span class="nr-servicos-chevron">▼</span>
              </button>
              <div class="nr-servicos-corpo" id="nrServicosGrid">
                ${renderizarCardsServicos(servicosIniciais, servicoPadrao.id)}
              </div>
              <input type="hidden" id="selectServicoVisitante" value="${servicoPadrao.id}" />
            </div>

            <div id="erroVisitanteFila" class="auth-erro"></div>
            <button type="submit" class="auth-submit">Adicionar nome na fila</button>
          </form>
        `
        }
      </article>
    `;

    const acordeao = document.getElementById('acordeaoServicosVisitante');
    const btnToggle = document.getElementById('btnToggleServicosVisitante');
    const resumo = document.getElementById('resumoServicoVisitante');
    const grid = document.getElementById('nrServicosGrid');
    const hiddenInput = document.getElementById('selectServicoVisitante');

    btnToggle?.addEventListener('click', () => {
      const aberto = acordeao?.classList.toggle('aberto');
      btnToggle.setAttribute('aria-expanded', String(Boolean(aberto)));
    });

    if (grid && hiddenInput) {
      grid.querySelectorAll('.nr-servico-card').forEach((btn) => {
        btn.addEventListener('click', () => {
          const sid = String(btn.dataset.servicoId || '');
          const sNome = btn.dataset.servicoNome || '';
          const sMeta = btn.dataset.servicoMeta || '';
          hiddenInput.value = sid;
          grid.querySelectorAll('.nr-servico-card').forEach((c) => {
            c.classList.toggle('ativo', c === btn);
          });
          if (resumo) {
            resumo.textContent = `${sNome} · ${sMeta}`;
          }
          acordeao?.classList.remove('aberto');
          btnToggle?.setAttribute('aria-expanded', 'false');
        });
      });
    }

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
      const selCad = document.getElementById('selectCadeiraVisitante');
      const cadeiraId = selCad?.value || 'padrao';
      const cadeiraNome = selCad?.selectedOptions?.[0]?.dataset?.nome || 'Cadeira 01 · Principal';
      const servId = String(document.getElementById('selectServicoVisitante')?.value || '');
      const erroEl = document.getElementById('erroVisitanteFila');

      if (!nome) {
        if (erroEl) erroEl.textContent = 'Digite o seu nome para entrar na fila.';
        return;
      }

      if (barbeiroEstaSuspenso(barbPadrao.id)) {
        if (erroEl) erroEl.textContent = 'Esta barbearia está suspensa (30 dias expirados). Aguarde a renovação do admin.';
        return;
      }

      const st = window.NaReguaCorpo?.obterStatusLoja?.(barbPadrao.id);
      if (st && st.aberta === false) {
        if (erroEl) erroEl.textContent = 'Esta barbearia está fechada no momento.';
        return;
      }

      window.NaReguaNotificacoesFila?.limparEstado?.();

      const clienteId = sessao?.id || `visitante-${Date.now()}`;
      const servicos = obterServicosPorBarbeiro(barbPadrao.id);
      const servEscolhido = servicos.find((s) => s.id === servId) || servicos[0] || SERVICOS_FALLBACK[0];

      const atual = lerFila().filter((i) => i.clienteId !== clienteId);
      atual.push({
        clienteId,
        nome,
        usuario: 'visitante',
        barbeiroId: barbPadrao.id,
        barbeiroNome: barbPadrao.nome,
        cadeiraId,
        cadeiraNome,
        servicoId: servEscolhido.id,
        servicoNome: servEscolhido.nome,
        preco: servEscolhido.preco,
        minutos: servEscolhido.minutos,
        visitante: true,
        entrouEm: Date.now()
      });
      salvarFila(atual);
      salvarJson(CHAVE_BARBEARIA_ID, barbPadrao.id);

      window.NaReguaCorpo?.enviarNotificacao?.({
        destinoPerfil: 'barbeiro',
        barbeiroId: barbPadrao.id,
        titulo: 'Novo visitante na fila',
        mensagem: `${nome} entrou (${cadeiraNome}) para ${servEscolhido.nome} (~${servEscolhido.minutos} min).`
      });

      window.NaReguaCliente?.definirCatalogo?.('fila');
      window.NaReguaRodape?.ativarAba?.('aba-cliente', { catalogo: 'fila' });
    });
  }

  window.NaReguaVisitante = { renderizar };
})();