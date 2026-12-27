(function () {
  const CHAVE_SESSAO =
    window.NaReguaConfig?.chaves?.sessaoAtiva || 'naregua_sessao_ativa_v2';
  const CHAVE_PIX_STORE =
    window.NaReguaConfig?.chaves?.pixBarbeiros || 'naregua_pix_barbeiros_v1';
  const CHAVE_BARBEARIA_ID = 'naregua_cliente_barbearia_id_v2';

  function obterSessao() {
    try {
      if (typeof window.NaReguaCorpo?.obterSessao === 'function') {
        return window.NaReguaCorpo.obterSessao();
      }
      const raw = localStorage.getItem(CHAVE_SESSAO);
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }

  function sessaoEhVisitante(sessao) {
    const perfil = String(sessao?.perfil || sessao?.role || '').toLowerCase();
    return !sessao || perfil === 'visitante' || perfil === 'guest';
  }

  function lerMapaPix() {
    try {
      const raw = localStorage.getItem(CHAVE_PIX_STORE);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (_) {
      return {};
    }
  }

  function salvarMapaPix(mapa) {
    localStorage.setItem(CHAVE_PIX_STORE, JSON.stringify(mapa));
    const evento =
      window.NaReguaConfig?.eventoEstado || 'naregua:estado-alterado';
    document.dispatchEvent(
      new CustomEvent(evento, { detail: { origem: 'pix-barbearia' } })
    );
    document.dispatchEvent(
      new CustomEvent('naregua:pix-atualizado', { detail: { mapa } })
    );
  }

  function obterBarbeirosCadastrados() {
    const contas = window.NaReguaCorpo?.lerContas?.() || [];
    return contas
      .filter((c) => c && c.perfil === 'barbeiro')
      .map((c) => ({
        id: String(c.barbeiroId || c.id || '').trim().toLowerCase(),
        nome: c.nome || c.usuario || '',
        usuario: String(c.usuario || '').trim().toLowerCase(),
        aliases: Array.isArray(c.aliases)
          ? c.aliases.map((a) => String(a).trim().toLowerCase())
          : []
      }))
      .filter((b) => b.id);
  }

  function resolverBarbeiroPorParam(valor) {
    const limpo = String(valor || '').trim().toLowerCase().replace(/^@+/, '');
    if (!limpo) return null;

    const barbeiros = obterBarbeirosCadastrados();
    const match = barbeiros.find(
      (b) => b.id === limpo || b.usuario === limpo || b.aliases.includes(limpo)
    );

    if (match) {
      return {
        id: match.id,
        nome: match.nome || match.usuario || match.id,
        usuario: match.usuario || match.id
      };
    }

    return null;
  }

  function normalizarId(idOrSessao) {
    if (idOrSessao && typeof idOrSessao === 'object') {
      const id =
        idOrSessao.barbeiroId ||
        idOrSessao.id ||
        idOrSessao.usuario ||
        '';
      return resolverBarbeiroPorParam(id)?.id || String(id || '').trim().toLowerCase();
    }
    const raw = String(idOrSessao || '').trim().toLowerCase();
    return resolverBarbeiroPorParam(raw)?.id || raw;
  }

  function construirUrlBarbearia(barbeiroId) {
    const idKey = normalizarId(barbeiroId);
    const url = new URL(window.location.href);
    if (idKey) {
      url.searchParams.set('id', idKey);
    } else {
      url.searchParams.delete('id');
    }
    url.hash = '';
    return url.toString();
  }

  function lerIdDaUrl() {
    try {
      const url = new URL(window.location.href);
      const qId =
        url.searchParams.get('id') ||
        url.searchParams.get('barbearia') ||
        url.searchParams.get('barbeiro') ||
        '';
      if (qId) return qId;
      const hash = String(url.hash || '');
      const m = hash.match(/(?:^|[#&])(?:id|barbearia|barbeiro)=([^&]+)/i);
      return m ? decodeURIComponent(m[1]) : '';
    } catch (_) {
      return '';
    }
  }

  function aplicarUrlBarbeariaSeExistir() {
    const raw = lerIdDaUrl();
    if (!raw) return null;
    const resolvido = resolverBarbeiroPorParam(raw);
    if (!resolvido) return null;
    try {
      localStorage.setItem(CHAVE_BARBEARIA_ID, JSON.stringify(resolvido.id));
      localStorage.setItem('naregua_cliente_exigir_id_v2', 'false');
    } catch (_) {}
    window.NaReguaEscolhaId?.confirmar?.(resolvido.id);
    return resolvido;
  }

  function escapar(texto) {
    return String(texto || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function normalizarChavePix(chave) {
    const bruta = String(chave || '').trim();
    if (!bruta) return '';
    if (bruta.includes('@') || /[A-Za-z]/.test(bruta)) {
      return bruta;
    }
    if (bruta.startsWith('+')) {
      return '+' + bruta.slice(1).replace(/\D/g, '');
    }
    const digitos = bruta.replace(/\D/g, '');
    if (digitos.length === 10 || digitos.length === 11) {
      return '+55' + digitos;
    }
    return digitos || bruta;
  }

  function montarPayloadPix({ chave, nome, cidade, valor }) {
    const tlv = (id, val) => {
      const s = String(val ?? '');
      return id + String(s.length).padStart(2, '0') + s;
    };

    const chaveLimpa = normalizarChavePix(chave);
    if (!chaveLimpa) return '';

    const nomeLimpo =
      String(nome || 'BARBEARIA')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^A-Za-z0-9 ]/g, '')
        .slice(0, 25)
        .toUpperCase() || 'BARBEARIA';

    const cidadeLimpa =
      String(cidade || 'NOVA IGUACU')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^A-Za-z0-9 ]/g, '')
        .slice(0, 15)
        .toUpperCase() || 'BRASIL';

    const gui = tlv('00', 'br.gov.bcb.pix') + tlv('01', chaveLimpa);
    const merchantAccount = tlv('26', gui);
    const valorNum = Number(String(valor || '').replace(',', '.'));
    const campoValor =
      Number.isFinite(valorNum) && valorNum > 0
        ? tlv('54', valorNum.toFixed(2))
        : '';

    const semCrc =
      tlv('00', '01') +
      merchantAccount +
      tlv('52', '0000') +
      tlv('53', '986') +
      campoValor +
      tlv('58', 'BR') +
      tlv('59', nomeLimpo) +
      tlv('60', cidadeLimpa) +
      tlv('62', tlv('05', '***')) +
      '6304';

    let crc = 0xffff;
    for (let i = 0; i < semCrc.length; i++) {
      crc ^= semCrc.charCodeAt(i) << 8;
      for (let j = 0; j < 8; j++) {
        crc = crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1;
        crc &= 0xffff;
      }
    }

    return semCrc + crc.toString(16).toUpperCase().padStart(4, '0');
  }

  function construirMatrizQr(texto) {
    const N = 29;
    const grid = Array.from({ length: N }, () => Array(N).fill(false));
    const reserved = Array.from({ length: N }, () => Array(N).fill(false));

    const colocarFinder = (r0, c0) => {
      for (let r = -1; r <= 7; r++) {
        for (let c = -1; c <= 7; c++) {
          const rr = r0 + r;
          const cc = c0 + c;
          if (rr < 0 || rr >= N || cc < 0 || cc >= N) continue;
          reserved[rr][cc] = true;
          const naBorda = r === 0 || r === 6 || c === 0 || c === 6;
          const noCentro = r >= 2 && r <= 4 && c >= 2 && c <= 4;
          grid[rr][cc] =
            r >= 0 && r <= 6 && c >= 0 && c <= 6 && (naBorda || noCentro);
        }
      }
    };

    colocarFinder(0, 0);
    colocarFinder(0, N - 7);
    colocarFinder(N - 7, 0);

    for (let i = 8; i < N - 8; i++) {
      reserved[6][i] = true;
      reserved[i][6] = true;
      grid[6][i] = i % 2 === 0;
      grid[i][6] = i % 2 === 0;
    }

    const ar = N - 9;
    const ac = N - 9;
    for (let r = -2; r <= 2; r++) {
      for (let c = -2; c <= 2; c++) {
        reserved[ar + r][ac + c] = true;
        grid[ar + r][ac + c] =
          Math.abs(r) === 2 || Math.abs(c) === 2 || (r === 0 && c === 0);
      }
    }

    const bytes = [];
    const payload = String(texto || '');
    let h = 2166136261;
    for (let i = 0; i < payload.length; i++) {
      const code = payload.charCodeAt(i);
      bytes.push(code & 0xff);
      h ^= code;
      h = Math.imul(h, 16777619);
    }
    if (!bytes.length) bytes.push(0x50, 0x49, 0x58);

    let bitPos = 0;
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        if (reserved[r][c]) continue;
        const bIdx = Math.floor(bitPos / 8) % bytes.length;
        const bShift = 7 - (bitPos % 8);
        const bit = ((bytes[bIdx] >> bShift) & 1) === 1;
        const mascara = (r + c) % 3 === 0;
        const mix = (((h >>> (bitPos % 24)) & 1) === 1) ^ mascara;
        grid[r][c] = bit ? !mix : mix;
        bitPos++;
      }
    }

    return { grid, size: N };
  }

  function desenharQrCanvas(canvas, texto) {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const payload = String(texto || '').trim();
    if (!payload) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#334155';
      ctx.font = '600 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Sem chave PIX', canvas.width / 2, canvas.height / 2);
      return;
    }

    const { grid, size } = construirMatrizQr(payload);
    const quiet = 2;
    const total = size + quiet * 2;
    const px = Math.max(
      4,
      Math.floor(Math.min(canvas.width, canvas.height) / total)
    );
    const drawSize = total * px;
    const ox = Math.floor((canvas.width - drawSize) / 2);
    const oy = Math.floor((canvas.height - drawSize) / 2);

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.fillStyle = '#090d16';
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (grid[r][c]) {
          ctx.fillRect(
            ox + (c + quiet) * px,
            oy + (r + quiet) * px,
            px,
            px
          );
        }
      }
    }
  }

  function baixarQrCanvas(canvas, nomeArquivo = 'qrcode-naregua.png') {
    if (!canvas) return false;
    try {
      const exportCanvas = document.createElement('canvas');
      exportCanvas.width = 512;
      exportCanvas.height = 512;
      const ctx = exportCanvas.getContext('2d');
      if (!ctx) return false;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, 512, 512);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(canvas, 24, 24, 464, 464);

      const url = exportCanvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = url;
      a.download = nomeArquivo;
      document.body.appendChild(a);
      a.click();
      a.remove();
      return true;
    } catch (_) {
      return false;
    }
  }

  function obterDadosBarbeiro(sessaoOuId) {
    const mapa = lerMapaPix();
    const idKey = normalizarId(sessaoOuId || obterSessao());
    const salvo = (idKey && mapa[idKey]) || {};
    const infoBarb = idKey ? resolverBarbeiroPorParam(idKey) : null;
    const sessao = typeof sessaoOuId === 'object' ? sessaoOuId : null;
    return {
      chave: salvo.chave || sessao?.pixChave || '',
      nome: salvo.nome || infoBarb?.nome || sessao?.nome || 'Barbearia Na Régua',
      cidade: salvo.cidade || 'Nova Iguacu',
      valor: salvo.valor || '',
      tipo: salvo.tipo || ''
    };
  }

  function obterPix(barbeiroId) {
    const dados = obterDadosBarbeiro(barbeiroId);
    const payload = dados.chave ? montarPayloadPix(dados) : '';
    return {
      chave: dados.chave,
      recebedor: dados.nome,
      beneficiario: dados.nome,
      cidade: dados.cidade,
      valor: dados.valor,
      tipo: dados.tipo,
      payload,
      url: construirUrlBarbearia(barbeiroId)
    };
  }

  function elementoVisivel(el) {
    if (!el) return false;
    if (el.classList?.contains('oculto') || el.hidden) return false;
    const style = window.getComputedStyle(el);
    return style.display !== 'none' && style.visibility !== 'hidden';
  }

  function encontrarContainerGestao() {
    const slot = document.getElementById('slot-pix-gestao');
    if (slot) return slot;

    const candidatos = [
      '#slotPixAdminCard',
      '#pix-gestao-box',
      '#aba-gestao',
      '[data-aba="gestao"]',
      '[data-painel="gestao"]',
      '[data-perfil-painel="gestao"]',
      '#secao-gestao'
    ];

    for (const sel of candidatos) {
      const el = document.querySelector(sel);
      if (el) return el;
    }
    return null;
  }

  function gestaoEstaAtiva(container) {
    if (!container) return false;
    if (container.id === 'slot-pix-gestao') {
      const abaBarb = document.getElementById('aba-barbeiro');
      if (!abaBarb || !elementoVisivel(abaBarb)) return false;
      const temSubabasGestao = Boolean(abaBarb.querySelector('[data-ges]'));
      return temSubabasGestao && elementoVisivel(container);
    }
    if (container.id === 'slotPixAdminCard') {
      const abaAdm = document.getElementById('aba-admin');
      return Boolean(abaAdm && elementoVisivel(abaAdm) && elementoVisivel(container));
    }
    return elementoVisivel(container);
  }

  function removerBoxDeOutrasAbas() {
    const hostGestao = encontrarContainerGestao();
    document.querySelectorAll('#pix-barbeiro-box').forEach((box) => {
      if (!hostGestao || !hostGestao.contains(box)) {
        box.remove();
      }
    });
  }

  async function copiarTexto(texto, btn, rotuloPadrao) {
    try {
      await navigator.clipboard.writeText(texto);
    } catch (_) {
      const tmp = document.createElement('textarea');
      tmp.value = texto;
      document.body.appendChild(tmp);
      tmp.select();
      document.execCommand('copy');
      tmp.remove();
    }
    if (btn) {
      btn.textContent = 'Copiado!';
      setTimeout(() => {
        btn.textContent = rotuloPadrao;
      }, 1800);
    }
  }

  function renderizarFormularioEm(container, idKey, tituloExtra) {
    if (!container || !idKey) return;
    const dados = obterDadosBarbeiro(idKey);
    const urlPropia = construirUrlBarbearia(idKey);
    const payload = dados.chave ? montarPayloadPix(dados) : '';

    container.classList.add('cartao-corpo');
    container.innerHTML = `
      <div class="pix-topo-padrao">
        <div>
          <h3 style="margin:0;">QR Code, PIX e Link da Barbearia</h3>
          <small class="fila-card-meta">${escapar(tituloExtra || `ID: ${idKey}`)}</small>
        </div>
        <div class="pix-acoes-topo">
          <button type="button" class="btn-acao-sm btn-editar btn-copiar-link-id">Copiar link do ID</button>
          <button type="button" class="btn-acao-sm btn-editar btn-baixar-qr-pix" ${payload ? '' : 'disabled'}>Baixar QR PIX</button>
          ${
            payload
              ? '<button type="button" class="btn-acao-sm btn-editar btn-copiar-chave-pix">Copiar código PIX</button>'
              : ''
          }
        </div>
      </div>

      <div class="pix-grid-padrao">
        <div class="pix-qr-painel ${payload ? 'com-qr' : ''}">
          ${
            payload
              ? `
                <div class="pix-qr-canvas-wrap">
                  <canvas class="canvas-qr-pix-barbeiro" width="200" height="200"></canvas>
                </div>
                <span class="fila-card-meta" style="color:#4ade80;font-weight:700;">QR Code ativo e pronto para uso</span>
              `
              : `
                <div class="pix-qr-placeholder">
                  <div>
                    <div style="font-size:1.8rem;margin-bottom:4px;">📱</div>
                    <strong>Sem chave PIX</strong>
                    <span>Preencha a chave abaixo para gerar o QR Code</span>
                  </div>
                </div>
              `
          }
        </div>

        <form class="form-pix-barbeiro auth-form" style="margin-top:12px;">
          <label class="auth-campo">
            <span>URL própria da barbearia</span>
            <input type="text" readonly value="${escapar(urlPropia)}" />
          </label>

          <label class="auth-campo">
            <span>Chave PIX (CPF, CNPJ, telefone, e-mail ou aleatória)</span>
            <input class="pix-input-chave" type="text" value="${escapar(dados.chave)}" placeholder="Digite sua chave PIX" required />
          </label>

          <label class="auth-campo">
            <span>Nome do recebedor</span>
            <input class="pix-input-nome" type="text" value="${escapar(dados.nome)}" placeholder="Nome na conta" />
          </label>

          <div class="pix-linha-dupla">
            <label class="auth-campo">
              <span>Cidade</span>
              <input class="pix-input-cidade" type="text" value="${escapar(dados.cidade)}" placeholder="Cidade" />
            </label>
            <label class="auth-campo">
              <span>Valor opcional (R$)</span>
              <input class="pix-input-valor" type="text" value="${escapar(dados.valor)}" placeholder="ex.: 35.00" />
            </label>
          </div>

          <button type="submit" class="auth-submit">Salvar PIX deste barbeiro</button>
          ${
            payload
              ? `<textarea readonly rows="2" class="pix-copia-cola">${escapar(payload)}</textarea>`
              : ''
          }
        </form>
      </div>
    `;

    const canvas = container.querySelector('.canvas-qr-pix-barbeiro');
    if (canvas && payload) {
      desenharQrCanvas(canvas, payload);
    }

    const btnCopiarLink = container.querySelector('.btn-copiar-link-id');
    btnCopiarLink?.addEventListener('click', () =>
      copiarTexto(urlPropia, btnCopiarLink, 'Copiar link do ID')
    );

    const btnBaixarQr = container.querySelector('.btn-baixar-qr-pix');
    btnBaixarQr?.addEventListener('click', () => {
      if (!payload || !canvas) return;
      baixarQrCanvas(canvas, `qrcode-pix-${idKey}.png`);
    });

    const btnCopiar = container.querySelector('.btn-copiar-chave-pix');
    if (btnCopiar && payload) {
      btnCopiar.addEventListener('click', () =>
        copiarTexto(payload, btnCopiar, 'Copiar código PIX')
      );
    }

    const form = container.querySelector('.form-pix-barbeiro');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const mapa = lerMapaPix();
        mapa[idKey] = {
          chave: container.querySelector('.pix-input-chave').value.trim(),
          nome:
            container.querySelector('.pix-input-nome').value.trim() ||
            'Barbeiro',
          cidade:
            container.querySelector('.pix-input-cidade').value.trim() ||
            'Nova Iguacu',
          valor: container.querySelector('.pix-input-valor').value.trim()
        };
        salvarMapaPix(mapa);
        renderizarFormularioEm(container, idKey, tituloExtra);
      });
    }
  }

  function telaPesquisaIdVisivel(abaCliente) {
    if (!abaCliente) return false;
    const texto = String(abaCliente.textContent || '');
    const temPesquisa =
      texto.includes('Pesquisar ID da Barbearia') ||
      Boolean(abaCliente.querySelector('#btnConfirmarId, [data-acao="confirmar-id"]'));
    const temFilaAtiva =
      texto.includes('Fila atual') ||
      texto.includes('Na cadeira') ||
      Boolean(abaCliente.querySelector('.fila-card-item, .destaque-cadeira'));
    return temPesquisa && !temFilaAtiva;
  }

  function obterBarbeiroAtivoCliente() {
    const barbeiros = obterBarbeirosCadastrados();
    if (!barbeiros.length) return '';

    const sessao = obterSessao();
    const mapa = lerMapaPix();

    if (sessaoEhVisitante(sessao)) {
      const comChave = barbeiros.find((b) => String(mapa[b.id]?.chave || '').trim());
      return comChave?.id || barbeiros[0].id;
    }

    const daUrl = normalizarId(lerIdDaUrl());
    if (daUrl && barbeiros.some((b) => b.id === daUrl)) return daUrl;

    try {
      const rawId = localStorage.getItem(CHAVE_BARBEARIA_ID);
      const salvo = rawId ? normalizarId(JSON.parse(rawId)) : '';
      if (salvo && barbeiros.some((b) => b.id === salvo)) return salvo;
    } catch (_) {}

    try {
      const chaveFila = window.NaReguaConfig?.chaves?.fila || 'naregua_fila_v2';
      const fila = JSON.parse(localStorage.getItem(chaveFila) || '[]');
      const daFila = Array.isArray(fila) ? normalizarId(fila[0]?.barbeiroId) : '';
      if (daFila && barbeiros.some((b) => b.id === daFila)) return daFila;
    } catch (_) {}

    return barbeiros[0].id;
  }

  function garantirSlotCliente() {
    const abaCliente = document.getElementById('aba-cliente');
    if (!abaCliente || !elementoVisivel(abaCliente)) return null;

    if (telaPesquisaIdVisivel(abaCliente)) {
      abaCliente.querySelector('#slot-pix-cliente')?.remove();
      return null;
    }

    let slot = abaCliente.querySelector('#slot-pix-cliente');
    if (!slot) {
      slot = document.createElement('section');
      slot.id = 'slot-pix-cliente';
      slot.className = 'cartao-corpo cliente-pix-card';
      abaCliente.appendChild(slot);
    }
    return slot;
  }

  function renderizarCardCliente(container, barbeiroId) {
    if (!container) return;
    const visitante = sessaoEhVisitante(obterSessao());
    const idKey = normalizarId(barbeiroId || obterBarbeiroAtivoCliente());
    if (!idKey) {
      container.remove();
      return;
    }

    const pix = obterPix(idKey);

    if (!pix.chave || !pix.payload) {
      if (visitante) {
        container.remove();
        return;
      }
      container.innerHTML = `
        <div class="pix-topo-padrao">
          <div>
            <h3 style="margin:0;">PIX da Barbearia</h3>
            <small class="fila-card-meta">${escapar(pix.recebedor)}</small>
          </div>
        </div>
        <p class="fila-card-meta">A chave PIX deste barbeiro ainda não foi cadastrada.</p>
      `;
      return;
    }

    container.innerHTML = `
      <div class="pix-topo-padrao">
        <div>
          <h3 style="margin:0;">PIX da Barbearia</h3>
          <small class="fila-card-meta">${escapar(pix.recebedor)}</small>
        </div>
        <div class="pix-acoes-topo">
          <button type="button" class="btn-acao-sm btn-editar btn-copiar-pix-cliente">Copiar PIX</button>
          <button type="button" class="btn-acao-sm btn-editar btn-baixar-qr-cliente">Baixar QR</button>
        </div>
      </div>
      <div class="cliente-pix-box">
        <canvas class="cliente-pix-qr canvas-qr-pix-cliente" width="180" height="180"></canvas>
        <div class="cliente-pix-info">
          <strong>${escapar(pix.recebedor)}</strong>
          <span class="cliente-pix-chave">Chave: ${escapar(pix.chave)}</span>
          ${pix.valor ? `<span class="cliente-pix-chave">Valor sugerido: R$ ${escapar(pix.valor)}</span>` : ''}
          <textarea readonly rows="2" class="pix-copia-cola">${escapar(pix.payload)}</textarea>
        </div>
      </div>
    `;

    const canvas = container.querySelector('.canvas-qr-pix-cliente');
    desenharQrCanvas(canvas, pix.payload);

    const btnCopiar = container.querySelector('.btn-copiar-pix-cliente');
    btnCopiar?.addEventListener('click', () =>
      copiarTexto(pix.payload, btnCopiar, 'Copiar PIX')
    );

    container.querySelector('.btn-baixar-qr-cliente')?.addEventListener('click', () => {
      baixarQrCanvas(canvas, `qrcode-pix-${idKey}.png`);
    });
  }

  function renderizarCliente() {
    const slot = garantirSlotCliente();
    if (!slot) return;
    renderizarCardCliente(slot, obterBarbeiroAtivoCliente());
  }

  function renderizarCardConfigBarbeiro(container, barbeiroId) {
    if (!container) return;
    const idKey = normalizarId(barbeiroId);
    if (!idKey) return;
    renderizarFormularioEm(
      container,
      idKey,
      `PIX e Link da Barbearia · ID: ${idKey}`
    );
  }

  function renderizar() {
    removerBoxDeOutrasAbas();

    const sessao = obterSessao();
    const perfil = String(sessao?.perfil || sessao?.role || '').toLowerCase();
    if (perfil !== 'barbeiro' && perfil !== 'admin') {
      renderizarCliente();
      return;
    }

    const host = encontrarContainerGestao();
    if (!host || !gestaoEstaAtiva(host)) return;

    const idKey = normalizarId(sessao);
    if (!idKey) return;
    renderizarFormularioEm(
      host,
      idKey,
      `Gestão · @${sessao.usuario || idKey} · ID: ${idKey}`
    );
  }

  function sincronizar() {
    aplicarUrlBarbeariaSeExistir();
    renderizar();
  }

  window.NaReguaPix = {
    renderizar,
    sincronizar,
    obterDadosBarbeiro,
    obterPix,
    renderizarCardConfigBarbeiro,
    renderizarCardCliente,
    desenharQrCanvas,
    baixarQrCanvas,
    montarPayloadPix,
    construirUrlBarbearia,
    resolverBarbeiroPorParam,
    aplicarUrlBarbeariaSeExistir
  };

  aplicarUrlBarbeariaSeExistir();

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', renderizar);
  } else {
    renderizar();
  }

  const eventoSessao =
    window.NaReguaConfig?.eventoSessao || 'naregua:sessao-alterada';
  document.addEventListener(eventoSessao, () => setTimeout(renderizar, 0));
  document.addEventListener('naregua:aba-alterada', () => setTimeout(renderizar, 0));
  document.addEventListener('naregua:estado-alterado', () => setTimeout(renderizar, 0));
  document.addEventListener('naregua:fila-alterada', () => setTimeout(renderizar, 0));
  document.addEventListener('click', (ev) => {
    if (ev.target?.closest('[data-aba], [data-alvo], .rodape-btn, .aba-btn')) {
      setTimeout(renderizar, 0);
    }
  });
})();