(function () {
  const CHAVE_FILA = window.NaReguaConfig?.chaves?.fila || 'naregua_fila_v2';
  const EVENTO_FILA = window.NaReguaConfig?.eventoFila || 'naregua:fila-alterada';
  const CHAVE_BARBEARIA_ID = 'naregua_cliente_barbearia_id_v2';
  const CHAVE_PIX_LOJA = 'naregua_pix_loja_v2';
  const CHAVE_CADEIRAS = 'naregua_cadeiras_v1';

  const PIX_API_URL = 'https://na-regua-pix-api-v1.vercel.app/api/criar-pix';

  const SERVICOS_FALLBACK = [
    { id: 'corte-regua', nome: 'Corte na régua', preco: 30, minutos: 30 },
    { id: 'corte-barba', nome: 'Corte + barba', preco: 45, minutos: 45 },
    { id: 'sombracelha', nome: 'Sombracelha', preco: 15, minutos: 15 },
    { id: 'barba', nome: 'Barba', preco: 20, minutos: 20 },
    { id: 'corte-tinta-preta', nome: 'Corte + Tinta(Preta)', preco: 55, minutos: 45 }
  ];

  let catalogoAtivo = 'checkin';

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

  function obterBarbeariaSelecionada() {
    return String(lerJson(CHAVE_BARBEARIA_ID, '') || '').trim().toLowerCase();
  }

  function barbeiroEstaSuspenso(barbeiroId) {
    const id = String(barbeiroId || '').trim().toLowerCase();
    const contas = window.NaReguaCorpo?.lerContas?.() || [];
    const conta = contas.find(
      (c) => c && c.perfil === 'barbeiro' && String(c.barbeiroId || c.id || '').trim().toLowerCase() === id
    );
    if (!conta) {
      const publicas = lerJson('naregua_lojas_publicas_v1', []);
      const pub = (Array.isArray(publicas) ? publicas : []).find(
        (b) => b && String(b.id || '').trim().toLowerCase() === id
      );
      if (!pub) return false;
      return Boolean(pub.suspensa) || (Number(pub.expiraEm) > 0 && Date.now() >= Number(pub.expiraEm));
    }
    return Boolean(conta.suspensa) || (Number(conta.expiraEm) > 0 && Date.now() >= Number(conta.expiraEm));
  }

  function contaEhProprioBarbeiro(sessao, barbeiroId) {
    if (!sessao || sessao.perfil !== 'barbeiro') return false;
    const idSessao = String(sessao.barbeiroId || sessao.id || '').trim().toLowerCase();
    return Boolean(idSessao && idSessao === String(barbeiroId || '').trim().toLowerCase());
  }

  function obterPixLoja(barbeiroId = '') {
    const pixModulo = window.NaReguaPix?.obterPix?.(barbeiroId);
    const salvo = lerJson(CHAVE_PIX_LOJA, null);
    const porBarb = salvo?.porBarbeiro && barbeiroId ? salvo.porBarbeiro[barbeiroId] : null;

    const chave = String(pixModulo?.chave || porBarb?.chave || salvo?.chave || '').trim();
    const beneficiario = String(
      pixModulo?.recebedor || porBarb?.beneficiario || salvo?.beneficiario || 'Barbearia Na Régua'
    ).trim();
    const cidade = String(pixModulo?.cidade || porBarb?.cidade || salvo?.cidade || 'Nova Iguacu').trim();
    const valor = String(pixModulo?.valor || porBarb?.valor || salvo?.valor || '').trim();
    const payload = String(pixModulo?.payload || '').trim();
    const qrUrl = String(porBarb?.qrUrl || salvo?.qrUrl || '').trim();
    const tipo = String(pixModulo?.tipo || '').trim();

    return { chave, beneficiario, cidade, valor, payload, qrUrl, tipo };
  }

  function obterServicos() {
    const lista = window.NaReguaBarbeiro?.obterServicosCortes?.();
    if (Array.isArray(lista) && lista.length) {
      return lista.map((s) => {
        const base = Math.max(0, Number(s.valor || 0));
        const bonus = Number(s.bonusValor || 0);
        const precoFinal = bonus
          ? s.bonusTipo === 'fixo'
            ? Math.max(0, base + bonus)
            : Math.max(0, base * (1 + Math.min(90, Math.max(-90, bonus)) / 100))
          : base;

        const idNorm = String(s.id || '').toLowerCase();
        const minutosPadrao =
          idNorm.includes('barba') && idNorm.includes('corte')
            ? 45
            : idNorm.includes('tinta')
              ? 45
              : idNorm.includes('sombracelha')
                ? 15
                : idNorm === 'barba'
                  ? 20
                  : 30;

        return {
          id: s.id,
          nome: s.nome,
          preco: precoFinal,
          minutos: Math.max(5, Number(s.minutos || minutosPadrao))
        };
      });
    }
    return SERVICOS_FALLBACK;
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

  function obterBarbeiros() {
    const contas = window.NaReguaCorpo?.lerContas?.() || [];
    const deContas = contas
      .filter((c) => c && c.perfil === 'barbeiro')
      .map((c) => ({
        id: String(c.barbeiroId || c.id || '').trim().toLowerCase(),
        nome: c.barbearia || c.nome || c.usuario || 'Barbeiro',
        expiraEm: Number(c.expiraEm) || 0,
        suspensa: Boolean(c.suspensa) || (Number(c.expiraEm) > 0 && Date.now() >= Number(c.expiraEm))
      }))
      .filter((b) => b.id);

    if (deContas.length) return deContas;

    const publicas = lerJson('naregua_lojas_publicas_v1', []);
    return (Array.isArray(publicas) ? publicas : []).filter((b) => b && b.id);
  }

  function formatarMoeda(v) {
    return Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  }

  function formatarHoraEm(minutosAFrente) {
    return new Date(Date.now() + minutosAFrente * 60000).toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit'
    });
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

  async function gerarPagamentoPixMercadoPago({ valor, descricao, email, referencia }) {
    const resposta = await fetch(PIX_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        valor: Number(valor),
        descricao: String(descricao || 'Atendimento Na Régua'),
        email: String(email || 'cliente@naregua.app'),
        referencia: String(referencia || `nr-${Date.now()}`)
      })
    });

    const dados = await resposta.json().catch(() => ({}));
    if (!resposta.ok) {
      throw new Error(dados.erro || dados.message || 'Não foi possível gerar o PIX no Mercado Pago.');
    }
    return dados;
  }

  function abrirModalPixMercadoPago({ valor, descricao, email, referencia }) {
    let backdrop = document.getElementById('modalPixMercadoPago');
    if (!backdrop) {
      backdrop = document.createElement('div');
      backdrop.id = 'modalPixMercadoPago';
      backdrop.className = 'modal-conta-backdrop oculto';
      document.body.appendChild(backdrop);
    }

    backdrop.innerHTML = `
      <div class="modal-conta-card" role="dialog" aria-modal="true" aria-label="Pagamento PIX Mercado Pago">
        <div class="modal-conta-topo">
          <h2>PIX Automático</h2>
          <button type="button" id="btnFecharPixMpX" class="btn-acao-sm btn-editar">✕</button>
        </div>
        <div id="conteudoPixMp" style="text-align:center;padding:12px 0;">
          <p style="margin:0 0 8px;opacity:0.9;">A gerar QR Code no Mercado Pago...</p>
          <strong>${formatarMoeda(valor)}</strong>
        </div>
      </div>
    `;

    backdrop.classList.remove('oculto');
    const fechar = () => backdrop.classList.add('oculto');
    backdrop.querySelector('#btnFecharPixMpX')?.addEventListener('click', fechar);
    backdrop.addEventListener('click', (ev) => {
      if (ev.target === backdrop) fechar();
    });

    gerarPagamentoPixMercadoPago({ valor, descricao, email, referencia })
      .then((dados) => {
        const area = backdrop.querySelector('#conteudoPixMp');
        if (!area) return;

        const imgHtml = dados.qr_code_base64
          ? `<img src="data:image/png;base64,${dados.qr_code_base64}" alt="QR Code PIX Mercado Pago" style="width:210px;height:210px;border-radius:12px;background:#fff;padding:8px;margin:8px auto;display:block;" />`
          : '';

        area.innerHTML = `
          <p style="margin:0 0 4px;font-size:0.9rem;opacity:0.9;">${descricao}</p>
          <strong style="font-size:1.3rem;color:#4ade80;display:block;margin-bottom:8px;">${formatarMoeda(valor)}</strong>
          ${imgHtml}
          <label class="auth-campo" style="text-align:left;margin-top:10px;">
            <span>PIX Copia e Cola</span>
            <textarea id="textareaPixCopiaCola" readonly rows="3" style="width:100%;font-size:0.78rem;resize:none;padding:8px;border-radius:8px;border:1px solid var(--borda-suave);background:rgba(0,0,0,0.2);color:inherit;">${dados.qr_code || ''}</textarea>
          </label>
          <div class="conta-acoes-stack" style="margin-top:10px;">
            <button type="button" id="btnCopiarPixMpModal" class="auth-submit">Copiar código PIX</button>
            <button type="button" id="btnFecharPixMpBtn" class="auth-aba">Fechar</button>
          </div>
          <small style="display:block;margin-top:8px;opacity:0.75;">ID do pagamento: ${dados.id || '—'}</small>
        `;

        area.querySelector('#btnFecharPixMpBtn')?.addEventListener('click', fechar);
        area.querySelector('#btnCopiarPixMpModal')?.addEventListener('click', async () => {
          const btn = area.querySelector('#btnCopiarPixMpModal');
          try {
            await navigator.clipboard.writeText(dados.qr_code || '');
            if (btn) btn.textContent = 'Código PIX copiado!';
          } catch (_) {
            const ta = area.querySelector('#textareaPixCopiaCola');
            ta?.select();
            document.execCommand?.('copy');
            if (btn) btn.textContent = 'Código PIX copiado!';
          }
          setTimeout(() => {
            if (btn) btn.textContent = 'Copiar código PIX';
          }, 2200);
        });
      })
      .catch((erro) => {
        const area = backdrop.querySelector('#conteudoPixMp');
        if (!area) return;
        area.innerHTML = `
          <p style="color:#f87171;margin:8px 0 12px;">${erro.message || 'Erro ao gerar PIX.'}</p>
          <button type="button" id="btnFecharPixMpErro" class="auth-aba">Fechar</button>
        `;
        area.querySelector('#btnFecharPixMpErro')?.addEventListener('click', fechar);
      });
  }

  function renderizarCardPlanoCliente(sessao, barbeiroObj, aberta) {
    if (!sessao?.nome || !window.NaReguaFinanceiro?.obterResumoCliente) return '';
    window.NaReguaFinanceiro?.verificarAlertasVencimento?.(barbeiroObj.id, aberta);

    const resumo = window.NaReguaFinanceiro.obterResumoCliente(
      barbeiroObj.id,
      sessao.nome,
      aberta,
      sessao.cpf || ''
    );
    if (!resumo) return '';

    const txtDias =
      resumo.vencimento.diasRestantes === 0
        ? 'Vence HOJE'
        : `Faltam ${resumo.vencimento.diasRestantes} dia(s)`;
    const corBorda = resumo.emAlerta5Dias
      ? 'rgba(248,113,113,0.75)'
      : resumo.totalPendente > 0
        ? 'rgba(250,204,21,0.55)'
        : 'rgba(74,222,128,0.5)';

    return `
      <article class="cartao-corpo" style="border:1px solid ${corBorda};">
        <div class="cliente-topo-info">
          <h2 style="margin:0;">⭐ Clube Mensalista</h2>
          ${
            resumo.emAlerta5Dias
              ? `<span style="padding:3px 9px;border-radius:999px;font-size:0.74rem;font-weight:800;background:rgba(239,68,68,0.2);color:#f87171;">⏰ ${txtDias}</span>`
              : resumo.totalPendente > 0
                ? `<span style="padding:3px 9px;border-radius:999px;font-size:0.74rem;font-weight:800;background:rgba(250,204,21,0.18);color:#facc15;">Em aberto</span>`
                : `<span style="padding:3px 9px;border-radius:999px;font-size:0.74rem;font-weight:800;background:rgba(22,163,74,0.2);color:#4ade80;">Em dia</span>`
          }
        </div>
        <div style="margin-top:8px;display:flex;align-items:baseline;justify-content:space-between;gap:8px;flex-wrap:wrap;">
          <strong style="font-size:1.35rem;color:${resumo.totalPendente > 0 ? '#facc15' : '#4ade80'};">
            ${resumo.totalPendente > 0 ? formatarMoeda(resumo.totalPendente) : 'Tudo pago!'}
          </strong>
          <small style="opacity:0.85;">${resumo.pendentes.length} corte(s) em aberto · Acerto: ${resumo.vencimento.label}</small>
        </div>
        ${
          resumo.totalPendente > 0
            ? `<div style="display:grid;gap:8px;margin-top:10px;">
                 <button type="button" id="btnGerarPixMpPlano" class="auth-submit" data-valor-plano="${resumo.totalPendente}">Gerar PIX Mercado Pago (${formatarMoeda(resumo.totalPendente)})</button>
                 <button type="button" id="btnCopiarPixPlanoCliente" class="btn-chamar" style="width:100%;">Copiar chave PIX da loja</button>
               </div>`
            : ''
        }
      </article>
    `;
  }

  function renderizarSemLojaAtiva(sec) {
    sec.innerHTML = `
      <article class="cartao-corpo">
        <h2>Nenhuma loja ativa</h2>
        <p>No momento não há nenhuma barbearia ativa para check-in ou fila.</p>
      </article>
    `;
  }

  function renderizarCardsServicosCliente(lista, ativoId, desabilitado) {
    const idAtivo = ativoId || lista[0]?.id || '';
    return lista
      .map(
        (s) => `
          <button
            type="button"
            class="nr-servico-card ${s.id === idAtivo ? 'ativo' : ''}"
            data-servico-cliente-id="${s.id}"
            data-servico-nome="${s.nome}"
            data-servico-preco="${s.preco}"
            data-servico-meta="${formatarMoeda(s.preco)} · ~${s.minutos} min"
            ${desabilitado ? 'disabled style="opacity:0.55;cursor:not-allowed;"' : ''}
          >
            <span class="nr-servico-nome">${s.nome}</span>
            <span class="nr-servico-meta">${formatarMoeda(s.preco)} · ~${s.minutos} min</span>
          </button>
        `
      )
      .join('');
  }

  function renderizarCheckin(sec, sessao, barbeiroObj, aberta, suspensa, registroAtual, filaBarbeiro, SERVICOS) {
    const pix = obterPixLoja(barbeiroObj.id);
    const qrSrc = pix.qrUrl || '';
    const filaCruzada = sessao?.perfil === 'barbeiro' && !contaEhProprioBarbeiro(sessao, barbeiroObj.id);
    const bloqueada = suspensa || !aberta || filaCruzada;
    const cardPlanoHtml = renderizarCardPlanoCliente(sessao, barbeiroObj, aberta);
    const totalEspera = filaBarbeiro.length;
    const tempoEstimado = filaBarbeiro.reduce((acc, item) => acc + Math.max(5, Number(item.minutos || 30)), 0);
    const cadeiras = obterCadeirasAtivas(barbeiroObj.id);
    const servicoPadrao = SERVICOS[0] || SERVICOS_FALLBACK[0];

    sec.innerHTML = `
      ${cardPlanoHtml}

      <article class="cartao-corpo">
        <div class="cliente-topo-info">
          <h2 style="margin:0;">Check-in · ${barbeiroObj.nome}</h2>
          <button type="button" id="btnTrocarBarbearia" class="nr-btn-trocar-barb" data-acao="trocar-id" aria-label="Trocar barbearia">
            <span class="nr-trocar-ico">📍</span>
            <span>Trocar barbearia</span>
            <span class="nr-trocar-seta">⇄</span>
          </button>
        </div>
        <p style="margin-top:6px;">
          ${
            filaCruzada
              ? 'Contas de barbeiro não podem fazer check-in na fila de outra barbearia.'
              : suspensa
                ? 'Esta barbearia está suspensa por vencimento dos 30 dias. Aguarde a renovação do admin.'
                : aberta
                  ? 'Escolha a cadeira e o serviço desejado para entrar na fila.'
                  : 'Esta barbearia está fechada para novos check-ins no momento.'
          }
        </p>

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
            <strong>${suspensa ? 'Suspensa' : aberta ? 'Aberta' : 'Fechada'}</strong>
            <span>Status</span>
          </div>
        </div>

        <form id="formCheckinCliente" class="auth-form" style="margin-top:8px;">
          <label class="auth-campo">
            <span>Cadeira</span>
            <div class="nr-select-wrap">
              <select id="selectCadeiraCliente" ${registroAtual || bloqueada ? 'disabled' : ''}>
                ${cadeiras
                  .map((c) => `<option value="${c.id}" data-nome="${c.nome}">${c.nome}</option>`)
                  .join('')}
              </select>
              <span class="nr-select-chevron">▼</span>
            </div>
          </label>

          <div class="nr-servicos-accordion" id="acordeaoServicosCliente">
            <button type="button" class="nr-servicos-toggle" id="btnToggleServicosCliente" aria-expanded="false" ${registroAtual || bloqueada ? 'disabled' : ''}>
              <div class="nr-servicos-toggle-info">
                <span class="nr-servicos-toggle-titulo">Serviço / Corte</span>
                <span class="nr-servicos-toggle-resumo" id="resumoServicoCliente">${servicoPadrao.nome} · ${formatarMoeda(servicoPadrao.preco)} · ~${servicoPadrao.minutos} min</span>
              </div>
              <span class="nr-servicos-chevron">▼</span>
            </button>
            <div class="nr-servicos-corpo" id="nrServicosGridCliente">
              ${renderizarCardsServicosCliente(SERVICOS, servicoPadrao.id, Boolean(registroAtual || bloqueada))}
            </div>
            <input type="hidden" id="selectServicoCliente" value="${servicoPadrao.id}" />
          </div>

          ${
            registroAtual
              ? `
                  <div class="painel-item">
                    <strong>Você já está na fila</strong>
                    <span>${registroAtual.cadeiraNome ? `${registroAtual.cadeiraNome} · ` : ''}${registroAtual.servicoNome} · ${formatarMoeda(registroAtual.preco)} · ~${registroAtual.minutos || 30} min</span>
                  </div>
                  <div style="display:flex;gap:8px;flex-wrap:wrap;">
                    <button type="button" id="btnIrParaFilaCliente" class="btn-chamar" style="flex:1;">Ver fila</button>
                    <button type="button" id="btnSairFila" class="btn-perigo-conta" style="flex:1;">Sair da fila</button>
                  </div>
                `
              : `<button type="submit" class="auth-submit" ${bloqueada ? 'disabled' : ''}>${
                  filaCruzada
                    ? 'Apenas clientes na fila'
                    : suspensa
                      ? 'Barbearia suspensa'
                      : aberta
                        ? 'Confirmar Check-in na Fila'
                        : 'Cadeira fechada'
                }</button>`
          }
        </form>
      </article>

      <article class="cartao-corpo cliente-pix-card">
        <div class="cliente-topo-info">
          <h2 style="margin:0;">QR Code & PIX · ${barbeiroObj.nome}</h2>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" id="btnCopiarLinkLoja" class="btn-acao-sm btn-editar">Copiar link</button>
            <button type="button" id="btnBaixarQrCliente" class="btn-acao-sm btn-editar">Baixar QR</button>
          </div>
        </div>
        <p>Pague rápido escaneando o QR Code, copiando a chave ou gerando um PIX automático pelo Mercado Pago.</p>
        <div class="cliente-pix-box">
          <canvas id="canvasQrClienteCheckin" width="220" height="220" class="cliente-pix-qr"></canvas>
          <img
            src="${qrSrc}"
            alt="QR Code PIX da loja"
            class="cliente-pix-qr oculto"
            onerror="this.style.display='none'"
          />
          <div class="cliente-pix-info">
            <strong>${pix.beneficiario || 'Barbearia Na Régua'}</strong>
            ${pix.tipo ? `<small style="display:block;color:var(--texto-secundario);">Tipo: ${pix.tipo}</small>` : ''}
            <span class="cliente-pix-chave" id="pixChaveTexto">${pix.chave || 'Chave não cadastrada'}</span>
            <button type="button" id="btnCopiarPix" class="btn-chamar">Copiar chave PIX</button>
            <button type="button" id="btnGerarPixMercadoPago" class="auth-submit" style="margin-top:8px;width:100%;">
              Gerar PIX Mercado Pago
            </button>
          </div>
        </div>
      </article>
    `;

    const acordeaoServ = document.getElementById('acordeaoServicosCliente');
    const btnToggleServ = document.getElementById('btnToggleServicosCliente');
    const resumoServ = document.getElementById('resumoServicoCliente');
    const gridServ = document.getElementById('nrServicosGridCliente');
    const hiddenServ = document.getElementById('selectServicoCliente');

    if (btnToggleServ && !registroAtual && !bloqueada) {
      btnToggleServ.addEventListener('click', () => {
        const aberto = acordeaoServ?.classList.toggle('aberto');
        btnToggleServ.setAttribute('aria-expanded', String(Boolean(aberto)));
      });
    }

    if (gridServ && hiddenServ && !registroAtual && !bloqueada) {
      gridServ.querySelectorAll('.nr-servico-card').forEach((btn) => {
        btn.addEventListener('click', () => {
          hiddenServ.value = String(btn.dataset.servicoClienteId || '');
          const sNome = btn.dataset.servicoNome || '';
          const sMeta = btn.dataset.servicoMeta || '';
          gridServ.querySelectorAll('.nr-servico-card').forEach((c) => {
            c.classList.toggle('ativo', c === btn);
          });
          if (resumoServ) {
            resumoServ.textContent = `${sNome} · ${sMeta}`;
          }
          acordeaoServ?.classList.remove('aberto');
          btnToggleServ?.setAttribute('aria-expanded', 'false');
        });
      });
    }

    const urlLoja = window.NaReguaPix?.construirUrlBarbearia?.(barbeiroObj.id) || window.location.href;
    const payloadQr =
      pix.payload ||
      (pix.chave
        ? window.NaReguaPix?.montarPayloadPix?.({
            chave: pix.chave,
            nome: pix.beneficiario || barbeiroObj.nome,
            cidade: pix.cidade || 'Nova Iguacu',
            valor: pix.valor || ''
          })
        : '') ||
      urlLoja;

    const canvasQr = document.getElementById('canvasQrClienteCheckin');
    if (canvasQr && window.NaReguaPix?.desenharQrCanvas) {
      window.NaReguaPix.desenharQrCanvas(canvasQr, payloadQr);
    }

    document.getElementById('btnIrParaFilaCliente')?.addEventListener('click', () => {
      catalogoAtivo = 'fila';
      window.NaReguaRodape?.ativarAba?.('aba-cliente', { catalogo: 'fila' });
      renderizarCliente();
    });

    document.getElementById('btnGerarPixMpPlano')?.addEventListener('click', (ev) => {
      const valorPlano = Number(ev.currentTarget?.dataset?.valorPlano || 0);
      if (valorPlano <= 0) return;
      abrirModalPixMercadoPago({
        valor: valorPlano,
        descricao: `Acerto Clube Mensalista · ${barbeiroObj.nome}`,
        email: sessao?.email || 'cliente@naregua.app',
        referencia: `plano-${barbeiroObj.id}-${sessao?.id || Date.now()}`
      });
    });

    document.getElementById('btnGerarPixMercadoPago')?.addEventListener('click', () => {
      const servId = hiddenServ?.value || servicoPadrao.id;
      const servObj = registroAtual
        ? { nome: registroAtual.servicoNome, preco: Number(registroAtual.preco || 30) }
        : SERVICOS.find((s) => s.id === servId) || servicoPadrao;

      abrirModalPixMercadoPago({
        valor: Number(servObj.preco || 30),
        descricao: `${servObj.nome} · ${barbeiroObj.nome}`,
        email: sessao?.email || 'cliente@naregua.app',
        referencia: `corte-${barbeiroObj.id}-${sessao?.id || Date.now()}`
      });
    });

    document.getElementById('btnCopiarPixPlanoCliente')?.addEventListener('click', async () => {
      const btn = document.getElementById('btnCopiarPixPlanoCliente');
      const textoCopiar = payloadQr || pix.chave;
      if (!textoCopiar) return;
      try {
        await navigator.clipboard.writeText(textoCopiar);
        if (btn) btn.textContent = 'PIX copiado!';
      } catch (_) {
        if (btn) btn.textContent = 'Copie abaixo';
      }
      setTimeout(() => {
        if (btn) btn.textContent = 'Copiar chave PIX da loja';
      }, 2000);
    });

    document.getElementById('btnCopiarLinkLoja')?.addEventListener('click', async () => {
      const btn = document.getElementById('btnCopiarLinkLoja');
      try {
        await navigator.clipboard.writeText(urlLoja);
        if (btn) btn.textContent = 'Link copiado!';
      } catch (_) {
        if (btn) btn.textContent = 'Erro';
      }
      setTimeout(() => {
        if (btn) btn.textContent = 'Copiar link';
      }, 1800);
    });

    document.getElementById('btnBaixarQrCliente')?.addEventListener('click', () => {
      if (canvasQr && window.NaReguaPix?.baixarQrCanvas) {
        window.NaReguaPix.baixarQrCanvas(canvasQr, `qrcode-pix-${barbeiroObj.id}.png`);
      }
    });

    document.getElementById('btnTrocarBarbearia')?.addEventListener('click', () => {
      if (window.NaReguaEscolhaId?.abrirTelaTroca) {
        window.NaReguaEscolhaId.abrirTelaTroca();
      } else {
        window.NaReguaEscolhaId?.marcarExigir?.(true);
        catalogoAtivo = 'checkin';
        renderizarCliente();
      }
    });

    document.getElementById('btnCopiarPix')?.addEventListener('click', async () => {
      const btn = document.getElementById('btnCopiarPix');
      const textoCopiar = payloadQr || pix.chave;
      if (!textoCopiar) return;
      try {
        await navigator.clipboard.writeText(textoCopiar);
        if (btn) btn.textContent = 'PIX copiado!';
      } catch (_) {
        if (btn) btn.textContent = 'Copie manualmente';
      }
      setTimeout(() => {
        if (btn) btn.textContent = 'Copiar chave PIX';
      }, 2000);
    });

    document.getElementById('formCheckinCliente')?.addEventListener('submit', (ev) => {
      ev.preventDefault();
      if (filaCruzada) {
        window.alert('Contas de barbeiro não podem entrar na fila de outra barbearia.');
        return;
      }
      if (barbeiroEstaSuspenso(barbeiroObj.id)) {
        window.alert('Esta barbearia está suspensa por vencimento dos 30 dias. Aguarde a renovação do admin.');
        return;
      }
      const st = window.NaReguaCorpo?.obterStatusLoja?.(barbeiroObj.id);
      if (st && st.aberta === false) return;

      const selCad = document.getElementById('selectCadeiraCliente');
      const cadeiraId = selCad?.value || 'padrao';
      const cadeiraNome = selCad?.selectedOptions?.[0]?.dataset?.nome || 'Cadeira 01 · Principal';

      const servId = document.getElementById('selectServicoCliente')?.value || SERVICOS[0].id;
      const serv = SERVICOS.find((s) => s.id === servId) || SERVICOS[0];

      window.NaReguaNotificacoesFila?.limparEstado?.();

      const atual = lerFila().filter((i) => i.clienteId !== sessao.id);
      atual.push({
        clienteId: sessao.id,
        nome: sessao.nome,
        usuario: sessao.usuario,
        cpf: sessao.cpf || '',
        barbeiroId: barbeiroObj.id,
        barbeiroNome: barbeiroObj.nome,
        cadeiraId,
        cadeiraNome,
        servicoId: serv.id,
        servicoNome: serv.nome,
        preco: serv.preco,
        minutos: serv.minutos,
        entrouEm: Date.now()
      });
      salvarFila(atual);

      window.NaReguaCorpo?.enviarNotificacao?.({
        destinoPerfil: 'barbeiro',
        barbeiroId: barbeiroObj.id,
        titulo: 'Novo cliente na fila',
        mensagem: `${sessao.nome} entrou (${cadeiraNome}) para ${serv.nome} (~${serv.minutos} min).`
      });

      catalogoAtivo = 'fila';
      window.NaReguaRodape?.ativarAba?.('aba-cliente', { catalogo: 'fila' });
      renderizarCliente();
    });

    document.getElementById('btnSairFila')?.addEventListener('click', () => {
      removerDaFilaPorSessao(sessao);
      renderizarCliente();
    });
  }

  function renderizarFila(sec, sessao, barbeiroObj, filaBarbeiro, SERVICOS) {
    const tempoDoItem = (item) => {
      if (Number(item?.minutos) > 0) return Number(item.minutos);
      const serv = SERVICOS.find((s) => s.id === item?.servicoId);
      return serv ? serv.minutos : 30;
    };

    const pegarIniciais = (nome) => {
      const partes = String(nome || 'CL').trim().split(/\s+/).filter(Boolean);
      if (partes.length >= 2) return (partes[0][0] + partes[1][0]).toUpperCase();
      return String(partes[0] || 'CL').slice(0, 2).toUpperCase();
    };

    const ehMeuRegistro = (item) => {
      if (!item) return false;
      if (sessao?.perfil === 'barbeiro' && !contaEhProprioBarbeiro(sessao, barbeiroObj.id)) {
        return false;
      }
      if (sessao?.id && item.clienteId === sessao.id) return true;
      if (
        sessao?.visitante &&
        item.visitante &&
        sessao.nome &&
        String(item.nome).trim().toLowerCase() === String(sessao.nome).trim().toLowerCase()
      ) {
        return true;
      }
      return false;
    };

    const naCadeira = filaBarbeiro[0] || null;
    const esperaLista = filaBarbeiro.slice(1);
    const euNaCadeira = ehMeuRegistro(naCadeira);
    const minhaPosicao = filaBarbeiro.findIndex((item) => ehMeuRegistro(item));

    let acumuladoMin = naCadeira ? tempoDoItem(naCadeira) : 0;
    let minhaEsperaMin = 0;
    if (minhaPosicao > 0) {
      for (let i = 0; i < minhaPosicao; i++) {
        minhaEsperaMin += tempoDoItem(filaBarbeiro[i]);
      }
    }

    sec.innerHTML = `
      <article class="cartao-corpo">
        <div class="cliente-topo-info">
          <h2 style="margin:0;">Atendimento Atual</h2>
          <span class="subfiltro-chip ativo">${barbeiroObj.nome}</span>
        </div>

        <div class="nr-hero-cadeira">
          <div class="nr-hero-topo">
            <span class="nr-live-badge"><span class="nr-live-dot"></span> NA CADEIRA AGORA</span>
            <span class="subfiltro-chip">${filaBarbeiro.length} na fila</span>
          </div>
          <div class="nr-hero-nome">
            ${naCadeira ? naCadeira.nome : 'Cadeira livre'}
            ${euNaCadeira ? '<span class="nr-badge-voce" style="vertical-align:middle;margin-left:6px;">VOCÊ</span>' : ''}
          </div>
          <div class="nr-hero-meta">
            ${
              naCadeira
                ? `${naCadeira.cadeiraNome ? `${naCadeira.cadeiraNome} · ` : ''}${naCadeira.servicoNome || 'Corte'} · ~${tempoDoItem(naCadeira)} min`
                : 'Aguardando o próximo cliente entrar'
            }
          </div>
          ${
            euNaCadeira
              ? `<div style="margin-top:4px;"><button type="button" class="btn-acao-sm btn-remover" data-sair-fila="1">Sair da fila</button></div>`
              : ''
          }
        </div>

        ${
          minhaPosicao > 0
            ? `
          <div class="nr-meu-status">
            <div>
              <strong>Sua posição: #${minhaPosicao + 1} na fila</strong>
              <span>Previsão: ~${formatarHoraEm(minhaEsperaMin)} (espera de ~${minhaEsperaMin} min)</span>
            </div>
            <button type="button" class="btn-acao-sm btn-remover" data-sair-fila="1">Sair</button>
          </div>
        `
            : ''
        }
      </article>

      <article class="cartao-corpo">
        <div class="cliente-topo-info">
          <h2 style="margin:0;">Fila de Espera</h2>
          <span class="fila-card-meta">${esperaLista.length} aguardando</span>
        </div>

        ${
          esperaLista.length
            ? `<div class="nr-fila-lista">
                ${esperaLista
                  .map((item, i) => {
                    const duracao = tempoDoItem(item);
                    const inicioMin = acumuladoMin;
                    const horaInicio = formatarHoraEm(inicioMin);
                    acumuladoMin += duracao;
                    const souEu = ehMeuRegistro(item);
                    const planoItem = window.NaReguaFinanceiro?.buscarPlanoPorCliente?.(
                      barbeiroObj.id,
                      item.nome,
                      item.cpf
                    );

                    return `
                      <div class="nr-fila-row ${souEu ? 'sou-eu' : ''}">
                        <div class="nr-avatar-iniciais">${pegarIniciais(item.nome)}</div>
                        <div class="nr-fila-info">
                          <div class="nr-fila-nome">
                            <span>#${i + 2} · ${item.nome}</span>
                            ${souEu ? '<span class="nr-badge-voce">Você</span>' : ''}
                            ${planoItem ? '<span class="subfiltro-chip" style="padding:1px 6px;font-size:0.65rem;background:rgba(250,204,21,0.18);color:#facc15;border:1px solid rgba(250,204,21,0.45);">⭐ Mensalista</span>' : ''}
                          </div>
                          <div class="nr-fila-sub">${item.cadeiraNome ? `${item.cadeiraNome} · ` : ''}${item.servicoNome || 'Corte'} · ~${duracao} min</div>
                        </div>
                        <div class="nr-fila-tempo">
                          <strong>~${horaInicio}</strong>
                          <span>+${inicioMin} min</span>
                        </div>
                      </div>
                    `;
                  })
                  .join('')}
              </div>`
            : '<div class="nr-fila-vazia" style="margin-top:12px;">Ninguém aguardando na fila de espera agora.</div>'
        }
      </article>
    `;

    sec.querySelectorAll('[data-sair-fila]').forEach((btn) => {
      btn.addEventListener('click', () => {
        removerDaFilaPorSessao(sessao);
        renderizarCliente();
      });
    });
  }

  function renderizarCliente() {
    const sec = document.getElementById('aba-cliente');
    const sessao = window.NaReguaCorpo?.obterSessao?.();
    if (!sec || !sessao || sessao.perfil !== 'cliente') return;

    const barbeiros = obterBarbeiros();
    if (!barbeiros.length) {
      renderizarSemLojaAtiva(sec);
      return;
    }

    if (catalogoAtivo !== 'fila' && window.NaReguaEscolhaId?.renderizarNaSecao?.(sec)) {
      return;
    }

    const idSalvo = obterBarbeariaSelecionada();
    const alvoBarb = barbeiros.find((b) => b.id === idSalvo) || barbeiros[0];

    if (sessao.visitante && catalogoAtivo !== 'fila' && window.NaReguaVisitante?.renderizar) {
      window.NaReguaVisitante.renderizar(sec, barbeiros, sessao, alvoBarb);
      return;
    }

    const SERVICOS = obterServicos();
    const statusBarb = window.NaReguaCorpo?.obterStatusLoja?.(alvoBarb.id);
    const aberta = statusBarb ? statusBarb.aberta !== false : true;
    const suspensa = barbeiroEstaSuspenso(alvoBarb.id);

    const filaCompleta = lerFila();
    const filaBarbeiro = filaCompleta.filter(
      (i) => String(i.barbeiroId || '').trim().toLowerCase() === alvoBarb.id
    );
    const registroAtual =
      filaBarbeiro.find(
        (i) =>
          (sessao?.id && i.clienteId === sessao.id) ||
          (sessao?.visitante &&
            i.visitante &&
            sessao.nome &&
            String(i.nome).trim().toLowerCase() === String(sessao.nome).trim().toLowerCase())
      ) || null;

    if (catalogoAtivo === 'fila') {
      renderizarFila(sec, sessao, alvoBarb, filaBarbeiro, SERVICOS);
    } else {
      renderizarCheckin(sec, sessao, alvoBarb, aberta, suspensa, registroAtual, filaBarbeiro, SERVICOS);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', renderizarCliente);
  } else {
    renderizarCliente();
  }
  document.addEventListener('naregua:sessao-alterada', (ev) => {
    const s = ev?.detail?.sessao;
    if (s && s.perfil === 'cliente') {
      catalogoAtivo = 'checkin';
    }
    renderizarCliente();
  });
  document.addEventListener(EVENTO_FILA, renderizarCliente);
  document.addEventListener('naregua:estado-alterado', renderizarCliente);
  document.addEventListener('naregua:id-barbearia-confirmado', renderizarCliente);
  document.addEventListener('naregua:pix-atualizado', renderizarCliente);

  window.NaReguaCliente = {
    renderizar: renderizarCliente,
    gerarPixMercadoPago: abrirModalPixMercadoPago,
    definirCatalogo: (cat) => {
      catalogoAtivo = cat === 'fila' ? 'fila' : 'checkin';
      renderizarCliente();
    }
  };
})();