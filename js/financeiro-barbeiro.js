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
  let filtroTipo = 'todos'; // 'todos' | 'mensal' | 'semanal' | 'pendentes'
  let clienteExpandidoId = null;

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

  function formatarMoeda(v) {
    return Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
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
      const diaAlvo = Number.isInteger(Number(plano.diaSemana)) ? Number(plano.diaSemana) : 5; // padrão: sexta
      let diff = (diaAlvo - baseHoje.getDay() + 7) % 7;
      const prox = new Date(baseHoje.getTime() + diff * MS_DIA);
      const nomeDia = DIAS_SEMANA.find((d) => d.valor === diaAlvo)?.nome || 'Sexta';
      return {
        data: prox,
        diasRestantes: diff,
        label: `Toda ${nomeDia} (${prox.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })})`
      };
    }

    // Mensal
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

      // Notifica o barbeiro
      window.NaReguaCorpo?.enviarNotificacao?.({
        destinoPerfil: 'barbeiro',
        barbeiroId: id,
        titulo: `⏰ Cobrança ${resumo.tipo}: ${resumo.nome}`,
        mensagem: `${textoDias} (${resumo.vencimento.label}). Saldo em aberto: ${valorFmt} (${resumo.pendentes.length} corte(s)).`,
        tipo: 'padrao'
      });

      // Notifica o cliente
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

        <h2>Resumo Financeiro</h2>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:10px;">
          <div class="painel-item" style="margin:0;border-color:rgba(74,222,128,0.45);">
            <small style="opacity:0.8;">Entrou no caixa</small>
            <strong style="color:#4ade80;font-size:1.1rem;">${formatarMoeda(r.totalPago)}</strong>
          </div>
          <div class="painel-item" style="margin:0;border-color:rgba(250,204,21,0.45);">
            <small style="opacity:0.8;">A receber (em aberto)</small>
            <strong style="color:#facc15;font-size:1.1rem;">${formatarMoeda(r.totalAReceber)}</strong>
          </div>
          <div class="painel-item" style="margin:0;">
            <small style="opacity:0.8;">Acumulado (Planos)</small>
            <strong>${r.qtdCortesPlano} · ${formatarMoeda(r.totalReferenciaPlano)}</strong>
          </div>
          <div class="painel-item" style="margin:0;">
            <small style="opacity:0.8;">Ticket médio</small>
            <strong>${formatarMoeda(r.ticketMedio)} (${r.totalCortes})</strong>
          </div>
        </div>

        <button type="button" id="btnToggleListaResumo" class="config-sec-header" style="margin-top:12px;">
          <span>Cortes do período (${r.noPeriodo.length})</span>
          <span class="tema-seta ${listaResumoAberta ? 'aberta' : ''}">▾</span>
        </button>

        ${
          listaResumoAberta
            ? `
          <ul class="painel-lista">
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
                  <li class="painel-item" style="border-color:${st.border};">
                    <div class="painel-item-topo">
                      <strong>${escaparHtml(h.clienteNome)}${tagPlano}</strong>
                      <span style="padding:2px 8px;border-radius:999px;font-size:0.72rem;font-weight:800;background:${st.bg};color:${st.color};border:1px solid ${st.border};">${st.label}</span>
                    </div>
                    <span>${escaparHtml(h.servicoNome)} · ${formatarMoeda(h.preco)}</span>
                  </li>
                `;
                    })
                    .join('')
                : '<li class="painel-item"><span>Sem atendimentos neste período.</span></li>'
            }
          </ul>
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

        <ul class="painel-lista" style="margin-top:10px;">
          ${
            filtrados.length
              ? filtrados
                  .map((p) => {
                    const aberto = clienteExpandidoId === p.id;
                    const corBorda = p.emAlerta5Dias
                      ? 'rgba(248,113,113,0.7)'
                      : p.totalPendente > 0
                        ? 'rgba(250,204,21,0.55)'
                        : 'rgba(74,222,128,0.45)';
                    const txtDias =
                      p.vencimento.diasRestantes === 0
                        ? 'Vence HOJE'
                        : `Faltam ${p.vencimento.diasRestantes} dia(s)`;
                    return `
                <li class="painel-item" style="border-color:${corBorda};">
                  <div class="painel-item-topo">
                    <div>
                      <strong>${escaparHtml(p.nome)}</strong>
                      <span style="margin-left:6px;font-size:0.74rem;padding:2px 7px;border-radius:999px;background:rgba(255,255,255,0.08);text-transform:capitalize;">${escaparHtml(p.tipo)}</span>
                      ${
                        p.emAlerta5Dias
                          ? `<span style="margin-left:4px;font-size:0.72rem;padding:2px 7px;border-radius:999px;background:rgba(239,68,68,0.2);color:#f87171;font-weight:800;">⏰ ${txtDias}</span>`
                          : ''
                      }
                    </div>
                    <strong style="color:${p.totalPendente > 0 ? '#facc15' : '#4ade80'};">
                      ${p.totalPendente > 0 ? `Deve ${formatarMoeda(p.totalPendente)}` : 'Em dia'}
                    </strong>
                  </div>
                  <span style="font-size:0.84rem;opacity:0.88;">
                    Acumulado: <strong>${formatarMoeda(p.totalAcumulado)}</strong> (${p.cortesCli.length} corte(s)) · Pago: ${formatarMoeda(p.totalPago)} · Acerto: ${p.vencimento.label}
                  </span>

                  <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px;">
                    <button type="button" class="btn-acao-sm btn-editar" data-fin-expandir="${escaparHtml(p.id)}">
                      ${aberto ? 'Ocultar histórico' : `Ver histórico (${p.cortesCli.length})`}
                    </button>
                    ${
                      p.pendentes.length
                        ? `<button type="button" class="btn-acao-sm" data-fin-quitar="${escaparHtml(p.nome)}" style="background:rgba(22,163,74,0.2);color:#4ade80;border:1px solid rgba(74,222,128,0.5);">✓ Quitar pendências</button>`
                        : ''
                    }
                    <button type="button" class="btn-acao-sm btn-remover" data-fin-rm="${escaparHtml(p.id)}">Remover</button>
                  </div>

                  ${
                    aberto
                      ? `
                    <div style="margin-top:10px;padding-top:8px;border-top:1px solid var(--borda-suave);">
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
                          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 0;border-bottom:1px dashed rgba(255,255,255,0.08);font-size:0.84rem;">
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
                          : '<span style="font-size:0.84rem;opacity:0.8;">Nenhum corte registrado para este cliente ainda.</span>'
                      }
                    </div>
                  `
                      : ''
                  }
                </li>
              `;
                  })
                  .join('')
              : '<li class="painel-item"><span>Nenhum cliente mensal/semanal neste filtro.</span></li>'
          }
        </ul>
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