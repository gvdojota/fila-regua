(function () {
  const CHAVE_FILA = window.NaReguaConfig?.chaves?.fila || 'naregua_fila_v2';
  const EVENTO_FILA = window.NaReguaConfig?.eventoFila || 'naregua:fila-alterada';
  const CHAVE_HISTORICO = 'naregua_historico_barbeiro_v2';
  const CHAVE_CATALOGO_BARB = 'naregua_catalogo_barbeiro_v2';
  const CHAVE_PROMOCOES_BARB = 'naregua_promocoes_barbeiro_v2';
  const CHAVE_BONUS_CORTES = 'naregua_bonus_cortes_v2';

  const CORTES_SERVICOS_PADRAO = [
    { id: 'corte-regua', nome: 'Corte na régua', valor: 30, minutos: 30, bonusTipo: 'pct', bonusValor: 0 },
    { id: 'corte-barba', nome: 'Corte + barba', valor: 45, minutos: 45, bonusTipo: 'pct', bonusValor: 0 },
    { id: 'sombracelha', nome: 'Sombracelha', valor: 15, minutos: 15, bonusTipo: 'pct', bonusValor: 0 },
    { id: 'barba', nome: 'Barba', valor: 20, minutos: 20, bonusTipo: 'pct', bonusValor: 0 },
    { id: 'corte-tinta-preta', nome: 'Corte + Tinta(Preta)', valor: 55, minutos: 45, bonusTipo: 'pct', bonusValor: 0 }
  ];

  const SERVICOS_PADRAO = [
    { id: 'corte-social', nome: 'Corte Social', preco: 30, minutos: 30 },
    { id: 'barba', nome: 'Barba na Régua', preco: 20, minutos: 20 },
    { id: 'combo', nome: 'Corte + Barba', preco: 45, minutos: 45 }
  ];

  let catalogoAtivo = 'fila';
  let subabaFila = 'operacao';
  let subabaRel = 'hoje';
  let subabaGestao = 'historico';
  let listaServicosAberta = true;
  let formNovoCorteAberto = false;
  let indiceEditandoCorte = null;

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
    salvarJson(CHAVE_FILA, lista);
    document.dispatchEvent(new CustomEvent(EVENTO_FILA, { detail: { fila: lista } }));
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
    const salvo = lerJson(CHAVE_BONUS_CORTES, null);
    if (Array.isArray(salvo)) {
      return salvo.map((c, i) => normalizarCorte(c, i));
    }
    if (salvo && typeof salvo === 'object') {
      const listaBarb = salvo[barbeiroId] || salvo['barb-1'];
      if (Array.isArray(listaBarb)) {
        return listaBarb.map((c, i) => normalizarCorte(c, i));
      }
    }
    const inicial = CORTES_SERVICOS_PADRAO.map((c) => ({ ...c }));
    salvarJson(CHAVE_BONUS_CORTES, inicial);
    return inicial;
  }

  function salvarServicosCortes(lista, barbeiroId = 'barb-1') {
    const normalizada = (Array.isArray(lista) ? lista : []).map((c, i) => normalizarCorte(c, i));
    const salvo = lerJson(CHAVE_BONUS_CORTES, null);
    if (salvo && !Array.isArray(salvo) && typeof salvo === 'object') {
      salvo[barbeiroId] = normalizada;
      salvarJson(CHAVE_BONUS_CORTES, salvo);
    } else {
      salvarJson(CHAVE_BONUS_CORTES, normalizada);
    }
    document.dispatchEvent(new CustomEvent('naregua:estado-alterado'));
  }

  function calcularValorComBonus(corte) {
    const base = Math.max(0, Number(corte.valor || 0));
    const bonus = Number(corte.bonusValor || 0);
    if (!bonus) return base;
    if (corte.bonusTipo === 'fixo') {
      return Math.max(0, base + bonus);
    }
    const pct = Math.min(90, Math.max(-90, bonus));
    return Math.max(0, base * (1 + pct / 100));
  }

  function obterCatalogoBarbeiro(barbeiroId) {
    const mapa = lerJson(CHAVE_CATALOGO_BARB, {});
    const itens = mapa[barbeiroId];
    return Array.isArray(itens) && itens.length ? itens : SERVICOS_PADRAO.map((s) => ({ ...s }));
  }

  function salvarCatalogoBarbeiro(barbeiroId, itens) {
    const mapa = lerJson(CHAVE_CATALOGO_BARB, {});
    mapa[barbeiroId] = itens;
    salvarJson(CHAVE_CATALOGO_BARB, mapa);
  }

  function obterPromocoesBarbeiro(barbeiroId) {
    const mapa = lerJson(CHAVE_PROMOCOES_BARB, {});
    const itens = mapa[barbeiroId];
    return Array.isArray(itens) ? itens : [];
  }

  function salvarPromocoesBarbeiro(barbeiroId, itens) {
    const mapa = lerJson(CHAVE_PROMOCOES_BARB, {});
    mapa[barbeiroId] = itens;
    salvarJson(CHAVE_PROMOCOES_BARB, mapa);
  }

  function calcularPrecoPromocional(precoBase, promocoes, servicoId, servicoNome) {
    const base = Number(precoBase || 30);
    const idNorm = String(servicoId || '').toLowerCase();
    const nomeNorm = String(servicoNome || '').toLowerCase();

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
    const precoFinal = Math.max(0, base * (1 - pct / 100));
    return { preco: precoFinal, descontoPct: pct, promoTitulo: promo.titulo };
  }

  function formatarMoeda(v) {
    return Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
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
      return {
        label: 'Pago',
        bg: 'rgba(22, 163, 74, 0.18)',
        color: '#4ade80',
        border: 'rgba(74, 222, 128, 0.45)'
      };
    }
    if (status === 'nao_pago') {
      return {
        label: 'Não pago',
        bg: 'rgba(239, 68, 68, 0.18)',
        color: '#f87171',
        border: 'rgba(248, 113, 113, 0.45)'
      };
    }
    return {
      label: 'Pendente',
      bg: 'rgba(250, 204, 21, 0.16)',
      color: '#facc15',
      border: 'rgba(250, 204, 21, 0.45)'
    };
  }

  function chamarOuConcluir(barbeiroId, filaCompleta, promocoes) {
    const idx = filaCompleta.findIndex((i) => (i.barbeiroId || 'barb-1') === barbeiroId);
    if (idx === -1) return;

    const lista = [...filaCompleta];
    const [removido] = lista.splice(idx, 1);
    salvarFila(lista);

    const calc = calcularPrecoPromocional(
      removido.preco || 30,
      promocoes,
      removido.servicoId,
      removido.servicoNome
    );

    const hist = lerJson(CHAVE_HISTORICO, []);
    hist.unshift({
      id: `hist-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      barbeiroId,
      clienteId: removido.clienteId,
      clienteNome: removido.nome,
      servicoNome: removido.servicoNome || 'Corte Social',
      preco: calc.preco,
      descontoPct: calc.descontoPct,
      concluidoEm: Date.now(),
      statusPagamento: 'pendente'
    });
    salvarJson(CHAVE_HISTORICO, hist.slice(0, 80));

    window.NaReguaCorpo?.enviarNotificacao?.({
      destinoPerfil: 'cliente',
      destinoUsuario: removido.usuario || null,
      barbeiroId,
      titulo: 'Atendimento concluído',
      mensagem: `${removido.nome}, seu atendimento com ${barbeiroId} foi finalizado.`
    });

    const proximo = lista.find((i) => (i.barbeiroId || 'barb-1') === barbeiroId);
    if (proximo) {
      window.NaReguaCorpo?.enviarNotificacao?.({
        destinoPerfil: 'cliente',
        destinoUsuario: proximo.usuario || null,
        barbeiroId,
        titulo: '✂️ É a sua vez!',
        mensagem: `${proximo.nome}, você é o próximo da fila na Na Régua.`,
        tipo: 'fila'
      });
    }
  }

  function renderizarRelatorio(historico, barbeiroId) {
    const cfgApp = window.NaReguaCorpo?.obterConfigApp?.() || {};
    const agora = Date.now();
    const dias = subabaRel === 'mensal' ? 30 : subabaRel === '7d' ? 7 : 1;
    const corteMs = agora - dias * 24 * 60 * 60 * 1000;

    const filtrados = historico.filter((h) => {
      if (h.barbeiroId !== barbeiroId) return false;
      const ts = Number(h.concluidoEm || 0);
      if (!ts) return false;
      return subabaRel === 'hoje'
        ? new Date(ts).toDateString() === new Date(agora).toDateString()
        : ts >= corteMs;
    });

    const cortes = filtrados.length;
    const faturado = filtrados.reduce((acc, item) => acc + Number(item.preco || 30), 0);
    const ticket = cortes ? faturado / cortes : 0;

    const semanaInicio = agora - 7 * 24 * 60 * 60 * 1000;
    const semanaItens = historico.filter(
      (h) => h.barbeiroId === barbeiroId && Number(h.concluidoEm || 0) >= semanaInicio
    );

    return `
      <div class="subabas-barra">
        <button type="button" class="subaba-btn ${subabaRel === 'hoje' ? 'ativa' : ''}" data-rel="hoje">Hoje</button>
        <button type="button" class="subaba-btn ${subabaRel === '7d' ? 'ativa' : ''}" data-rel="7d">7 dias</button>
        <button type="button" class="subaba-btn ${subabaRel === 'mensal' ? 'ativa' : ''}" data-rel="mensal">Mensal</button>
      </div>

      <article class="cartao-corpo">
        <h2>Relatório · ${barbeiroId}</h2>
        <p>Cortes: <strong>${cortes}</strong> · Faturado: <strong>${formatarMoeda(faturado)}</strong> · Ticket médio: <strong>${formatarMoeda(ticket)}</strong></p>
        ${
          cfgApp.historicoSemanaRelatorio !== false
            ? `
          <ul class="painel-lista">
            ${
              semanaItens.length
                ? semanaItens
                    .slice(0, 8)
                    .map((h) => `<li class="painel-item"><strong>${h.clienteNome}</strong><span>${h.servicoNome} · ${formatarMoeda(h.preco)}</span></li>`)
                    .join('')
                : '<li class="painel-item"><span>Sem atendimentos nos últimos 7 dias.</span></li>'
            }
          </ul>
        `
            : ''
        }
      </article>
    `;
  }

  function renderizarGestao(barbeiroId, histBarbeiro, promocoes, aberta) {
    return `
      <div class="subabas-barra">
        <button type="button" class="subaba-btn ${subabaGestao === 'historico' ? 'ativa' : ''}" data-ges="historico">Histórico (${histBarbeiro.length})</button>
        <button type="button" class="subaba-btn ${subabaGestao === 'promocoes' ? 'ativa' : ''}" data-ges="promocoes">Promoções (${promocoes.length})</button>
      </div>

      ${
        subabaGestao === 'promocoes'
          ? `
        <article class="cartao-corpo">
          <h2>Promoções em cortes</h2>
          <p>Crie descontos para aplicar nos serviços e atendimentos de ${barbeiroId}.</p>
          <form id="formAddPromoBarb" class="auth-form" style="margin-top:12px;">
            <label class="auth-campo">
              <span>Nome da promoção</span>
              <input type="text" id="promoTituloBarb" required placeholder="ex: Corte na régua sexta" />
            </label>
            <label class="auth-campo">
              <span>Alvo</span>
              <select id="promoAlvoBarb">
                <option value="cortes">Cortes e combos</option>
                <option value="combo">Apenas Corte + Barba</option>
                <option value="barba">Apenas Barba</option>
                <option value="todos">Todos os serviços</option>
              </select>
            </label>
            <label class="auth-campo">
              <span>Desconto (%)</span>
              <input type="number" id="promoPctBarb" min="1" max="90" value="15" required />
            </label>
            <button type="submit" class="auth-submit">Salvar promoção</button>
          </form>
          <ul class="painel-lista">
            ${
              promocoes.length
                ? promocoes
                    .map(
                      (p) => `
                  <li class="painel-item">
                    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
                      <strong>${p.titulo}</strong>
                      <button type="button" class="btn-acao-sm btn-remover" data-rm-promo="${p.id}">Remover</button>
                    </div>
                    <span>${p.descontoPct}% OFF · Alvo: ${p.alvo}</span>
                  </li>
                `
                    )
                    .join('')
                : '<li class="painel-item"><span>Nenhuma promoção ativa.</span></li>'
            }
          </ul>
        </article>
      `
          : `
        <article class="cartao-corpo">
          <h2>Histórico de atendimentos</h2>
          <p>Verde: Pago · Amarelo: Pendente · Vermelho: Não pago (pendentes viram Não pago ao fechar a loja).</p>
          <ul class="painel-lista">
            ${
              histBarbeiro.length
                ? histBarbeiro
                    .slice(0, 20)
                    .map((h, idx) => {
                      const stKey = statusPagamentoEfetivo(h, aberta);
                      const st = estiloStatus(stKey);
                      const hId = h.id || `idx-${idx}`;
                      return `
                  <li class="painel-item" style="border-color:${st.border};">
                    <div class="painel-item-topo">
                      <span>${h.concluidoEm ? new Date(h.concluidoEm).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : ''}</span>
                      <span style="padding:3px 9px;border-radius:999px;font-weight:800;font-size:0.74rem;background:${st.bg};color:${st.color};border:1px solid ${st.border};">
                        ${st.label}
                      </span>
                    </div>
                    <strong>${h.clienteNome}</strong>
                    <span>${h.servicoNome} · ${formatarMoeda(h.preco)}${h.descontoPct ? ` (${h.descontoPct}% OFF)` : ''}</span>
                    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px;">
                      <button type="button" class="btn-acao-sm" data-set-pag="${hId}" data-status="pago" style="background:rgba(22,163,74,0.18);color:#4ade80;border:1px solid rgba(74,222,128,0.45);">Pago</button>
                      <button type="button" class="btn-acao-sm" data-set-pag="${hId}" data-status="pendente" style="background:rgba(250,204,21,0.16);color:#facc15;border:1px solid rgba(250,204,21,0.45);">Pendente</button>
                      <button type="button" class="btn-acao-sm" data-set-pag="${hId}" data-status="nao_pago" style="background:rgba(239,68,68,0.18);color:#f87171;border:1px solid rgba(248,113,113,0.45);">Não pago</button>
                    </div>
                  </li>
                `;
                    })
                    .join('')
                : '<li class="painel-item"><span>Nenhum atendimento concluído ainda.</span></li>'
            }
          </ul>
        </article>
      `
      }
      <div id="slot-pix-gestao" style="margin-top:12px;"></div>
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
          <form id="formNovoCorteBarb" class="auth-form" style="margin-top:12px;padding:12px;border-radius:12px;border:1px solid var(--borda-cartao,rgba(255,255,255,0.12));background:rgba(255,255,255,0.02);">
            <strong style="font-size:0.95rem;">Criar corte da barbearia (${barbeiroId})</strong>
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
                <span>Bônus</span>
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
          <p style="margin-top:8px;">
            Edite, confirme ou exclua os cortes da sua barbearia.
          </p>

          <div class="painel-lista">
            ${
              servicosCortes.length
                ? servicosCortes
                    .map((corte, idx) => {
                      const finalValor = calcularValorComBonus(corte);
                      const bonusLabel =
                        Number(corte.bonusValor || 0) === 0
                          ? 'Sem bônus'
                          : corte.bonusTipo === 'fixo'
                            ? `Bônus ${Number(corte.bonusValor) > 0 ? '+' : ''}${formatarMoeda(corte.bonusValor)}`
                            : `Bônus ${Number(corte.bonusValor) > 0 ? '+' : ''}${Number(corte.bonusValor)}%`;
                      const editando = indiceEditandoCorte === idx;

                      return `
                  <div class="fila-card-item" data-serv-idx="${idx}">
                    <div class="fila-card-topo">
                      <span class="fila-card-pos">#${idx + 1}</span>
                      <span class="fila-card-nome">${corte.nome}</span>
                    </div>
                    <div class="fila-card-meta">
                      Base: <strong>${formatarMoeda(corte.valor)}</strong> · ~${corte.minutos || 30} min · ${bonusLabel} · Final: <strong>${formatarMoeda(finalValor)}</strong>
                    </div>
                    ${
                      editando
                        ? `
                      <div class="auth-form" style="margin-top:8px;">
                        <label class="auth-campo">
                          <span>Nome do corte</span>
                          <input type="text" class="serv-nome" value="${corte.nome}" />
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
                            <span>Bônus</span>
                            <input type="number" step="1" min="-90" max="500" class="serv-extra" value="${Number(corte.bonusValor || 0)}" />
                          </label>
                        </div>
                        <div class="fila-card-acoes">
                          <button type="button" class="btn-chamar btn-salvar-serv" data-idx="${idx}">✓ Confirmar</button>
                          <button type="button" class="btn-acao-sm btn-editar btn-cancelar-serv">Cancelar</button>
                        </div>
                      </div>
                    `
                        : `
                      <div class="fila-card-acoes">
                        <button type="button" class="btn-acao-sm btn-editar btn-editar-serv" data-idx="${idx}">Editar</button>
                        <button type="button" class="btn-acao-sm btn-remover btn-excluir-serv" data-idx="${idx}">Excluir</button>
                      </div>
                    `
                    }
                  </div>
                `;
                    })
                    .join('')
                : '<p style="margin-top:10px;">Nenhum corte cadastrado. Clique em <strong>+ Novo corte</strong> para criar.</p>'
            }
          </div>
        `
            : ''
        }
      </article>
    `;
  }

  function renderizarBarbeiro() {
    const sec = document.getElementById('aba-barbeiro');
    const sessao = window.NaReguaCorpo?.obterSessao?.();
    if (!sec || !sessao || (sessao.perfil !== 'barbeiro' && sessao.perfil !== 'admin')) return;

    const isAdmin = sessao.perfil === 'admin';
    const barbeiroId = sessao.barbeiroId || sessao.id || 'barb-1';
    const statusLoja = window.NaReguaCorpo?.obterStatusLoja?.(barbeiroId);
    const aberta = statusLoja ? statusLoja.aberta !== false : true;
    const cfgApp = window.NaReguaCorpo?.obterConfigApp?.() || {};

    const filaCompleta = lerFila();
    const filaBarbeiro = isAdmin
      ? filaCompleta
      : filaCompleta.filter((i) => (i.barbeiroId || 'barb-1') === barbeiroId);
    const historico = lerJson(CHAVE_HISTORICO, []);
    const histBarbeiro = isAdmin
      ? historico
      : historico.filter((h) => h.barbeiroId === barbeiroId);
    const catalogo = obterCatalogoBarbeiro(barbeiroId);
    const promocoes = obterPromocoesBarbeiro(barbeiroId);
    const servicosCortes = obterServicosCortes(barbeiroId);

    if (catalogoAtivo === 'relatorio') {
      sec.innerHTML = renderizarRelatorio(historico, barbeiroId);
      sec.querySelectorAll('[data-rel]').forEach((btn) => {
        btn.addEventListener('click', () => {
          subabaRel = btn.dataset.rel || 'hoje';
          renderizarBarbeiro();
        });
      });
      return;
    }

    if (catalogoAtivo === 'gestao') {
      sec.innerHTML = renderizarGestao(barbeiroId, histBarbeiro, promocoes, aberta);
      const slotPixGestao = document.getElementById('slot-pix-gestao');
      if (slotPixGestao) {
        window.NaReguaPix?.renderizarCardConfigBarbeiro?.(slotPixGestao, barbeiroId);
      }

      sec.querySelectorAll('[data-ges]').forEach((btn) => {
        btn.addEventListener('click', () => {
          subabaGestao = btn.dataset.ges || 'historico';
          renderizarBarbeiro();
        });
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
        });
      });

      document.getElementById('formAddPromoBarb')?.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const titulo = document.getElementById('promoTituloBarb')?.value.trim();
        const alvo = document.getElementById('promoAlvoBarb')?.value || 'cortes';
        const descontoPct = Math.min(
          90,
          Math.max(1, Number(document.getElementById('promoPctBarb')?.value || 15))
        );
        if (!titulo) return;
        const atual = obterPromocoesBarbeiro(barbeiroId);
        atual.unshift({ id: `promo-${Date.now()}`, titulo, alvo, descontoPct });
        salvarPromocoesBarbeiro(barbeiroId, atual);

        window.NaReguaCorpo?.enviarNotificacao?.({
          destinoPerfil: 'todos',
          barbeiroId,
          titulo: '🔥 Nova promoção!',
          mensagem: `${titulo} — ${descontoPct}% OFF na Na Régua.`,
          tipo: 'promo'
        });

        renderizarBarbeiro();
      });

      sec.querySelectorAll('[data-rm-promo]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.rmPromo;
          const atual = obterPromocoesBarbeiro(barbeiroId).filter((p) => p.id !== id);
          salvarPromocoesBarbeiro(barbeiroId, atual);
          renderizarBarbeiro();
        });
      });
      return;
    }

    const atual = filaBarbeiro[0] || null;
    const proximo = atual ? filaBarbeiro[1] || atual : filaBarbeiro[0] || null;
    const esperaMin = filaBarbeiro.length * 30;
    const horaPrevista = new Date(Date.now() + esperaMin * 60000).toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit'
    });

    sec.innerHTML = `
      <div class="subabas-barra">
        <button type="button" class="subaba-btn ${subabaFila === 'operacao' ? 'ativa' : ''}" data-fila="operacao">Operação</button>
        <button type="button" class="subaba-btn ${subabaFila === 'servicos' ? 'ativa' : ''}" data-fila="servicos">Serviços (${servicosCortes.length})</button>
        <button type="button" class="subaba-btn ${subabaFila === 'catalogo' ? 'ativa' : ''}" data-fila="catalogo">Catálogo (${catalogo.length})</button>
      </div>

      <div class="subfiltros-barra">
        <button
          type="button"
          id="btnToggleLojaBarb"
          class="subfiltro-chip ${aberta ? 'ativo' : ''}"
          aria-label="Alternar cadeira"
          title="${aberta ? 'Ativa' : 'Bloqueada'}"
          ${isAdmin ? 'disabled' : ''}
        >${aberta ? '✂️' : '🔒'}</button>
        <button type="button" id="btnConcluirBarb" class="subfiltro-chip" ${atual ? '' : 'disabled'}>Concluir</button>
        <button type="button" id="btnPularBarb" class="subfiltro-chip" ${filaBarbeiro.length > 1 ? '' : 'disabled'}>Mover para o fim</button>
      </div>

      ${
        subabaFila === 'servicos'
          ? renderizarAbaServicos(servicosCortes, barbeiroId)
          : subabaFila === 'catalogo'
            ? `
        <article class="cartao-corpo">
          <h2>Catálogo · ${barbeiroId}</h2>
          <ul class="painel-lista">
            ${catalogo
              .map((s) => {
                const calc = calcularPrecoPromocional(s.preco, promocoes, s.id, s.nome);
                return `
                  <li class="painel-item">
                    <strong>${s.nome}</strong>
                    <span>${
                      calc.descontoPct
                        ? `<del>${formatarMoeda(s.preco)}</del> <strong>${formatarMoeda(calc.preco)}</strong> (-${calc.descontoPct}%)`
                        : `${formatarMoeda(s.preco)} · ~${s.minutos} min`
                    }</span>
                  </li>
                `;
              })
              .join('')}
          </ul>
          <form id="formAddServicoBarb" class="auth-form" style="margin-top:12px;">
            <label class="auth-campo"><span>Novo serviço</span><input type="text" id="servNomeBarb" required placeholder="ex: Pigmentação" /></label>
            <label class="auth-campo"><span>Preço (R$)</span><input type="number" id="servPrecoBarb" min="1" value="25" required /></label>
            <button type="submit" class="auth-submit">Adicionar</button>
          </form>
        </article>
      `
            : `
        <article class="cartao-corpo">
          <h2>Atendimento Atual</h2>
          <div class="destaque-cadeira">
            <div class="destaque-cadeira-tag">✂️ NA CADEIRA AGORA</div>
            <div class="destaque-cadeira-nome">${atual ? atual.nome : 'Cadeira livre'}</div>
            <div class="destaque-cadeira-sub">${atual ? `${atual.servicoNome || 'Corte Social'} · ${barbeiroId}` : 'Aguardando próximo cliente'}</div>
          </div>
          <div class="proximo-box">
            <div>
              <small>Próximo da fila</small>
              <strong>${proximo ? proximo.nome : 'Nenhum'}</strong>
            </div>
            <button type="button" id="btnChamarTopo" class="btn-chamar" ${proximo ? '' : 'disabled'}>✂️ Chamar</button>
          </div>
        </article>

        <article class="cartao-corpo">
          <div class="subabas-barra" style="background:transparent;border:0;padding:0;justify-content:space-between;">
            <h2 style="margin:0;">Clientes Aguardando</h2>
            <span class="subfiltro-chip ativo">${filaBarbeiro.length} na fila</span>
          </div>
          <p style="margin-top:6px;">
            Tempo estimado: ~${esperaMin} min${cfgApp.mostrarHorarioEstimado !== false ? ` (até ~${horaPrevista})` : ''}
          </p>
          ${
            filaBarbeiro.length
              ? filaBarbeiro
                  .map((item, i) => {
                    const calc = calcularPrecoPromocional(
                      item.preco || 30,
                      promocoes,
                      item.servicoId,
                      item.servicoNome
                    );
                    return `
              <div class="fila-card-item">
                <div class="fila-card-topo">
                  <span class="fila-card-pos">#${i + 1}</span>
                  <span class="fila-card-nome">${item.nome}</span>
                </div>
                <div class="fila-card-meta">
                  ${item.servicoNome || 'Corte Social'} · ${formatarMoeda(calc.preco)}${
                    calc.descontoPct ? ` (${calc.descontoPct}% OFF)` : ''
                  } · ~${i * 30} min de espera
                </div>
                <div class="fila-card-acoes">
                  <button type="button" class="btn-acao-sm btn-editar" data-editar="${item.clienteId}">Editar</button>
                  <button type="button" class="btn-acao-sm btn-remover" data-remover="${item.clienteId}">Remover</button>
                </div>
              </div>
            `;
                  })
                  .join('')
              : '<p style="margin-top:10px;">Nenhum cliente aguardando neste filtro.</p>'
          }
        </article>
      `
      }
    `;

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
      atualLista.push({
        id: `corte-${Date.now()}`,
        nome,
        valor,
        minutos,
        bonusTipo,
        bonusValor
      });
      salvarServicosCortes(atualLista, barbeiroId);
      formNovoCorteAberto = false;

      window.NaReguaCorpo?.enviarNotificacao?.({
        destinoPerfil: 'todos',
        barbeiroId,
        titulo: '✂️ Novo corte adicionado',
        mensagem: `${nome} (${formatarMoeda(valor)}) entrou nos serviços de ${barbeiroId}.`,
        tipo: 'padrao'
      });

      renderizarBarbeiro();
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

        const nome = card.querySelector('.serv-nome')?.value.trim() || atualLista[idx].nome;
        const valor = Math.max(0, Number(card.querySelector('.serv-valor')?.value || 0));
        const minutos = Math.max(5, Number(card.querySelector('.serv-minutos')?.value || atualLista[idx].minutos || 30));
        const bonusTipo = card.querySelector('.serv-tipo')?.value === 'fixo' ? 'fixo' : 'pct';
        const bonusValor = Number(card.querySelector('.serv-extra')?.value || 0);

        atualLista[idx] = { ...atualLista[idx], nome, valor, minutos, bonusTipo, bonusValor };
        salvarServicosCortes(atualLista, barbeiroId);
        indiceEditandoCorte = null;

        window.NaReguaCorpo?.enviarNotificacao?.({
          destinoPerfil: 'todos',
          barbeiroId,
          titulo: '📋 Catálogo atualizado',
          mensagem: `O corte "${nome}" foi confirmado por ${formatarMoeda(valor)}.`,
          tipo: 'padrao'
        });

        renderizarBarbeiro();
      });
    });

    sec.querySelectorAll('.btn-excluir-serv').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.idx);
        const atualLista = obterServicosCortes(barbeiroId);
        const alvo = atualLista[idx];
        if (!alvo) return;
        if (!window.confirm(`Excluir o corte "${alvo.nome}"?`)) return;
        atualLista.splice(idx, 1);
        salvarServicosCortes(atualLista, barbeiroId);
        indiceEditandoCorte = null;
        renderizarBarbeiro();
      });
    });

    document.getElementById('btnToggleLojaBarb')?.addEventListener('click', () => {
      if (isAdmin) return;
      if (aberta) {
        const hist = lerJson(CHAVE_HISTORICO, []).map((h) => {
          if (h.barbeiroId === barbeiroId && (h.statusPagamento || 'pendente') === 'pendente') {
            return { ...h, statusPagamento: 'nao_pago' };
          }
          return h;
        });
        salvarJson(CHAVE_HISTORICO, hist);
      }
      window.NaReguaCorpo?.definirStatusLoja?.(barbeiroId, !aberta);
    });

    document.getElementById('btnConcluirBarb')?.addEventListener('click', () => {
      chamarOuConcluir(barbeiroId, lerFila(), promocoes);
      renderizarBarbeiro();
    });

    document.getElementById('btnPularBarb')?.addEventListener('click', () => {
      const lista = lerFila();
      const idxs = lista
        .map((i, k) => ((i.barbeiroId || 'barb-1') === barbeiroId ? k : -1))
        .filter((k) => k !== -1);
      if (idxs.length < 2) return;
      const [item] = lista.splice(idxs[0], 1);
      lista.splice(idxs[idxs.length - 1], 0, item);
      salvarFila(lista);
      renderizarBarbeiro();
    });

    document.getElementById('btnChamarTopo')?.addEventListener('click', () => {
      chamarOuConcluir(barbeiroId, lerFila(), promocoes);
      renderizarBarbeiro();
    });

    document.getElementById('formAddServicoBarb')?.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const nome = document.getElementById('servNomeBarb')?.value.trim();
      const preco = Number(document.getElementById('servPrecoBarb')?.value || 25);
      if (!nome) return;
      const atualCat = obterCatalogoBarbeiro(barbeiroId);
      atualCat.push({ id: `srv-${Date.now()}`, nome, preco, minutos: 30 });
      salvarCatalogoBarbeiro(barbeiroId, atualCat);

      window.NaReguaCorpo?.enviarNotificacao?.({
        destinoPerfil: 'todos',
        barbeiroId,
        titulo: '📋 Novo serviço no catálogo',
        mensagem: `${nome} agora está disponível por ${formatarMoeda(preco)}.`,
        tipo: 'padrao'
      });

      renderizarBarbeiro();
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
      });
    });

    sec.querySelectorAll('[data-remover]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (cfgApp.confirmarRemoverFila !== false) {
          if (!window.confirm('Remover este cliente da fila?')) return;
        }
        salvarFila(lerFila().filter((i) => i.clienteId !== btn.dataset.remover));
        renderizarBarbeiro();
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

  window.NaReguaBarbeiro = {
    renderizar: renderizarBarbeiro,
    obterServicosCortes,
    obterBonusCortes: obterServicosCortes,
    definirCatalogo: (cat) => {
      catalogoAtivo = ['fila', 'relatorio', 'gestao'].includes(cat) ? cat : 'fila';
      renderizarBarbeiro();
    }
  };
})();
