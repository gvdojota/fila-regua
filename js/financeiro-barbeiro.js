(function () {
  const CHAVE_PLANOS = 'naregua_clientes_planos_v1';
  const CHAVE_HISTORICO = 'naregua_historico_barbeiro_v2';
  const CHAVE_ALERTAS_ENVIADOS = 'naregua_alertas_plano_enviados_v1';
  const MS_DIA = 24 * 60 * 60 * 1000;

  const DIAS_SEMANA = [
    { valor: 0, nome: 'Domingo' },
    { valor: 1, nome: 'Segunda' },
    { valor: 2, nome: 'Terça' },
    { valor: 3, nome: 'Quarta' },
    { valor: 4, nome: 'Quinta' },
    { valor: 5, nome: 'Sexta' },
    { valor: 6, nome: 'Sábado' }
  ];

  let formNovoAberto = false;
  let filtroTipo = 'todos';
  let clienteExpandidoId = null;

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

  function normId(v) {
    return String(v || 'barb-1').trim().toLowerCase() || 'barb-1';
  }

  function normNome(v) {
    return String(v || '').trim().toLowerCase();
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

  function formatarMoeda(v) {
    return Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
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

  function gerarLinkCobrancaWpp(plano, barbeiroId) {
    const digitos = String(plano.whatsapp || '').replace(/\D/g, '');
    if (!digitos) return '';
    const fone = digitos.startsWith('55') ? digitos : `55${digitos}`;
    const pix = window.NaReguaPix?.obterPix?.(barbeiroId);
    const chaveTxt = pix?.chave ? `\nPIX (${pix.recebedor}): ${pix.chave}` : '';
    const msg = `Fala ${plano.nome}! Passando para lembrar do seu acerto (${plano.tipo}) na barbearia.\nSaldo em aberto: ${formatarMoeda(plano.totalPendente)} (${plano.pendentes.length} corte(s)).${chaveTxt}`;
    return `https://wa.me/${fone}?text=${encodeURIComponent(msg)}`;
  }

  function obterClientesPlanos(barbeiroId) {
    const id = normId(barbeiroId);
    const mapa = lerJson(CHAVE_PLANOS, {});
    const lista = mapa[id];
    return Array.isArray(lista) ? lista : [];
  }

  function salvarClientesPlanos(barbeiroId, lista) {
    const id = normId(barbeiroId);
    const mapa = lerJson(CHAVE_PLANOS, {});
    mapa[id] = Array.isArray(lista) ? lista : [];
    salvarJson(CHAVE_PLANOS, mapa);
    document.dispatchEvent(new CustomEvent('naregua:estado-alterado'));
  }

  function obterHistorico(barbeiroId) {
    const id = normId(barbeiroId);
    const todos = lerJson(CHAVE_HISTORICO, []);
    return (Array.isArray(todos) ? todos : []).filter((h) => normId(h.barbeiroId) === id);
  }

  function salvarHistoricoCompleto(lista) {
    salvarJson(CHAVE_HISTORICO, (Array.isArray(lista) ? lista : []).slice(0, 300));
    document.dispatchEvent(new CustomEvent('naregua:estado-alterado'));
  }

  function buscarPlanoPorCliente(barbeiroId, nomeCliente) {
    const alvo = normNome(nomeCliente);
    if (!alvo) return null;
    const planos = obterClientesPlanos(barbeiroId);
    return planos.find((p) => normNome(p.nome) === alvo) || null;
  }

  function statusEfetivo(item, aberta) {
    const raw = item.statusPagamento || 'pendente';
    if (raw === 'pago') return 'pago';
    if (raw === 'nao_pago') return 'nao_pago';
    const mesmoDia =
      item.concluidoEm &&
      new Date(Number(item.concluidoEm)).toDateString() === new Date().toDateString();
    if (!aberta || !mesmoDia) return 'nao_pago';
    return 'pendente';
  }

  function calcularProximoVencimento(plano) {
    const hoje = new Date();
    const baseHoje = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());

    if (plano.tipo === 'semanal') {
      const diaAlvo = Number.isInteger(Number(plano.diaSemana)) ? Number(plano.diaSemana) : 5;
      let diff = (diaAlvo - baseHoje.getDay() + 7) % 7;
      const prox = new Date(baseHoje.getTime() + diff * MS_DIA);
      const nomeDia = DIAS_SEMANA.find((d) => d.valor === diaAlvo)?.nome || 'Sexta';
      return {
        data: prox,
        diasRestantes: diff,
        label: `Toda ${nomeDia} (${prox.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })})`
      };
    }

    const diaMes = Math.min(31, Math.max(1, Number(plano.diaVencimento || 5)));
    const ultimoDiaMesAtual = new Date(baseHoje.getFullYear(), baseHoje.getMonth() + 1, 0).getDate();
    let prox = new Date(baseHoje.getFullYear(), baseHoje.getMonth(), Math.min(diaMes, ultimoDiaMesAtual));

    if (prox < baseHoje) {
      const ultimoDiaProxMes = new Date(baseHoje.getFullYear(), baseHoje.getMonth() + 2, 0).getDate();
      prox = new Date(baseHoje.getFullYear(), baseHoje.getMonth() + 1, Math.min(diaMes, ultimoDiaProxMes));
    }

    const diasRestantes = Math.round((prox.getTime() - baseHoje.getTime()) / MS_DIA);
    return {
      data: prox,
      diasRestantes,
      label: `Dia ${String(diaMes).padStart(2, '0')} (${prox.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })})`
    };
  }

  function obterResumoCliente(barbeiroId, nomeCliente, aberta = true) {
    const id = normId(barbeiroId);
    const plano = buscarPlanoPorCliente(id, nomeCliente);
    if (!plano) return null;

    const historico = obterHistorico(id);
    const cortesCli = historico.filter((h) => normNome(h.clienteNome) === normNome(plano.nome));
    const pendentes = cortesCli.filter((h) => statusEfetivo(h, aberta) !== 'pago');
    const pagos = cortesCli.filter((h) => statusEfetivo(h, aberta) === 'pago');
    const totalPendente = pendentes.reduce((acc, i) => acc + Number(i.preco || 0), 0);
    const totalPago = pagos.reduce((acc, i) => acc + Number(i.preco || 0), 0);
    const totalAcumulado = totalPendente + totalPago;
    const vencimento = calcularProximoVencimento(plano);

    return {
      ...plano,
      cortesCli,
      pendentes,
      pagos,
      totalPendente,
      totalPago,
      totalAcumulado,
      vencimento,
      emAlerta5Dias: totalPendente > 0 && vencimento.diasRestantes <= 5
    };
  }

  function verificarAlertasVencimento(barbeiroId, aberta = true) {
    const id = normId(barbeiroId);
    const planos = obterClientesPlanos(id);
    if (!planos.length) return;

    const hojeChave = new Date().toISOString().slice(0, 10);
    const enviados = lerJson(CHAVE_ALERTAS_ENVIADOS, {});
    let alterou = false;

    planos.forEach((p) => {
      const resumo = obterResumoCliente(id, p.nome, aberta);
      if (!resumo || !resumo.emAlerta5Dias) return;

      const chaveUnica = `${id}_${p.id}_${hojeChave}`;
      if (enviados[chaveUnica]) return;

      const textoDias =
        resumo.vencimento.diasRestantes === 0
          ? 'vence HOJE'
          : `faltam ${resumo.vencimento.diasRestantes} dia(s)`;

      const valorFmt = formatarMoeda(resumo.totalPendente);

      window.NaReguaCorpo?.enviarNotificacao?.({
        destinoPerfil: 'barbeiro',
        barbeiroId: id,
        titulo: `⏰ Cobrança ${resumo.tipo}: ${resumo.nome}`,
        mensagem: `${textoDias} (${resumo.vencimento.label}). Saldo em aberto: ${valorFmt} (${resumo.pendentes.length} corte(s)).`,
        tipo: 'padrao'
      });

      window.NaReguaCorpo?.enviarNotificacao?.({
        destinoPerfil: 'cliente',
        destinoUsuario: resumo.usuario || normNome(resumo.nome),
        barbeiroId: id,
        titulo: `⏰ Lembrete de pagamento (${resumo.tipo})`,
        mensagem: `${textoDias} para o acerto na barbearia (${resumo.vencimento.label}). Total em aberto: ${valorFmt}.`,
        tipo: 'padrao'
      });

      enviados[chaveUnica] = Date.now();
      alterou = true;
    });

    if (alterou) salvarJson(CHAVE_ALERTAS_ENVIADOS, enviados);
  }

  function calcularResumoFinanceiro(barbeiroId, periodo, aberta) {
    const agora = Date.now();
    const dias = periodo === 'mensal' ? 30 : periodo === '7d' ? 7 : 1;
    const corteMs = agora - dias * MS_DIA;

    const doBarbeiro = obterHistorico(barbeiroId);
    const noPeriodo = doBarbeiro.filter((h) => {
      const ts = Number(h.concluidoEm || 0);
      if (!ts) return false;
      return periodo === 'hoje'
        ? new Date(ts).toDateString() === new Date(agora).toDateString()
        : ts >= corteMs;
    });

    let totalPago = 0;
    let totalAReceber = 0;
    let totalReferenciaPlano = 0;
    let qtdCortesPlano = 0;
    let totalGeral = 0;

    noPeriodo.forEach((h) => {
      const valor = Number(h.preco || 0);
      const st = statusEfetivo(h, aberta);
      totalGeral += valor;

      if (h.tipoPlano === 'mensal' || h.tipoPlano === 'semanal') {
        qtdCortesPlano += 1;
        totalReferenciaPlano += valor;
      }

      if (st === 'pago') {
        totalPago += valor;
      } else {
        totalAReceber += valor;
      }
    });

    const ticketMedio = noPeriodo.length ? totalGeral / noPeriodo.length : 0;

    return {
      noPeriodo,
      totalCortes: noPeriodo.length,
      totalPago,
      totalAReceber,
      totalReferenciaPlano,
      qtdCortesPlano,
      ticketMedio
    };
  }

  function renderizarResumoFinanceiro(barbeiroId, periodo, aberta, listaResumoAberta) {
    verificarAlertasVencimento(barbeiroId, aberta);
    const r = calcularResumoFinanceiro(barbeiroId, periodo, aberta);

    const estiloBadge = (st) => {
      if (st === 'pago') {
        return { label: 'Pago', bg: 'rgba(22,163,74,0.18)', color: '#4ade80', border: 'rgba(74,222,128,0.45)' };
      }
      if (st === 'nao_pago') {
        return { label: 'Não pago', bg: 'rgba(239,68,68,0.18)', color: '#f87171', border: 'rgba(248,113,113,0.45)' };
      }
      return { label: 'Pendente', bg: 'rgba(250,204,21,0.16)', color: '#facc15', border: 'rgba(250,204,21,0.45)' };
    };

    return `
      <article class="cartao-corpo">
        <div class="subfiltros-barra" style="margin-bottom:10px;">
          <button type="button" class="subfiltro-chip ${periodo === 'hoje' ? 'ativo' : ''}" data-rel-per="hoje">Hoje</button>
          <button type="button" class="subfiltro-chip ${periodo === '7d' ? 'ativo' : ''}" data-rel-per="7d">7 dias</button>
          <button type="button" class="subfiltro-chip ${periodo === 'mensal' ? 'ativo' : ''}" data-rel-per="mensal">Mensal</button>
        </div>

        <h2 style="margin:0;">Resumo Financeiro</h2>

        <div class="nrb-kpi-grid">
          <div class="nrb-kpi-card verde">
            <small>Entrou no caixa</small>
            <strong>${formatarMoeda(r.totalPago)}</strong>
          </div>
          <div class="nrb-kpi-card amarelo">
            <small>A receber (em aberto)</small>
            <strong>${formatarMoeda(r.totalAReceber)}</strong>
          </div>
          <div class="nrb-kpi-card">
            <small>Acumulado (Planos)</small>
            <strong>${r.qtdCortesPlano} · ${formatarMoeda(r.totalReferenciaPlano)}</strong>
          </div>
          <div class="nrb-kpi-card">
            <small>Ticket médio</small>
            <strong>${formatarMoeda(r.ticketMedio)} (${r.totalCortes})</strong>
          </div>
        </div>

        <button type="button" id="btnToggleListaResumo" class="config-sec-header" style="margin-top:14px;">
          <span>Cortes do período (${r.noPeriodo.length})</span>
          <span class="tema-seta ${listaResumoAberta ? 'aberta' : ''}">▾</span>
        </button>

        ${
          listaResumoAberta
            ? `
          <div class="nrb-fila-lista">
            ${
              r.noPeriodo.length
                ? r.noPeriodo
                    .slice(0, 25)
                    .map((h) => {
                      const st = estiloBadge(statusEfetivo(h, aberta));
                      const tagPlano =
                        h.tipoPlano === 'mensal'
                          ? ' · Mensal'
                          : h.tipoPlano === 'semanal'
                            ? ' · Semanal'
                            : '';
                      return `
                  <div class="nrb-fila-row" style="border-color:${st.border};">
                    <div class="nrb-fila-row-topo">
                      <div class="nrb-avatar">${pegarIniciais(h.clienteNome)}</div>
                      <div class="nrb-fila-info">
                        <div class="nrb-fila-nome">
                          <span>${escaparHtml(h.clienteNome)}${tagPlano}</span>
                        </div>
                        <div class="nrb-fila-sub">${escaparHtml(h.servicoNome)}</div>
                      </div>
                      <div class="nrb-fila-preco">
                        <strong>${formatarMoeda(h.preco)}</strong>
                        <span style="color:${st.color};font-weight:700;">${st.label}</span>
                      </div>
                    </div>
                  </div>
                `;
                    })
                    .join('')
                : '<div class="nrb-fila-vazia">Sem atendimentos registrados neste período.</div>'
            }
          </div>
        `
            : ''
        }
      </article>
    `;
  }

  function renderizarAbaPlanos(barbeiroId, aberta, aoAtualizar) {
    verificarAlertasVencimento(barbeiroId, aberta);
    const planos = obterClientesPlanos(barbeiroId);
    const enriquecidos = planos.map((p) => obterResumoCliente(barbeiroId, p.nome, aberta)).filter(Boolean);

    const filtrados = enriquecidos.filter((p) => {
      if (filtroTipo === 'mensal') return p.tipo === 'mensal';
      if (filtroTipo === 'semanal') return p.tipo === 'semanal';
      if (filtroTipo === 'pendentes') return p.totalPendente > 0;
      return true;
    });

    const totalEmAbertoGeral = enriquecidos.reduce((acc, p) => acc + p.totalPendente, 0);

    const html = `
      <article class="cartao-corpo">
        <div class="painel-topo" style="gap:8px;flex-wrap:wrap;">
          <div>
            <h2 style="margin:0;">Clientes Mensal / Semanal</h2>
            <small style="opacity:0.8;">${planos.length} cadastrado(s) · Em aberto: <strong style="color:#facc15;">${formatarMoeda(totalEmAbertoGeral)}</strong></small>
          </div>
          <button type="button" id="btnToggleNovoPlano" class="btn-chamar">
            ${formNovoAberto ? '✕ Fechar' : '+ Adicionar'}
          </button>
        </div>

        ${
          formNovoAberto
            ? `
          <form id="formNovoClientePlano" class="auth-form" style="margin-top:12px;padding:12px;border-radius:12px;border:1px solid var(--borda-suave);background:rgba(255,255,255,0.02);">
            <p style="margin:0 0 8px;font-size:0.82rem;opacity:0.85;">
              O valor é <strong>acumulativo</strong>: cada corte concluído entra automático na conta do cliente, e o app avisa quando faltar <strong>5 dias</strong> para o pagamento.
            </p>
            <label class="auth-campo">
              <span>Nome do cliente (igual ao cadastro/fila)</span>
              <input type="text" id="planoCliNome" required placeholder="ex: Gustavo" />
            </label>
            <label class="auth-campo">
              <span>Frequência de acerto</span>
              <select id="planoCliTipo">
                <option value="mensal">Mensal (acumula no mês)</option>
                <option value="semanal">Semanal (acumula na semana)</option>
              </select>
            </label>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
              <label class="auth-campo">
                <span>WhatsApp (opcional)</span>
                <input type="text" id="planoCliWpp" placeholder="(21) 99999-9999" />
              </label>
              <label class="auth-campo" id="wrapDiaMensal">
                <span>Dia de pagamento (1 a 31)</span>
                <input type="number" id="planoCliDiaMensal" min="1" max="31" value="5" />
              </label>
              <label class="auth-campo oculto" id="wrapDiaSemanal">
                <span>Dia do pagamento (semanal)</span>
                <select id="planoCliDiaSemanal">
                  ${DIAS_SEMANA.map((d) => `<option value="${d.valor}" ${d.valor === 5 ? 'selected' : ''}>${d.nome}</option>`).join('')}
                </select>
              </label>
            </div>
            <button type="submit" class="auth-submit">✓ Salvar cliente</button>
          </form>
        `
            : ''
        }

        <div class="subfiltros-barra" style="margin-top:12px;">
          <button type="button" class="subfiltro-chip ${filtroTipo === 'todos' ? 'ativo' : ''}" data-fin-filtro="todos">Todos</button>
          <button type="button" class="subfiltro-chip ${filtroTipo === 'mensal' ? 'ativo' : ''}" data-fin-filtro="mensal">Mensal</button>
          <button type="button" class="subfiltro-chip ${filtroTipo === 'semanal' ? 'ativo' : ''}" data-fin-filtro="semanal">Semanal</button>
          <button type="button" class="subfiltro-chip ${filtroTipo === 'pendentes' ? 'ativo' : ''}" data-fin-filtro="pendentes">Com pendência</button>
        </div>

        <div class="nrb-fila-lista">
          ${
            filtrados.length
              ? filtrados
                  .map((p) => {
                    const aberto = clienteExpandidoId === p.id;
                    const classeStatus = p.emAlerta5Dias
                      ? 'alerta'
                      : p.totalPendente > 0
                        ? 'pendente'
                        : 'emdia';
                    const txtDias =
                      p.vencimento.diasRestantes === 0
                        ? 'Vence HOJE'
                        : `Faltam ${p.vencimento.diasRestantes} dia(s)`;
                    const temPendentes = p.pendentes.length > 0;
                    const linkWpp = temPendentes ? gerarLinkCobrancaWpp(p, barbeiroId) : '';
                    const classeAcoes = !temPendentes
                      ? 'sem-quitar'
                      : linkWpp
                        ? 'com-wpp'
                        : '';
                    return `
                <div class="nrb-plano-card ${classeStatus}">
                  <div class="nrb-plano-topo">
                    <div class="nrb-avatar">${pegarIniciais(p.nome)}</div>
                    <div class="nrb-plano-info">
                      <div class="nrb-plano-nome">
                        <span>${escaparHtml(p.nome)}</span>
                        <span class="subfiltro-chip" style="padding:1px 7px;font-size:0.66rem;text-transform:capitalize;">${escaparHtml(p.tipo)}</span>
                        ${
                          p.emAlerta5Dias
                            ? `<span style="font-size:0.66rem;padding:1px 7px;border-radius:999px;background:rgba(239,68,68,0.2);color:#f87171;font-weight:800;">⏰ ${txtDias}</span>`
                            : ''
                        }
                      </div>
                      <div class="nrb-plano-sub">
                        ${p.cortesCli.length} corte(s) · Acumulado: ${formatarMoeda(p.totalAcumulado)} · Acerto: ${p.vencimento.label}
                      </div>
                    </div>
                    <div class="nrb-plano-valor">
                      <strong style="color:${p.totalPendente > 0 ? '#facc15' : '#4ade80'};">
                        ${p.totalPendente > 0 ? formatarMoeda(p.totalPendente) : 'Em dia'}
                      </strong>
                      <span>${p.totalPendente > 0 ? 'em aberto' : `pago ${formatarMoeda(p.totalPago)}`}</span>
                    </div>
                  </div>

                  <div class="nrb-plano-acoes ${classeAcoes}">
                    <button type="button" class="btn-acao-sm btn-editar" data-fin-expandir="${escaparHtml(p.id)}">
                      ${aberto ? 'Ocultar' : `Histórico (${p.cortesCli.length})`}
                    </button>
                    ${
                      temPendentes
                        ? `<button type="button" class="btn-acao-sm" data-fin-quitar="${escaparHtml(p.nome)}" style="background:rgba(22,163,74,0.2);color:#4ade80;border:1px solid rgba(74,222,128,0.5);">✓ Quitar</button>`
                        : ''
                    }
                    ${
                      linkWpp
                        ? `<a href="${escaparHtml(linkWpp)}" target="_blank" rel="noopener" class="btn-acao-sm nrb-btn-wpp" style="text-align:center;text-decoration:none;">💬 Cobrar</a>`
                        : ''
                    }
                    <button type="button" class="btn-acao-sm btn-remover" data-fin-rm="${escaparHtml(p.id)}">Remover</button>
                  </div>

                  ${
                    aberto
                      ? `
                    <div class="nrb-plano-hist">
                      ${
                        p.cortesCli.length
                          ? p.cortesCli
                              .slice(0, 20)
                              .map((h) => {
                                const st = statusEfetivo(h, aberta);
                                const dataStr = h.concluidoEm
                                  ? new Date(Number(h.concluidoEm)).toLocaleDateString('pt-BR')
                                  : '--/--';
                                return `
                          <div class="nrb-plano-hist-row">
                            <div>
                              <strong>${dataStr}</strong> · ${escaparHtml(h.servicoNome)} (${formatarMoeda(h.preco)})
                            </div>
                            ${
                              st === 'pago'
                                ? `<span style="color:#4ade80;font-weight:700;">Pago</span>`
                                : `<button type="button" class="btn-acao-sm" data-fin-pagar-item="${escaparHtml(h.id)}" style="background:rgba(250,204,21,0.18);color:#facc15;border:1px solid rgba(250,204,21,0.5);">Marcar pago</button>`
                            }
                          </div>
                        `;
                              })
                              .join('')
                          : '<span style="font-size:0.82rem;opacity:0.8;">Nenhum corte registrado para este cliente ainda.</span>'
                      }
                    </div>
                  `
                      : ''
                  }
                </div>
              `;
                  })
                  .join('')
              : '<div class="nrb-fila-vazia">Nenhum cliente mensal/semanal neste filtro.</div>'
          }
        </div>
      </article>
    `;

    return {
      html,
      ligarEventos: (container) => {
        container.querySelector('#btnToggleNovoPlano')?.addEventListener('click', () => {
          formNovoAberto = !formNovoAberto;
          aoAtualizar();
        });

        const selTipo = container.querySelector('#planoCliTipo');
        const wrapMensal = container.querySelector('#wrapDiaMensal');
        const wrapSemanal = container.querySelector('#wrapDiaSemanal');
        selTipo?.addEventListener('change', () => {
          const ehSem = selTipo.value === 'semanal';
          wrapMensal?.classList.toggle('oculto', ehSem);
          wrapSemanal?.classList.toggle('oculto', !ehSem);
        });

        container.querySelector('#formNovoClientePlano')?.addEventListener('submit', (ev) => {
          ev.preventDefault();
          const nome = container.querySelector('#planoCliNome')?.value.trim();
          const tipo = container.querySelector('#planoCliTipo')?.value === 'semanal' ? 'semanal' : 'mensal';
          const whatsapp = container.querySelector('#planoCliWpp')?.value.trim() || '';
          const diaVencimento = Math.min(31, Math.max(1, Number(container.querySelector('#planoCliDiaMensal')?.value || 5)));
          const diaSemana = Number(container.querySelector('#planoCliDiaSemanal')?.value ?? 5);
          if (!nome) return;

          const atual = obterClientesPlanos(barbeiroId);
          atual.unshift({
            id: `plano-${Date.now()}`,
            nome,
            tipo,
            whatsapp,
            diaVencimento,
            diaSemana,
            criadoEm: Date.now()
          });
          salvarClientesPlanos(barbeiroId, atual);
          formNovoAberto = false;
          aoAtualizar();
          mostrarToast(`Cliente "${nome}" salvo!`);
        });

        container.querySelectorAll('[data-fin-filtro]').forEach((btn) => {
          btn.addEventListener('click', () => {
            filtroTipo = btn.dataset.finFiltro || 'todos';
            aoAtualizar();
          });
        });

        container.querySelectorAll('[data-fin-expandir]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const id = btn.dataset.finExpandir;
            clienteExpandidoId = clienteExpandidoId === id ? null : id;
            aoAtualizar();
          });
        });

        container.querySelectorAll('[data-fin-rm]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const idRm = btn.dataset.finRm;
            if (!window.confirm('Remover este cliente da lista Mensal/Semanal? (O histórico de cortes dele continua salvo)')) return;
            salvarClientesPlanos(
              barbeiroId,
              obterClientesPlanos(barbeiroId).filter((p) => p.id !== idRm)
            );
            aoAtualizar();
            mostrarToast('Cliente removido do plano.');
          });
        });

        container.querySelectorAll('[data-fin-quitar]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const nomeAlvo = normNome(btn.dataset.finQuitar);
            if (!window.confirm(`Marcar todos os cortes pendentes de "${btn.dataset.finQuitar}" como PAGOS?`)) return;
            const todos = lerJson(CHAVE_HISTORICO, []);
            const atualizados = todos.map((h) => {
              if (normId(h.barbeiroId) === normId(barbeiroId) && normNome(h.clienteNome) === nomeAlvo) {
                return { ...h, statusPagamento: 'pago' };
              }
              return h;
            });
            salvarHistoricoCompleto(atualizados);
            aoAtualizar();
            mostrarToast(`Pendências de "${btn.dataset.finQuitar}" quitadas!`);
          });
        });

        container.querySelectorAll('[data-fin-pagar-item]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const itemId = btn.dataset.finPagarItem;
            const todos = lerJson(CHAVE_HISTORICO, []);
            const idx = todos.findIndex((h) => h.id === itemId);
            if (idx === -1) return;
            todos[idx] = { ...todos[idx], statusPagamento: 'pago' };
            salvarHistoricoCompleto(todos);
            aoAtualizar();
            mostrarToast('Corte marcado como pago!');
          });
        });
      }
    };
  }

  window.NaReguaFinanceiro = {
    obterClientesPlanos,
    buscarPlanoPorCliente,
    obterResumoCliente,
    verificarAlertasVencimento,
    calcularResumoFinanceiro,
    renderizarResumoFinanceiro,
    renderizarAbaPlanos
  };
})();