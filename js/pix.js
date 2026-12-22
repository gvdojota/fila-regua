(function () {
  const CHAVE_PIX_LOJA = 'naregua_pix_loja_v2';
  const EVENTO_PIX = 'naregua:pix-atualizado';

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

  function normalizarId(id) {
    return String(id || '').trim().toLowerCase();
  }

  function limparTextoPix(str, maxLen) {
    const semAcento = String(str || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^A-Za-z0-9 .\-]/g, ' ')
      .trim()
      .replace(/\s+/g, ' ');
    return maxLen ? semAcento.slice(0, maxLen) : semAcento;
  }

  function detectarTipoChave(chave) {
    const v = String(chave || '').trim();
    if (!v) return '';
    if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) return 'E-mail';
    const digitos = v.replace(/\D/g, '');
    if (digitos.length === 11 && !v.includes('@')) return 'CPF / Celular';
    if (digitos.length === 14) return 'CNPJ';
    if (/^\+?\d{10,15}$/.test(v.replace(/[\s()-]/g, ''))) return 'Telefone';
    return 'Aleatória / Chave';
  }

  function crc16Ccitt(str) {
    let crc = 0xffff;
    for (let i = 0; i < str.length; i++) {
      crc ^= str.charCodeAt(i) << 8;
      for (let b = 0; b < 8; b++) {
        if ((crc & 0x8000) !== 0) {
          crc = ((crc << 1) ^ 0x1021) & 0xffff;
        } else {
          crc = (crc << 1) & 0xffff;
        }
      }
    }
    return crc.toString(16).toUpperCase().padStart(4, '0');
  }

  function tlv(id, valor) {
    const v = String(valor ?? '');
    return `${id}${String(v.length).padStart(2, '0')}${v}`;
  }

  function montarPayloadPix({ chave, nome, cidade, valor, txid } = {}) {
    const chaveLimpa = String(chave || '').trim();
    if (!chaveLimpa) return '';

    const gui = tlv('00', 'br.gov.bcb.pix');
    const key = tlv('01', chaveLimpa);
    const merchantAccount = tlv('26', `${gui}${key}`);

    const nomeLimpo = limparTextoPix(nome || 'Barbearia Na Regua', 25) || 'BARBEARIA';
    const cidadeLimpa = limparTextoPix(cidade || 'Nova Iguacu', 15) || 'BRASIL';
    const txidLimpo = limparTextoPix(txid || '***', 25) || '***';

    const valorNum = Number(String(valor || '').replace(',', '.'));
    const campoValor =
      Number.isFinite(valorNum) && valorNum > 0 ? tlv('54', valorNum.toFixed(2)) : '';

    const semCrc =
      tlv('00', '01') +
      tlv('01', '12') +
      merchantAccount +
      tlv('52', '0000') +
      tlv('53', '986') +
      campoValor +
      tlv('58', 'BR') +
      tlv('59', nomeLimpo) +
      tlv('60', cidadeLimpa) +
      tlv('62', tlv('05', txidLimpo)) +
      '6304';

    return `${semCrc}${crc16Ccitt(semCrc)}`;
  }

  function obterPix(barbeiroId = '') {
    const id = normalizarId(barbeiroId);
    const salvo = lerJson(CHAVE_PIX_LOJA, null);
    const porBarb = salvo?.porBarbeiro && id ? salvo.porBarbeiro[id] : null;

    const chave = String(porBarb?.chave || salvo?.chave || '').trim();
    const recebedor = String(
      porBarb?.beneficiario || porBarb?.recebedor || salvo?.beneficiario || 'Barbearia Na Régua'
    ).trim();
    const cidade = String(porBarb?.cidade || salvo?.cidade || 'Nova Iguacu').trim();
    const valor = String(porBarb?.valor || salvo?.valor || '').trim();
    const tipo = String(porBarb?.tipo || detectarTipoChave(chave) || '').trim();
    const payload = chave
      ? montarPayloadPix({ chave, nome: recebedor, cidade, valor, txid: id || '***' })
      : '';

    return {
      chave,
      recebedor,
      beneficiario: recebedor,
      cidade,
      valor,
      tipo,
      payload,
      qrUrl: String(porBarb?.qrUrl || salvo?.qrUrl || '').trim()
    };
  }

  function salvarPix(barbeiroId, dados) {
    const id = normalizarId(barbeiroId);
    const atual = lerJson(CHAVE_PIX_LOJA, { porBarbeiro: {} });
    const mapa = atual?.porBarbeiro && typeof atual.porBarbeiro === 'object' ? atual.porBarbeiro : {};

    const registro = {
      chave: String(dados?.chave || '').trim(),
      beneficiario: String(dados?.recebedor || dados?.beneficiario || 'Barbearia Na Régua').trim(),
      cidade: String(dados?.cidade || 'Nova Iguacu').trim(),
      valor: String(dados?.valor || '').trim(),
      qrUrl: String(dados?.qrUrl || '').trim(),
      atualizadoEm: Date.now()
    };

    if (id) {
      mapa[id] = registro;
      salvarJson(CHAVE_PIX_LOJA, { ...atual, porBarbeiro: mapa });
    } else {
      salvarJson(CHAVE_PIX_LOJA, { ...atual, ...registro, porBarbeiro: mapa });
    }

    document.dispatchEvent(new CustomEvent(EVENTO_PIX, { detail: { barbeiroId: id, pix: registro } }));
    return obterPix(id);
  }

  function construirUrlBarbearia(barbeiroId) {
    const id = normalizarId(barbeiroId);
    try {
      const url = new URL(window.location.href);
      if (id) {
        url.searchParams.set('barbearia', id);
      } else {
        url.searchParams.delete('barbearia');
      }
      return url.toString();
    } catch (_) {
      return window.location.href;
    }
  }

  function hashMatrizQr(texto, tamanho = 29) {
    const matriz = Array.from({ length: tamanho }, () => Array(tamanho).fill(false));

    function colocarFinder(r0, c0) {
      for (let r = -1; r <= 7; r++) {
        for (let c = -1; c <= 7; c++) {
          const rr = r0 + r;
          const cc = c0 + c;
          if (rr < 0 || cc < 0 || rr >= tamanho || cc >= tamanho) continue;
          const naBorda = r === 0 || r === 6 || c === 0 || c === 6;
          const noCentro = r >= 2 && r <= 4 && c >= 2 && c <= 4;
          matriz[rr][cc] = naBorda || noCentro;
        }
      }
    }

    colocarFinder(0, 0);
    colocarFinder(0, tamanho - 7);
    colocarFinder(tamanho - 7, 0);

    let seed = 2166136261;
    const str = String(texto || 'naregua');
    for (let i = 0; i < str.length; i++) {
      seed ^= str.charCodeAt(i);
      seed = Math.imul(seed, 16777619);
    }

    for (let r = 0; r < tamanho; r++) {
      for (let c = 0; c < tamanho; c++) {
        const emFinder =
          (r < 8 && c < 8) || (r < 8 && c >= tamanho - 8) || (r >= tamanho - 8 && c < 8);
        if (emFinder) continue;
        seed ^= (r * 73856093) ^ (c * 19349663);
        seed = Math.imul(seed, 16777619);
        matriz[r][c] = ((seed >>> 24) & 1) === 1;
      }
    }

    return matriz;
  }

  function desenharQrCanvas(canvas, texto) {
    if (!canvas || typeof canvas.getContext !== 'function') return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width || 220;
    const h = canvas.height || 220;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);

    const conteudo = String(texto || '').trim();
    if (!conteudo) return;

    const matriz = hashMatrizQr(conteudo, 29);
    const margem = 14;
    const celula = Math.floor((Math.min(w, h) - margem * 2) / matriz.length);
    const offsetX = Math.floor((w - celula * matriz.length) / 2);
    const offsetY = Math.floor((h - celula * matriz.length) / 2);

    ctx.fillStyle = '#07130d';
    for (let r = 0; r < matriz.length; r++) {
      for (let c = 0; c < matriz.length; c++) {
        if (matriz[r][c]) {
          ctx.fillRect(offsetX + c * celula, offsetY + r * celula, celula, celula);
        }
      }
    }
  }

  function baixarQrCanvas(canvas, nomeArquivo = 'qrcode-pix.png') {
    if (!canvas || typeof canvas.toDataURL !== 'function') return;
    try {
      const link = document.createElement('a');
      link.download = nomeArquivo;
      link.href = canvas.toDataURL('image/png');
      link.click();
    } catch (_) {}
  }

  window.NaReguaPix = {
    obterPix,
    salvarPix,
    montarPayloadPix,
    construirUrlBarbearia,
    desenharQrCanvas,
    baixarQrCanvas,
    detectarTipoChave
  };
})();