(function () {
  const CHAVE_FILA = window.NaReguaConfig?.chaves?.fila || 'naregua_fila_v2';
  const EVENTO_FILA = window.NaReguaConfig?.eventoFila || 'naregua:fila-alterada';
  const CHAVE_BARBEARIA_ID = 'naregua_cliente_barbearia_id_v2';
  const CHAVE_PIX_LOJA = 'naregua_pix_loja_v2';

  const SERVICOS_FALLBACK = [
    { id: 'corte-regua', nome: 'Corte na régua', preco: 30, minutos: 30 },
    { id: 'corte-barba', nome: 'Corte + barba', preco: 45, minutos: 45 },
    { id: 'sombracelha', nome: 'Sombracelha', preco: 15, minutos: 15 },
    { id: 'barba', nome: 'Barba', preco: 20, minutos: 20 },
    { id: 'corte-tinta-preta', nome: 'Corte + Tinta(Preta)', preco: 55, minutos: 45 }
  ];

  let catalogoAtivo = 'checkin'; // 'checkin' | 'fila'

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

  function obterBarbeariaSelecionada() {
    return String(lerJson(CHAVE_BARBEARIA_ID, '') || '').trim().toLowerCase();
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

  function obterPixLoja(barbeiroId = '') {
    const pixModulo = window.NaReguaPix?.obterPix?.(barbeiroId);
    const salvo = lerJson(CHAVE_PIX_LOJA, null);
    const porBarb = salvo?.porBarbeiro && barbeiroId ? salvo.porBarbeiro[barbeiroId] : null;

    const chave = String(
      pixModulo?.chave || porBarb?.chave || salvo?.chave || 'naregua@barbearia.com.br'
    ).trim();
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

  function obterBarbeiros() {
    const contas = window.NaReguaCorpo?.lerContas?.() || [];
    const lista = contas
      .filter((c) => c && c.perfil === 'barbeiro')
      .map((c) => ({
        id: String(c.barbeiroId || c.id || '').toLowerCase(),
        nome: c.nome || c.usuario || 'Barbeiro',
        expiraEm: Number(c.expiraEm) || 0,
        suspensa: Boolean(c.suspensa) || (Number(c.expiraEm) > 0 && Date.now() >= Number(c.expiraEm))
      }))
      .filter((b) => b.id);
    return lista.length ? lista : [{ id: 'barb-1', nome: 'Barbeiro 01', expiraEm: 0, suspensa: false }];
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

  function renderizarTelaVisitanteRapido(sec, barbeiros, sessao, alvoBarb) {
    const barbPadrao = alvoBarb || barbeiros[0] || { id: 'barb-1', nome: 'Barbeiro 01' };
    const filaCompleta = lerFila();
    const filaBarbeiro = filaCompleta.filter((i) => (i.barbeiroId || 'barb-1') === barbPadrao.id);
    const jaNaFila = filaCompleta.find(
      (i) =>
        (sessao?.id && i.clienteId === sessao.id) ||
        (i.visitante &&
          sessao?.nome &&
          String(i.nome).trim().toLowerCase() === String(sessao.nome).trim().toLowerCase())
    );

    sec.innerHTML = `
      <article class="cartao-corpo">
        <div class="cliente-topo-info">
          <h2 style="margin:0;">Modo Visitante · Entrar na Fila</h2>
          <button type="button" id="btnTrocarBarbeariaVisitante" class="btn-acao-sm btn-editar">Trocar ID (${barbPadrao.id})</button>
        </div>
        <p>Digite apenas o seu nome para entrar na fila rápido.</p>

        ${
          jaNaFila
            ? `
          <div class="painel-item" style="margin-top:12px;">
            <strong>Você já está na fila (${jaNaFila.barbeiroId || 'barb-1'})</strong>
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
              <span>Seu nome</span>
              <input type="text" id="inputNomeVisitante" required placeholder="ex: Lucas" value="${sessao?.nome && sessao.nome !== 'Visitante' ? sessao.nome : ''}" />
            </label>
            <label class="auth-campo">
              <span>Barbearia / Cadeira</span>
              <select id="selectBarbVisitante">
                ${barbeiros
                  .map(
                    (b) =>
                      `<option value="${b.id}" ${b.id === barbPadrao.id ? 'selected' : ''}>${b.nome} (${b.id})${b.suspensa ? ' · Suspensa' : ''}</option>`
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
                  <span>${item.servicoNome || 'Corte na régua'} · ~${i * 30} min</span>
                </li>
              `
                  )
                  .join('')
              : '<li class="painel-item"><span>Nenhum cliente na fila agora.</span></li>'
          }
        </ul>
      </article>
    `;

    document.getElementById('btnTrocarBarbeariaVisitante')?.addEventListener('click', () => {
      window.NaReguaEscolhaId?.marcarExigir?.(true);
      catalogoAtivo = 'checkin';
      renderizarCliente();
    });

    document.getElementById('btnVerFilaVisitante')?.addEventListener('click', () => {
      catalogoAtivo = 'fila';
      renderizarCliente();
    });

    document.getElementById('btnSairFilaVisitante')?.addEventListener('click', () => {
      removerDaFilaPorSessao(sessao);
      renderizarCliente();
    });

    document.getElementById('formVisitanteNome')?.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const nome = String(document.getElementById('inputNomeVisitante')?.value || '').trim();
      const barbId = String(document.getElementById('selectBarbVisitante')?.value || barbPadrao.id);
      const erroEl = document.getElementById('erroVisitanteFila');
      if (!nome) {
        if (erroEl) erroEl.textContent = 'Digite seu nome para entrar na fila.';
        return;
      }

      const barbObj = barbeiros.find((b) => b.id === barbId) || barbPadrao;
      if (barbeiroEstaSuspenso(barbObj.id)) {
        if (erroEl) erroEl.textContent = 'Esta barbearia está suspensa (30 dias expirados). Aguarde a renovação do admin.';
        return;
      }

      const st = window.NaReguaCorpo?.obterStatusLoja?.(barbObj.id);
      if (st && st.aberta === false) {
        if (erroEl) erroEl.textContent = 'Esta barbearia está fechada no momento.';
        return;
      }

      const clienteId = sessao?.id || `visitante-${Date.now()}`;
      const servPadrao = obterServicos()[0] || SERVICOS_FALLBACK[0];

      const atual = lerFila().filter((i) => i.clienteId !== clienteId);
      atual.push({
        clienteId,
        nome,
        usuario: 'visitante',
        barbeiroId: barbObj.id,
        barbeiroNome: barbObj.nome,
        servicoId: servPadrao.id,
        servicoNome: servPadrao.nome,
        preco: servPadrao.preco,
        minutos: servPadrao.minutos,
        visitante: true,
        entrouEm: Date.now()
      });
      salvarFila(atual);
      salvarJson(CHAVE_BARBEARIA_ID, barbObj.id);

      window.NaReguaCorpo?.enviarNotificacao?.({
        destinoPerfil: 'barbeiro',
        barbeiroId: barbObj.id,
        titulo: 'Novo visitante na fila',
        mensagem: `${nome} entrou na fila (${barbObj.id}).`
      });

      catalogoAtivo = 'fila';
      window.NaReguaRodape?.ativarAba?.('aba-cliente', { catalogo: 'fila' });
      renderizarCliente();
    });
  }

  function renderizarCheckin(sec, sessao, barbeiroObj, aberta, suspensa, registroAtual, SERVICOS) {
    const pix = obterPixLoja(barbeiroObj.id);
    const qrSrc = pix.qrUrl || '';
    const bloqueada = suspensa || !aberta;

    sec.innerHTML = `
      <article class="cartao-corpo">
        <div class="cliente-topo-info">
          <h2 style="margin:0;">Check-in · ${barbeiroObj.nome}</h2>
          <button type="button" id="btnTrocarBarbearia" class="btn-acao-sm btn-editar">Trocar ID (${barbeiroObj.id})</button>
        </div>
        <p style="margin-top:6px;">
          ${
            suspensa
              ? 'Esta barbearia está suspensa por vencimento dos 30 dias. Aguarde a renovação do admin.'
              : aberta
                ? 'Escolha o serviço desejado para entrar na fila.'
                : 'Esta barbearia está fechada para novos check-ins no momento.'
          }
        </p>

        <form id="formCheckinCliente" class="auth-form" style="margin-top:14px;">
          <label class="auth-campo">
            <span>Serviço</span>
            <select id="selectServicoCliente" ${registroAtual || bloqueada ? 'disabled' : ''}>
              ${SERVICOS.map(
                (s) =>
                  `<option value="${s.id}">${s.nome} · ${formatarMoeda(s.preco)} · ~${s.minutos} min</option>`
              ).join('')}
            </select>
          </label>
          ${
            registroAtual
              ? `
                  <div class="painel-item">
                    <strong>Você já está na fila</strong>
                    <span>${registroAtual.servicoNome} · ${formatarMoeda(registroAtual.preco)} · ~${registroAtual.minutos || 30} min</span>
                  </div>
                  <button type="button" id="btnSairFila" class="btn-perigo-conta">Sair da fila</button>
                `
              : `<button type="submit" class="auth-submit" ${bloqueada ? 'disabled' : ''}>${
                  suspensa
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
        <p>Pague rápido escaneando o QR Code ou copiando a chave abaixo.</p>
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
          </div>
        </div>
      </article>
    `;

    const urlLoja =
      window.NaReguaPix?.construirUrlBarbearia?.(barbeiroObj.id) || window.location.href;
    const payloadQr =
      pix.payload ||
      window.NaReguaPix?.montarPayloadPix?.({
        chave: pix.chave || barbeiroObj.id,
        nome: pix.beneficiario || barbeiroObj.nome,
        cidade: pix.cidade || 'Nova Iguacu',
        valor: pix.valor || ''
      }) ||
      urlLoja;

    const canvasQr = document.getElementById('canvasQrClienteCheckin');
    if (canvasQr && window.NaReguaPix?.desenharQrCanvas) {
      window.NaReguaPix.desenharQrCanvas(canvasQr, payloadQr);
    }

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
      window.NaReguaEscolhaId?.marcarExigir?.(true);
      catalogoAtivo = 'checkin';
      renderizarCliente();
    });

    document.getElementById('btnCopiarPix')?.addEventListener('click', async () => {
      const btn = document.getElementById('btnCopiarPix');
      const textoCopiar = payloadQr || pix.chave;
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
      if (barbeiroEstaSuspenso(barbeiroObj.id)) {
        window.alert('Esta barbearia está suspensa por vencimento dos 30 dias. Aguarde a renovação do admin.');
        return;
      }
      const st = window.NaReguaCorpo?.obterStatusLoja?.(barbeiroObj.id);
      if (st && st.aberta === false) return;

      const servId = document.getElementById('selectServicoCliente')?.value || SERVICOS[0].id;
      const serv = SERVICOS.find((s) => s.id === servId) || SERVICOS[0];

      const atual = lerFila().filter((i) => i.clienteId !== sessao.id);
      atual.push({
        clienteId: sessao.id,
        nome: sessao.nome,
        usuario: sessao.usuario,
        barbeiroId: barbeiroObj.id,
        barbeiroNome: barbeiroObj.nome,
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
        mensagem: `${sessao.nome} entrou para ${serv.nome} (~${serv.minutos} min).`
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

    const ehMeuRegistro = (item) => {
      if (!item) return false;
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
    const proximo = filaBarbeiro[1] || null;
    const esperaLista = filaBarbeiro.slice(1);
    const euNaCadeira = ehMeuRegistro(naCadeira);

    let acumuladoMin = naCadeira ? tempoDoItem(naCadeira) : 0;

    sec.innerHTML = `
      <article class="cartao-corpo">
        <div class="cliente-topo-info">
          <h2 style="margin:0;">Atendimento Atual</h2>
          <span class="subfiltro-chip ativo">${barbeiroObj.id}</span>
        </div>

        <div class="destaque-cadeira">
          <div class="destaque-cadeira-tag">✂️ NA CADEIRA AGORA</div>
          <div class="destaque-cadeira-nome">${naCadeira ? `${naCadeira.nome}${euNaCadeira ? ' (você)' : ''}` : 'Cadeira livre'}</div>
          <div class="destaque-cadeira-sub">
            ${
              naCadeira
                ? `${naCadeira.servicoNome || 'Corte'} · ~${tempoDoItem(naCadeira)} min`
                : 'Aguardando próximo cliente'
            }
          </div>
          ${
            euNaCadeira
              ? `<div class="fila-card-acoes" style="margin-top:10px;"><button type="button" class="btn-acao-sm btn-remover" data-sair-fila="1">Sair da fila</button></div>`
              : ''
          }
        </div>

        <div class="proximo-box">
          <div>
            <small>Próximo da fila</small>
            <strong>${proximo ? `${proximo.nome} (~${naCadeira ? tempoDoItem(naCadeira) : 0} min)` : 'Nenhum'}</strong>
          </div>
          <span class="subfiltro-chip ativo">${filaBarbeiro.length} na fila</span>
        </div>
      </article>

      <article class="cartao-corpo">
        <h2>Fila de Espera</h2>
        <p>Estimativa calculada com base no tempo de cada corte.</p>

        ${
          esperaLista.length
            ? esperaLista
                .map((item, i) => {
                  const duracao = tempoDoItem(item);
                  const inicioMin = acumuladoMin;
                  const horaInicio = formatarHoraEm(inicioMin);
                  acumuladoMin += duracao;
                  const souEu = ehMeuRegistro(item);

                  return `
                    <div class="fila-card-item">
                      <div class="fila-card-topo">
                        <span class="fila-card-pos">#${i + 2}</span>
                        <span class="fila-card-nome">${item.nome}${souEu ? ' (você)' : ''}</span>
                      </div>
                      <div class="fila-card-meta">
                        ${item.servicoNome || 'Corte'} · ${duracao} min · Espera: ~${inicioMin} min (previsão ~${horaInicio})
                      </div>
                      ${
                        souEu
                          ? `<div class="fila-card-acoes"><button type="button" class="btn-acao-sm btn-remover" data-sair-fila="1">Sair da fila</button></div>`
                          : ''
                      }
                    </div>
                  `;
                })
                .join('')
            : '<p style="margin-top:10px;">Ninguém aguardando na fila de espera.</p>'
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

    if (catalogoAtivo !== 'fila' && window.NaReguaEscolhaId?.renderizarNaSecao?.(sec)) {
      return;
    }

    const idSalvo = obterBarbeariaSelecionada();
    const alvoBarb = barbeiros.find((b) => b.id === idSalvo) || barbeiros[0];

    if (sessao.visitante && catalogoAtivo !== 'fila') {
      renderizarTelaVisitanteRapido(sec, barbeiros, sessao, alvoBarb);
      return;
    }

    const SERVICOS = obterServicos();
    const statusBarb = window.NaReguaCorpo?.obterStatusLoja?.(alvoBarb.id);
    const aberta = statusBarb ? statusBarb.aberta !== false : true;
    const suspensa = barbeiroEstaSuspenso(alvoBarb.id);

    const filaCompleta = lerFila();
    const filaBarbeiro = filaCompleta.filter((i) => (i.barbeiroId || 'barb-1') === alvoBarb.id);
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
      renderizarCheckin(sec, sessao, alvoBarb, aberta, suspensa, registroAtual, SERVICOS);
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
    definirCatalogo: (cat) => {
      catalogoAtivo = cat === 'fila' ? 'fila' : 'checkin';
      renderizarCliente();
    }
  };
})();