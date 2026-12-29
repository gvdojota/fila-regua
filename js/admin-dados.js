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
    if (typeof window.NaReguaFirebaseGuard?.temUidFirebase === 'function') {
      return window.NaReguaFirebaseGuard.temUidFirebase(conta) && conta?.syncFirebase !== false;
    }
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

  async function excluirUsuarioNoFirebaseAuth(conta) {
    const uid = String(conta?.firebaseUid || '').trim();
    const email = String(conta?.email || '').trim().toLowerCase();
    if (!uid && !email) return;

    try {
      // 1. Apaga o documento no Firestore (usuarios/{uid})
      if (uid && window.NaReguaSync?.db) {
        await window.NaReguaSync.db.collection('usuarios').doc(uid).delete().catch(() => {});
      }

      // 2. Obtém o token do Admin logado e apaga no Firebase Authentication
      const adminUser = window.firebase?.auth?.().currentUser;
      const headers = { 'Content-Type': 'application/json' };
      if (adminUser) {
        const token = await adminUser.getIdToken();
        headers.Authorization = `Bearer ${token}`;
      }

      const resp = await fetch('https://na-regua-pix-api-v1.vercel.app/api/excluir-usuario', {
        method: 'POST',
        headers,
        body: JSON.stringify({ uid: uid || undefined, email: email || undefined })
      });

      if (!resp.ok) {
        const dados = await resp.json().catch(() => ({}));
        console.warn('Falha ao excluir no Firebase Auth:', dados.error || resp.status);
      }
    } catch (err) {
      console.warn('Falha ao excluir no Firebase Auth:', err);
    }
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
      excluirUsuarioNoFirebaseAuth(c);
    });
    const arr = Array.from(excluidas).slice(-500);
    salvarJson(CHAVE_EXCLUIDAS, arr);
    return new Set(arr);
  }

  function aplicarExclusaoESalvar(predicadoRemover, alvosParaRegisto = [], rotuloAuditoria = 'Exclusão') {
    const excluidas = registarExclusaoContas(alvosParaRegisto);
    const atuais = window.NaReguaCorpo?.lerContas?.() || [];
    const restantes = atuais.filter((c) => {
      if (!isContaFirebase(c)) return false;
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

  function limparContasSemFirebase() {
    if (typeof window.NaReguaFirebaseGuard?.purgarContasLocais === 'function') {
      const removidas = window.NaReguaFirebaseGuard.purgarContasLocais();
      if (removidas > 0) {
        registrarAuditoria('limpeza', `${removidas} conta(s) local(is) removida(s)`);
      }
      document.dispatchEvent(new CustomEvent('naregua:estado-alterado'));
      return removidas;
    }

    const atuais = window.NaReguaCorpo?.lerContas?.() || [];
    const filtradas = atuais.filter((c) => isContaFirebase(c));
    const removidas = atuais.length - filtradas.length;
    if (removidas > 0) {
      window.NaReguaCorpo?.salvarContas?.(filtradas);
      window.NaReguaSync?.forcarSyncContas?.();
      registrarAuditoria('limpeza', `${removidas} conta(s) local(is) removida(s)`);
      document.dispatchEvent(new CustomEvent('naregua:estado-alterado'));
    }
    return removidas;
  }

  function badgeSyncFirebase(conta) {
    return isContaFirebase(conta)
      ? `<span class="nr-badge nr-badge-ok">● Firebase</span>`
      : `<span class="nr-badge nr-badge-erro">● Só local / Pendente</span>`;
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
        classeBadge: 'nr-badge nr-badge-erro',
        texto: conta?.bloqueadaManual ? 'Bloqueada' : 'Vencida (0d)',
        border: 'rgba(248,113,113,0.65)'
      };
    }

    if (diasRestantes <= ALERTA_DIAS) {
      return {
        diasRestantes,
        suspensa: false,
        alerta: true,
        classeBadge: 'nr-badge nr-badge-alerta',
        texto: `Vence em ${diasRestantes}d`,
        border: 'rgba(250,204,21,0.55)'
      };
    }

    return {
      diasRestantes,
      suspensa: false,
      alerta: false,
      classeBadge: 'nr-badge nr-badge-ok',
      texto: `${diasRestantes}d restantes`,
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
    limparContasSemFirebase();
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
    limparContasSemFirebase,
    badgeSyncFirebase,
    garantirValidadeBarbeiro,
    obterStatusValidade,
    renovarValidade30Dias,
    obterBarbeiros,
    obterPixAdmin,
    construirBackupPayload,
    aplicarBackupPayload
  };
})();