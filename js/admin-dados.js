(function () {
  const CHAVE_FILA = window.NaReguaConfig?.chaves?.fila || 'naregua_fila_v2';
  const CHAVE_HISTORICO = 'naregua_historico_barbeiro_v2';
  const CHAVE_PIX_ADMIN = 'naregua_pix_cobranca_admin_v1';
  const CHAVE_SUPORTE = 'naregua_suporte_admin_v2';
  const CHAVE_BACKUP_META = 'naregua_backup_meta_v2';
  const CHAVE_EXCLUIDAS = 'naregua_contas_excluidas_v1';
  const CHAVE_AUDITORIA = 'naregua_admin_auditoria_v1';
  const CHAVE_CADEIRAS = 'naregua_cadeiras_v1';

  const DIAS_VALIDADE = 30;
  const MS_DIA = 24 * 60 * 60 * 1000;
  const ALERTA_DIAS = 5;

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

  function normalizarId(v) {
    return String(v || '').trim().toLowerCase();
  }

  function escaparHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function limparCpf(v) {
    return String(v || '').replace(/\D/g, '');
  }

  function formatarCpf(v) {
    const d = limparCpf(v).slice(0, 11);
    if (d.length !== 11) return String(v || 'Não informado');
    return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
  }

  function lerMapaCadeiras() {
    const mapa = lerJson(CHAVE_CADEIRAS, {});
    return mapa && typeof mapa === 'object' ? mapa : {};
  }

  function salvarMapaCadeiras(mapa) {
    salvarJson(CHAVE_CADEIRAS, mapa && typeof mapa === 'object' ? mapa : {});
    document.dispatchEvent(new CustomEvent('naregua:estado-alterado'));
  }

  function obterCadeirasBarbearia(barbeiroId) {
    const id = normalizarId(barbeiroId);
    if (!id) return [];
    const mapa = lerMapaCadeiras();
    const lista = Array.isArray(mapa[id]) ? mapa[id] : [];
    return lista.map((c) => ({
      id: String(c.id || '').trim(),
      nome: String(c.nome || 'Cadeira').trim(),
      ativa: c.ativa !== false
    }));
  }

  function registrarAuditoria(acao, detalhe) {
    const atual = lerJson(CHAVE_AUDITORIA, []);
    const lista = Array.isArray(atual) ? atual : [];
    lista.unshift({
      id: `aud-${Date.now()}`,
      acao: String(acao || ''),
      detalhe: String(detalhe || ''),
      em: Date.now()
    });
    salvarJson(CHAVE_AUDITORIA, lista.slice(0, 60));
  }

  function chavesDeConta(conta) {
    if (!conta || typeof conta !== 'object') return [];
    return [
      conta.id,
      conta.firebaseUid,
      conta.email,
      conta.usuario,
      conta.barbeiroId
    ]
      .map((v) => normalizarId(v))
      .filter(Boolean);
  }

  function ehSessaoAtual(conta, sessao) {
    if (!conta || !sessao) return false;
    const chavesSessao = new Set(chavesDeConta(sessao));
    if (chavesSessao.size === 0) return false;
    return chavesDeConta(conta).some((k) => chavesSessao.has(k));
  }

  function isContaFirebase(conta) {
    const temUidReal = Boolean(String(conta?.firebaseUid || '').trim());
    return temUidReal && conta?.syncFirebase !== false;
  }

  function obterBarbeariaMaisFrequentada(conta, fila, historico) {
    const contagem = new Map();
    const idConta = normalizarId(conta?.id);
    const nomeConta = normalizarId(conta?.nome);
    const userConta = normalizarId(conta?.usuario);

    const somar = (barbId) => {
      const b = normalizarId(barbId);
      if (!b) return;
      contagem.set(b, (contagem.get(b) || 0) + 1);
    };

    const bateCliente = (item) => {
      if (!item) return false;
      const cId = normalizarId(item.clienteId);
      const cNome = normalizarId(item.clienteNome || item.nome);
      const cUser = normalizarId(item.usuario);
      return (
        (idConta && cId && cId === idConta) ||
        (nomeConta && cNome && cNome === nomeConta) ||
        (userConta && cUser && cUser === userConta)
      );
    };

    (Array.isArray(historico) ? historico : []).forEach((h) => {
      if (bateCliente(h)) somar(h.barbeiroId);
    });
    (Array.isArray(fila) ? fila : []).forEach((f) => {
      if (bateCliente(f)) somar(f.barbeiroId);
    });

    let melhorId = '';
    let maiorQtd = 0;
    contagem.forEach((qtd, barbId) => {
      if (qtd > maiorQtd) {
        maiorQtd = qtd;
        melhorId = barbId;
      }
    });

    return melhorId ? { id: melhorId, qtd: maiorQtd } : null;
  }

  function registarExclusaoContas(contasAlvo) {
    const excluidas = new Set(lerJson(CHAVE_EXCLUIDAS, []));
    (Array.isArray(contasAlvo) ? contasAlvo : []).forEach((c) => {
      chavesDeConta(c).forEach((k) => excluidas.add(k));
      if (typeof window.NaReguaSync?.marcarContaExcluidaNaNuvem === 'function') {
        try {
          window.NaReguaSync.marcarContaExcluidaNaNuvem(c);
        } catch (_) {}
      }
    });
    const arr = Array.from(excluidas).slice(-500);
    salvarJson(CHAVE_EXCLUIDAS, arr);
    return new Set(arr);
  }

  function aplicarExclusaoESalvar(predicadoRemover, alvosParaRegisto = [], rotuloAuditoria = 'Exclusão') {
    const excluidas = registarExclusaoContas(alvosParaRegisto);
    const atuais = window.NaReguaCorpo?.lerContas?.() || [];
    const restantes = atuais.filter((c) => {
      if (predicadoRemover(c)) {
        chavesDeConta(c).forEach((k) => excluidas.add(k));
        return false;
      }
      return !chavesDeConta(c).some((k) => excluidas.has(k));
    });
    salvarJson(CHAVE_EXCLUIDAS, Array.from(excluidas).slice(-500));
    window.NaReguaCorpo?.salvarContas?.(restantes);
    window.NaReguaSync?.forcarSyncContas?.();
    registrarAuditoria('exclusao', rotuloAuditoria);
  }

  function badgeSyncFirebase(conta) {
    return isContaFirebase(conta)
      ? `<span style="padding:2px 8px;border-radius:999px;font-size:0.74rem;font-weight:800;background:rgba(22,163,74,0.18);color:#4ade80;border:1px solid rgba(74,222,128,0.5);">● Firebase</span>`
      : `<span style="padding:2px 8px;border-radius:999px;font-size:0.74rem;font-weight:800;background:rgba(239,68,68,0.18);color:#f87171;border:1px solid rgba(248,113,113,0.5);">● Só local / Pendente</span>`;
  }

  function estiloDropdownMenu() {
    return 'position:absolute;right:10px;top:44px;z-index:999;min-width:200px;background:#0b1912;border:1px solid rgba(255,255,255,0.22);border-radius:12px;padding:6px;display:grid;gap:4px;box-shadow:0 16px 36px rgba(0,0,0,0.75);';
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
      suspensa: Boolean(conta.bloqueadaManual) || expiraEm <= agora
    };
  }

  function obterStatusValidade(conta) {
    const agora = Date.now();
    const expiraEm = Number(conta?.expiraEm) || agora + DIAS_VALIDADE * MS_DIA;
    const diasRestantes = Math.max(0, Math.ceil((expiraEm - agora) / MS_DIA));
    const bloqueada = Boolean(conta?.bloqueadaManual) || diasRestantes <= 0;

    if (bloqueada) {
      return {
        diasRestantes,
        suspensa: true,
        alerta: true,
        texto: conta?.bloqueadaManual ? 'Bloqueada' : 'Vencida (0d)',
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
        texto: `Vence em ${diasRestantes}d`,
        bg: 'rgba(250,204,21,0.18)',
        color: '#facc15',
        border: 'rgba(250,204,21,0.55)'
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
      bloqueadaManual: false,
      suspensa: false
    };
  }

  function obterBarbeiros(contas) {
    return contas
      .filter((c) => c && c.perfil === 'barbeiro')
      .map((c) => {
        const validada = garantirValidadeBarbeiro(c);
        return {
          id: normalizarId(validada.barbeiroId || validada.id),
          nome: validada.barbearia || validada.nome || validada.email || validada.usuario || 'Barbeiro',
          conta: validada
        };
      })
      .filter((b) => b.id);
  }

  function obterPixAdmin() {
    return {
      chave: '',
      valorMensalidade: '29,00',
      mensagem: 'Olá! Sua mensalidade do app Na Régua está próxima do vencimento. Segue a chave PIX para renovação (+30 dias):',
      ...lerJson(CHAVE_PIX_ADMIN, {})
    };
  }

  function construirBackupPayload() {
    const dados = {};
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k || !k.startsWith('naregua_')) continue;
      try {
        dados[k] = JSON.parse(localStorage.getItem(k));
      } catch (_) {}
    }
    return { app: 'Na Régua', versao: 3, exportadoEm: new Date().toISOString(), dados };
  }

  function aplicarBackupPayload(payload) {
    const dados = payload?.dados && typeof payload.dados === 'object' ? payload.dados : payload;
    if (!dados || typeof dados !== 'object') return false;
    Object.entries(dados).forEach(([k, v]) => {
      if (!String(k).startsWith('naregua_')) return;
      try {
        localStorage.setItem(k, JSON.stringify(v));
      } catch (_) {}
    });
    salvarJson(CHAVE_BACKUP_META, { ultimaRestauracao: new Date().toISOString() });
    registrarAuditoria('backup', 'Restauração de JSON aplicada');
    document.dispatchEvent(new CustomEvent('naregua:estado-alterado'));
    return true;
  }

  window.NaReguaAdminDados = {
    CHAVE_FILA,
    CHAVE_HISTORICO,
    CHAVE_PIX_ADMIN,
    CHAVE_SUPORTE,
    CHAVE_BACKUP_META,
    CHAVE_AUDITORIA,
    DIAS_VALIDADE,
    MS_DIA,
    ALERTA_DIAS,
    lerJson,
    salvarJson,
    normalizarId,
    escaparHtml,
    limparCpf,
    formatarCpf,
    lerMapaCadeiras,
    salvarMapaCadeiras,
    obterCadeirasBarbearia,
    registrarAuditoria,
    chavesDeConta,
    ehSessaoAtual,
    isContaFirebase,
    obterBarbeariaMaisFrequentada,
    aplicarExclusaoESalvar,
    badgeSyncFirebase,
    estiloDropdownMenu,
    garantirValidadeBarbeiro,
    obterStatusValidade,
    renovarValidade30Dias,
    obterBarbeiros,
    obterPixAdmin,
    construirBackupPayload,
    aplicarBackupPayload
  };
})();