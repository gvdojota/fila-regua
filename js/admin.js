(function () {
  const D = window.NaReguaAdminDados;
  const M = window.NaReguaAdminModais;
  if (!D || !M) return;

  let catalogoAtivo = 'admin';    // 'admin' | 'relatorio' | 'suporte'
  let subabaAdmin = 'barbearias'; // 'barbearias' | 'nova' | 'contas'
  let subabaContas = 'clientes';  // 'clientes' | 'barbearias'
  let subabaRel = 'assinaturas';  // 'assinaturas' | 'pix' | 'indicacoes'
  let subabaSuporte = 'avisos';   // 'avisos' | 'backup'

  let filtroSyncConta = 'firebase'; // 'firebase'
  let buscaConta = '';
  let buscaBarbeariaId = '';
  let menuAbertoBarbId = null;
  let menuAbertoContaId = null;
  let barbeiroEditandoId = null;

  function filtrarListaNoDom(listaId, contadorId, prefixoContador, termo) {
    const ul = document.getElementById(listaId);
    if (!ul) return;

    const limpo = String(termo || '').trim().toLowerCase();
    const cpfBusca = D.limparCpf(limpo);
    const itens = Array.from(ul.querySelectorAll('li[data-busca-texto]'));
    let visiveis = 0;

    itens.forEach((li) => {
      if (!limpo) {
        li.style.display = '';
        visiveis += 1;
        return;
      }

      const texto = String(li.dataset.buscaTexto || '').toLowerCase();
      const cpfItem = D.limparCpf(li.dataset.buscaCpf || '');
      const bateTexto = texto.includes(limpo);
      const bateCpf = cpfBusca.length >= 3 && cpfItem.includes(cpfBusca);
      const visivel = bateTexto || bateCpf;

      li.style.display = visivel ? '' : 'none';
      if (visivel) visiveis += 1;
    });

    const elContador = document.getElementById(contadorId);
    if (elContador) {
      elContador.textContent = `${prefixoContador} (${visiveis})`;
    }
  }

  function renderizarAuditoriaRecente() {
    const logs = D.lerJson(D.CHAVE_AUDITORIA, []);
    if (!Array.isArray(logs) || !logs.length) return '';
    return `
      <article class="cartao-corpo">
        <h2>Auditoria Recente</h2>
        <ul class="painel-lista">
          ${logs
            .slice(0, 6)
            .map(
              (item) => `
            <li class="painel-item">
              <div class="painel-item-topo">
                <strong>${D.escaparHtml(item.acao)}</strong>
                <span>${new Date(Number(item.em || Date.now())).toLocaleString('pt-BR')}</span>
              </div>
              <span>${D.escaparHtml(item.detalhe)}</span>
            </li>
          `
            )
            .join('')}
        </ul>
      </article>
    `;
  }

  function renderizarAbaAdmin(contas, barbeiros, fila, sessao) {
    const historico = D.lerJson(D.CHAVE_HISTORICO, []);
    const termo = buscaConta.trim().toLowerCase();
    const solicitacoes = window.NaReguaAprovacoes?.lerSolicitacoes?.() || [];
    const pendentes = solicitacoes.filter((s) => s.status === 'pendente');

    const clientesLista = contas.filter((c) => c && c.perfil === 'cliente');
    const totalFirebase = contas.length;

    const clientesFiltrados = clientesLista.filter((c) => {
      if (!termo) return true;
      return (
        String(c.nome || '').toLowerCase().includes(termo) ||
        String(c.email || '').toLowerCase().includes(termo) ||
        String(c.usuario || '').toLowerCase().includes(termo) ||
        D.limparCpf(c.cpf).includes(D.limparCpf(termo))
      );
    });

    const barbeirosContaFiltrados = barbeiros.filter((b) => {
      if (!termo) return true;
      return (
        b.id.includes(termo) ||
        String(b.nome || '').toLowerCase().includes(termo) ||
        String(b.conta?.nome || '').toLowerCase().includes(termo) ||
        String(b.conta?.email || '').toLowerCase().includes(termo) ||
        D.limparCpf(b.conta?.cpf).includes(D.limparCpf(termo))
      );
    });

    const termoBarb = buscaBarbeariaId.trim().toLowerCase();
    const barbeirosFiltrados = barbeiros.filter((b) => {
      if (!termoBarb) return true;
      return (
        b.id.includes(termoBarb) ||
        String(b.nome || '').toLowerCase().includes(termoBarb) ||
        String(b.conta?.nome || '').toLowerCase().includes(termoBarb) ||
        String(b.conta?.email || '').toLowerCase().includes(termoBarb) ||
        D.limparCpf(b.conta?.cpf).includes(D.limparCpf(termoBarb))
      );
    });

    return `
      <div class="subabas-barra">
        <button type="button" class="subaba-btn ${subabaAdmin === 'barbearias' ? 'ativa' : ''}" data-adm-sub="barbearias">Barbearias (${barbeiros.length})</button>
        <button type="button" class="subaba-btn ${subabaAdmin === 'nova' ? 'ativa' : ''}" data-adm-sub="nova">Nova Loja</button>
        <button type="button" class="subaba-btn ${subabaAdmin === 'contas' ? 'ativa' : ''}" data-adm-sub="contas">Contas (${contas.length})</button>
      </div>

      ${
        subabaAdmin === 'nova'
          ? `
        <article class="cartao-corpo">
          <h2>Cadastrar Nova Barbearia</h2>
          <p>O <strong>CPF obrigatório</strong> protege seu app contra contas duplicadas e fraudes no sistema de indicações. A conta é criada directamente no Firebase.</p>
          <form id="formCriarBarbeiroAdmin" class="auth-form" style="margin-top:12px;">
            <label class="auth-campo"><span>Nome da barbearia / barbeiro</span><input type="text" id="novoBarbNome" required placeholder="ex: Barbearia Centro" /></label>
            <label class="auth-campo"><span>CPF do barbeiro (obrigatório)</span><input type="text" id="novoBarbCpf" required inputmode="numeric" placeholder="000.000.000-00" /></label>
            <label class="auth-campo"><span>ID da barbearia</span><input type="text" id="novoBarbId" required placeholder="ex: barb-centro" /></label>
            <label class="auth-campo"><span>E-mail de login</span><input type="email" id="novoBarbEmail" required placeholder="ex: barbearia@email.com" /></label>
            <label class="auth-campo"><span>Senha inicial (mín. 6 caracteres)</span><input type="text" id="novoBarbSenha" value="123456" required /></label>
            <label class="auth-campo">
              <span>Indicado por qual barbearia? (opcional)</span>
              <input
                type="text"
                id="novoBarbIndicador"
                list="listaIndicadoresBarb"
                placeholder="Digite o ID ou nome (ex: barb-centro)"
                autocomplete="off"
              />
              <datalist id="listaIndicadoresBarb">
                ${barbeiros.map((b) => `<option value="${D.escaparHtml(b.id)}">${D.escaparHtml(b.nome)}</option>`).join('')}
              </datalist>
            </label>
            <div id="erroNovaBarbAdmin" class="auth-erro"></div>
            <button type="submit" class="auth-submit">Criar barbearia (30 dias)</button>
          </form>
        </article>
      `
          : subabaAdmin === 'contas'
            ? `
        <div class="subfiltros-barra" style="margin-bottom:10px;">
          <button type="button" class="subfiltro-chip ${subabaContas === 'clientes' ? 'ativo' : ''}" data-contas-sub="clientes">
            👤 Clientes (${clientesLista.length})
          </button>
          <button type="button" class="subfiltro-chip ${subabaContas === 'barbearias' ? 'ativo' : ''}" data-contas-sub="barbearias">
            💈 Barbearias (${barbeiros.length}${pendentes.length ? ` · ${pendentes.length} pend.` : ''})
          </button>
        </div>

        <article class="cartao-corpo">
          <div class="subfiltros-barra" style="margin-top:0;margin-bottom:12px;">
            <input type="search" id="buscaContaAdmin" value="${D.escaparHtml(buscaConta)}" placeholder="${subabaContas === 'clientes' ? 'Buscar cliente...' : 'Buscar barbearia ou ID...'}" style="flex:1;min-width:180px;" />
            <select id="filtroSyncContaAdmin">
              <option value="firebase" selected>Firebase (${totalFirebase})</option>
            </select>
          </div>

          ${
            subabaContas === 'clientes'
              ? `
            <h2 id="contadorClientesAdmin">Clientes Cadastrados (${clientesFiltrados.length})</h2>
            <ul id="listaClientesAdmin" class="painel-lista">
              ${
                clientesFiltrados.length
                  ? clientesFiltrados
                      .map((c) => {
                        const menuContaAberto = menuAbertoContaId === c.id;
                        const podeExcluirConta = !D.ehSessaoAtual(c, sessao);
                        const freq = D.obterBarbeariaMaisFrequentada(c, fila, historico);
                        const buscaTexto = [c.nome, c.email, c.usuario, c.id, freq?.id].filter(Boolean).join(' ');
                        return `
                    <li
                      class="painel-item"
                      data-busca-texto="${D.escaparHtml(buscaTexto)}"
                      data-busca-cpf="${D.escaparHtml(D.limparCpf(c.cpf))}"
                      style="position:relative;overflow:visible;z-index:${menuContaAberto ? 50 : 1};"
                    >
                      <div class="painel-item-topo" style="align-items:flex-start;gap:8px;">
                        <div style="min-width:0;flex:1;">
                          <strong style="display:block;font-size:1.02rem;color:#fff;">${D.escaparHtml(c.nome || c.usuario || 'Cliente')}</strong>
                          <span style="display:block;font-size:0.84rem;opacity:0.85;margin-top:2px;">
                            ${freq ? `Mais frequenta: <strong style="color:#facc15;">${D.escaparHtml(freq.id)}</strong>` : 'Sem visitas registadas'}
                          </span>
                          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px;">
                            ${D.badgeSyncFirebase(c)}
                            ${c.bloqueadaManual || c.suspensa ? `<span class="nr-badge nr-badge-erro">Bloqueada</span>` : ''}
                          </div>
                        </div>
                        <button
                          type="button"
                          class="btn-acao-sm btn-editar"
                          data-toggle-menu-conta="${D.escaparHtml(c.id)}"
                          aria-label="Mais opções"
                          style="padding:4px 10px;font-size:1.1rem;line-height:1;"
                        >⋮</button>
                      </div>

                      ${
                        menuContaAberto
                          ? `
                        <div class="nr-dropdown-menu">
                          <button type="button" class="btn-acao-sm btn-editar nr-menu-item" data-ver-dados-conta="${D.escaparHtml(c.id)}">📄 Ver / Editar dados</button>
                          <button type="button" class="btn-acao-sm btn-editar nr-menu-item" data-adm-reset-senha="${D.escaparHtml(c.id)}">🔑 Trocar senha</button>
                          ${podeExcluirConta ? `<button type="button" class="btn-acao-sm btn-remover nr-menu-item" data-del-conta="${D.escaparHtml(c.id)}">🗑️ Excluir</button>` : ''}
                        </div>
                      `
                          : ''
                      }
                    </li>
                  `;
                      })
                      .join('')
                  : '<li class="painel-item"><span>Nenhum cliente encontrado.</span></li>'
              }
            </ul>
          `
              : `
            <div style="margin-bottom:16px;">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
                <h2 style="margin:0;">Pendentes a aguardar aprovação</h2>
                <span class="subfiltro-chip ${pendentes.length ? 'ativo' : ''}">${pendentes.length} pendente(s)</span>
              </div>
              <ul class="painel-lista">
                ${
                  pendentes.length
                    ? pendentes
                        .map(
                          (s) => `
                      <li class="painel-item" style="border-color:rgba(250,204,21,0.55);">
                        <strong style="display:block;font-size:1.02rem;color:#fff;">${D.escaparHtml(s.barbearia)}</strong>
                        <span>${D.escaparHtml(s.nome)}</span>
                        <div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap;">
                          <button type="button" class="btn-acao-sm btn-editar" data-aprovar-sol="${D.escaparHtml(s.id)}">Aprovar 30 dias</button>
                          <button type="button" class="btn-acao-sm btn-remover" data-recusar-sol="${D.escaparHtml(s.id)}">Recusar</button>
                        </div>
                      </li>
                    `
                        )
                        .join('')
                    : '<li class="painel-item"><span>Nenhuma solicitação pendente no momento.</span></li>'
                }
              </ul>
            </div>

            <h2 id="contadorBarbeariasContasAdmin">Barbearias Cadastradas (${barbeirosContaFiltrados.length})</h2>
            <ul id="listaBarbeariasContasAdmin" class="painel-lista">
              ${
                barbeirosContaFiltrados.length
                  ? barbeirosContaFiltrados
                      .map((b) => {
                        const c = b.conta;
                        const menuContaAberto = menuAbertoContaId === c.id;
                        const val = D.obterStatusValidade(c);
                        const nomeBarbearia = c.barbearia || b.nome || b.id;
                        const nomeResponsavel = c.nome || c.usuario || b.id;
                        const buscaTexto = [b.id, nomeBarbearia, nomeResponsavel, c.email, c.usuario].filter(Boolean).join(' ');
                        return `
                    <li
                      class="painel-item"
                      data-busca-texto="${D.escaparHtml(buscaTexto)}"
                      data-busca-cpf="${D.escaparHtml(D.limparCpf(c.cpf))}"
                      style="position:relative;overflow:visible;z-index:${menuContaAberto ? 50 : 1};${val.alerta ? `border-color:${val.border};` : ''}"
                    >
                      <div class="painel-item-topo" style="align-items:flex-start;gap:8px;">
                        <div style="min-width:0;flex:1;">
                          <strong style="display:block;font-size:1.02rem;color:#fff;">${D.escaparHtml(nomeBarbearia)}</strong>
                          <span style="display:block;font-size:0.84rem;opacity:0.85;margin-top:2px;">${D.escaparHtml(nomeResponsavel)}</span>
                          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px;">
                            ${D.badgeSyncFirebase(c)}
                            <span class="${val.classeBadge}">${val.texto}</span>
                          </div>
                        </div>
                        <button
                          type="button"
                          class="btn-acao-sm btn-editar"
                          data-toggle-menu-conta="${D.escaparHtml(c.id)}"
                          aria-label="Mais opções"
                          style="padding:4px 10px;font-size:1.1rem;line-height:1;"
                        >⋮</button>
                      </div>

                      ${
                        menuContaAberto
                          ? `
                        <div class="nr-dropdown-menu">
                          <button type="button" class="btn-acao-sm btn-editar nr-menu-item" data-ver-dados-conta="${D.escaparHtml(c.id)}">📄 Ver / Editar dados</button>
                          <button type="button" class="btn-acao-sm btn-editar nr-menu-item" data-adm-reset-senha="${D.escaparHtml(c.id)}">🔑 Trocar senha</button>
                          <button type="button" class="btn-acao-sm btn-remover nr-menu-item" data-del-barb="${D.escaparHtml(b.id)}">🗑️ Excluir</button>
                        </div>
                      `
                          : ''
                      }
                    </li>
                  `;
                      })
                      .join('')
                  : '<li class="painel-item"><span>Nenhuma barbearia cadastrada.</span></li>'
              }
            </ul>
          `
          }
        </article>
        ${renderizarAuditoriaRecente()}
      `
            : `
        <article class="cartao-corpo">
          <h2 id="contadorBarbeariasAdmin">Barbearias & IDs (${barbeirosFiltrados.length}/${barbeiros.length})</h2>
          <p>Fila total ativa: <strong>${fila.length}</strong> cliente(s).</p>
          <div class="subfiltros-barra" style="margin-top:10px;">
            <input
              type="search"
              id="buscaBarbeariaIdAdmin"
              value="${D.escaparHtml(buscaBarbeariaId)}"
              placeholder="Pesquisar por nome ou ID..."
              style="flex:1;min-width:180px;"
            />
          </div>
          <ul id="listaBarbeariasAdmin" class="painel-lista">
            ${
              barbeirosFiltrados.length
                ? barbeirosFiltrados
                    .map((b) => {
                      const st = window.NaReguaCorpo?.obterStatusLoja?.(b.id);
                      const aberta = st ? st.aberta !== false : true;
                      const val = D.obterStatusValidade(b.conta);
                      const qtdFila = fila.filter((i) => D.normalizarId(i.barbeiroId) === b.id).length;
                      const editando = barbeiroEditandoId === b.id;
                      const menuAberto = menuAbertoBarbId === b.id;
                      const nomeBarbearia = b.conta.barbearia || b.nome || b.id;
                      const nomeResponsavel = b.conta.nome || '';
                      const buscaTexto = [b.id, nomeBarbearia, nomeResponsavel, b.conta.email, b.conta.usuario].filter(Boolean).join(' ');

                      return `
                  <li
                    class="painel-item"
                    data-busca-texto="${D.escaparHtml(buscaTexto)}"
                    data-busca-cpf="${D.escaparHtml(D.limparCpf(b.conta.cpf))}"
                    style="position:relative;overflow:visible;z-index:${menuAberto ? 50 : 1};${val.alerta ? `border-color:${val.border};` : ''}"
                  >
                    <div class="painel-item-topo" style="align-items:flex-start;gap:8px;">
                      <div style="min-width:0;flex:1;">
                        <strong style="display:block;font-size:1.05rem;font-weight:800;color:#fff;line-height:1.25;">${D.escaparHtml(nomeBarbearia)}</strong>
                        ${nomeResponsavel && nomeResponsavel !== nomeBarbearia ? `<span style="display:block;font-size:0.82rem;opacity:0.8;margin-top:2px;">${D.escaparHtml(nomeResponsavel)}</span>` : ''}
                        <span class="nr-tag-id">ID: ${D.escaparHtml(b.id)}</span>
                        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px;">
                          ${D.badgeSyncFirebase(b.conta)}
                          <span class="${val.classeBadge}">${val.texto}</span>
                          <span class="subfiltro-chip ${!val.suspensa && aberta ? 'ativo' : ''}">${val.suspensa ? 'Inativa' : aberta ? 'Aberta' : 'Fechada'}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        class="btn-acao-sm btn-editar"
                        data-toggle-menu-barb="${D.escaparHtml(b.id)}"
                        aria-label="Mais opções"
                        style="padding:4px 10px;font-size:1.1rem;line-height:1;"
                      >⋮</button>
                    </div>

                    ${
                      menuAberto
                        ? `
                      <div class="nr-dropdown-menu">
                        <button type="button" class="btn-acao-sm btn-editar nr-menu-item" data-ver-dados-conta="${D.escaparHtml(b.conta.id)}">📄 Ver / Editar dados</button>
                        <button type="button" class="btn-acao-sm btn-editar nr-menu-item" data-gerir-cadeiras="${D.escaparHtml(b.id)}" data-gerir-cadeiras-nome="${D.escaparHtml(nomeBarbearia)}">💺 Cadeiras</button>
                        <button type="button" class="btn-acao-sm btn-editar nr-menu-item" data-adm-reset-senha="${D.escaparHtml(b.conta.id)}">🔑 Trocar senha</button>
                        <button type="button" class="btn-acao-sm btn-editar nr-menu-item" data-copiar-url-barb="${D.escaparHtml(b.id)}">🔗 Copiar link</button>
                        <button type="button" class="btn-acao-sm btn-editar nr-menu-item" data-edit-barb="${D.escaparHtml(b.id)}">✏️ Renomear</button>
                        <button type="button" class="btn-acao-sm btn-remover nr-menu-item" data-del-barb="${D.escaparHtml(b.id)}">🗑️ Excluir</button>
                      </div>
                    `
                        : ''
                    }

                    <span style="display:block;margin-top:8px;font-size:0.84rem;opacity:0.9;">${qtdFila} na fila</span>
                    ${
                      editando
                        ? `
                      <div class="auth-form" style="margin-top:8px;">
                        <input type="text" class="edit-barb-nome" value="${D.escaparHtml(nomeBarbearia)}" />
                        <div class="conta-linha-dupla">
                          <button type="button" class="btn-acao-sm btn-editar" data-salvar-barb="${D.escaparHtml(b.id)}">Salvar</button>
                          <button type="button" class="btn-acao-sm btn-remover" data-cancel-barb="1">Cancelar</button>
                        </div>
                      </div>
                    `
                        : ''
                    }
                  </li>
                `;
                    })
                    .join('')
                : '<li class="painel-item"><span>Nenhuma barbearia encontrada para essa pesquisa.</span></li>'
            }
          </ul>
        </article>
      `
      }
    `;
  }

  function renderizarAbaRelatorio(barbeiros) {
    const ativas = barbeiros.filter((b) => !D.obterStatusValidade(b.conta).suspensa).length;
    const vencendo = barbeiros.filter((b) => {
      const v = D.obterStatusValidade(b.conta);
      return !v.suspensa && v.diasRestantes <= D.ALERTA_DIAS;
    }).length;
    const vencidas = barbeiros.filter((b) => D.obterStatusValidade(b.conta).suspensa).length;
    const pixAdmin = D.obterPixAdmin();
    const indicacoes = window.NaReguaIndicacoes?.obterResumoPorBarbeiro?.(barbeiros) || [];

    return `
      <div class="subabas-barra">
        <button type="button" class="subaba-btn ${subabaRel === 'assinaturas' ? 'ativa' : ''}" data-rel-sub="assinaturas">Assinaturas</button>
        <button type="button" class="subaba-btn ${subabaRel === 'pix' ? 'ativa' : ''}" data-rel-sub="pix">PIX / Cobrança</button>
        <button type="button" class="subaba-btn ${subabaRel === 'indicacoes' ? 'ativa' : ''}" data-rel-sub="indicacoes">Indicações</button>
      </div>

      ${
        subabaRel === 'pix'
          ? `
        <article class="cartao-corpo">
          <h2>PIX / Cobrança das Mensalidades</h2>
          <p>Defina a sua chave PIX e mensagem padrão para cobrar renovações manualmente (sem gateway).</p>
          <form id="formPixAdminCobranca" class="auth-form" style="margin-top:12px;">
            <label class="auth-campo"><span>A sua chave PIX</span><input type="text" id="pixAdminChave" value="${D.escaparHtml(pixAdmin.chave)}" placeholder="CPF, telefone, e-mail ou aleatória" /></label>
            <label class="auth-campo"><span>Valor padrão da mensalidade (R$)</span><input type="text" id="pixAdminValor" value="${D.escaparHtml(pixAdmin.valorMensalidade)}" placeholder="ex: 35,00" /></label>
            <label class="auth-campo"><span>Mensagem pronta de cobrança</span><textarea id="pixAdminMsg" rows="3" class="pix-copia-cola">${D.escaparHtml(pixAdmin.mensagem)}</textarea></label>
            <div class="conta-linha-dupla">
              <button type="submit" class="auth-submit">Guardar cobrança</button>
              <button type="button" id="btnCopiarMsgCobranca" class="auth-aba">Copiar mensagem</button>
            </div>
          </form>
        </article>
      `
          : subabaRel === 'indicacoes'
            ? `
        <article class="cartao-corpo">
          <h2>Indicações (2 CPFs novos = +30 dias)</h2>
          <p>A aprovação é <strong>manual</strong>: confira os indicados e clique em aprovar para libertar +30 dias grátis.</p>
          <ul class="painel-lista">
            ${
              indicacoes.length
                ? indicacoes
                    .map(
                      (ind) => `
                  <li class="painel-item" style="${ind.prontoParaBonus ? 'border-color:rgba(74,222,128,0.6);' : ''}">
                    <div class="painel-item-topo">
                      <div style="min-width:0;flex:1;">
                        <strong style="display:block;font-size:1.02rem;color:#fff;">${D.escaparHtml(ind.nome)}</strong>
                        <span class="nr-tag-id">ID: ${D.escaparHtml(ind.barbeiroId)}</span>
                      </div>
                      <span class="subfiltro-chip ${ind.prontoParaBonus ? 'ativo' : ''}">${ind.pendentesCount}/2 indicações</span>
                    </div>
                    <span style="display:block;margin-top:8px;">Total histórico: ${ind.totalHistorico}</span>
                    ${
                      ind.prontoParaBonus
                        ? `
                      <div style="margin-top:8px;">
                        <button type="button" class="btn-chamar" data-aprovar-bonus="${D.escaparHtml(ind.barbeiroId)}">Aprovar e libertar +30d</button>
                      </div>
                    `
                        : ''
                    }
                  </li>
                `
                    )
                    .join('')
                : '<li class="painel-item"><span>Nenhuma barbearia cadastrada.</span></li>'
            }
          </ul>
        </article>
      `
            : `
        <article class="cartao-corpo">
          <h2>Barbeiros & Assinaturas</h2>
          <div class="admin-metricas">
            <div class="admin-metrica"><strong>${ativas}</strong><span>Ativas</span></div>
            <div class="admin-metrica"><strong>${vencendo}</strong><span>A vencer (≤5d)</span></div>
            <div class="admin-metrica"><strong>${vencidas}</strong><span>Vencidas/Bloq.</span></div>
          </div>
          <ul class="painel-lista">
            ${
              barbeiros.length
                ? barbeiros
                    .map((b) => {
                      const val = D.obterStatusValidade(b.conta);
                      const vencTexto = new Date(Number(b.conta.expiraEm || Date.now())).toLocaleDateString('pt-BR');
                      return `
                  <li class="painel-item" style="${val.alerta ? `border-color:${val.border};` : ''}">
                    <div class="painel-item-topo" style="align-items:flex-start;gap:10px;">
                      <div style="min-width:0;flex:1;">
                        <strong style="display:block;font-size:1.05rem;font-weight:800;color:#fff;line-height:1.25;">${D.escaparHtml(b.nome)}</strong>
                        <span class="nr-tag-id">ID: ${D.escaparHtml(b.id)}</span>
                      </div>
                      <div style="display:flex;flex-direction:column;align-items:flex-end;gap:5px;flex-shrink:0;">
                        ${D.badgeSyncFirebase(b.conta)}
                        <span class="${val.classeBadge}">${val.texto}</span>
                      </div>
                    </div>
                    <span style="display:block;margin-top:10px;font-size:0.84rem;opacity:0.85;">Vencimento: ${vencTexto}</span>
                    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px;">
                      <button type="button" class="btn-acao-sm" data-renovar-barb="${D.escaparHtml(b.id)}" style="background:rgba(22,163,74,0.18);color:#4ade80;border:1px solid rgba(74,222,128,0.45);">Renovar +30d</button>
                      <button type="button" class="btn-acao-sm btn-editar" data-bloquear-barb="${D.escaparHtml(b.id)}">${b.conta.bloqueadaManual ? 'Desbloquear' : 'Bloquear'}</button>
                      <button type="button" class="btn-acao-sm btn-remover" data-del-barb="${D.escaparHtml(b.id)}">Excluir</button>
                    </div>
                  </li>
                `;
                    })
                    .join('')
                : '<li class="painel-item"><span>Nenhuma barbearia cadastrada.</span></li>'
            }
          </ul>
        </article>
      `
      }
    `;
  }

  function renderizarAbaSuporte() {
    const tickets = D.lerJson(D.CHAVE_SUPORTE, []);
    const backupMeta = D.lerJson(D.CHAVE_BACKUP_META, null);

    return `
      <div class="subabas-barra">
        <button type="button" class="subaba-btn ${subabaSuporte === 'avisos' ? 'ativa' : ''}" data-sup-sub="avisos">Suporte & Avisos</button>
        <button type="button" class="subaba-btn ${subabaSuporte === 'backup' ? 'ativa' : ''}" data-sup-sub="backup">Backup & Limpeza</button>
      </div>

      ${
        subabaSuporte === 'backup'
          ? `
        <article class="cartao-corpo">
          <h2>Backup & Limpeza</h2>
          <p>Exporte todos os dados em JSON ou restaure uma cópia de segurança anterior.</p>
          ${backupMeta?.ultimaRestauracao ? `<p style="font-size:0.84rem;margin-top:6px;">Última restauração: <strong>${new Date(backupMeta.ultimaRestauracao).toLocaleString('pt-BR')}</strong></p>` : ''}
          <div class="conta-linha-dupla" style="margin-top:12px;">
            <button type="button" id="btnExportarBackupJson" class="auth-submit">Exportar JSON</button>
            <label class="auth-aba ativa" style="display:flex;align-items:center;justify-content:center;cursor:pointer;">
              Importar JSON
              <input type="file" id="inputImportarBackupJson" accept="application/json,.json" style="display:none;" />
            </label>
          </div>
          <div style="margin-top:14px;display:flex;flex-direction:column;gap:8px;">
            <button type="button" id="btnPurgarContasLocais" class="btn-acao-sm btn-editar">Purgar contas locais (sem Firebase)</button>
            <button type="button" id="btnLimparFilasFantasmas" class="btn-perigo-conta">Limpar todas as filas de teste</button>
          </div>
          <div id="feedbackBackupAdmin" class="auth-erro" style="color:#4ade80;margin-top:10px;"></div>
        </article>
        ${renderizarAuditoriaRecente()}
      `
          : `
        <article class="cartao-corpo">
          <h2>Disparar Aviso Geral</h2>
          <p>Envie um aviso para todos os barbeiros e clientes na aplicação.</p>
          <form id="formAvisoGeralAdmin" class="auth-form" style="margin-top:10px;">
            <label class="auth-campo"><span>Título</span><input type="text" id="avisoGeralTitulo" required placeholder="ex: Atualização no Na Régua" /></label>
            <label class="auth-campo"><span>Mensagem</span><input type="text" id="avisoGeralMsg" required placeholder="Escreva o aviso..." /></label>
            <button type="submit" class="auth-submit">Enviar aviso geral</button>
          </form>
        </article>

        <article class="cartao-corpo">
          <h2>Chamados Internos (${tickets.length})</h2>
          <ul class="painel-lista">
            ${
              tickets.length
                ? tickets
                    .slice(0, 15)
                    .map(
                      (t) => `
                  <li class="painel-item">
                    <strong>${D.escaparHtml(t.assunto)}</strong>
                    <span>${D.escaparHtml(t.mensagem)}</span>
                  </li>
                `
                    )
                    .join('')
                : '<li class="painel-item"><span>Nenhum chamado registado.</span></li>'
            }
          </ul>
        </article>
      `
      }
    `;
  }

  function renderizarAdmin() {
    const sec = document.getElementById('aba-admin');
    const sessao = window.NaReguaCorpo?.obterSessao?.();
    if (!sec || !sessao || sessao.perfil !== 'admin') return;

    const contas = (window.NaReguaCorpo?.lerContas?.() || [])
      .map((c) => D.garantirValidadeBarbeiro(c))
      .filter((c) => D.isContaFirebase(c));
    const barbeiros = D.obterBarbeiros(contas);
    const fila = D.lerJson(D.CHAVE_FILA, []);

    if (catalogoAtivo === 'relatorio') {
      sec.innerHTML = renderizarAbaRelatorio(barbeiros);

      sec.querySelectorAll('[data-rel-sub]').forEach((btn) => {
        btn.addEventListener('click', () => {
          subabaRel = btn.dataset.relSub || 'assinaturas';
          renderizarAdmin();
        });
      });

      document.getElementById('formPixAdminCobranca')?.addEventListener('submit', (ev) => {
        ev.preventDefault();
        D.salvarJson(D.CHAVE_PIX_ADMIN, {
          chave: document.getElementById('pixAdminChave')?.value.trim() || '',
          valorMensalidade: document.getElementById('pixAdminValor')?.value.trim() || '29,99',
          mensagem: document.getElementById('pixAdminMsg')?.value.trim() || ''
        });
        alert('Dados de cobrança PIX guardados!');
      });

      document.getElementById('btnCopiarMsgCobranca')?.addEventListener('click', async () => {
        const chave = document.getElementById('pixAdminChave')?.value.trim() || '';
        const valor = document.getElementById('pixAdminValor')?.value.trim() || '';
        const msg = document.getElementById('pixAdminMsg')?.value.trim() || '';
        const texto = `${msg}\nChave PIX: ${chave}\nValor: R$ ${valor}`;
        try {
          await navigator.clipboard.writeText(texto);
          alert('Mensagem copiada!');
        } catch (_) {}
      });

      sec.querySelectorAll('[data-renovar-barb]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = D.normalizarId(btn.dataset.renovarBarb);
          const atual = (window.NaReguaCorpo?.lerContas?.() || []).map((c) =>
            c.perfil === 'barbeiro' && D.normalizarId(c.barbeiroId || c.id) === id
              ? D.renovarValidade30Dias(D.garantirValidadeBarbeiro(c))
              : c
          );
          window.NaReguaCorpo?.salvarContas?.(atual);
          D.registrarAuditoria('renovacao', `Barbearia ${id} renovada +30 dias`);
          renderizarAdmin();
        });
      });

      sec.querySelectorAll('[data-bloquear-barb]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = D.normalizarId(btn.dataset.bloquearBarb);
          let novoEstado = false;
          const atual = (window.NaReguaCorpo?.lerContas?.() || []).map((c) => {
            if (c.perfil === 'barbeiro' && D.normalizarId(c.barbeiroId || c.id) === id) {
              novoEstado = !c.bloqueadaManual;
              return { ...c, bloqueadaManual: novoEstado };
            }
            return c;
          });
          window.NaReguaCorpo?.salvarContas?.(atual);
          D.registrarAuditoria('bloqueio', `Barbearia ${id} ${novoEstado ? 'bloqueada' : 'desbloqueada'}`);
          renderizarAdmin();
        });
      });

      sec.querySelectorAll('[data-aprovar-bonus]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = D.normalizarId(btn.dataset.aprovarBonus);
          if (!window.confirm(`Aprovar prémio de indicação e libertar +30 dias grátis para ${id}?`)) return;
          const ok = window.NaReguaIndicacoes?.aprovarBonus30Dias?.(id);
          if (!ok) return;
          const atual = (window.NaReguaCorpo?.lerContas?.() || []).map((c) =>
            c.perfil === 'barbeiro' && D.normalizarId(c.barbeiroId || c.id) === id
              ? D.renovarValidade30Dias(D.garantirValidadeBarbeiro(c))
              : c
          );
          window.NaReguaCorpo?.salvarContas?.(atual);
          D.registrarAuditoria('bonus', `Bónus +30d aprovado para ${id}`);
          renderizarAdmin();
        });
      });

      sec.querySelectorAll('[data-del-barb]').forEach((btn) => {
        btn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          const id = D.normalizarId(btn.dataset.delBarb);
          menuAbertoBarbId = null;
          const alvos = contas.filter(
            (c) => c.perfil === 'barbeiro' && D.normalizarId(c.barbeiroId || c.id) === id
          );
          if (!window.confirm(`Excluir permanentemente a barbearia ${id}?`)) return;
          D.aplicarExclusaoESalvar(
            (c) => c.perfil === 'barbeiro' && D.normalizarId(c.barbeiroId || c.id) === id,
            alvos,
            `Barbearia ${id} removida`
          );
          renderizarAdmin();
        });
      });
      return;
    }

    if (catalogoAtivo === 'suporte') {
      sec.innerHTML = renderizarAbaSuporte();

      sec.querySelectorAll('[data-sup-sub]').forEach((btn) => {
        btn.addEventListener('click', () => {
          subabaSuporte = btn.dataset.supSub || 'avisos';
          renderizarAdmin();
        });
      });

      document.getElementById('formAvisoGeralAdmin')?.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const titulo = document.getElementById('avisoGeralTitulo')?.value.trim();
        const mensagem = document.getElementById('avisoGeralMsg')?.value.trim();
        if (!titulo || !mensagem) return;
        window.NaReguaCorpo?.enviarNotificacao?.({
          destinoPerfil: 'todos',
          titulo,
          mensagem,
          tipo: 'padrao'
        });
        D.registrarAuditoria('aviso', `Aviso geral: ${titulo}`);
        alert('Aviso geral enviado!');
        renderizarAdmin();
      });

      document.getElementById('btnExportarBackupJson')?.addEventListener('click', () => {
        const blob = new Blob([JSON.stringify(D.construirBackupPayload(), null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `naregua-backup-${new Date().toISOString().slice(0, 10)}.json`;
        a.click();
        URL.revokeObjectURL(url);
        D.registrarAuditoria('backup', 'Exportação JSON realizada');
        const fb = document.getElementById('feedbackBackupAdmin');
        if (fb) fb.textContent = 'Backup JSON exportado com sucesso.';
      });

      document.getElementById('inputImportarBackupJson')?.addEventListener('change', (ev) => {
        const file = ev.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          try {
            const ok = D.aplicarBackupPayload(JSON.parse(String(reader.result || '{}')));
            const fb = document.getElementById('feedbackBackupAdmin');
            if (fb) {
              fb.style.color = ok ? '#4ade80' : '#f87171';
              fb.textContent = ok ? 'Backup restaurado!' : 'Ficheiro inválido.';
            }
            renderizarAdmin();
          } catch (_) {}
        };
        reader.readAsText(file);
      });

      document.getElementById('btnPurgarContasLocais')?.addEventListener('click', () => {
        if (!window.confirm('Remover todas as contas sem vínculo no Firebase?')) return;
        const removidas = D.limparContasSemFirebase();
        const fb = document.getElementById('feedbackBackupAdmin');
        if (fb) fb.textContent = `${removidas} conta(s) local(is) removida(s).`;
        renderizarAdmin();
      });

      document.getElementById('btnLimparFilasFantasmas')?.addEventListener('click', () => {
        if (!window.confirm('Tem a certeza? Isto vai limpar todas as filas abertas.')) return;
        if (!window.confirm('Confirmação final: deseja mesmo zerar as filas de teste agora?')) return;
        D.salvarJson(D.CHAVE_FILA, []);
        D.registrarAuditoria('limpeza', 'Todas as filas ativas foram zeradas');
        document.dispatchEvent(new CustomEvent('naregua:fila-alterada', { detail: { fila: [] } }));
        renderizarAdmin();
      });
      return;
    }

    sec.innerHTML = renderizarAbaAdmin(contas, barbeiros, Array.isArray(fila) ? fila : [], sessao);

    sec.querySelectorAll('[data-adm-sub]').forEach((btn) => {
      btn.addEventListener('click', () => {
        subabaAdmin = btn.dataset.admSub || 'barbearias';
        buscaBarbeariaId = '';
        buscaConta = '';
        menuAbertoBarbId = null;
        menuAbertoContaId = null;
        renderizarAdmin();
      });
    });

    sec.querySelectorAll('[data-contas-sub]').forEach((btn) => {
      btn.addEventListener('click', () => {
        subabaContas = btn.dataset.contasSub || 'clientes';
        buscaConta = '';
        menuAbertoContaId = null;
        renderizarAdmin();
      });
    });

    sec.querySelectorAll('[data-aprovar-sol]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.aprovarSol;
        window.NaReguaAprovacoes?.aprovarSolicitacao?.(id);
        D.registrarAuditoria('aprovacao', `Solicitação ${id} aprovada (+30d)`);
        renderizarAdmin();
      });
    });

    sec.querySelectorAll('[data-recusar-sol]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.recusarSol;
        window.NaReguaAprovacoes?.recusarSolicitacao?.(id);
        D.registrarAuditoria('recusa', `Solicitação ${id} recusada`);
        renderizarAdmin();
      });
    });

    document.getElementById('buscaBarbeariaIdAdmin')?.addEventListener('input', (ev) => {
      buscaBarbeariaId = ev.target.value;
      filtrarListaNoDom(
        'listaBarbeariasAdmin',
        'contadorBarbeariasAdmin',
        `Barbearias & IDs`,
        buscaBarbeariaId
      );
    });

    document.getElementById('buscaContaAdmin')?.addEventListener('input', (ev) => {
      buscaConta = ev.target.value;
      if (subabaContas === 'clientes') {
        filtrarListaNoDom(
          'listaClientesAdmin',
          'contadorClientesAdmin',
          'Clientes Cadastrados',
          buscaConta
        );
      } else {
        filtrarListaNoDom(
          'listaBarbeariasContasAdmin',
          'contadorBarbeariasContasAdmin',
          'Barbearias Cadastradas',
          buscaConta
        );
      }
    });

    document.getElementById('filtroSyncContaAdmin')?.addEventListener('change', () => {
      filtroSyncConta = 'firebase';
      menuAbertoContaId = null;
      renderizarAdmin();
    });

    sec.querySelectorAll('[data-toggle-menu-barb]').forEach((btn) => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const id = D.normalizarId(btn.dataset.toggleMenuBarb);
        menuAbertoContaId = null;
        menuAbertoBarbId = menuAbertoBarbId === id ? null : id;
        renderizarAdmin();
      });
    });

    sec.querySelectorAll('[data-toggle-menu-conta]').forEach((btn) => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const id = btn.dataset.toggleMenuConta;
        menuAbertoBarbId = null;
        menuAbertoContaId = menuAbertoContaId === id ? null : id;
        renderizarAdmin();
      });
    });

    sec.querySelectorAll('[data-ver-dados-conta]').forEach((btn) => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const id = btn.dataset.verDadosConta;
        const conta = contas.find((c) => String(c.id) === String(id));
        menuAbertoBarbId = null;
        menuAbertoContaId = null;
        renderizarAdmin();
        if (conta) M.abrirModalDadosConta(conta);
      });
    });

    sec.querySelectorAll('[data-gerir-cadeiras]').forEach((btn) => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const id = D.normalizarId(btn.dataset.gerirCadeiras);
        const nome = btn.dataset.gerirCadeirasNome || id;
        menuAbertoBarbId = null;
        renderizarAdmin();
        M.abrirModalCadeiras(id, nome);
      });
    });

    document.getElementById('formCriarBarbeiroAdmin')?.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const nome = document.getElementById('novoBarbNome')?.value.trim();
      const cpfRaw = document.getElementById('novoBarbCpf')?.value.trim();
      const cpfLimpo = D.limparCpf(cpfRaw);
      const barbId = D.normalizarId(document.getElementById('novoBarbId')?.value);
      const email = String(document.getElementById('novoBarbEmail')?.value || '').trim().toLowerCase();
      const usuario = email;
      const senha = document.getElementById('novoBarbSenha')?.value || '';
      const indicadorId = D.normalizarId(document.getElementById('novoBarbIndicador')?.value);
      const erroEl = document.getElementById('erroNovaBarbAdmin');

      if (!nome || !barbId || !email || cpfLimpo.length !== 11 || senha.length < 6) {
        if (erroEl) {
          erroEl.textContent = 'Preencha todos os campos, CPF com 11 dígitos e senha com pelo menos 6 caracteres.';
        }
        return;
      }

      const atual = window.NaReguaCorpo?.lerContas?.() || [];
      if (atual.some((c) => c.perfil === 'barbeiro' && D.limparCpf(c.cpf) === cpfLimpo)) {
        if (erroEl) erroEl.textContent = 'Já existe uma barbearia cadastrada com este CPF.';
        return;
      }
      if (
        atual.some(
          (c) =>
            D.normalizarId(c.barbeiroId) === barbId ||
            D.normalizarId(c.email) === email ||
            D.normalizarId(c.usuario) === usuario
        )
      ) {
        if (erroEl) erroEl.textContent = 'Este ID de barbearia ou e-mail já está em uso.';
        return;
      }

      try {
        if (!window.NaReguaFirebaseGuard?.criarBarbeiroApenasFirebase) {
          throw new Error('Módulo firebase-contas-guard.js não carregado.');
        }

        const criado = await window.NaReguaFirebaseGuard.criarBarbeiroApenasFirebase({
          email,
          senha,
          nome,
          barbeiroId: barbId,
          cpf: cpfLimpo
        });

        const agora = Date.now();
        atual.push({
          id: criado.uid,
          nome,
          barbearia: nome,
          cpf: cpfLimpo,
          email,
          usuario,
          perfil: 'barbeiro',
          barbeiroId: barbId,
          syncFirebase: true,
          firebaseUid: criado.uid,
          criadoEm: agora,
          expiraEm: agora + D.DIAS_VALIDADE * D.MS_DIA,
          bloqueadaManual: false,
          suspensa: false
        });
        window.NaReguaCorpo?.salvarContas?.(atual);
        window.NaReguaCorpo?.definirStatusLoja?.(barbId, true);
        D.registrarAuditoria('criacao', `Barbearia ${nome} (${barbId}) criada no Firebase`);

        if (indicadorId) {
          const indConta = atual.find((c) => D.normalizarId(c.barbeiroId || c.id) === indicadorId);
          window.NaReguaIndicacoes?.registrarIndicacao?.({
            indicadorId,
            indicadorCpf: indConta?.cpf || '',
            indicadoId: barbId,
            indicadoNome: nome,
            indicadoCpf: cpfLimpo
          });
        }

        subabaAdmin = 'barbearias';
        renderizarAdmin();
      } catch (err) {
        if (erroEl) erroEl.textContent = err?.message || 'Erro ao criar barbearia no Firebase.';
      }
    });

    sec.querySelectorAll('[data-copiar-url-barb]').forEach((btn) => {
      btn.addEventListener('click', async (ev) => {
        ev.stopPropagation();
        const id = btn.dataset.copiarUrlBarb;
        const urlId = window.NaReguaPix?.construirUrlBarbearia?.(id) || window.location.href;
        try {
          await navigator.clipboard.writeText(urlId);
          alert('Link copiado!');
        } catch (_) {}
        menuAbertoBarbId = null;
        renderizarAdmin();
      });
    });

    sec.querySelectorAll('[data-edit-barb]').forEach((btn) => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        barbeiroEditandoId = D.normalizarId(btn.dataset.editBarb);
        menuAbertoBarbId = null;
        renderizarAdmin();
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
        const id = D.normalizarId(btn.dataset.salvarBarb);
        const novoNome = btn.closest('.painel-item')?.querySelector('.edit-barb-nome')?.value.trim();
        if (!novoNome) return;
        const atual = (window.NaReguaCorpo?.lerContas?.() || []).map((c) =>
          c.perfil === 'barbeiro' && D.normalizarId(c.barbeiroId || c.id) === id
            ? { ...c, nome: novoNome, barbearia: novoNome }
            : c
        );
        window.NaReguaCorpo?.salvarContas?.(atual);
        D.registrarAuditoria('renomear', `Barbearia ${id} -> ${novoNome}`);
        barbeiroEditandoId = null;
        renderizarAdmin();
      });
    });

    sec.querySelectorAll('[data-del-barb]').forEach((btn) => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const id = D.normalizarId(btn.dataset.delBarb);
        menuAbertoBarbId = null;
        const alvos = contas.filter(
          (c) => c.perfil === 'barbeiro' && D.normalizarId(c.barbeiroId || c.id) === id
        );
        if (!window.confirm(`Excluir a barbearia ${id}?`)) return;
        D.aplicarExclusaoESalvar(
          (c) => c.perfil === 'barbeiro' && D.normalizarId(c.barbeiroId || c.id) === id,
          alvos,
          `Barbearia ${id} excluída`
        );
        renderizarAdmin();
      });
    });

    sec.querySelectorAll('[data-adm-reset-senha]').forEach((btn) => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const id = btn.dataset.admResetSenha;
        menuAbertoBarbId = null;
        menuAbertoContaId = null;
        const nova = window.prompt('Escreva a nova palavra-passe para esta conta:');
        if (!nova || !nova.trim()) return;
        const atual = (window.NaReguaCorpo?.lerContas?.() || []).map((c) =>
          String(c.id) === String(id) ? { ...c, senha: nova.trim() } : c
        );
        window.NaReguaCorpo?.salvarContas?.(atual);
        D.registrarAuditoria('senha', `Palavra-passe alterada para conta ${id}`);
        alert('Palavra-passe atualizada!');
        renderizarAdmin();
      });
    });

    sec.querySelectorAll('[data-del-conta]').forEach((btn) => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const id = String(btn.dataset.delConta || '');
        const alvo = contas.find((c) => String(c.id) === id);
        menuAbertoContaId = null;
        if (!alvo) return;
        if (D.ehSessaoAtual(alvo, sessao)) {
          alert('Não pode excluir a conta da sessão ativa.');
          return;
        }
        if (!window.confirm(`Excluir a conta "${alvo.nome || alvo.email || alvo.usuario}"?`)) return;
        const chavesAlvo = new Set(D.chavesDeConta(alvo));
        D.aplicarExclusaoESalvar(
          (c) => String(c.id) === id || D.chavesDeConta(c).some((k) => chavesAlvo.has(k)),
          [alvo],
          `Conta ${alvo.email || alvo.usuario || alvo.id} excluída`
        );
        renderizarAdmin();
      });
    });
  }

  document.addEventListener('click', () => {
    if (menuAbertoBarbId || menuAbertoContaId) {
      menuAbertoBarbId = null;
      menuAbertoContaId = null;
      renderizarAdmin();
    }
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', renderizarAdmin);
  } else {
    renderizarAdmin();
  }
  document.addEventListener('naregua:sessao-alterada', renderizarAdmin);
  document.addEventListener('naregua:estado-alterado', renderizarAdmin);

  window.NaReguaAdmin = {
    renderizar: renderizarAdmin,
    obterStatusValidade: D.obterStatusValidade,
    obterCadeiras: D.obterCadeirasBarbearia,
    definirCatalogo: (cat) => {
      catalogoAtivo = ['admin', 'relatorio', 'suporte'].includes(cat) ? cat : 'admin';
      renderizarAdmin();
    }
  };
})();