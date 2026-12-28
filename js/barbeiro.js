(function () {
  const CHAVE_FILA = window.NaReguaConfig?.chaves?.fila || 'naregua_fila_v2';
  const EVENTO_FILA = window.NaReguaConfig?.eventoFila || 'naregua:fila-alterada';
  const CHAVE_HISTORICO = 'naregua_historico_barbeiro_v2';
  const CHAVE_PROMOCOES_BARB = 'naregua_promocoes_barbeiro_v2';
  const CHAVE_PROMO_CLIENTES = 'naregua_promocoes_clientes_v2';
  const CHAVE_BONUS_CORTES = 'naregua_bonus_cortes_v2';
  const CHAVE_PAUSA_BARB = 'naregua_pausa_barbearia_v1';
  const DIAS_VALIDADE = 30;
  const MS_DIA = 24 * 60 * 60 * 1000;

  const MOTIVOS_PAUSA_PADRAO = [
    { id: 'almoco', rotulo: 'Almoço', texto: 'Pausa para almoço. Volto em breve!' },
    { id: 'rapida', rotulo: 'Pausa rápida', texto: 'Volto em 10 minutinhos.' },
    { id: 'material', rotulo: 'Organizando', texto: 'Organizando a bancada / material.' }
  ];

  const CORTES_SERVICOS_PADRAO = [
    { id: 'corte-regua', nome: 'Corte na régua', valor: 30, minutos: 30, bonusTipo: 'pct', bonusValor: 0 },
    { id: 'corte-barba', nome: 'Corte + barba', valor: 45, minutos: 45, bonusTipo: 'pct', bonusValor: 0 },
    { id: 'sombracelha', nome: 'Sombracelha', valor: 15, minutos: 15, bonusTipo: 'pct', bonusValor: 0 },
    { id: 'barba', nome: 'Barba', valor: 20, minutos: 20, bonusTipo: 'pct', bonusValor: 0 },
    { id: 'corte-tinta-preta', nome: 'Corte + Tinta(Preta)', valor: 55, minutos: 45, bonusTipo: 'pct', bonusValor: 0 }
  ];

  let catalogoAtivo = 'fila';
  let subabaFila = 'operacao';
  let subabaRel = 'resumo';
  let periodoRel = 'hoje';
  let subabaGestao = 'barbearia';
  let subabaPromo = 'cortes';
  let listaResumoAberta = true;
  let listaServicosAberta = true;
  let motivosPausaAberto = false;
  let formNovoCorteAberto = false;
  let indiceEditandoCorte = null;
  let filtroPgtoHist = 'todos';
  let periodoHist = 'mensal';
  let travaAcao = false;

  function lerJson(chave, fallback) {
    if (window.NaReguaDB?.lerCacheLocal) {
      return window.NaReguaDB.lerCacheLocal(chave, fallback);
    }
    try {
      const raw = localStorage.getItem(chave);
      return raw ? JSON.parse(raw) : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function salvarJson(chave, valor) {
    if (window.NaReguaDB?.salvar) {
      window.NaReguaDB.salvar(chave, valor);
      return;
    }
    try {
      localStorage.setItem(chave, JSON.stringify(valor));
    } catch (_) {}
  }

  function chaveMesAtual() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }

  function limparHistoricoMesesAnteriores() {
    const mesAtual = chaveMesAtual();
    const lista = lerJson(CHAVE_HISTORICO, []);
    if (!Array.isArray(lista)) return [];
    const doMes = lista.filter((h) => {
      if (!h || !h.concluidoEm) return false;
      const d = new Date(Number(h.concluidoEm));
      const mesItem = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      return mesItem === mesAtual;
    });
    if (doMes.length !== lista.length) {
      salvarJson(CHAVE_HISTORICO, doMes);
    }
    return doMes;
  }

  function normId(v) {
    return String(v || 'barb-1').trim().toLowerCase() || 'barb-1';
  }

  function escaparHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function pegarIniciais(nome) {
    const partes = String(nome || 'CL').trim().split(/\s+/).filter(Boolean);
    if (partes.length >= 2) return (partes[0][0] + partes[1][0]).toUpperCase();
    return String(partes[0] || 'CL').slice(0, 2).toUpperCase();
  }

  function mostrarToast(msg) {
    let el = document.getElementById('nrbToast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'nrbToast';
      el.className = 'nrb-toast';
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.classList.add('visivel');
    clearTimeout(el._timer);
    el._timer = setTimeout(() => el.classList.remove('visivel'), 2200);
  }

  function obterEstadoPausa(barbeiroId) {
    const id = normId(barbeiroId);
    const mapa = lerJson(CHAVE_PAUSA_BARB, {});
    const salvo = mapa[id];
    if (salvo && typeof salvo === 'object') {
      return {
        pausada: Boolean(salvo.pausada),
        motivoPausa: String(salvo.motivoPausa || ''),
        motivos: Array.isArray(salvo.motivos) && salvo.motivos.length
          ? salvo.motivos
          : MOTIVOS_PAUSA_PADRAO.map((m) => ({ ...m }))
      };
    }
    return {
      pausada: false,
      motivoPausa: '',
      motivos: MOTIVOS_PAUSA_PADRAO.map((m) => ({ ...m }))
    };
  }

  function salvarEstadoPausa(barbeiroId, novoEstado) {
    const id = normId(barbeiroId);
    const mapa = lerJson(CHAVE_PAUSA_BARB, {});
    const atual = obterEstadoPausa(id);
    mapa[id] = { ...atual, ...novoEstado };
    salvarJson(CHAVE_PAUSA_BARB, mapa);
    document.dispatchEvent(new CustomEvent('naregua:estado-alterado'));
  }

  function sincronizarBadgeTopo(barbeiroId) {
    const statusLoja = window.NaReguaCorpo?.obterStatusLoja?.(barbeiroId);
    const aberta = statusLoja ? statusLoja.aberta !== false : true;
    const pausaState = obterEstadoPausa(barbeiroId);

    const badge = Array.from(
      document.querySelectorAll('header span, header div, .status-loja, .badge-status, .nr-status-pill')
    ).find((el) => {
      if (el.children.length > 1) return false;
      const t = (el.textContent || '').trim().toLowerCase();
      return (
        t === 'aberta' ||
        t === 'fechada' ||
        t === 'em pausa' ||
        t.includes('aberta') ||
        t.includes('fechada') ||
        t.includes('em pausa')
      );
    });

    if (!badge) return;
    badge.classList.remove('aberta', 'fechada', 'pausa');

    if (pausaState.pausada) {
      badge.classList.add('pausa');
      badge.textContent = '⏸ Em pausa';
      badge.style.background = 'rgba(250, 204, 21, 0.18)';
      badge.style.color = '#facc15';
      badge.style.borderColor = 'rgba(250, 204, 21, 0.55)';
    } else if (!aberta) {
      badge.classList.add('fechada');
      badge.textContent = '● Fechada';
      badge.style.background = 'rgba(239, 68, 68, 0.2)';
      badge.style.color = '#f87171';
      badge.style.borderColor = 'rgba(248, 113, 113, 0.5)';
    } else {
      badge.classList.add('aberta');
      badge.textContent = '● Aberta';
      badge.style.background = '';
      badge.style.color = '';
      badge.style.borderColor = '';
    }
  }

  function abrirModalPausa(barbeiroId) {
    const st = obterEstadoPausa(barbeiroId);
    let backdrop = document.getElementById('modalPausaBarbearia');
    if (!backdrop) {
      backdrop = document.createElement('div');
      backdrop.id = 'modalPausaBarbearia';
      backdrop.className = 'modal-conta-backdrop oculto';
      document.body.appendChild(backdrop);
    }

    backdrop.innerHTML = `
      <div class="modal-conta-card" role="dialog" aria-modal="true" aria-label="Pausar barbearia">
        <div class="modal-conta-topo">
          <h2>⏸️ Pausar barbearia</h2>
          <button type="button" id="btnFecharPausaX" class="btn-acao-sm btn-editar">✕</button>
        </div>
        <p style="margin:6px 0 12px;font-size:0.9rem;opacity:0.9;">
          Escolha um motivo salvo em <strong>Gestão</strong> ou digite um na hora:
        </p>
        <div class="conta-acoes-stack" style="margin-bottom:12px;">
          ${st.motivos
            .map(
              (m) => `
            <button type="button" class="auth-aba" data-escolher-motivo="${escaparHtml(m.texto)}" style="text-align:left;padding:10px 12px;">
              <strong>${escaparHtml(m.rotulo)}</strong><br/>
              <small style="opacity:0.8;">${escaparHtml(m.texto)}</small>
            </button>
          `
            )
            .join('')}
        </div>
        <form id="formPausaRapidaModal" class="auth-form">
          <label class="auth-campo">
            <span>Ou digite outro motivo agora</span>
            <input type="text" id="inputMotivoPausaModal" value="${escaparHtml(st.motivoPausa)}" placeholder="ex: Volto em 15 minutos" />
          </label>
          <div class="conta-linha-dupla">
            <button type="submit" class="auth-submit">Confirmar pausa</button>
            <button type="button" id="btnCancelarPausaModal" class="auth-aba">Cancelar</button>
          </div>
        </form>
      </div>
    `;

    backdrop.classList.remove('oculto');
    const fechar = () => backdrop.classList.add('oculto');

    backdrop.querySelector('#btnFecharPausaX')?.addEventListener('click', fechar);
    backdrop.querySelector('#btnCancelarPausaModal')?.addEventListener('click', fechar);
    backdrop.addEventListener('click', (ev) => {
      if (ev.target === backdrop) fechar();
    });

    const aplicarPausa = (texto) => {
      const msg = String(texto || '').trim() || 'Fila pausada temporariamente.';
      salvarEstadoPausa(barbeiroId, { pausada: true, motivoPausa: msg });
      window.NaReguaCabecalho?.renderizar?.();
      window.NaReguaCorpo?.enviarNotificacao?.({
        destinoPerfil: 'todos',
        barbeiroId: normId(barbeiroId),
        titulo: 'Barbearia em pausa',
        mensagem: msg,
        tipo: 'padrao'
      });
      fechar();
      renderizarBarbeiro();
      mostrarToast('Barbearia em pausa.');
    };

    backdrop.querySelectorAll('[data-escolher-motivo]').forEach((btn) => {
      btn.addEventListener('click', () => aplicarPausa(btn.dataset.escolherMotivo));
    });

    backdrop.querySelector('#formPausaRapidaModal')?.addEventListener('submit', (ev) => {
      ev.preventDefault();
      aplicarPausa(backdrop.querySelector('#inputMotivoPausaModal')?.value);
    });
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

  function bloquearCliqueDuplo(ms = 1200) {
    if (travaAcao) return false;
    travaAcao = true;
    setTimeout(() => {
      travaAcao = false;
    }, ms);
    return true;
  }

  function normalizarCorte(corte, fallbackIdx = 0) {
    const padrao = CORTES_SERVICOS_PADRAO[fallbackIdx] || CORTES_SERVICOS_PADRAO[0];
    return {
      id: corte?.id || `corte-${Date.now()}-${fallbackIdx}`,
      nome: String(corte?.nome || padrao.nome).trim() || padrao.nome,
      valor: Math.max(0, Number(corte?.valor ?? corte?.preco ?? padrao.valor ?? 0)),
      minutos: Math.max(5, Number(corte?.minutos ?? padrao.minutos ?? 30)),
      bonusTipo: corte?.bonusTipo === 'fixo' ? 'fixo' : 'pct',
      bonusValor: Number(corte?.bonusValor || 0)
    };
  }

  function obterServicosCortes(barbeiroId = 'barb-1') {
    const id = normId(barbeiroId);
    const salvo = lerJson(CHAVE_BONUS_CORTES, null);

    if (salvo && !Array.isArray(salvo) && typeof salvo === 'object') {
      const listaBarb = salvo[id];
      if (Array.isArray(listaBarb)) return listaBarb.map((c, i) => normalizarCorte(c, i));
      const padraoBarb = CORTES_SERVICOS_PADRAO.map((c) => ({ ...c }));
      salvo[id] = padraoBarb;
      salvarJson(CHAVE_BONUS_CORTES, salvo);
      return padraoBarb;
    }

    const base = Array.isArray(salvo)
      ? salvo.map((c, i) => normalizarCorte(c, i))
      : CORTES_SERVICOS_PADRAO.map((c) => ({ ...c }));

    const mapa = { [id]: base };
    salvarJson(CHAVE_BONUS_CORTES, mapa);
    return base;
  }

  function salvarServicosCortes(lista, barbeiroId = 'barb-1') {
    const id = normId(barbeiroId);
    const normalizada = (Array.isArray(lista) ? lista : []).map((c, i) => normalizarCorte(c, i));
    const salvo = lerJson(CHAVE_BONUS_CORTES, null);
    const mapa =
      salvo && !Array.isArray(salvo) && typeof salvo === 'object' ? { ...salvo } : {};
    mapa[id] = normalizada;
    salvarJson(CHAVE_BONUS_CORTES, mapa);
    document.dispatchEvent(new CustomEvent('naregua:estado-alterado'));
  }

  function calcularValorComBonus(corte) {
    const base = Math.max(0, Number(corte.valor || 0));
    const bonus = Number(corte.bonusValor || 0);
    if (!bonus) return base;
    if (corte.bonusTipo === 'fixo') return Math.max(0, base + bonus);
    const pct = Math.min(90, Math.max(-90, bonus));
    return Math.max(0, base * (1 + pct / 100));
  }

  function obterPromocoesBarbeiro(barbeiroId) {
    const mapa = lerJson(CHAVE_PROMOCOES_BARB, {});
    const itens = mapa[normId(barbeiroId)];
    return Array.isArray(itens) ? itens : [];
  }

  function salvarPromocoesBarbeiro(barbeiroId, itens) {
    const mapa = lerJson(CHAVE_PROMOCOES_BARB, {});
    mapa[normId(barbeiroId)] = itens;
    salvarJson(CHAVE_PROMOCOES_BARB, mapa);
  }

  function obterPromocoesClientes(barbeiroId) {
    const mapa = lerJson(CHAVE_PROMO_CLIENTES, {});
    const itens = mapa[normId(barbeiroId)];
    return Array.isArray(itens) ? itens : [];
  }

  function salvarPromocoesClientes(barbeiroId, itens) {
    const mapa = lerJson(CHAVE_PROMO_CLIENTES, {});
    mapa[normId(barbeiroId)] = itens;
    salvarJson(CHAVE_PROMO_CLIENTES, mapa);
  }

  function calcularPrecoPromocional(precoBase, promocoes, servicoId, servicoNome, clienteNome = '', promosCliente = []) {
    const base = Number(precoBase || 30);
    const idNorm = String(servicoId || '').toLowerCase();
    const nomeNorm = String(servicoNome || '').toLowerCase();
    const cliNorm = String(clienteNome || '').trim().toLowerCase();

    const promoCli = cliNorm
      ? promosCliente.find((p) => String(p.cliente || '').trim().toLowerCase() === cliNorm)
      : null;

    if (promoCli) {
      const pct = Math.min(90, Math.max(1, Number(promoCli.descontoPct || 0)));
      return { preco: Math.max(0, base * (1 - pct / 100)), descontoPct: pct, promoTitulo: promoCli.motivo || 'Desconto VIP' };
    }

    const promo = promocoes.find((p) => {
      const alvo = String(p.alvo || '').toLowerCase();
      if (!alvo || alvo === 'todos' || alvo === 'cortes') {
        return (
          alvo !== 'cortes' ||
          idNorm.includes('corte') ||
          nomeNorm.includes('corte') ||
          idNorm.includes('combo')
        );
      }
      return idNorm.includes(alvo) || nomeNorm.includes(alvo);
    });

    if (!promo) return { preco: base, descontoPct: 0, promoTitulo: null };
    const pct = Math.min(90, Math.max(1, Number(promo.descontoPct || 0)));
    return { preco: Math.max(0, base * (1 - pct / 100)), descontoPct: pct, promoTitulo: promo.titulo };
  }

  function formatarMoeda(v) {
    return Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  }

  function obterInfoPlanoBarbeiro(barbeiroId) {
    const contas = window.NaReguaCorpo?.lerContas?.() || [];
    const conta = contas.find(
      (c) => c && c.perfil === 'barbeiro' && normId(c.barbeiroId || c.id) === normId(barbeiroId)
    );
    const agora = Date.now();
    const expiraEm = Number(conta?.expiraEm) || agora + DIAS_VALIDADE * MS_DIA;
    const diasRestantes = Math.max(0, Math.ceil((expiraEm - agora) / MS_DIA));
    return {
      diasRestantes,
      vencimento: new Date(expiraEm).toLocaleDateString('pt-BR'),
      suspensa: diasRestantes <= 0
    };
  }

  function statusPagamentoEfetivo(item, lojaAberta) {
    const raw = item.statusPagamento || 'pendente';
    if (raw === 'pago') return 'pago';
    if (raw === 'nao_pago') return 'nao_pago';
    const mesmoDia =
      item.concluidoEm &&
      new Date(Number(item.concluidoEm)).toDateString() === new Date().toDateString();
    if (!lojaAberta || !mesmoDia) return 'nao_pago';
    return 'pendente';
  }

  function estiloStatus(status) {
    if (status === 'pago') {
      return { label: 'Pago', bg: 'rgba(22, 163, 74, 0.18)', color: '#4ade80', border: 'rgba(74, 222, 128, 0.45)' };
    }
    if (status === 'nao_pago') {
      return { label: 'Não pago', bg: 'rgba(239, 68, 68, 0.18)', color: '#f87171', border: 'rgba(248, 113, 113, 0.45)' };
    }
    return { label: 'Pendente', bg: 'rgba(250, 204, 21, 0.16)', color: '#facc15', border: 'rgba(250, 204, 21, 0.45)' };
  }

  function registrarConclusao(barbeiroId, idsAceitos, promocoes, promosCliente, statusPagamento) {
    const id = normId(barbeiroId);
    const filaCompleta = lerFila();
    const idx = filaCompleta.findIndex((i) => idsAceitos.has(normId(i.barbeiroId)));
    if (idx === -1) return;

    const lista = [...filaCompleta];
    const [removido] = lista.splice(idx, 1);
    salvarFila(lista);

    const calc = calcularPrecoPromocional(
      removido.preco || 30,
      promocoes,
      removido.servicoId,
      removido.servicoNome,
      removido.nome,
      promosCliente
    );

    const planoCli = window.NaReguaFinanceiro?.buscarPlanoPorCliente?.(id, removido.nome, removido.cpf);

    const hist = limparHistoricoMesesAnteriores();
    hist.unshift({
      id: `hist-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      barbeiroId: id,
      clienteId: removido.clienteId,
      clienteNome: removido.nome,
      clienteCpf: removido.cpf || '',
      servicoNome: removido.servicoNome || 'Corte na régua',
      preco: calc.preco,
      descontoPct: calc.descontoPct,
      tipoPlano: planoCli ? 'mensal' : 'avulso',
      concluidoEm: Date.now(),
      statusPagamento: statusPagamento || 'pendente'
    });
    salvarJson(CHAVE_HISTORICO, hist.slice(0, 300));
    renderizarBarbeiro();
    mostrarToast(`Atendimento de ${removido.nome} concluído!`);
  }

  function abrirModalFinalizarAtendimento(barbeiroId, idsAceitos, clienteAtual, promocoes, promosCliente) {
    if (!clienteAtual) return;
    let backdrop = document.getElementById('modalFinalizarCorteBarb');
    if (!backdrop) {
      backdrop = document.createElement('div');
      backdrop.id = 'modalFinalizarCorteBarb';
      backdrop.className = 'modal-conta-backdrop oculto';
      document.body.appendChild(backdrop);
    }

    const calc = calcularPrecoPromocional(
      clienteAtual.preco || 30,
      promocoes,
      clienteAtual.servicoId,
      clienteAtual.servicoNome,
      clienteAtual.nome,
      promosCliente
    );
    const planoCli = window.NaReguaFinanceiro?.buscarPlanoPorCliente?.(barbeiroId, clienteAtual.nome, clienteAtual.cpf);

    backdrop.innerHTML = `
      <div class="modal-conta-card" role="dialog" aria-modal="true" aria-label="Finalizar atendimento">
        <div class="modal-conta-topo">
          <h2>Finalizar atendimento</h2>
          <button type="button" id="btnFecharFinCorteX" class="btn-acao-sm btn-editar">✕</button>
        </div>
        <p style="margin:6px 0 14px;color:var(--texto-secundario);font-size:0.9rem;">
          Cliente: <strong>${escaparHtml(clienteAtual.nome)}</strong>${
            planoCli ? ` <span style="padding:2px 7px;border-radius:999px;font-size:0.72rem;background:rgba(250,204,21,0.18);color:#facc15;border:1px solid rgba(250,204,21,0.45);">⭐ Mensalista</span>` : ''
          }<br/>
          Serviço: ${escaparHtml(clienteAtual.servicoNome || 'Corte na régua')} · <strong>${formatarMoeda(calc.preco)}</strong>${
            calc.descontoPct ? ` <span style="color:#4ade80;">(${calc.descontoPct}% OFF)</span>` : ''
          }
        </p>
        <div class="conta-acoes-stack">
          <button type="button" class="auth-submit" data-fin-status="pago" style="background:rgba(22,163,74,0.22);color:#4ade80;border:1px solid rgba(74,222,128,0.55);">
            🟢 Pago no dia
          </button>
          <button type="button" class="auth-submit" data-fin-status="pendente" style="background:rgba(250,204,21,0.18);color:#facc15;border:1px solid rgba(250,204,21,0.55);">
            🟡 ${planoCli ? 'Lançar no Clube Mensalista (em aberto)' : 'Pendente (combinou pagar depois)'}
          </button>
          <button type="button" class="auth-submit" data-fin-status="nao_pago" style="background:rgba(239,68,68,0.2);color:#f87171;border:1px solid rgba(248,113,113,0.55);">
            🔴 Não pago
          </button>
          <button type="button" id="btnCancelarFinCorte" class="auth-aba">Cancelar</button>
        </div>
      </div>
    `;

    backdrop.classList.remove('oculto');
    const fechar = () => backdrop.classList.add('oculto');
    backdrop.querySelector('#btnFecharFinCorteX')?.addEventListener('click', fechar);
    backdrop.querySelector('#btnCancelarFinCorte')?.addEventListener('click', fechar);
    backdrop.addEventListener('click', (ev) => {
      if (ev.target === backdrop) fechar();
    });

    backdrop.querySelectorAll('[data-fin-status]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const st = btn.dataset.finStatus || 'pendente';
        fechar();
        registrarConclusao(barbeiroId, idsAceitos, promocoes, promosCliente, st);
      });
    });
  }

  function renderizarBannerValidade(plano) {
    if (!plano || (!plano.suspensa && plano.diasRestantes > 5)) return '';
    const corBorda = plano.suspensa ? 'rgba(248,113,113,0.75)' : 'rgba(250,204,21,0.6)';
    const corTexto = plano.suspensa ? '#f87171' : '#facc15';
    const titulo = plano.suspensa
      ? 'Plano vencido — fila bloqueada para novos clientes'
      : `Atenção: o seu plano vence em ${plano.diasRestantes} dia(s)`;

    return `
      <article class="cartao-corpo" style="border-color:${corBorda};padding:12px 14px;">
        <div class="painel-topo" style="flex-wrap:wrap;">
          <div>
            <strong style="color:${corTexto};display:block;">${titulo}</strong>
            <small style="opacity:0.85;">Vencimento: ${plano.vencimento}</small>
          </div>
          <button type="button" id="btnIrPlanoGestao" class="btn-acao-sm btn-editar">Ver plano</button>
        </div>
      </article>
    `;
  }

  function renderizarAbaServicos(servicosCortes, barbeiroId) {
    return `
      <article class="cartao-corpo">
        <div class="painel-topo" style="gap:8px;flex-wrap:wrap;">
          <button type="button" id="btnToggleServicosBarb" class="config-sec-header" style="flex:1;min-width:180px;" aria-expanded="${listaServicosAberta ? 'true' : 'false'}">
            <span>Serviços · ${servicosCortes.length} corte(s)</span>
            <span class="tema-seta ${listaServicosAberta ? 'aberta' : ''}">▾</span>
          </button>
          <button type="button" id="btnAbrirNovoCorte" class="btn-chamar">
            ${formNovoCorteAberto ? '✕ Fechar' : '+ Novo corte'}
          </button>
        </div>

        ${
          formNovoCorteAberto
            ? `
          <form id="formNovoCorteBarb" class="auth-form" style="margin-top:12px;padding:12px;border-radius:12px;border:1px solid var(--borda-suave);background:rgba(255,255,255,0.02);">
            <strong style="font-size:0.95rem;">Criar corte da barbearia (${escaparHtml(barbeiroId)})</strong>
            <label class="auth-campo">
              <span>Nome do corte</span>
              <input type="text" id="novoCorteNome" required placeholder="ex: Degradê navalhado + barba" />
            </label>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
              <label class="auth-campo">
                <span>Valor base (R$)</span>
                <input type="number" id="novoCorteValor" step="0.5" min="0" value="35" required />
              </label>
              <label class="auth-campo">
                <span>Duração (min)</span>
                <input type="number" id="novoCorteMinutos" step="5" min="5" max="240" value="30" required />
              </label>
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
              <label class="auth-campo">
                <span>Tipo bônus</span>
                <select id="novoCorteBonusTipo">
                  <option value="pct">% (desconto/extra)</option>
                  <option value="fixo">Valor fixo (R$)</option>
                </select>
              </label>
              <label class="auth-campo">
                <span>Bônus (negativo = desconto)</span>
                <input type="number" id="novoCorteBonusValor" step="1" min="-90" max="500" value="0" />
              </label>
            </div>
            <div class="fila-card-acoes">
              <button type="submit" class="auth-submit">✓ Confirmar e adicionar</button>
            </div>
          </form>
        `
            : ''
        }

        ${
          listaServicosAberta
            ? `
          <div class="nrb-fila-lista">
            ${
              servicosCortes.length
                ? servicosCortes
                    .map((corte, idx) => {
                      const finalValor = calcularValorComBonus(corte);
                      const temDesconto = Number(corte.bonusValor || 0) < 0;
                      const temBonus = Number(corte.bonusValor || 0) !== 0;
                      const bonusLabel = !temBonus
                        ? 'Sem bônus'
                        : corte.bonusTipo === 'fixo'
                          ? `${Number(corte.bonusValor) > 0 ? '+' : ''}${formatarMoeda(corte.bonusValor)}`
                          : `${Number(corte.bonusValor) > 0 ? '+' : ''}${Number(corte.bonusValor)}%`;
                      const editando = indiceEditandoCorte === idx;

                      return `
                  <div class="nrb-serv-card ${temDesconto ? 'desconto' : ''}" data-serv-idx="${idx}">
                    <div class="nrb-serv-topo">
                      <div style="min-width:0;flex:1;">
                        <div class="nrb-serv-nome">#${idx + 1} · ${escaparHtml(corte.nome)}</div>
                        <div class="nrb-serv-meta">Base: ${formatarMoeda(corte.valor)} · ~${corte.minutos || 30} min · ${bonusLabel}</div>
                      </div>
                      <div class="nrb-serv-valor">
                        <strong>${formatarMoeda(finalValor)}</strong>
                        ${temDesconto ? `<span>Desconto ativo</span>` : ''}
                      </div>
                    </div>
                    ${
                      editando
                        ? `
                      <div class="auth-form" style="margin-top:4px;">
                        <label class="auth-campo">
                          <span>Nome do corte</span>
                          <input type="text" class="serv-nome" value="${escaparHtml(corte.nome)}" />
                        </label>
                        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
                          <label class="auth-campo">
                            <span>Valor (R$)</span>
                            <input type="number" step="0.5" min="0" class="serv-valor" value="${Number(corte.valor || 0)}" />
                          </label>
                          <label class="auth-campo">
                            <span>Duração (min)</span>
                            <input type="number" step="5" min="5" max="240" class="serv-minutos" value="${Number(corte.minutos || 30)}" />
                          </label>
                        </div>
                        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
                          <label class="auth-campo">
                            <span>Tipo bônus</span>
                            <select class="serv-tipo">
                              <option value="pct" ${corte.bonusTipo === 'pct' ? 'selected' : ''}>% (desconto/extra)</option>
                              <option value="fixo" ${corte.bonusTipo === 'fixo' ? 'selected' : ''}>Valor fixo</option>
                            </select>
                          </label>
                          <label class="auth-campo">
                            <span>Bônus (ex: -10)</span>
                            <input type="number" step="1" min="-90" max="500" class="serv-extra" value="${Number(corte.bonusValor || 0)}" />
                          </label>
                        </div>
                        <div class="nrb-fila-acoes">
                          <button type="button" class="btn-chamar btn-salvar-serv" data-idx="${idx}">✓ Confirmar</button>
                          <button type="button" class="btn-acao-sm btn-editar btn-cancelar-serv">Cancelar</button>
                        </div>
                      </div>
                    `
                        : `
                      <div class="nrb-fila-acoes">
                        <button type="button" class="btn-acao-sm btn-editar btn-editar-serv" data-idx="${idx}">Editar</button>
                        <button type="button" class="btn-acao-sm btn-remover btn-excluir-serv" data-idx="${idx}">Excluir</button>
                      </div>
                    `
                    }
                  </div>
                `;
                    })
                    .join('')
                : '<div class="nrb-fila-vazia">Nenhum corte cadastrado. Clique em <strong>+ Novo corte</strong> para criar.</div>'
            }
          </div>
        `
            : ''
        }
      </article>
    `;
  }

  function renderizarRelatorio(historico, barbeiroId, aberta) {
    const id = normId(barbeiroId);
    const doBarbeiro = historico.filter((h) => normId(h.barbeiroId) === id);
    const qtdPlanos = window.NaReguaFinanceiro?.obterClientesPlanos?.(id)?.length || 0;

    const abasHtml = `
      <div class="subabas-barra">
        <button type="button" class="subaba-btn ${subabaRel === 'resumo' ? 'ativa' : ''}" data-rel-aba="resumo">Resumo</button>
        <button type="button" class="subaba-btn ${subabaRel === 'historico' ? 'ativa' : ''}" data-rel-aba="historico">Histórico (${doBarbeiro.length})</button>
        <button type="button" class="subaba-btn ${subabaRel === 'planos' ? 'ativa' : ''}" data-rel-aba="planos">Clube Mensalista (${qtdPlanos})</button>
      </div>
    `;

    if (subabaRel === 'planos' && window.NaReguaFinanceiro?.renderizarAbaPlanos) {
      const bloco = window.NaReguaFinanceiro.renderizarAbaPlanos(id, aberta, renderizarBarbeiro);
      return { html: abasHtml + bloco.html, ligarPlanos: bloco.ligarEventos };
    }

    if (subabaRel === 'historico') {
      const agoraMs = Date.now();
      const limite7d = agoraMs - 7 * MS_DIA;

      const histPeriodo = doBarbeiro.filter((h) => {
        const ts = Number(h.concluidoEm || 0);
        if (!ts) return false;
        if (periodoHist === 'semanal') return ts >= limite7d;
        return true; // 'mensal' já está filtrado para o mês atual
      });

      const histFiltrado = histPeriodo.filter((h) => {
        if (filtroPgtoHist === 'todos') return true;
        return statusPagamentoEfetivo(h, aberta) === filtroPgtoHist;
      });

      return {
        html: `${abasHtml}
          <article class="cartao-corpo">
            <h2>Histórico de atendimentos</h2>
            <p>Verde: Pago · Amarelo: Pendente · Vermelho: Não pago. Reinicia automaticamente todo mês.</p>
            <div class="subfiltros-barra" style="margin-top:10px;">
              <button type="button" class="subfiltro-chip ${periodoHist === 'semanal' ? 'ativo' : ''}" data-rel-hist-per="semanal">Semanal</button>
              <button type="button" class="subfiltro-chip ${periodoHist === 'mensal' ? 'ativo' : ''}" data-rel-hist-per="mensal">Mensal</button>
            </div>
            <div class="subfiltros-barra" style="margin-top:8px;">
              <button type="button" class="subfiltro-chip ${filtroPgtoHist === 'todos' ? 'ativo' : ''}" data-rel-filtro="todos">Todos</button>
              <button type="button" class="subfiltro-chip ${filtroPgtoHist === 'pago' ? 'ativo' : ''}" data-rel-filtro="pago">Pago</button>
              <button type="button" class="subfiltro-chip ${filtroPgtoHist === 'pendente' ? 'ativo' : ''}" data-rel-filtro="pendente">Pendente</button>
              <button type="button" class="subfiltro-chip ${filtroPgtoHist === 'nao_pago' ? 'ativo' : ''}" data-rel-filtro="nao_pago">Não pago</button>
            </div>
            <div class="nrb-fila-lista">
              ${
                histFiltrado.length
                  ? histFiltrado
                      .slice(0, 40)
                      .map((h, idx) => {
                        const stKey = statusPagamentoEfetivo(h, aberta);
                        const st = estiloStatus(stKey);
                        const hId = h.id || `idx-${idx}`;
                        const tagPlano =
                          h.tipoPlano === 'mensal' || h.tipoPlano === 'semanal'
                            ? ' · ⭐ Mensalista'
                            : '';
                        const dataCurta = h.concluidoEm
                          ? new Date(h.concluidoEm).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
                          : '';
                        return `
                    <div class="nrb-fila-row" style="border-color:${st.border};">
                      <div class="nrb-fila-row-topo">
                        <div class="nrb-avatar">${pegarIniciais(h.clienteNome)}</div>
                        <div class="nrb-fila-info">
                          <div class="nrb-fila-nome">${escaparHtml(h.clienteNome)}${tagPlano}</div>
                          <div class="nrb-fila-sub">${dataCurta} · ${escaparHtml(h.servicoNome)}</div>
                        </div>
                        <div class="nrb-fila-preco">
                          <strong>${formatarMoeda(h.preco)}</strong>
                          <span style="color:${st.color};font-weight:700;">${st.label}</span>
                        </div>
                      </div>
                      <div class="nrb-fila-acoes">
                        <button type="button" class="btn-acao-sm" data-set-pag="${hId}" data-status="pago" style="background:rgba(22,163,74,0.18);color:#4ade80;border:1px solid rgba(74,222,128,0.45);">Pago</button>
                        <button type="button" class="btn-acao-sm" data-set-pag="${hId}" data-status="pendente" style="background:rgba(250,204,21,0.16);color:#facc15;border:1px solid rgba(250,204,21,0.45);">Pendente</button>
                        <button type="button" class="btn-acao-sm" data-set-pag="${hId}" data-status="nao_pago" style="background:rgba(239,68,68,0.18);color:#f87171;border:1px solid rgba(248,113,113,0.45);">Não pago</button>
                      </div>
                    </div>
                  `;
                      })
                      .join('')
                  : '<div class="nrb-fila-vazia">Nenhum atendimento neste filtro.</div>'
              }
            </div>
          </article>`,
        ligarPlanos: null
      };
    }

    const resumoHtml = window.NaReguaFinanceiro?.renderizarResumoFinanceiro
      ? window.NaReguaFinanceiro.renderizarResumoFinanceiro(id, periodoRel, aberta, listaResumoAberta)
      : '<article class="cartao-corpo"><p>Carregue financeiro-barbeiro.js para ver o resumo.</p></article>';

    return { html: abasHtml + resumoHtml, ligarPlanos: null };
  }

  function renderizarGestao(barbeiroId, promocoes, promosCliente, aberta) {
    const id = normId(barbeiroId);
    const plano = obterInfoPlanoBarbeiro(id);
    const pausaState = obterEstadoPausa(id);

    return `
      <article class="cartao-corpo" style="padding:12px 14px;">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
          <h2 style="margin:0;font-size:1.05rem;">Minha Barbearia</h2>
          <span style="font-size:0.76rem;font-weight:800;opacity:0.8;">Status ao vivo</span>
        </div>
        <div class="subfiltros-barra" style="margin-top:0;">
          <button type="button" id="btnStatusAberta" class="subfiltro-chip ${aberta && !pausaState.pausada ? 'ativo' : ''}">🟢 Aberta</button>
          <button type="button" id="btnStatusPausa" class="subfiltro-chip ${pausaState.pausada ? 'ativo' : ''}">⏸️ Pausa rápida</button>
          <button type="button" id="btnStatusFechada" class="subfiltro-chip ${!aberta ? 'ativo' : ''}">🔴 Fechada</button>
        </div>
        ${
          pausaState.pausada
            ? `
          <div class="painel-item" style="margin-top:10px;border-color:rgba(250,204,21,0.55);background:rgba(250,204,21,0.08);padding:8px 10px;">
            <strong style="color:#facc15;font-size:0.86rem;">⏸️ Em pausa</strong>
            <span style="font-size:0.82rem;">${escaparHtml(pausaState.motivoPausa || 'Pausa rápida')}</span>
          </div>
        `
            : ''
        }
      </article>

      <div class="subabas-barra">
        <button type="button" class="subaba-btn ${subabaGestao === 'barbearia' ? 'ativa' : ''}" data-ges="barbearia">Minha Barbearia</button>
        <button type="button" class="subaba-btn ${subabaGestao === 'promocoes' ? 'ativa' : ''}" data-ges="promocoes">Promoções (${promocoes.length + promosCliente.length})</button>
        <button type="button" class="subaba-btn ${subabaGestao === 'pix' ? 'ativa' : ''}" data-ges="pix">PIX & Link</button>
      </div>

      ${
        subabaGestao === 'promocoes'
          ? `
        <article class="cartao-corpo">
          <div class="subfiltros-barra" style="margin-bottom:12px;">
            <button type="button" class="subfiltro-chip ${subabaPromo === 'cortes' ? 'ativo' : ''}" data-promo-sub="cortes">Promoção em Cortes (${promocoes.length})</button>
            <button type="button" class="subfiltro-chip ${subabaPromo === 'cliente' ? 'ativo' : ''}" data-promo-sub="cliente">Individual (Cliente) (${promosCliente.length})</button>
          </div>

          ${
            subabaPromo === 'cliente'
              ? `
            <h2>Promoção Individual (Cliente)</h2>
            <p>Aplique um desconto especial apenas para um cliente específico.</p>
            <form id="formAddPromoCliente" class="auth-form" style="margin-top:12px;">
              <label class="auth-campo">
                <span>Nome do cliente</span>
                <input type="text" id="promoClienteNome" required placeholder="ex: João Silva" />
              </label>
              <label class="auth-campo">
                <span>Motivo / descrição</span>
                <input type="text" id="promoClienteMotivo" placeholder="ex: Cliente fiel / Aniversário" />
              </label>
              <label class="auth-campo">
                <span>Desconto (%)</span>
                <input type="number" id="promoClientePct" min="1" max="90" value="20" required />
              </label>
              <button type="submit" class="auth-submit">Salvar desconto individual</button>
            </form>
            <div class="nrb-fila-lista">
              ${
                promosCliente.length
                  ? promosCliente
                      .map(
                        (p) => `
                    <div class="nrb-fila-row" style="border-color:rgba(74,222,128,0.45);">
                      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
                        <strong>${escaparHtml(p.cliente)}</strong>
                        <button type="button" class="btn-acao-sm btn-remover" data-rm-promo-cli="${p.id}">Remover</button>
                      </div>
                      <span style="color:#4ade80;font-size:0.84rem;">${p.descontoPct}% OFF · ${escaparHtml(p.motivo || 'Desconto VIP')}</span>
                    </div>
                  `
                      )
                      .join('')
                  : '<div class="nrb-fila-vazia">Nenhum desconto individual ativo.</div>'
              }
            </div>
          `
              : `
            <h2>Promoções em cortes</h2>
            <p>Crie descontos para aplicar nos serviços de ${escaparHtml(id)}.</p>
            <form id="formAddPromoBarb" class="auth-form" style="margin-top:12px;">
              <label class="auth-campo">
                <span>Nome da promoção</span>
                <input type="text" id="promoTituloBarb" required placeholder="ex: Corte na régua sexta" />
              </label>
              <div class="pix-linha-dupla">
                <label class="auth-campo">
                  <span>Alvo</span>
                  <select id="promoAlvoBarb">
                    <option value="cortes">Cortes e combos</option>
                    <option value="combo">Corte + Barba</option>
                    <option value="barba">Barba</option>
                    <option value="todos">Todos</option>
                  </select>
                </label>
                <label class="auth-campo">
                  <span>Desconto (%)</span>
                  <input type="number" id="promoPctBarb" min="1" max="90" value="15" required />
                </label>
              </div>
              <button type="submit" class="auth-submit">Salvar promoção</button>
            </form>
            <div class="nrb-fila-lista">
              ${
                promocoes.length
                  ? promocoes
                      .map(
                        (p) => `
                    <div class="nrb-fila-row" style="border-color:rgba(74,222,128,0.45);">
                      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
                        <strong>${escaparHtml(p.titulo)}</strong>
                        <button type="button" class="btn-acao-sm btn-remover" data-rm-promo="${p.id}">Remover</button>
                      </div>
                      <span style="color:#4ade80;font-size:0.84rem;">${p.descontoPct}% OFF · Alvo: ${escaparHtml(p.alvo)}</span>
                    </div>
                  `
                      )
                      .join('')
                  : '<div class="nrb-fila-vazia">Nenhuma promoção ativa.</div>'
              }
            </div>
          `
          }
        </article>
      `
          : subabaGestao === 'pix'
            ? `<div id="slot-pix-gestao"></div>`
            : `
        <article class="cartao-corpo">
          <div class="barbeiro-topo">
            <h2 style="margin:0;">Meu Plano</h2>
            <span class="nrb-live-badge ${plano.suspensa ? 'livre' : ''}">${plano.suspensa ? 'Vencido' : 'Ativo'}</span>
          </div>
          <div class="painel-item" style="margin-top:8px;border-color:${plano.diasRestantes <= 5 ? 'rgba(248,113,113,0.6)' : 'rgba(74,222,128,0.45)'};">
            <strong>${plano.suspensa ? 'Plano vencido (0d)' : `${plano.diasRestantes} dia(s) restante(s)`}</strong>
            <span>Vencimento: ${plano.vencimento}</span>
          </div>
        </article>

        <article class="cartao-corpo">
          <h2>ID da Minha Barbearia</h2>
          <p style="margin-top:4px;">Envie este ID ou o link para os clientes encontrarem sua fila na hora.</p>
          <div class="painel-item" style="margin-top:10px;border-color:rgba(229,193,88,0.55);display:grid;gap:10px;">
            <div>
              <small style="opacity:0.78;display:block;">Seu ID exclusivo</small>
              <strong style="font-size:1.25rem;color:#e5c158;letter-spacing:0.4px;">${escaparHtml(id)}</strong>
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
              <button type="button" id="btnCopiarIdBarb" class="btn-chamar">Copiar ID</button>
              <button type="button" id="btnCopiarLinkBarb" class="btn-acao-sm btn-editar">Copiar link</button>
            </div>
          </div>
        </article>

        <article class="cartao-corpo" style="padding:12px 14px;">
          <button
            type="button"
            id="btnToggleMotivosPausa"
            class="config-sec-header"
            style="width:100%;border-bottom:0;padding:4px 0;"
            aria-expanded="${motivosPausaAberto ? 'true' : 'false'}"
          >
            <span style="font-size:0.95rem;color:var(--texto-principal);font-weight:800;">Meus motivos de pausa (${pausaState.motivos.length})</span>
            <span class="tema-seta ${motivosPausaAberto ? 'aberta' : ''}">▾</span>
          </button>

          ${
            motivosPausaAberto
              ? `
            <p style="margin-top:8px;font-size:0.84rem;">Cadastre os motivos que aparecem ao apertar <strong>Pausa rápida</strong>.</p>
            <div class="subfiltros-barra" style="margin-top:10px;">
              ${pausaState.motivos
                .map(
                  (m) => `
                <span class="subfiltro-chip" style="display:inline-flex;align-items:center;gap:6px;">
                  <button type="button" data-aviso-rapido="${escaparHtml(m.id)}" style="background:none;border:0;color:inherit;padding:0;font:inherit;cursor:pointer;">${escaparHtml(m.rotulo)}</button>
                  <button type="button" data-rm-motivo-pausa="${escaparHtml(m.id)}" aria-label="Remover motivo" style="background:none;border:0;color:#f87171;padding:0 2px;font-weight:900;cursor:pointer;">×</button>
                </span>
              `
                )
                .join('')}
            </div>

            <form id="formAddMotivoPausa" class="auth-form" style="margin-top:12px;">
              <label class="auth-campo">
                <span>Nome curto do botão (ex: Almoço)</span>
                <input type="text" id="inputNovoMotivoRotulo" required placeholder="ex: Fui ao banco" />
              </label>
              <label class="auth-campo">
                <span>Mensagem para o cliente</span>
                <input type="text" id="inputNovoMotivoTexto" required placeholder="ex: Volto em 20 minutos, estou no banco." />
              </label>
              <button type="submit" class="auth-submit">+ Salvar motivo de pausa</button>
            </form>

            <form id="formAvisoPersonalizado" class="auth-form" style="margin-top:14px;padding-top:12px;border-top:1px solid var(--borda-suave);">
              <label class="auth-campo">
                <span>Aviso ativo / manual</span>
                <input type="text" id="inputAvisoBarb" value="${escaparHtml(pausaState.motivoPausa || '')}" placeholder="ex: Volto em 20 minutos, estou no almoço" required />
              </label>
              <div class="conta-linha-dupla">
                <button type="submit" class="auth-submit">Pausar com este aviso</button>
                <button type="button" id="btnLimparAvisoBarb" class="auth-aba">Limpar aviso</button>
              </div>
            </form>
          `
              : ''
          }
        </article>
      `
      }
    `;
  }

  function renderizarBarbeiro() {
    const sec = document.getElementById('aba-barbeiro');
    const sessao = window.NaReguaCorpo?.obterSessao?.();
    if (!sec || !sessao || (sessao.perfil !== 'barbeiro' && sessao.perfil !== 'admin')) return;

    const barbeiroId = normId(sessao.barbeiroId || sessao.id || 'barb-1');
    sincronizarBadgeTopo(barbeiroId);

    const statusLoja = window.NaReguaCorpo?.obterStatusLoja?.(barbeiroId);
    const aberta = statusLoja ? statusLoja.aberta !== false : true;
    const cfgApp = window.NaReguaCorpo?.obterConfigApp?.() || {};
    const plano = obterInfoPlanoBarbeiro(barbeiroId);

    // Aceita barbeiroId, id, usuario e nome da barbearia para nunca perder cliente na fila
    const idsAceitos = new Set(
      [sessao.barbeiroId, sessao.id, sessao.usuario, sessao.barbearia]
        .filter(Boolean)
        .map((v) => normId(v))
    );

    const filaCompleta = lerFila();
    const filaBarbeiro = filaCompleta.filter((i) => idsAceitos.has(normId(i.barbeiroId)));
    const historico = limparHistoricoMesesAnteriores();
    const promocoes = obterPromocoesBarbeiro(barbeiroId);
    const promosCliente = obterPromocoesClientes(barbeiroId);
    const servicosCortes = obterServicosCortes(barbeiroId);

    if (catalogoAtivo === 'relatorio') {
      const rel = renderizarRelatorio(historico, barbeiroId, aberta);
      sec.innerHTML = rel.html;

      sec.querySelectorAll('[data-rel-aba]').forEach((btn) => {
        btn.addEventListener('click', () => {
          subabaRel = btn.dataset.relAba || 'resumo';
          renderizarBarbeiro();
        });
      });
      sec.querySelectorAll('[data-rel-per]').forEach((btn) => {
        btn.addEventListener('click', () => {
          periodoRel = btn.dataset.relPer || 'hoje';
          renderizarBarbeiro();
        });
      });
      sec.querySelectorAll('[data-rel-hist-per]').forEach((btn) => {
        btn.addEventListener('click', () => {
          periodoHist = btn.dataset.relHistPer || 'mensal';
          renderizarBarbeiro();
        });
      });
      sec.querySelectorAll('[data-rel-filtro]').forEach((btn) => {
        btn.addEventListener('click', () => {
          filtroPgtoHist = btn.dataset.relFiltro || 'todos';
          renderizarBarbeiro();
        });
      });
      document.getElementById('btnToggleListaResumo')?.addEventListener('click', () => {
        listaResumoAberta = !listaResumoAberta;
        renderizarBarbeiro();
      });
      sec.querySelectorAll('[data-set-pag]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const alvoId = btn.dataset.setPag;
          const novoStatus = btn.dataset.status;
          const lista = lerJson(CHAVE_HISTORICO, []);
          const idx = lista.findIndex((item, i) => (item.id || `idx-${i}`) === alvoId);
          if (idx === -1) return;
          lista[idx] = { ...lista[idx], statusPagamento: novoStatus };
          salvarJson(CHAVE_HISTORICO, lista);
          renderizarBarbeiro();
          mostrarToast('Status atualizado!');
        });
      });
      if (rel.ligarPlanos) rel.ligarPlanos(sec);
      return;
    }

    if (catalogoAtivo === 'gestao') {
      sec.innerHTML = renderizarGestao(barbeiroId, promocoes, promosCliente, aberta);
      if (subabaGestao === 'pix') {
        const slotPixGestao = document.getElementById('slot-pix-gestao');
        if (slotPixGestao) {
          window.NaReguaPix?.renderizarCardConfigBarbeiro?.(slotPixGestao, barbeiroId);
        }
      }

      document.getElementById('btnToggleMotivosPausa')?.addEventListener('click', () => {
        motivosPausaAberto = !motivosPausaAberto;
        renderizarBarbeiro();
      });

      document.getElementById('btnCopiarIdBarb')?.addEventListener('click', async () => {
        const btn = document.getElementById('btnCopiarIdBarb');
        try {
          await navigator.clipboard.writeText(barbeiroId);
          if (btn) btn.textContent = 'Copiado!';
          mostrarToast('ID copiado!');
        } catch (_) {
          if (btn) btn.textContent = 'Erro';
        }
        setTimeout(() => {
          if (btn) btn.textContent = 'Copiar ID';
        }, 1800);
      });

      document.getElementById('btnCopiarLinkBarb')?.addEventListener('click', async () => {
        const btn = document.getElementById('btnCopiarLinkBarb');
        const urlLoja =
          window.NaReguaPix?.construirUrlBarbearia?.(barbeiroId) ||
          `${window.location.origin}${window.location.pathname}?id=${encodeURIComponent(barbeiroId)}`;
        try {
          await navigator.clipboard.writeText(urlLoja);
          if (btn) btn.textContent = 'Link copiado!';
          mostrarToast('Link copiado!');
        } catch (_) {
          if (btn) btn.textContent = 'Erro';
        }
        setTimeout(() => {
          if (btn) btn.textContent = 'Copiar link';
        }, 1800);
      });

      sec.querySelectorAll('[data-ges]').forEach((btn) => {
        btn.addEventListener('click', () => {
          subabaGestao = btn.dataset.ges || 'barbearia';
          renderizarBarbeiro();
        });
      });

      sec.querySelectorAll('[data-promo-sub]').forEach((btn) => {
        btn.addEventListener('click', () => {
          subabaPromo = btn.dataset.promoSub || 'cortes';
          renderizarBarbeiro();
        });
      });

      document.getElementById('btnStatusAberta')?.addEventListener('click', () => {
        salvarEstadoPausa(barbeiroId, { pausada: false, motivoPausa: '' });
        window.NaReguaCorpo?.definirStatusLoja?.(barbeiroId, true);
        renderizarBarbeiro();
        mostrarToast('Barbearia aberta.');
      });

      document.getElementById('btnStatusPausa')?.addEventListener('click', () => {
        abrirModalPausa(barbeiroId);
      });

      document.getElementById('btnStatusFechada')?.addEventListener('click', () => {
        salvarEstadoPausa(barbeiroId, { pausada: false });
        window.NaReguaCorpo?.definirStatusLoja?.(barbeiroId, false);
        renderizarBarbeiro();
        mostrarToast('Barbearia fechada.');
      });

      sec.querySelectorAll('[data-aviso-rapido]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const st = obterEstadoPausa(barbeiroId);
          const msgObj = st.motivos.find((m) => m.id === btn.dataset.avisoRapido);
          const input = document.getElementById('inputAvisoBarb');
          if (msgObj && input) input.value = msgObj.texto;
        });
      });

      sec.querySelectorAll('[data-rm-motivo-pausa]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const idRm = btn.dataset.rmMotivoPausa;
          const st = obterEstadoPausa(barbeiroId);
          salvarEstadoPausa(barbeiroId, {
            motivos: st.motivos.filter((m) => m.id !== idRm)
          });
          renderizarBarbeiro();
        });
      });

      document.getElementById('formAddMotivoPausa')?.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const rotulo = document.getElementById('inputNovoMotivoRotulo')?.value.trim();
        const texto = document.getElementById('inputNovoMotivoTexto')?.value.trim();
        if (!rotulo || !texto) return;
        const st = obterEstadoPausa(barbeiroId);
        salvarEstadoPausa(barbeiroId, {
          motivos: [...st.motivos, { id: `mot-${Date.now()}`, rotulo, texto }]
        });
        renderizarBarbeiro();
        mostrarToast('Motivo salvo!');
      });

      document.getElementById('formAvisoPersonalizado')?.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const texto = document.getElementById('inputAvisoBarb')?.value.trim();
        if (!texto) return;
        salvarEstadoPausa(barbeiroId, { pausada: true, motivoPausa: texto });
        window.NaReguaCabecalho?.renderizar?.();
        window.NaReguaCorpo?.enviarNotificacao?.({
          destinoPerfil: 'todos',
          barbeiroId,
          titulo: 'Barbearia em pausa',
          mensagem: texto,
          tipo: 'padrao'
        });
        renderizarBarbeiro();
        mostrarToast('Aviso de pausa ativado.');
      });

      document.getElementById('btnLimparAvisoBarb')?.addEventListener('click', () => {
        salvarEstadoPausa(barbeiroId, { pausada: false, motivoPausa: '' });
        window.NaReguaCabecalho?.renderizar?.();
        renderizarBarbeiro();
        mostrarToast('Aviso removido.');
      });

      document.getElementById('formAddPromoBarb')?.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const titulo = document.getElementById('promoTituloBarb')?.value.trim();
        const alvo = document.getElementById('promoAlvoBarb')?.value || 'cortes';
        const descontoPct = Math.min(90, Math.max(1, Number(document.getElementById('promoPctBarb')?.value || 15)));
        if (!titulo) return;
        const atual = obterPromocoesBarbeiro(barbeiroId);
        atual.unshift({ id: `promo-${Date.now()}`, titulo, alvo, descontoPct });
        salvarPromocoesBarbeiro(barbeiroId, atual);
        window.NaReguaCorpo?.enviarNotificacao?.({
          destinoPerfil: 'todos',
          barbeiroId,
          titulo: 'Nova promoção!',
          mensagem: `${titulo} — ${descontoPct}% OFF na Na Régua.`,
          tipo: 'promo'
        });
        renderizarBarbeiro();
        mostrarToast('Promoção salva!');
      });

      document.getElementById('formAddPromoCliente')?.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const cliente = document.getElementById('promoClienteNome')?.value.trim();
        const motivo = document.getElementById('promoClienteMotivo')?.value.trim() || 'Desconto VIP';
        const descontoPct = Math.min(90, Math.max(1, Number(document.getElementById('promoClientePct')?.value || 20)));
        if (!cliente) return;
        const atual = obterPromocoesClientes(barbeiroId);
        atual.unshift({ id: `pcli-${Date.now()}`, cliente, motivo, descontoPct });
        salvarPromocoesClientes(barbeiroId, atual);
        renderizarBarbeiro();
        mostrarToast('Desconto individual salvo!');
      });

      sec.querySelectorAll('[data-rm-promo]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const idPromo = btn.dataset.rmPromo;
          salvarPromocoesBarbeiro(
            barbeiroId,
            obterPromocoesBarbeiro(barbeiroId).filter((p) => p.id !== idPromo)
          );
          renderizarBarbeiro();
        });
      });

      sec.querySelectorAll('[data-rm-promo-cli]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const idPromo = btn.dataset.rmPromoCli;
          salvarPromocoesClientes(
            barbeiroId,
            obterPromocoesClientes(barbeiroId).filter((p) => p.id !== idPromo)
          );
          renderizarBarbeiro();
        });
      });
      return;
    }

    const atual = filaBarbeiro[0] || null;
    const proximo = filaBarbeiro.length > 1 ? filaBarbeiro[1] : null;
    const tempoItem = (item) => Math.max(5, Number(item?.minutos || 30));
    const esperaMin = filaBarbeiro.reduce((acc, item) => acc + tempoItem(item), 0);
    const horaPrevista = new Date(Date.now() + esperaMin * 60000).toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit'
    });

    let acumuladoEspera = 0;

    sec.innerHTML = `
      ${renderizarBannerValidade(plano)}
      <div class="subabas-barra">
        <button type="button" class="subaba-btn ${subabaFila === 'operacao' ? 'ativa' : ''}" data-fila="operacao">Operação</button>
        <button type="button" class="subaba-btn ${subabaFila === 'servicos' ? 'ativa' : ''}" data-fila="servicos">Serviços (${servicosCortes.length})</button>
      </div>

      ${
        subabaFila === 'servicos'
          ? renderizarAbaServicos(servicosCortes, barbeiroId)
          : `
        <article class="cartao-corpo">
          <div class="barbeiro-topo">
            <h2 style="margin:0;">Atendimento Atual</h2>
            <span class="subfiltro-chip ativo">${filaBarbeiro.length} na fila</span>
          </div>

          <div class="nrb-hero-cadeira">
            <div class="nrb-hero-topo">
              <span class="nrb-live-badge ${atual ? '' : 'livre'}">
                <span class="nrb-live-dot"></span>
                ${atual ? 'CORTANDO AGORA' : 'CADEIRA LIVRE'}
              </span>
              ${atual && atual.cadeiraNome ? `<span class="subfiltro-chip">${escaparHtml(atual.cadeiraNome)}</span>` : ''}
            </div>
            <div>
              <div class="nrb-hero-nome">${atual ? escaparHtml(atual.nome) : 'Aguardando cliente'}</div>
              <div class="nrb-hero-meta">
                ${atual ? `${escaparHtml(atual.servicoNome || 'Corte na régua')} · ~${tempoItem(atual)} min` : 'A fila está pronta para o próximo atendimento'}
              </div>
            </div>
            ${
              atual
                ? `
              <div class="nrb-hero-acoes">
                <button type="button" id="btnConcluirBarb" class="btn-chamar">✓ Concluir</button>
                <button type="button" id="btnPularBarb" class="btn-acao-sm btn-editar" ${filaBarbeiro.length > 1 ? '' : 'disabled'}>Mover p/ fim</button>
              </div>
            `
                : ''
            }
          </div>

          <div class="nrb-proximo-card">
            <div class="nrb-proximo-esq">
              <div class="nrb-avatar">${proximo ? pegarIniciais(proximo.nome) : '—'}</div>
              <div style="min-width:0;">
                <small style="display:block;color:var(--texto-secundario);font-size:0.72rem;">Próximo da fila</small>
                <strong style="font-size:0.95rem;color:var(--texto-principal);">${proximo ? escaparHtml(proximo.nome) : 'Nenhum'}</strong>
              </div>
            </div>
            <button type="button" id="btnChamarTopo" class="btn-chamar" ${proximo ? '' : 'disabled'}>Chamar</button>
          </div>
        </article>

        <article class="cartao-corpo">
          <div class="barbeiro-topo">
            <h2 style="margin:0;">Clientes Aguardando</h2>
            <span class="fila-card-meta">~${esperaMin} min${cfgApp.mostrarHorarioEstimado !== false ? ` (até ~${horaPrevista})` : ''}</span>
          </div>

          <div class="nrb-fila-lista">
            ${
              filaBarbeiro.length
                ? filaBarbeiro
                    .map((item, i) => {
                      const duracao = tempoItem(item);
                      const esperaDeste = acumuladoEspera;
                      acumuladoEspera += duracao;
                      const calc = calcularPrecoPromocional(
                        item.preco || 30,
                        promocoes,
                        item.servicoId,
                        item.servicoNome,
                        item.nome,
                        promosCliente
                      );
                      const planoCli = window.NaReguaFinanceiro?.buscarPlanoPorCliente?.(barbeiroId, item.nome, item.cpf);
                      return `
                <div class="nrb-fila-row">
                  <div class="nrb-fila-row-topo">
                    <div class="nrb-avatar">${pegarIniciais(item.nome)}</div>
                    <div class="nrb-fila-info">
                      <div class="nrb-fila-nome">
                        <span>#${i + 1} · ${escaparHtml(item.nome)}</span>
                        ${planoCli ? `<span class="subfiltro-chip" style="padding:1px 6px;font-size:0.65rem;background:rgba(250,204,21,0.18);color:#facc15;border:1px solid rgba(250,204,21,0.45);">⭐ Mensalista</span>` : ''}
                      </div>
                      <div class="nrb-fila-sub">
                        ${item.cadeiraNome ? `${escaparHtml(item.cadeiraNome)} · ` : ''}${escaparHtml(item.servicoNome || 'Corte na régua')} · ~${duracao} min
                      </div>
                    </div>
                    <div class="nrb-fila-preco">
                      <strong>${formatarMoeda(calc.preco)}</strong>
                      <span>${calc.descontoPct ? `${calc.descontoPct}% OFF` : `~${esperaDeste} min`}</span>
                    </div>
                  </div>
                  <div class="nrb-fila-acoes">
                    <button type="button" class="btn-acao-sm btn-editar" data-editar="${item.clienteId}">Editar</button>
                    <button type="button" class="btn-acao-sm btn-remover" data-remover="${item.clienteId}">Remover</button>
                  </div>
                </div>
              `;
                    })
                    .join('')
                : '<div class="nrb-fila-vazia">Nenhum cliente aguardando na fila agora.</div>'
            }
          </div>
        </article>
      `
      }
    `;

    document.getElementById('btnIrPlanoGestao')?.addEventListener('click', () => {
      catalogoAtivo = 'gestao';
      subabaGestao = 'barbearia';
      renderizarBarbeiro();
    });

    sec.querySelectorAll('[data-fila]').forEach((btn) => {
      btn.addEventListener('click', () => {
        subabaFila = btn.dataset.fila || 'operacao';
        indiceEditandoCorte = null;
        renderizarBarbeiro();
      });
    });

    document.getElementById('btnToggleServicosBarb')?.addEventListener('click', () => {
      listaServicosAberta = !listaServicosAberta;
      renderizarBarbeiro();
    });

    document.getElementById('btnAbrirNovoCorte')?.addEventListener('click', () => {
      formNovoCorteAberto = !formNovoCorteAberto;
      listaServicosAberta = true;
      renderizarBarbeiro();
    });

    document.getElementById('formNovoCorteBarb')?.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const nome = document.getElementById('novoCorteNome')?.value.trim();
      if (!nome) return;
      const valor = Math.max(0, Number(document.getElementById('novoCorteValor')?.value || 0));
      const minutos = Math.max(5, Number(document.getElementById('novoCorteMinutos')?.value || 30));
      const bonusTipo = document.getElementById('novoCorteBonusTipo')?.value === 'fixo' ? 'fixo' : 'pct';
      const bonusValor = Number(document.getElementById('novoCorteBonusValor')?.value || 0);

      const atualLista = obterServicosCortes(barbeiroId);
      atualLista.push({ id: `corte-${Date.now()}`, nome, valor, minutos, bonusTipo, bonusValor });
      salvarServicosCortes(atualLista, barbeiroId);
      formNovoCorteAberto = false;
      renderizarBarbeiro();
      mostrarToast('Corte adicionado!');
    });

    sec.querySelectorAll('.btn-editar-serv').forEach((btn) => {
      btn.addEventListener('click', () => {
        indiceEditandoCorte = Number(btn.dataset.idx);
        renderizarBarbeiro();
      });
    });

    sec.querySelectorAll('.btn-cancelar-serv').forEach((btn) => {
      btn.addEventListener('click', () => {
        indiceEditandoCorte = null;
        renderizarBarbeiro();
      });
    });

    sec.querySelectorAll('.btn-salvar-serv').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.idx);
        const card = sec.querySelector(`[data-serv-idx="${idx}"]`);
        if (!card) return;
        const atualLista = obterServicosCortes(barbeiroId);
        if (!atualLista[idx]) return;

        atualLista[idx] = {
          ...atualLista[idx],
          nome: card.querySelector('.serv-nome')?.value.trim() || atualLista[idx].nome,
          valor: Math.max(0, Number(card.querySelector('.serv-valor')?.value || 0)),
          minutos: Math.max(5, Number(card.querySelector('.serv-minutos')?.value || atualLista[idx].minutos || 30)),
          bonusTipo: card.querySelector('.serv-tipo')?.value === 'fixo' ? 'fixo' : 'pct',
          bonusValor: Number(card.querySelector('.serv-extra')?.value || 0)
        };
        salvarServicosCortes(atualLista, barbeiroId);
        indiceEditandoCorte = null;
        renderizarBarbeiro();
        mostrarToast('Corte atualizado!');
      });
    });

    sec.querySelectorAll('.btn-excluir-serv').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.idx);
        const atualLista = obterServicosCortes(barbeiroId);
        const alvo = atualLista[idx];
        if (!alvo || !window.confirm(`Excluir o corte "${alvo.nome}"?`)) return;
        atualLista.splice(idx, 1);
        salvarServicosCortes(atualLista, barbeiroId);
        indiceEditandoCorte = null;
        renderizarBarbeiro();
        mostrarToast('Corte excluído.');
      });
    });

    document.getElementById('btnConcluirBarb')?.addEventListener('click', () => {
      abrirModalFinalizarAtendimento(barbeiroId, idsAceitos, atual, promocoes, promosCliente);
    });

    document.getElementById('btnPularBarb')?.addEventListener('click', () => {
      if (!bloquearCliqueDuplo()) return;
      const lista = lerFila();
      const idxs = lista
        .map((i, k) => (idsAceitos.has(normId(i.barbeiroId)) ? k : -1))
        .filter((k) => k !== -1);
      if (idxs.length < 2) return;
      const [item] = lista.splice(idxs[0], 1);
      lista.splice(idxs[idxs.length - 1], 0, item);
      salvarFila(lista);
      renderizarBarbeiro();
      mostrarToast('Cliente movido para o fim da fila.');
    });

    document.getElementById('btnChamarTopo')?.addEventListener('click', () => {
      abrirModalFinalizarAtendimento(barbeiroId, idsAceitos, atual, promocoes, promosCliente);
    });

    sec.querySelectorAll('[data-editar]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const lista = lerFila();
        const alvo = lista.find((i) => i.clienteId === btn.dataset.editar);
        if (!alvo) return;
        const novoNome = window.prompt('Editar nome do cliente:', alvo.nome);
        if (!novoNome || !novoNome.trim()) return;
        alvo.nome = novoNome.trim();
        salvarFila(lista);
        renderizarBarbeiro();
        mostrarToast('Nome atualizado!');
      });
    });

    sec.querySelectorAll('[data-remover]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (cfgApp.confirmarRemoverFila !== false && !window.confirm('Remover este cliente da fila?')) return;
        salvarFila(lerFila().filter((i) => i.clienteId !== btn.dataset.remover));
        renderizarBarbeiro();
        mostrarToast('Cliente removido da fila.');
      });
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', renderizarBarbeiro);
  } else {
    renderizarBarbeiro();
  }
  document.addEventListener('naregua:sessao-alterada', renderizarBarbeiro);
  document.addEventListener(EVENTO_FILA, renderizarBarbeiro);
  document.addEventListener('naregua:estado-alterado', renderizarBarbeiro);
  window.addEventListener('storage', (ev) => {
    if (ev.key === CHAVE_FILA || ev.key === CHAVE_PAUSA_BARB || ev.key === CHAVE_HISTORICO) {
      renderizarBarbeiro();
    }
  });

  window.NaReguaBarbeiro = {
    renderizar: renderizarBarbeiro,
    obterServicosCortes,
    obterBonusCortes: obterServicosCortes,
    obterEstadoPausa,
    definirCatalogo: (cat) => {
      catalogoAtivo = ['fila', 'relatorio', 'gestao'].includes(cat) ? cat : 'fila';
      renderizarBarbeiro();
    }
  };
})();