(function () {
  const CHAVE_FILA = window.NaReguaConfig?.chaves?.fila || 'naregua_fila_v2';
  const CHAVE_HISTORICO = 'naregua_historico_barbeiro_v2';
  const CHAVE_PIX_LOJA = 'naregua_pix_loja_v2';
  const CHAVE_SUPORTE = 'naregua_suporte_admin_v2';
  const CHAVE_BONUS_CORTES = 'naregua_bonus_cortes_v2';
  const CHAVE_BACKUP_META = 'naregua_backup_meta_v2';

  const DIAS_VALIDADE = 30;
  const MS_DIA = 24 * 60 * 60 * 1000;
  const ALERTA_DIAS = 10;

  let catalogoAtivo = 'catalogo';
  let subabaCatalogo = 'contas';
  let subabaRel = 'hoje';
  let filtroTipoConta = 'todos';
  let buscaConta = '';
  let barbeiroRelSelecionado = 'todos';
  let barbeiroHistSelecionado = 'todos';
  let filtroPgtoHist = 'todos';
  let filtroPeriodoHist = 'todos';
  let barbeiroEditandoId = null;
  let filtroSuporte = 'abertos';
  let formNovoBarbeiroAberto = false;
  let cardContasAberto = true;
  let cardBarbeirosAberto = true;
  let pixAdminBarbSelecionado = '';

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

  function normalizarId(v) {
    return String(v || '').trim().toLowerCase();
  }

  function garantirValidadeBarbeiro(conta) {
    if (!conta || conta.perfil !== 'barbeiro') return conta;
    const agora = Date.now();
    const criadoEm = Number(conta.criadoEm) || agora;
    const expiraEm = Number(conta.expiraEm) || criadoEm + DIAS_VALIDADE * MS_DIA;
    return {
      ...conta,
      criadoEm,
      expiraEm,
      suspensa: expiraEm <= agora
    };
  }

  function obterStatusValidade(conta) {
    const agora = Date.now();
    const expiraEm = Number(conta?.expiraEm) || agora + DIAS_VALIDADE * MS_DIA;
    const diasRestantes = Math.ceil((expiraEm - agora) / MS_DIA);

    if (diasRestantes <= 0) {
      return {
        diasRestantes: 0,
        suspensa: true,
        alerta: true,
        texto: 'Suspensa (0d)',
        bg: 'rgba(239,68,68,0.20)',
        color: '#f87171',
        border: 'rgba(248,113,113,0.65)'
      };
    }

    if (diasRestantes <= ALERTA_DIAS) {
      return {
        diasRestantes,
        suspensa: false,
        alerta: true,
        texto: `${diasRestantes}d restantes`,
        bg: 'rgba(239,68,68,0.18)',
        color: '#f87171',
        border: 'rgba(248,113,113,0.6)'
      };
    }

    return {
      diasRestantes,
      suspensa: false,
      alerta: false,
      texto: `${diasRestantes}d restantes`,
      bg: 'rgba(22,163,74,0.16)',
      color: '#4ade80',
      border: 'rgba(74,222,128,0.45)'
    };
  }

  function renovarValidade30Dias(conta) {
    const agora = Date.now();
    const base = Math.max(agora, Number(conta?.expiraEm) || 0);
    return {
      ...conta,
      criadoEm: Number(conta?.criadoEm) || agora,
      expiraEm: base + DIAS_VALIDADE * MS_DIA,
      suspensa: false
    };
  }

  function obterBarbeiros(contas) {
    const lista = contas
      .filter((c) => c && c.perfil === 'barbeiro')
      .map((c) => {
        const validada = garantirValidadeBarbeiro(c);
        return {
          id: normalizarId(validada.barbeiroId || validada.id),
          nome: validada.nome || validada.usuario || 'Barbeiro',
          conta: validada
        };
      })
      .filter((b) => b.id);
    return lista.length
      ? lista
      : [{ id: 'barb-1', nome: 'Barbeiro 01', conta: garantirValidadeBarbeiro({ perfil: 'barbeiro' }) }];
  }

  function obterHistorico() {
    const lista = lerJson(CHAVE_HISTORICO, []);
    return Array.isArray(lista) ? lista : [];
  }

  function salvarHistorico(lista) {
    salvarJson(CHAVE_HISTORICO, lista);
    document.dispatchEvent(new CustomEvent('naregua:estado-alterado'));
  }

  function obterSuporte() {
    const lista = lerJson(CHAVE_SUPORTE, []);
    return Array.isArray(lista) ? lista : [];
  }

  function salvarSuporte(lista) {
    salvarJson(CHAVE_SUPORTE, lista);
  }

  function statusEfetivoHist(item) {
    const raw = item.statusPagamento || 'pendente';
    if (raw === 'pago') return 'pago';
    if (raw === 'nao_pago') return 'nao_pago';
    const st = window.NaReguaCorpo?.obterStatusLoja?.(normalizarId(item.barbeiroId || 'barb-1'));
    const aberta = st ? st.aberta !== false : true;
    const mesmoDia =
      item.concluidoEm &&
      new Date(Number(item.concluidoEm)).toDateString() === new Date().toDateString();
    if (!aberta || !mesmoDia) return 'nao_pago';
    return 'pendente';
  }

  function badgeStatus(status) {
    if (status === 'pago') {
      return {
        label: 'Pago',
        bg: 'rgba(22,163,74,0.18)',
        color: '#4ade80',
        border: 'rgba(74,222,128,0.45)'
      };
    }
    if (status === 'nao_pago') {
      return {
        label: 'Não pago',
        bg: 'rgba(239,68,68,0.18)',
        color: '#f87171',
        border: 'rgba(248,113,113,0.45)'
      };
    }
    return {
      label: 'Pendente',
      bg: 'rgba(250,204,21,0.16)',
      color: '#facc15',
      border: 'rgba(250,204,21,0.45)'
    };
  }

  function construirBackupPayload() {
    const chaves = [
      window.NaReguaConfig?.chaves?.contas || 'naregua_contas_v2',
      CHAVE_FILA,
      CHAVE_HISTORICO,
      CHAVE_PIX_LOJA,
      CHAVE_SUPORTE,
      CHAVE_BONUS_CORTES,
      'naregua_pix_por_barbearia_v1',
      'naregua_pix_admin_v1',
      window.NaReguaConfig?.chaves?.statusLoja || 'naregua_status_loja_v2',
      window.NaReguaConfig?.chaves?.notificacoes || 'naregua_notificacoes_v2',
      window.NaReguaConfig?.chaves?.caixaEntrada || 'naregua_caixa_entrada_v2',
      window.NaReguaConfig?.chaves?.configApp || 'naregua_config_app_v2',
      'naregua_catalogo_barbeiro_v2',
      'naregua_promocoes_barbeiro_v2'
    ];
    const dados = {};
    chaves.forEach((k) => {
      try {
        const raw = localStorage.getItem(k);
        if (raw !== null) dados[k] = JSON.parse(raw);
      } catch (_) {}
    });
    return {
      app: 'Na Régua',
      versao: 2,
      exportadoEm: new Date().toISOString(),
      dados
    };
  }

  function aplicarBackupPayload(payload) {
    const dados = payload?.dados && typeof payload.dados === 'object' ? payload.dados : payload;
    if (!dados || typeof dados !== 'object') return false;
    Object.entries(dados).forEach(([chave, valor]) => {
      if (!String(chave).startsWith('naregua_')) return;
      try {
        localStorage.setItem(chave, JSON.stringify(valor));
      } catch (_) {}
    });
    salvarJson(CHAVE_BACKUP_META, {
      ultimaRestauracao: new Date().toISOString(),
      origem: payload?.exportadoEm || 'arquivo'
    });
    document.dispatchEvent(new CustomEvent('naregua:estado-alterado'));
    return true;
  }

  function renderizarCatalogo(contas, barbeiros, fila) {
    const termo = buscaConta.trim().toLowerCase();
    const contasFiltradas = contas.filter((c) => {
      if (filtroTipoConta !== 'todos' && c.perfil !== filtroTipoConta) return false;
      if (!termo) return true;
      return (
        String(c.nome || '').toLowerCase().includes(termo) ||
        String(c.usuario || '').toLowerCase().includes(termo) ||
        String(c.barbeiroId || '').toLowerCase().includes(termo)
      );
    });

    const historico = obterHistorico();
    const histFiltrado = historico.filter((h) => {
      const barbItem = normalizarId(h.barbeiroId || 'barb-1');
      if (barbeiroHistSelecionado !== 'todos' && barbItem !== normalizarId(barbeiroHistSelecionado)) {
        return false;
      }
      const st = statusEfetivoHist(h);
      if (filtroPgtoHist !== 'todos' && st !== filtroPgtoHist) return false;
      if (filtroPeriodoHist !== 'todos') {
        const ts = Number(h.concluidoEm || 0);
        if (!ts) return false;
        const agora = Date.now();
        if (filtroPeriodoHist === 'hoje') {
          if (new Date(ts).toDateString() !== new Date(agora).toDateString()) return false;
        } else if (filtroPeriodoHist === '7d') {
          if (ts < agora - 7 * MS_DIA) return false;
        } else if (filtroPeriodoHist === '30d') {
          if (ts < agora - DIAS_VALIDADE * MS_DIA) return false;
        }
      }
      return true;
    });

    const totalPago = histFiltrado
      .filter((h) => statusEfetivoHist(h) === 'pago')
      .reduce((acc, h) => acc + Number(h.preco || 0), 0);
    const totalPendente = histFiltrado
      .filter((h) => statusEfetivoHist(h) === 'pendente')
      .reduce((acc, h) => acc + Number(h.preco || 0), 0);
    const totalNaoPago = histFiltrado
      .filter((h) => statusEfetivoHist(h) === 'nao_pago')
      .reduce((acc, h) => acc + Number(h.preco || 0), 0);

    const backupMeta = lerJson(CHAVE_BACKUP_META, null);

    return `
      <div class="subabas-barra">
        <button type="button" class="subaba-btn ${subabaCatalogo === 'contas' ? 'ativa' : ''}" data-adm-cat="contas">Contas & IDs</button>
        <button type="button" class="subaba-btn ${subabaCatalogo === 'historico' ? 'ativa' : ''}" data-adm-cat="historico">Histórico (${historico.length})</button>
        <button type="button" class="subaba-btn ${subabaCatalogo === 'pix' ? 'ativa' : ''}" data-adm-cat="pix">PIX</button>
        <button type="button" class="subaba-btn ${subabaCatalogo === 'backup' ? 'ativa' : ''}" data-adm-cat="backup">Backup</button>
      </div>

      ${
        subabaCatalogo === 'historico'
          ? `
        <article class="cartao-corpo">
          <h2>Histórico Geral de Atendimentos</h2>
          <p>Controle de pagamentos de todos os barbeiros e IDs.</p>
          <div class="subfiltros-barra" style="margin-top:10px;">
            <select id="filtroBarbHistAdmin">
              <option value="todos" ${barbeiroHistSelecionado === 'todos' ? 'selected' : ''}>Todos os IDs</option>
              ${barbeiros.map((b) => `<option value="${b.id}" ${barbeiroHistSelecionado === b.id ? 'selected' : ''}>${escaparHtml(b.nome)} (${escaparHtml(b.id)})</option>`).join('')}
            </select>
            <select id="filtroPgtoHistAdmin">
              <option value="todos" ${filtroPgtoHist === 'todos' ? 'selected' : ''}>Todos status</option>
              <option value="pago" ${filtroPgtoHist === 'pago' ? 'selected' : ''}>Pago</option>
              <option value="pendente" ${filtroPgtoHist === 'pendente' ? 'selected' : ''}>Pendente</option>
              <option value="nao_pago" ${filtroPgtoHist === 'nao_pago' ? 'selected' : ''}>Não pago</option>
            </select>
            <select id="filtroPeriodoHistAdmin">
              <option value="todos" ${filtroPeriodoHist === 'todos' ? 'selected' : ''}>Todo período</option>
              <option value="hoje" ${filtroPeriodoHist === 'hoje' ? 'selected' : ''}>Hoje</option>
              <option value="7d" ${filtroPeriodoHist === '7d' ? 'selected' : ''}>7 dias</option>
              <option value="30d" ${filtroPeriodoHist === '30d' ? 'selected' : ''}>30 dias</option>
            </select>
          </div>
          <div class="painel-item" style="margin-top:10px;">
            <strong>Resumo do filtro (${histFiltrado.length})</strong>
            <span>Pago: ${formatarMoeda(totalPago)} · Pendente: ${formatarMoeda(totalPendente)} · Não pago: ${formatarMoeda(totalNaoPago)}</span>
          </div>
          <ul class="painel-lista">
            ${
              histFiltrado.length
                ? histFiltrado
                    .slice(0, 40)
                    .map((h) => {
                      const st = statusEfetivoHist(h);
                      const bdg = badgeStatus(st);
                      return `
                  <li class="painel-item" style="border-color:${bdg.border};">
                    <div class="painel-item-topo">
                      <span>${escaparHtml(normalizarId(h.barbeiroId || 'barb-1'))} · ${h.concluidoEm ? new Date(h.concluidoEm).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : ''}</span>
                      <span style="padding:2px 8px;border-radius:999px;font-size:0.74rem;font-weight:800;background:${bdg.bg};color:${bdg.color};border:1px solid ${bdg.border};">${bdg.label}</span>
                    </div>
                    <strong>${escaparHtml(h.clienteNome)}</strong>
                    <span>${escaparHtml(h.servicoNome)} · ${formatarMoeda(h.preco)}</span>
                    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px;">
                      <button type="button" class="btn-acao-sm" data-adm-hist-id="${escaparHtml(h.id)}" data-adm-hist-st="pago" style="background:rgba(22,163,74,0.18);color:#4ade80;border:1px solid rgba(74,222,128,0.45);">Pago</button>
                      <button type="button" class="btn-acao-sm" data-adm-hist-id="${escaparHtml(h.id)}" data-adm-hist-st="pendente" style="background:rgba(250,204,21,0.16);color:#facc15;border:1px solid rgba(250,204,21,0.45);">Pendente</button>
                      <button type="button" class="btn-acao-sm" data-adm-hist-id="${escaparHtml(h.id)}" data-adm-hist-st="nao_pago" style="background:rgba(239,68,68,0.18);color:#f87171;border:1px solid rgba(248,113,113,0.45);">Não pago</button>
                      <button type="button" class="btn-acao-sm btn-remover" data-adm-hist-del="${escaparHtml(h.id)}">Excluir</button>
                    </div>
                  </li>
                `;
                    })
                    .join('')
                : '<li class="painel-item"><span>Nenhum registro encontrado para o filtro.</span></li>'
            }
          </ul>
        </article>
      `
          : subabaCatalogo === 'pix'
            ? `
        <article class="cartao-corpo">
          <h2>PIX da Administração e Barbearias</h2>
          <p>Gerencie o PIX de repasse do admin, copie a URL própria do ID e baixe o QR Code.</p>
          <div id="slotPixAdminIntegrado" style="margin-top:12px;"></div>
        </article>
      `
            : subabaCatalogo === 'backup'
              ? `
        <article class="cartao-corpo">
          <h2>Backup e Restauração</h2>
          <p>Exporte um JSON completo com contas, filas, históricos, serviços, promoções e PIX, ou restaure um arquivo.</p>
          ${
            backupMeta?.ultimaRestauracao
              ? `<p style="font-size:0.85rem;">Última restauração: <strong>${new Date(backupMeta.ultimaRestauracao).toLocaleString('pt-BR')}</strong></p>`
              : ''
          }
          <div class="conta-linha-dupla" style="margin-top:12px;">
            <button type="button" id="btnExportarBackupJson" class="auth-submit">Exportar JSON</button>
            <label class="auth-aba ativa" style="display:flex;align-items:center;justify-content:center;cursor:pointer;">
              Importar JSON
              <input type="file" id="inputImportarBackupJson" accept="application/json,.json" style="display:none;" />
            </label>
          </div>
          <div id="feedbackBackupAdmin" class="auth-erro" style="color:#4ade80;margin-top:10px;"></div>
        </article>
      `
              : `
        <article class="cartao-corpo">
          <div class="painel-topo">
            <div>
              <h2 style="margin:0;">Barbearias e IDs (${barbeiros.length})</h2>
              <p style="margin:4px 0 0;">Fila total ativa: <strong>${fila.length}</strong> cliente(s) · Validade padrão: <strong>30d</strong>.</p>
            </div>
            <button type="button" id="btnToggleFormBarb" class="btn-chamar">
              ${formNovoBarbeiroAberto ? 'Fechar' : '+ Nova barbearia'}
            </button>
          </div>

          ${
            formNovoBarbeiroAberto
              ? `
            <form id="formCriarBarbeiroAdmin" class="auth-form" style="margin-top:12px;">
              <label class="auth-campo"><span>Nome da barbearia / barbeiro</span><input type="text" id="novoBarbNome" required placeholder="ex: Barbearia Centro" /></label>
              <label class="auth-campo"><span>ID da barbearia</span><input type="text" id="novoBarbId" required placeholder="ex: barb-2" /></label>
              <label class="auth-campo"><span>Usuário de login</span><input type="text" id="novoBarbUsuario" required placeholder="ex: barb2" /></label>
              <label class="auth-campo"><span>Senha</span><input type="text" id="novoBarbSenha" value="123" required /></label>
              <button type="submit" class="auth-submit">Criar barbearia (30 dias)</button>
            </form>
          `
              : ''
          }

          <button type="button" class="config-sec-header" id="btnToggleCardBarbeiros" style="margin-top:12px;">
            <span>Lista de IDs / Cadeira</span>
            <span class="tema-seta ${cardBarbeirosAberto ? 'aberta' : ''}">▾</span>
          </button>
          ${
            cardBarbeirosAberto
              ? `
            <ul class="painel-lista">
              ${barbeiros
                .map((b) => {
                  const st = window.NaReguaCorpo?.obterStatusLoja?.(b.id);
                  const aberta = st ? st.aberta !== false : true;
                  const val = obterStatusValidade(b.conta);
                  const qtdFila = fila.filter((i) => normalizarId(i.barbeiroId || 'barb-1') === b.id).length;
                  const editando = barbeiroEditandoId === b.id;
                  const urlId = window.NaReguaPix?.construirUrlBarbearia?.(b.id) || '';
                  const vencTexto = new Date(Number(b.conta.expiraEm || Date.now())).toLocaleDateString('pt-BR');
                  return `
                    <li class="painel-item" style="${val.alerta ? `border-color:${val.border};` : ''}">
                      <div class="painel-item-topo">
                        <strong>${escaparHtml(b.nome)} (${escaparHtml(b.id)})</strong>
                        <div style="display:flex;gap:6px;flex-wrap:wrap;">
                          <span style="padding:2px 8px;border-radius:999px;font-size:0.74rem;font-weight:800;background:${val.bg};color:${val.color};border:1px solid ${val.border};">${val.texto}</span>
                          <span class="subfiltro-chip ${!val.suspensa && aberta ? 'ativo' : ''}">${val.suspensa ? 'Suspensa' : aberta ? 'Aberta' : 'Fechada'}</span>
                        </div>
                      </div>
                      <span>${qtdFila} na fila · Vence em ${vencTexto}</span>
                      ${urlId ? `<small class="fila-card-meta" style="display:block;word-break:break-all;margin-top:4px;">URL: ${escaparHtml(urlId)}</small>` : ''}
                      ${
                        editando
                          ? `
                        <div class="auth-form" style="margin-top:8px;">
                          <input type="text" class="edit-barb-nome" value="${escaparHtml(b.nome)}" />
                          <div class="conta-linha-dupla">
                            <button type="button" class="btn-acao-sm btn-editar" data-salvar-barb="${escaparHtml(b.id)}">Salvar</button>
                            <button type="button" class="btn-acao-sm btn-remover" data-cancel-barb="1">Cancelar</button>
                          </div>
                        </div>
                      `
                          : `
                        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px;">
                          <button type="button" class="btn-acao-sm" data-renovar-barb="${escaparHtml(b.id)}" style="background:rgba(22,163,74,0.18);color:#4ade80;border:1px solid rgba(74,222,128,0.45);">Renovar +30d</button>
                          <button type="button" class="btn-acao-sm btn-editar" data-toggle-barb="${escaparHtml(b.id)}" data-aberta="${aberta ? '1' : '0'}" ${val.suspensa ? 'disabled' : ''}>${aberta ? 'Fechar cadeira' : 'Abrir cadeira'}</button>
                          <button type="button" class="btn-acao-sm btn-editar" data-edit-barb="${escaparHtml(b.id)}">Renomear</button>
                          <button type="button" class="btn-acao-sm btn-editar" data-copiar-url-barb="${escaparHtml(b.id)}">Copiar URL</button>
                          ${b.id !== 'barb-1' ? `<button type="button" class="btn-acao-sm btn-remover" data-del-barb="${escaparHtml(b.id)}">Excluir</button>` : ''}
                        </div>
                      `
                      }
                    </li>
                  `;
                })
                .join('')}
            </ul>
          `
              : ''
          }
        </article>

        <article class="cartao-corpo">
          <button type="button" class="config-sec-header" id="btnToggleCardContas">
            <span>Contas cadastradas (${contasFiltradas.length})</span>
            <span class="tema-seta ${cardContasAberto ? 'aberta' : ''}">▾</span>
          </button>
          ${
            cardContasAberto
              ? `
            <div class="subfiltros-barra" style="margin-top:10px;">
              <input type="search" id="buscaContaAdmin" value="${escaparHtml(buscaConta)}" placeholder="Buscar nome, usuário ou ID..." style="flex:1;min-width:180px;" />
              <select id="filtroTipoContaAdmin">
                <option value="todos" ${filtroTipoConta === 'todos' ? 'selected' : ''}>Todos</option>
                <option value="barbeiro" ${filtroTipoConta === 'barbeiro' ? 'selected' : ''}>Barbeiros</option>
                <option value="cliente" ${filtroTipoConta === 'cliente' ? 'selected' : ''}>Clientes</option>
                <option value="admin" ${filtroTipoConta === 'admin' ? 'selected' : ''}>Admins</option>
              </select>
            </div>
            <ul class="painel-lista">
              ${
                contasFiltradas.length
                  ? contasFiltradas
                      .map((c) => {
                        const ehBarb = c.perfil === 'barbeiro';
                        const val = ehBarb ? obterStatusValidade(garantirValidadeBarbeiro(c)) : null;
                        return `
                  <li class="painel-item" style="${val?.alerta ? `border-color:${val.border};` : ''}">
                    <div class="painel-item-topo">
                      <strong>${escaparHtml(c.nome || c.usuario)}</strong>
                      <div style="display:flex;gap:6px;align-items:center;">
                        ${val ? `<span style="padding:2px 8px;border-radius:999px;font-size:0.74rem;font-weight:800;background:${val.bg};color:${val.color};border:1px solid ${val.border};">${val.texto}</span>` : ''}
                        <span class="subfiltro-chip">${escaparHtml(c.perfil)}</span>
                      </div>
                    </div>
                    <span>@${escaparHtml(c.usuario)}${c.barbeiroId ? ` · ID: ${escaparHtml(c.barbeiroId)}` : ''}</span>
                    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px;">
                      ${ehBarb ? `<button type="button" class="btn-acao-sm" data-renovar-barb="${escaparHtml(normalizarId(c.barbeiroId || c.id))}" style="background:rgba(22,163,74,0.18);color:#4ade80;border:1px solid rgba(74,222,128,0.45);">Renovar +30d</button>` : ''}
                      ${c.perfil !== 'admin' ? `<button type="button" class="btn-acao-sm btn-remover" data-del-conta="${escaparHtml(c.id)}">Remover conta</button>` : ''}
                    </div>
                  </li>
                `;
                      })
                      .join('')
                  : '<li class="painel-item"><span>Nenhuma conta encontrada.</span></li>'
              }
            </ul>
          `
              : ''
          }
        </article>
      `
      }
    `;
  }

  function renderizarRelatorio(barbeiros) {
    const historico = obterHistorico();
    const agora = Date.now();
    const dias = subabaRel === 'mensal' ? DIAS_VALIDADE : subabaRel === '7d' ? 7 : 1;
    const corteMs = agora - dias * MS_DIA;

    const filtrados = historico.filter((h) => {
      if (barbeiroRelSelecionado !== 'todos' && normalizarId(h.barbeiroId || 'barb-1') !== normalizarId(barbeiroRelSelecionado)) {
        return false;
      }
      const ts = Number(h.concluidoEm || 0);
      if (!ts) return false;
      return subabaRel === 'hoje'
        ? new Date(ts).toDateString() === new Date(agora).toDateString()
        : ts >= corteMs;
    });

    const cortes = filtrados.length;
    const faturado = filtrados.reduce((acc, h) => acc + Number(h.preco || 0), 0);
    const ticket = cortes ? faturado / cortes : 0;

    return `
      <div class="subabas-barra">
        <button type="button" class="subaba-btn ${subabaRel === 'hoje' ? 'ativa' : ''}" data-adm-rel="hoje">Hoje</button>
        <button type="button" class="subaba-btn ${subabaRel === '7d' ? 'ativa' : ''}" data-adm-rel="7d">7 dias</button>
        <button type="button" class="subaba-btn ${subabaRel === 'mensal' ? 'ativa' : ''}" data-adm-rel="mensal">Mensal</button>
      </div>
      <article class="cartao-corpo">
        <h2>Relatório Consolidado</h2>
        <select id="selectRelBarbAdmin" style="margin-top:8px;">
          <option value="todos" ${barbeiroRelSelecionado === 'todos' ? 'selected' : ''}>Todas as barbearias</option>
          ${barbeiros.map((b) => `<option value="${b.id}" ${barbeiroRelSelecionado === b.id ? 'selected' : ''}>${escaparHtml(b.nome)} (${escaparHtml(b.id)})</option>`).join('')}
        </select>
        <p style="margin-top:12px;">Cortes: <strong>${cortes}</strong> · Faturado: <strong>${formatarMoeda(faturado)}</strong> · Ticket médio: <strong>${formatarMoeda(ticket)}</strong></p>
      </article>
    `;
  }

  function renderizarSuporte() {
    const tickets = obterSuporte();
    const filtrados = tickets.filter((t) =>
      filtroSuporte === 'resolvidos' ? t.status === 'resolvido' : t.status !== 'resolvido'
    );

    return `
      <div class="subabas-barra">
        <button type="button" class="subaba-btn ${filtroSuporte === 'abertos' ? 'ativa' : ''}" data-sup-filtro="abertos">Abertos</button>
        <button type="button" class="subaba-btn ${filtroSuporte === 'resolvidos' ? 'ativa' : ''}" data-sup-filtro="resolvidos">Resolvidos</button>
      </div>
      <article class="cartao-corpo">
        <h2>Suporte & Chamados</h2>
        <form id="formNovoTicketAdmin" class="auth-form" style="margin-top:10px;">
          <label class="auth-campo"><span>Assunto</span><input type="text" id="ticketAssuntoAdmin" required placeholder="ex: Repasse PIX barb-1" /></label>
          <label class="auth-campo"><span>Mensagem</span><input type="text" id="ticketMsgAdmin" required placeholder="Detalhes do chamado" /></label>
          <button type="submit" class="auth-submit">Registrar chamado</button>
        </form>
        <ul class="painel-lista">
          ${
            filtrados.length
              ? filtrados
                  .map(
                    (t) => `
              <li class="painel-item">
                <strong>${escaparHtml(t.assunto)}</strong>
                <span>${escaparHtml(t.mensagem)}</span>
                <div style="margin-top:6px;">
                  <button type="button" class="btn-acao-sm btn-editar" data-sup-toggle="${escaparHtml(t.id)}">
                    ${t.status === 'resolvido' ? 'Reabrir' : 'Marcar resolvido'}
                  </button>
                </div>
              </li>
            `
                  )
                  .join('')
              : '<li class="painel-item"><span>Nenhum chamado nesta aba.</span></li>'
          }
        </ul>
      </article>
    `;
  }

  function renderizarAdmin() {
    const sec = document.getElementById('aba-admin');
    const sessao = window.NaReguaCorpo?.obterSessao?.();
    if (!sec || !sessao || sessao.perfil !== 'admin') return;

    const contasRaw = window.NaReguaCorpo?.lerContas?.() || [];
    const contas = contasRaw.map((c) => garantirValidadeBarbeiro(c));
    const barbeiros = obterBarbeiros(contas);
    const fila = lerJson(CHAVE_FILA, []);

    if (catalogoAtivo === 'relatorio') {
      sec.innerHTML = renderizarRelatorio(barbeiros);
      sec.querySelectorAll('[data-adm-rel]').forEach((btn) => {
        btn.addEventListener('click', () => {
          subabaRel = btn.dataset.admRel || 'hoje';
          renderizarAdmin();
        });
      });
      document.getElementById('selectRelBarbAdmin')?.addEventListener('change', (ev) => {
        barbeiroRelSelecionado = ev.target.value;
        renderizarAdmin();
      });
      return;
    }

    if (catalogoAtivo === 'suporte') {
      sec.innerHTML = renderizarSuporte();
      sec.querySelectorAll('[data-sup-filtro]').forEach((btn) => {
        btn.addEventListener('click', () => {
          filtroSuporte = btn.dataset.supFiltro || 'abertos';
          renderizarAdmin();
        });
      });
      document.getElementById('formNovoTicketAdmin')?.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const assunto = document.getElementById('ticketAssuntoAdmin')?.value.trim();
        const mensagem = document.getElementById('ticketMsgAdmin')?.value.trim();
        if (!assunto || !mensagem) return;
        const atual = obterSuporte();
        atual.unshift({ id: `sup-${Date.now()}`, assunto, mensagem, status: 'aberto', criadoEm: Date.now() });
        salvarSuporte(atual);
        renderizarAdmin();
      });
      sec.querySelectorAll('[data-sup-toggle]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.supToggle;
          const atual = obterSuporte().map((t) =>
            t.id === id ? { ...t, status: t.status === 'resolvido' ? 'aberto' : 'resolvido' } : t
          );
          salvarSuporte(atual);
          renderizarAdmin();
        });
      });
      return;
    }

    sec.innerHTML = renderizarCatalogo(contas, barbeiros, Array.isArray(fila) ? fila : []);

    if (subabaCatalogo === 'pix') {
      const slotPix = document.getElementById('slotPixAdminIntegrado');
      const idInicial =
        barbeiros.find((b) => b.id === pixAdminBarbSelecionado)?.id || barbeiros[0]?.id || 'barb-1';
      pixAdminBarbSelecionado = idInicial;

      if (slotPix) {
        slotPix.innerHTML = `
          <div class="subfiltros-barra" style="margin-bottom:12px;">
            <label class="auth-campo" style="flex:1;min-width:200px;">
              <span>Selecionar Barbearia / ID</span>
              <select id="selectPixAdminBarbId">
                ${barbeiros
                  .map(
                    (b) =>
                      `<option value="${escaparHtml(b.id)}" ${b.id === idInicial ? 'selected' : ''}>${escaparHtml(b.nome)} (${escaparHtml(b.id)})</option>`
                  )
                  .join('')}
              </select>
            </label>
          </div>
          <div id="slotPixAdminCard"></div>
        `;
        const selectId = document.getElementById('selectPixAdminBarbId');
        const cardHost = document.getElementById('slotPixAdminCard');
        const pintar = (alvo) => {
          pixAdminBarbSelecionado = alvo;
          window.NaReguaPix?.renderizarCardConfigBarbeiro?.(cardHost, alvo);
        };
        pintar(idInicial);
        selectId?.addEventListener('change', (ev) => pintar(ev.target.value));
      }
    }

    sec.querySelectorAll('[data-adm-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        subabaCatalogo = btn.dataset.admCat || 'contas';
        renderizarAdmin();
      });
    });

    document.getElementById('btnToggleFormBarb')?.addEventListener('click', () => {
      formNovoBarbeiroAberto = !formNovoBarbeiroAberto;
      renderizarAdmin();
    });

    document.getElementById('btnToggleCardBarbeiros')?.addEventListener('click', () => {
      cardBarbeirosAberto = !cardBarbeirosAberto;
      renderizarAdmin();
    });

    document.getElementById('btnToggleCardContas')?.addEventListener('click', () => {
      cardContasAberto = !cardContasAberto;
      renderizarAdmin();
    });

    document.getElementById('buscaContaAdmin')?.addEventListener('input', (ev) => {
      buscaConta = ev.target.value;
      renderizarAdmin();
    });

    document.getElementById('filtroTipoContaAdmin')?.addEventListener('change', (ev) => {
      filtroTipoConta = ev.target.value;
      renderizarAdmin();
    });

    document.getElementById('formCriarBarbeiroAdmin')?.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const nome = document.getElementById('novoBarbNome')?.value.trim();
      const barbId = normalizarId(document.getElementById('novoBarbId')?.value);
      const usuario = normalizarId(document.getElementById('novoBarbUsuario')?.value);
      const senha = document.getElementById('novoBarbSenha')?.value || '123';
      if (!nome || !barbId || !usuario) return;

      const agora = Date.now();
      const atual = window.NaReguaCorpo?.lerContas?.() || [];
      atual.push({
        id: `usr-${agora}`,
        nome,
        usuario,
        senha,
        perfil: 'barbeiro',
        barbeiroId: barbId,
        criadoEm: agora,
        expiraEm: agora + DIAS_VALIDADE * MS_DIA,
        suspensa: false
      });
      window.NaReguaCorpo?.salvarContas?.(atual);
      window.NaReguaCorpo?.definirStatusLoja?.(barbId, true);
      formNovoBarbeiroAberto = false;
      renderizarAdmin();
    });

    sec.querySelectorAll('[data-renovar-barb]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = normalizarId(btn.dataset.renovarBarb);
        const atual = (window.NaReguaCorpo?.lerContas?.() || []).map((c) => {
          const cid = normalizarId(c.barbeiroId || c.id);
          if (c.perfil === 'barbeiro' && cid === id) {
            return renovarValidade30Dias(garantirValidadeBarbeiro(c));
          }
          return c;
        });
        window.NaReguaCorpo?.salvarContas?.(atual);
        window.NaReguaCorpo?.definirStatusLoja?.(id, true);
        renderizarAdmin();
      });
    });

    sec.querySelectorAll('[data-toggle-barb]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = normalizarId(btn.dataset.toggleBarb);
        const contaBarb = barbeiros.find((b) => b.id === id)?.conta;
        if (contaBarb && obterStatusValidade(contaBarb).suspensa) {
          window.alert('Barbearia suspensa por vencimento. Clique em "Renovar +30d" para reativar.');
          return;
        }
        const aberta = btn.dataset.aberta === '1';
        window.NaReguaCorpo?.definirStatusLoja?.(id, !aberta);
        renderizarAdmin();
      });
    });

    sec.querySelectorAll('[data-edit-barb]').forEach((btn) => {
      btn.addEventListener('click', () => {
        barbeiroEditandoId = normalizarId(btn.dataset.editBarb);
        renderizarAdmin();
      });
    });

    sec.querySelectorAll('[data-copiar-url-barb]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.copiarUrlBarb;
        const urlId = window.NaReguaPix?.construirUrlBarbearia?.(id) || window.location.href;
        try {
          await navigator.clipboard.writeText(urlId);
          btn.textContent = 'URL copiada!';
        } catch (_) {
          btn.textContent = 'Erro';
        }
        setTimeout(() => {
          btn.textContent = 'Copiar URL';
        }, 1800);
      });
    });

    sec.querySelectorAll('[data-cancel-barb]').forEach((btn) => {
      btn.addEventListener('click', () => {
        barbeiroEditandoId = null;
        renderizarAdmin();
      });
    });

    sec.querySelectorAll('[data-salvar-barb]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = normalizarId(btn.dataset.salvarBarb);
        const li = btn.closest('.painel-item');
        const novoNome = li?.querySelector('.edit-barb-nome')?.value.trim();
        if (!novoNome) return;
        const atual = (window.NaReguaCorpo?.lerContas?.() || []).map((c) =>
          c.perfil === 'barbeiro' && normalizarId(c.barbeiroId || c.id) === id
            ? { ...c, nome: novoNome }
            : c
        );
        window.NaReguaCorpo?.salvarContas?.(atual);
        barbeiroEditandoId = null;
        renderizarAdmin();
      });
    });

    sec.querySelectorAll('[data-del-barb]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = normalizarId(btn.dataset.delBarb);
        if (!window.confirm(`Excluir o barbeiro ${id}?`)) return;
        const atual = (window.NaReguaCorpo?.lerContas?.() || []).filter(
          (c) => !(c.perfil === 'barbeiro' && normalizarId(c.barbeiroId || c.id) === id)
        );
        window.NaReguaCorpo?.salvarContas?.(atual);
        renderizarAdmin();
      });
    });

    sec.querySelectorAll('[data-del-conta]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.delConta;
        if (!window.confirm('Remover esta conta?')) return;
        const atual = (window.NaReguaCorpo?.lerContas?.() || []).filter((c) => c.id !== id);
        window.NaReguaCorpo?.salvarContas?.(atual);
        renderizarAdmin();
      });
    });

    document.getElementById('filtroBarbHistAdmin')?.addEventListener('change', (ev) => {
      barbeiroHistSelecionado = ev.target.value;
      renderizarAdmin();
    });
    document.getElementById('filtroPgtoHistAdmin')?.addEventListener('change', (ev) => {
      filtroPgtoHist = ev.target.value;
      renderizarAdmin();
    });
    document.getElementById('filtroPeriodoHistAdmin')?.addEventListener('change', (ev) => {
      filtroPeriodoHist = ev.target.value;
      renderizarAdmin();
    });

    sec.querySelectorAll('[data-adm-hist-st]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.admHistId;
        const st = btn.dataset.admHistSt;
        const lista = obterHistorico().map((h) => (h.id === id ? { ...h, statusPagamento: st } : h));
        salvarHistorico(lista);
        renderizarAdmin();
      });
    });

    sec.querySelectorAll('[data-adm-hist-del]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.admHistDel;
        salvarHistorico(obterHistorico().filter((h) => h.id !== id));
        renderizarAdmin();
      });
    });

    document.getElementById('btnExportarBackupJson')?.addEventListener('click', () => {
      const payload = construirBackupPayload();
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `naregua-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      const fb = document.getElementById('feedbackBackupAdmin');
      if (fb) fb.textContent = 'Backup JSON exportado com sucesso.';
    });

    document.getElementById('inputImportarBackupJson')?.addEventListener('change', (ev) => {
      const file = ev.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result || '{}'));
          const ok = aplicarBackupPayload(parsed);
          const fb = document.getElementById('feedbackBackupAdmin');
          if (fb) {
            fb.style.color = ok ? '#4ade80' : '#f87171';
            fb.textContent = ok ? 'Backup restaurado com sucesso!' : 'Arquivo de backup inválido.';
          }
          renderizarAdmin();
        } catch (_) {
          const fb = document.getElementById('feedbackBackupAdmin');
          if (fb) {
            fb.style.color = '#f87171';
            fb.textContent = 'Erro ao ler o JSON.';
          }
        }
      };
      reader.readAsText(file);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', renderizarAdmin);
  } else {
    renderizarAdmin();
  }
  document.addEventListener('naregua:sessao-alterada', renderizarAdmin);
  document.addEventListener('naregua:estado-alterado', renderizarAdmin);

  window.NaReguaAdmin = {
    renderizar: renderizarAdmin,
    obterStatusValidade,
    definirCatalogo: (cat) => {
      catalogoAtivo = ['catalogo', 'relatorio', 'suporte'].includes(cat) ? cat : 'catalogo';
      renderizarAdmin();
    }
  };
})();