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

  let catalogoAtivo = 'admin';    // 'admin' | 'relatorio' | 'suporte'
  let subabaAdmin = 'barbearias'; // 'barbearias' | 'nova' | 'contas'
  let subabaContas = 'clientes';  // 'clientes' | 'barbearias'
  let subabaRel = 'assinaturas';  // 'assinaturas' | 'pix' | 'indicacoes'
  let subabaSuporte = 'avisos';   // 'avisos' | 'backup'

  let filtroSyncConta = 'todos';  // 'todos' | 'firebase' | 'local'
  let buscaConta = '';
  let buscaBarbeariaId = '';
  let menuAbertoBarbId = null;
  let menuAbertoContaId = null;
  let barbeiroEditandoId = null;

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

  function abrirModalCadeiras(barbId, barbNome) {
    const id = normalizarId(barbId);
    if (!id) return;
    let backdrop = document.getElementById('modalCadeirasAdmin');
    if (!backdrop) {
      backdrop = document.createElement('div');
      backdrop.id = 'modalCadeirasAdmin';
      backdrop.className = 'modal-conta-backdrop oculto';
      document.body.appendChild(backdrop);
    }

    const fechar = () => backdrop.classList.add('oculto');

    const renderizarModal = () => {
      const cadeiras = obterCadeirasBarbearia(id);
      backdrop.innerHTML = `
        <div class="modal-conta-card" role="dialog" aria-modal="true" aria-label="Cadeiras da barbearia">
          <div class="modal-conta-topo">
            <h2>Cadeiras · ${escaparHtml(barbNome || id)}</h2>
            <button type="button" id="btnFecharCadX" class="btn-acao-sm btn-editar">✕</button>
          </div>
          <p style="font-size:0.84rem;opacity:0.85;margin-top:4px;">
            Cadastre quantas cadeiras esta barbearia tiver. Elas aparecerão no Check-in apenas como <strong>Cadeira</strong>.
          </p>
          <form id="formNovaCadeiraAdmin" class="auth-form" style="margin-top:10px;">
            <label class="auth-campo">
              <span>Nome da cadeira / profissional</span>
              <input type="text" id="inputNomeCadeiraAdmin" required placeholder="ex: Cadeira 1 · João" />
            </label>
            <button type="submit" class="auth-submit">Adicionar cadeira</button>
          </form>

          <ul class="painel-lista" style="margin-top:14px;">
            ${
              cadeiras.length
                ? cadeiras
                    .map(
                      (c) => `
                  <li class="painel-item" style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
                    <div>
                      <strong>${escaparHtml(c.nome)}</strong>
                      <span style="display:block;font-size:0.78rem;color:${c.ativa ? '#4ade80' : '#f87171'};">
                        ${c.ativa ? 'Ativa no Check-in' : 'Desativada'}
                      </span>
                    </div>
                    <div style="display:flex;gap:6px;">
                      <button type="button" class="btn-acao-sm btn-editar" data-toggle-cad="${escaparHtml(c.id)}">
                        ${c.ativa ? 'Desativar' : 'Ativar'}
                      </button>
                      <button type="button" class="btn-acao-sm btn-remover" data-del-cad="${escaparHtml(c.id)}">
                        Excluir
                      </button>
                    </div>
                  </li>
                `
                    )
                    .join('')
                : '<li class="painel-item"><span>Nenhuma cadeira cadastrada ainda (usará a cadeira padrão da barbearia).</span></li>'
            }
          </ul>
          <div class="conta-acoes-stack" style="margin-top:14px;">
            <button type="button" id="btnFecharCad" class="auth-aba">Fechar</button>
          </div>
        </div>
      `;

      backdrop.querySelector('#btnFecharCadX')?.addEventListener('click', fechar);
      backdrop.querySelector('#btnFecharCad')?.addEventListener('click', fechar);

      backdrop.querySelector('#formNovaCadeiraAdmin')?.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const nome = backdrop.querySelector('#inputNomeCadeiraAdmin')?.value.trim();
        if (!nome) return;
        const mapa = lerMapaCadeiras();
        const atual = Array.isArray(mapa[id]) ? mapa[id] : [];
        atual.push({ id: `cad-${Date.now()}`, nome, ativa: true });
        mapa[id] = atual;
        salvarMapaCadeiras(mapa);
        registrarAuditoria('cadeira', `Cadeira "${nome}" adicionada em ${id}`);
        renderizarModal();
      });

      backdrop.querySelectorAll('[data-toggle-cad]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const cid = btn.dataset.toggleCad;
          const mapa = lerMapaCadeiras();
          mapa[id] = (Array.isArray(mapa[id]) ? mapa[id] : []).map((c) =>
            String(c.id) === String(cid) ? { ...c, ativa: !(c.ativa !== false) } : c
          );
          salvarMapaCadeiras(mapa);
          renderizarModal();
        });
      });

      backdrop.querySelectorAll('[data-del-cad]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const cid = btn.dataset.delCad;
          if (!window.confirm('Excluir esta cadeira?')) return;
          const mapa = lerMapaCadeiras();
          mapa[id] = (Array.isArray(mapa[id]) ? mapa[id] : []).filter((c) => String(c.id) !== String(cid));
          salvarMapaCadeiras(mapa);
          renderizarModal();
        });
      });
    };

    renderizarModal();
    backdrop.classList.remove('oculto');
    backdrop.onclick = (ev) => {
      if (ev.target === backdrop) fechar();
    };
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

  function escaparHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function normalizarId(v) {
    return String(v || '').trim().toLowerCase();
  }

  function limparCpf(v) {
    return String(v || '').replace(/\D/g, '');
  }

  function formatarCpf(v) {
    const d = limparCpf(v).slice(0, 11);
    if (d.length !== 11) return String(v || 'Não informado');
    return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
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

  function abrirModalDadosConta(conta, iniciarEmEdicao = false) {
    if (!conta) return;
    let backdrop = document.getElementById('modalDadosBarbeiroAdmin');
    if (!backdrop) {
      backdrop = document.createElement('div');
      backdrop.id = 'modalDadosBarbeiroAdmin';
      backdrop.className = 'modal-conta-backdrop oculto';
      document.body.appendChild(backdrop);
    }

    const sessao = window.NaReguaCorpo?.obterSessao?.();
    let modoEdicao = Boolean(iniciarEmEdicao);
    const fechar = () => backdrop.classList.add('oculto');

    const renderizarConteudoModal = (c) => {
      const barbId = normalizarId(c.barbeiroId || '');
      const urlId = barbId ? (window.NaReguaPix?.construirUrlBarbearia?.(barbId) || '') : '';
      const criadoTexto = c.criadoEm ? new Date(Number(c.criadoEm)).toLocaleString('pt-BR') : 'Não informado';
      const vencTexto = c.expiraEm ? new Date(Number(c.expiraEm)).toLocaleDateString('pt-BR') : '—';
      const vencInput = c.expiraEm ? new Date(Number(c.expiraEm)).toISOString().slice(0, 10) : '';
      const temUidReal = Boolean(String(c.firebaseUid || '').trim());
      const syncTexto = temUidReal
        ? `Vinculado ao Firebase Auth (${c.firebaseUid})`
        : 'Sem UID do Firebase Auth (apenas local / naregua_contas_v2)';
      const podeExcluir = !ehSessaoAtual(c, sessao);
      const bloqueada = Boolean(c.bloqueadaManual || c.suspensa);

      const fila = lerJson(CHAVE_FILA, []);
      const historico = lerJson(CHAVE_HISTORICO, []);
      const freq = c.perfil === 'cliente' ? obterBarbeariaMaisFrequentada(c, fila, historico) : null;

      if (!modoEdicao) {
        backdrop.innerHTML = `
          <div class="modal-conta-card" role="dialog" aria-modal="true" aria-label="Dados cadastrais da conta">
            <div class="modal-conta-topo">
              <h2>Dados cadastrais</h2>
              <button type="button" id="btnFecharDadosBarbX" class="btn-acao-sm btn-editar">✕</button>
            </div>
            <div style="display:grid;gap:8px;font-size:0.9rem;margin-top:8px;">
              <div><strong>Nome:</strong> ${escaparHtml(c.nome || 'Não informado')}</div>
              ${c.perfil === 'barbeiro' ? `<div><strong>Barbearia:</strong> ${escaparHtml(c.barbearia || c.nome || 'Não informado')}</div>` : ''}
              <div><strong>Perfil:</strong> ${escaparHtml(c.perfil || 'cliente')}</div>
              <div><strong>Status:</strong> ${bloqueada ? '<span style="color:#f87171;">Bloqueada / Suspensa</span>' : '<span style="color:#4ade80;">Ativa</span>'}</div>
              ${barbId ? `<div><strong>ID da barbearia:</strong> ${escaparHtml(barbId)}</div>` : ''}
              ${freq ? `<div><strong>ID que mais frequenta:</strong> ${escaparHtml(freq.id)} (${freq.qtd} visita(s))</div>` : ''}
              <div><strong>E-mail:</strong> ${escaparHtml(c.email || 'Não informado')}</div>
              <div><strong>Utilizador:</strong> ${escaparHtml(c.usuario || 'Não informado')}</div>
              <div><strong>WhatsApp:</strong> ${escaparHtml(c.whatsapp || 'Não informado')}</div>
              <div><strong>CPF:</strong> ${escaparHtml(formatarCpf(c.cpf))}</div>
              <div><strong>Senha local:</strong> ${c.senha ? escaparHtml(c.senha) : '<em>Oculta / gerida pelo Firebase</em>'}</div>
              <div><strong>Status Firebase:</strong> ${escaparHtml(syncTexto)}</div>
              <div><strong>Criada em:</strong> ${criadoTexto}</div>
              ${c.perfil === 'barbeiro' ? `<div><strong>Vencimento:</strong> ${vencTexto}</div>` : ''}
              ${urlId ? `<div style="word-break:break-all;"><strong>Link:</strong> ${escaparHtml(urlId)}</div>` : ''}
            </div>
            <div class="conta-acoes-stack" style="margin-top:16px;">
              <button type="button" id="btnEntrarEdicaoModalBarb" class="auth-submit">✏️ Editar dados cadastrais</button>
              <button type="button" id="btnTrocarSenhaModalBarb" class="auth-aba">🔑 Trocar senha local</button>
              ${
                c.perfil === 'barbeiro'
                  ? `<button type="button" id="btnRenovarModalBarb" class="auth-aba" style="color:#4ade80;border-color:rgba(74,222,128,0.45);">➕ Renovar +30 dias</button>
                     ${urlId ? `<button type="button" id="btnCopiarLinkModalBarb" class="auth-aba">🔗 Copiar link da barbearia</button>` : ''}`
                  : ''
              }
              <button type="button" id="btnBloquearModalConta" class="auth-aba" style="color:${bloqueada ? '#4ade80' : '#facc15'};">
                ${bloqueada ? '🔓 Desbloquear conta' : '🔒 Bloquear / Suspender conta'}
              </button>
              ${
                podeExcluir
                  ? `<button type="button" id="btnExcluirModalConta" class="btn-perigo-conta">🗑️ Excluir conta</button>`
                  : ''
              }
              <button type="button" id="btnFecharDadosBarb" class="auth-aba">Fechar</button>
            </div>
          </div>
        `;

        backdrop.querySelector('#btnFecharDadosBarbX')?.addEventListener('click', fechar);
        backdrop.querySelector('#btnFecharDadosBarb')?.addEventListener('click', fechar);
        backdrop.querySelector('#btnEntrarEdicaoModalBarb')?.addEventListener('click', () => {
          modoEdicao = true;
          renderizarConteudoModal(c);
        });

        backdrop.querySelector('#btnTrocarSenhaModalBarb')?.addEventListener('click', () => {
          const nova = window.prompt('Digite a nova senha local para esta conta:');
          if (!nova || !nova.trim()) return;
          const atual = (window.NaReguaCorpo?.lerContas?.() || []).map((item) =>
            String(item.id) === String(c.id) ? { ...item, senha: nova.trim() } : item
          );
          window.NaReguaCorpo?.salvarContas?.(atual);
          registrarAuditoria('senha', `Senha local alterada (${c.email || c.usuario || c.id})`);
          c.senha = nova.trim();
          alert('Senha local atualizada!');
          renderizarConteudoModal(c);
          renderizarAdmin();
        });

        backdrop.querySelector('#btnRenovarModalBarb')?.addEventListener('click', () => {
          let atualizada = null;
          const atual = (window.NaReguaCorpo?.lerContas?.() || []).map((item) => {
            if (String(item.id) === String(c.id)) {
              atualizada = renovarValidade30Dias(garantirValidadeBarbeiro(item));
              return atualizada;
            }
            return item;
          });
          window.NaReguaCorpo?.salvarContas?.(atual);
          registrarAuditoria('renovacao', `Barbearia ${c.barbeiroId || c.id} renovada +30 dias`);
          renderizarConteudoModal(atualizada || c);
          renderizarAdmin();
        });

        backdrop.querySelector('#btnCopiarLinkModalBarb')?.addEventListener('click', async () => {
          if (!urlId) return;
          try {
            await navigator.clipboard.writeText(urlId);
            alert('Link copiado!');
          } catch (_) {}
        });

        backdrop.querySelector('#btnBloquearModalConta')?.addEventListener('click', () => {
          let atualizada = null;
          const atual = (window.NaReguaCorpo?.lerContas?.() || []).map((item) => {
            if (String(item.id) === String(c.id)) {
              const novoBloq = !Boolean(item.bloqueadaManual);
              atualizada = { ...item, bloqueadaManual: novoBloq, suspensa: novoBloq };
              return atualizada;
            }
            return item;
          });
          window.NaReguaCorpo?.salvarContas?.(atual);
          registrarAuditoria(
            'bloqueio',
            `Conta ${c.nome || c.email || c.id} ${atualizada?.bloqueadaManual ? 'bloqueada' : 'desbloqueada'}`
          );
          renderizarConteudoModal(atualizada || c);
          renderizarAdmin();
        });

        backdrop.querySelector('#btnExcluirModalConta')?.addEventListener('click', () => {
          if (!podeExcluir) return;
          if (!window.confirm(`Excluir permanentemente a conta "${c.nome || c.email || c.usuario}"?`)) return;
          const chavesAlvo = new Set(chavesDeConta(c));
          aplicarExclusaoESalvar(
            (item) => String(item.id) === String(c.id) || chavesDeConta(item).some((k) => chavesAlvo.has(k)),
            [c],
            `Conta ${c.email || c.usuario || c.id} excluída`
          );
          fechar();
          renderizarAdmin();
        });
        return;
      }

      backdrop.innerHTML = `
        <div class="modal-conta-card" role="dialog" aria-modal="true" aria-label="Editar dados cadastrais">
          <div class="modal-conta-topo">
            <h2>Editar dados</h2>
            <button type="button" id="btnFecharDadosBarbX" class="btn-acao-sm btn-editar">✕</button>
          </div>
          <form id="formEditarDadosContaAdmin" class="auth-form" style="margin-top:10px;">
            <label class="auth-campo">
              <span>Nome completo</span>
              <input type="text" id="editContaNome" value="${escaparHtml(c.nome || '')}" required />
            </label>
            <label class="auth-campo">
              <span>Perfil</span>
              <select id="editContaPerfil">
                <option value="cliente" ${c.perfil === 'cliente' ? 'selected' : ''}>Cliente</option>
                <option value="barbeiro" ${c.perfil === 'barbeiro' ? 'selected' : ''}>Barbeiro</option>
              </select>
            </label>
            <div id="editBlocoBarbeiro" style="display:${c.perfil === 'barbeiro' ? 'grid' : 'none'};gap:10px;">
              <label class="auth-campo">
                <span>Nome da barbearia</span>
                <input type="text" id="editContaBarbearia" value="${escaparHtml(c.barbearia || c.nome || '')}" />
              </label>
              <label class="auth-campo">
                <span>ID da barbearia (link)</span>
                <input type="text" id="editContaBarbId" value="${escaparHtml(barbId)}" placeholder="ex: barbeariateste" />
              </label>
              <label class="auth-campo">
                <span>Data de vencimento</span>
                <input type="date" id="editContaVencimento" value="${escaparHtml(vencInput)}" />
              </label>
            </div>
            <label class="auth-campo">
              <span>E-mail</span>
              <input type="email" id="editContaEmail" value="${escaparHtml(c.email || '')}" />
            </label>
            <label class="auth-campo">
              <span>Utilizador</span>
              <input type="text" id="editContaUsuario" value="${escaparHtml(c.usuario || '')}" />
            </label>
            <label class="auth-campo">
              <span>WhatsApp</span>
              <input type="text" id="editContaWhatsapp" value="${escaparHtml(c.whatsapp || '')}" placeholder="(21) 99999-9999" />
            </label>
            <label class="auth-campo">
              <span>CPF</span>
              <input type="text" id="editContaCpf" value="${escaparHtml(formatarCpf(c.cpf) === 'Não informado' ? '' : formatarCpf(c.cpf))}" inputmode="numeric" placeholder="000.000.000-00" />
            </label>
            <div id="erroEditarContaAdmin" class="auth-erro"></div>
            <div class="conta-acoes-stack" style="margin-top:8px;">
              <button type="submit" class="auth-submit">💾 Salvar alterações</button>
              <button type="button" id="btnCancelarEdicaoModalBarb" class="auth-aba">Cancelar</button>
            </div>
          </form>
        </div>
      `;

      backdrop.querySelector('#btnFecharDadosBarbX')?.addEventListener('click', fechar);
      backdrop.querySelector('#btnCancelarEdicaoModalBarb')?.addEventListener('click', () => {
        modoEdicao = false;
        renderizarConteudoModal(c);
      });

      const selectPerfil = backdrop.querySelector('#editContaPerfil');
      const blocoBarb = backdrop.querySelector('#editBlocoBarbeiro');
      selectPerfil?.addEventListener('change', () => {
        if (blocoBarb) {
          blocoBarb.style.display = selectPerfil.value === 'barbeiro' ? 'grid' : 'none';
        }
      });

      backdrop.querySelector('#formEditarDadosContaAdmin')?.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const nome = backdrop.querySelector('#editContaNome')?.value.trim() || '';
        const perfil = backdrop.querySelector('#editContaPerfil')?.value || 'cliente';
        const barbearia = backdrop.querySelector('#editContaBarbearia')?.value.trim() || '';
        const novoBarbId = normalizarId(backdrop.querySelector('#editContaBarbId')?.value || '');
        const vencStr = backdrop.querySelector('#editContaVencimento')?.value || '';
        const email = backdrop.querySelector('#editContaEmail')?.value.trim().toLowerCase() || '';
        const usuario = backdrop.querySelector('#editContaUsuario')?.value.trim().toLowerCase() || email;
        const whatsapp = backdrop.querySelector('#editContaWhatsapp')?.value.trim() || '';
        const cpfLimpo = limparCpf(backdrop.querySelector('#editContaCpf')?.value || '');
        const erroEl = backdrop.querySelector('#erroEditarContaAdmin');

        if (!nome) {
          if (erroEl) erroEl.textContent = 'O nome não pode ficar vazio.';
          return;
        }
        if (cpfLimpo && cpfLimpo.length !== 11) {
          if (erroEl) erroEl.textContent = 'O CPF deve ter 11 dígitos ou ficar em branco.';
          return;
        }
        if (perfil === 'barbeiro' && !novoBarbId) {
          if (erroEl) erroEl.textContent = 'Informe o ID da barbearia.';
          return;
        }

        const contasAtuais = window.NaReguaCorpo?.lerContas?.() || [];
        let expiraEm = c.expiraEm;
        if (perfil === 'barbeiro' && vencStr) {
          const ts = new Date(`${vencStr}T23:59:59`).getTime();
          if (!Number.isNaN(ts)) expiraEm = ts;
        }

        let contaAtualizada = null;
        const listaNova = contasAtuais.map((item) => {
          if (String(item.id) !== String(c.id)) return item;
          contaAtualizada = {
            ...item,
            nome,
            perfil,
            email,
            usuario,
            whatsapp,
            cpf: cpfLimpo || item.cpf || '',
            ...(perfil === 'barbeiro'
              ? {
                  barbearia: barbearia || nome,
                  barbeiroId: novoBarbId,
                  expiraEm: expiraEm || Date.now() + DIAS_VALIDADE * MS_DIA,
                  suspensa: Boolean(item.bloqueadaManual) || (expiraEm || Date.now()) <= Date.now()
                }
              : {})
          };
          return contaAtualizada;
        });

        window.NaReguaCorpo?.salvarContas?.(listaNova);
        registrarAuditoria('edicao', `Dados editados para ${nome} (${c.id})`);
        modoEdicao = false;
        renderizarConteudoModal(contaAtualizada || c);
        renderizarAdmin();
      });
    };

    renderizarConteudoModal(conta);
    backdrop.classList.remove('oculto');
    backdrop.onclick = (ev) => {
      if (ev.target === backdrop) fechar();
    };
  }

  function renderizarAuditoriaRecente() {
    const logs = lerJson(CHAVE_AUDITORIA, []);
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
                <strong>${escaparHtml(item.acao)}</strong>
                <span>${new Date(Number(item.em || Date.now())).toLocaleString('pt-BR')}</span>
              </div>
              <span>${escaparHtml(item.detalhe)}</span>
            </li>
          `
            )
            .join('')}
        </ul>
      </article>
    `;
  }

  function renderizarAbaAdmin(contas, barbeiros, fila, sessao) {
    const historico = lerJson(CHAVE_HISTORICO, []);
    const termo = buscaConta.trim().toLowerCase();
    const solicitacoes = window.NaReguaAprovacoes?.lerSolicitacoes?.() || [];
    const pendentes = solicitacoes.filter((s) => s.status === 'pendente');

    const clientesLista = contas.filter((c) => c && c.perfil === 'cliente');
    const totalFirebase = contas.filter((c) => isContaFirebase(c)).length;
    const totalLocal = contas.length - totalFirebase;

    const clientesFiltrados = clientesLista.filter((c) => {
      if (filtroSyncConta === 'firebase' && !isContaFirebase(c)) return false;
      if (filtroSyncConta === 'local' && isContaFirebase(c)) return false;
      if (!termo) return true;
      return (
        String(c.nome || '').toLowerCase().includes(termo) ||
        String(c.email || '').toLowerCase().includes(termo) ||
        String(c.usuario || '').toLowerCase().includes(termo) ||
        limparCpf(c.cpf).includes(limparCpf(termo))
      );
    });

    const barbeirosContaFiltrados = barbeiros.filter((b) => {
      if (filtroSyncConta === 'firebase' && !isContaFirebase(b.conta)) return false;
      if (filtroSyncConta === 'local' && isContaFirebase(b.conta)) return false;
      if (!termo) return true;
      return (
        b.id.includes(termo) ||
        String(b.nome || '').toLowerCase().includes(termo) ||
        String(b.conta?.nome || '').toLowerCase().includes(termo) ||
        String(b.conta?.email || '').toLowerCase().includes(termo) ||
        limparCpf(b.conta?.cpf).includes(limparCpf(termo))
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
        limparCpf(b.conta?.cpf).includes(limparCpf(termoBarb))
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
          <p>O <strong>CPF obrigatório</strong> protege seu app contra contas duplicadas e fraudes no sistema de indicações.</p>
          <form id="formCriarBarbeiroAdmin" class="auth-form" style="margin-top:12px;">
            <label class="auth-campo"><span>Nome da barbearia / barbeiro</span><input type="text" id="novoBarbNome" required placeholder="ex: Barbearia Centro" /></label>
            <label class="auth-campo"><span>CPF do barbeiro (obrigatório)</span><input type="text" id="novoBarbCpf" required inputmode="numeric" placeholder="000.000.000-00" /></label>
            <label class="auth-campo"><span>ID da barbearia</span><input type="text" id="novoBarbId" required placeholder="ex: barb-centro" /></label>
            <label class="auth-campo"><span>E-mail de login</span><input type="email" id="novoBarbEmail" required placeholder="ex: barbearia@email.com" /></label>
            <label class="auth-campo"><span>Senha inicial</span><input type="text" id="novoBarbSenha" value="123" required /></label>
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
                ${barbeiros.map((b) => `<option value="${escaparHtml(b.id)}">${escaparHtml(b.nome)}</option>`).join('')}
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
            <input type="search" id="buscaContaAdmin" value="${escaparHtml(buscaConta)}" placeholder="${subabaContas === 'clientes' ? 'Buscar cliente...' : 'Buscar barbearia ou ID...'}" style="flex:1;min-width:180px;" />
            <select id="filtroSyncContaAdmin">
              <option value="todos" ${filtroSyncConta === 'todos' ? 'selected' : ''}>Sync: Todos (${contas.length})</option>
              <option value="firebase" ${filtroSyncConta === 'firebase' ? 'selected' : ''}>Firebase (${totalFirebase})</option>
              <option value="local" ${filtroSyncConta === 'local' ? 'selected' : ''}>Só local (${totalLocal})</option>
            </select>
          </div>

          ${
            subabaContas === 'clientes'
              ? `
            <h2>Clientes Cadastrados (${clientesFiltrados.length})</h2>
            <ul class="painel-lista">
              ${
                clientesFiltrados.length
                  ? clientesFiltrados
                      .map((c) => {
                        const menuContaAberto = menuAbertoContaId === c.id;
                        const podeExcluirConta = !ehSessaoAtual(c, sessao);
                        const freq = obterBarbeariaMaisFrequentada(c, fila, historico);
                        return `
                    <li class="painel-item" style="position:relative;overflow:visible;z-index:${menuContaAberto ? 50 : 1};">
                      <div class="painel-item-topo" style="align-items:flex-start;gap:8px;">
                        <div style="min-width:0;flex:1;">
                          <strong style="display:block;font-size:1.02rem;color:#fff;">${escaparHtml(c.nome || c.usuario || 'Cliente')}</strong>
                          <span style="display:block;font-size:0.84rem;opacity:0.85;margin-top:2px;">
                            ${freq ? `Mais frequenta: <strong style="color:#facc15;">${escaparHtml(freq.id)}</strong>` : 'Sem visitas registradas'}
                          </span>
                          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px;">
                            ${badgeSyncFirebase(c)}
                            ${c.bloqueadaManual || c.suspensa ? `<span style="padding:2px 8px;border-radius:999px;font-size:0.74rem;font-weight:800;background:rgba(239,68,68,0.20);color:#f87171;border:1px solid rgba(248,113,113,0.65);">Bloqueada</span>` : ''}
                          </div>
                        </div>
                        <button
                          type="button"
                          class="btn-acao-sm btn-editar"
                          data-toggle-menu-conta="${escaparHtml(c.id)}"
                          aria-label="Mais opções"
                          style="padding:4px 10px;font-size:1.1rem;line-height:1;"
                        >⋮</button>
                      </div>

                      ${
                        menuContaAberto
                          ? `
                        <div style="${estiloDropdownMenu()}">
                          <button type="button" class="btn-acao-sm btn-editar" style="text-align:left;" data-ver-dados-conta="${escaparHtml(c.id)}">📄 Ver / Editar dados</button>
                          <button type="button" class="btn-acao-sm btn-editar" style="text-align:left;" data-adm-reset-senha="${escaparHtml(c.id)}">🔑 Trocar senha</button>
                          ${podeExcluirConta ? `<button type="button" class="btn-acao-sm btn-remover" style="text-align:left;" data-del-conta="${escaparHtml(c.id)}">🗑️ Excluir</button>` : ''}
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
                <h2 style="margin:0;">Pendentes aguardando aprovação</h2>
                <span class="subfiltro-chip ${pendentes.length ? 'ativo' : ''}">${pendentes.length} pendente(s)</span>
              </div>
              <ul class="painel-lista">
                ${
                  pendentes.length
                    ? pendentes
                        .map(
                          (s) => `
                      <li class="painel-item" style="border-color:rgba(250,204,21,0.55);">
                        <strong style="display:block;font-size:1.02rem;color:#fff;">${escaparHtml(s.barbearia)}</strong>
                        <span>${escaparHtml(s.nome)}</span>
                        <div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap;">
                          <button type="button" class="btn-acao-sm btn-editar" data-aprovar-sol="${escaparHtml(s.id)}">Aprovar 30 dias</button>
                          <button type="button" class="btn-acao-sm btn-remover" data-recusar-sol="${escaparHtml(s.id)}">Recusar</button>
                        </div>
                      </li>
                    `
                        )
                        .join('')
                    : '<li class="painel-item"><span>Nenhuma solicitação pendente no momento.</span></li>'
                }
              </ul>
            </div>

            <h2>Barbearias Cadastradas (${barbeirosContaFiltrados.length})</h2>
            <ul class="painel-lista">
              ${
                barbeirosContaFiltrados.length
                  ? barbeirosContaFiltrados
                      .map((b) => {
                        const c = b.conta;
                        const menuContaAberto = menuAbertoContaId === c.id;
                        const val = obterStatusValidade(c);
                        const nomeBarbearia = c.barbearia || b.nome || b.id;
                        const nomeResponsavel = c.nome || c.usuario || b.id;
                        return `
                    <li class="painel-item" style="position:relative;overflow:visible;z-index:${menuContaAberto ? 50 : 1};${val.alerta ? `border-color:${val.border};` : ''}">
                      <div class="painel-item-topo" style="align-items:flex-start;gap:8px;">
                        <div style="min-width:0;flex:1;">
                          <strong style="display:block;font-size:1.02rem;color:#fff;">${escaparHtml(nomeBarbearia)}</strong>
                          <span style="display:block;font-size:0.84rem;opacity:0.85;margin-top:2px;">${escaparHtml(nomeResponsavel)}</span>
                          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px;">
                            ${badgeSyncFirebase(c)}
                            <span style="padding:2px 8px;border-radius:999px;font-size:0.74rem;font-weight:800;background:${val.bg};color:${val.color};border:1px solid ${val.border};">${val.texto}</span>
                          </div>
                        </div>
                        <button
                          type="button"
                          class="btn-acao-sm btn-editar"
                          data-toggle-menu-conta="${escaparHtml(c.id)}"
                          aria-label="Mais opções"
                          style="padding:4px 10px;font-size:1.1rem;line-height:1;"
                        >⋮</button>
                      </div>

                      ${
                        menuContaAberto
                          ? `
                        <div style="${estiloDropdownMenu()}">
                          <button type="button" class="btn-acao-sm btn-editar" style="text-align:left;" data-ver-dados-conta="${escaparHtml(c.id)}">📄 Ver / Editar dados</button>
                          <button type="button" class="btn-acao-sm btn-editar" style="text-align:left;" data-adm-reset-senha="${escaparHtml(c.id)}">🔑 Trocar senha</button>
                          <button type="button" class="btn-acao-sm btn-remover" style="text-align:left;" data-del-barb="${escaparHtml(b.id)}">🗑️ Excluir</button>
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
          <h2>Barbearias & IDs (${barbeirosFiltrados.length}/${barbeiros.length})</h2>
          <p>Fila total ativa: <strong>${fila.length}</strong> cliente(s).</p>
          <div class="subfiltros-barra" style="margin-top:10px;">
            <input
              type="search"
              id="buscaBarbeariaIdAdmin"
              value="${escaparHtml(buscaBarbeariaId)}"
              placeholder="Pesquisar por nome ou ID..."
              style="flex:1;min-width:180px;"
            />
          </div>
          <ul class="painel-lista">
            ${
              barbeirosFiltrados.length
                ? barbeirosFiltrados
                    .map((b) => {
                      const st = window.NaReguaCorpo?.obterStatusLoja?.(b.id);
                      const aberta = st ? st.aberta !== false : true;
                      const val = obterStatusValidade(b.conta);
                      const qtdFila = fila.filter((i) => normalizarId(i.barbeiroId) === b.id).length;
                      const editando = barbeiroEditandoId === b.id;
                      const menuAberto = menuAbertoBarbId === b.id;
                      const nomeBarbearia = b.conta.barbearia || b.nome || b.id;
                      const nomeResponsavel = b.conta.nome || '';

                      return `
                  <li class="painel-item" style="position:relative;overflow:visible;z-index:${menuAberto ? 50 : 1};${val.alerta ? `border-color:${val.border};` : ''}">
                    <div class="painel-item-topo" style="align-items:flex-start;gap:8px;">
                      <div style="min-width:0;flex:1;">
                        <strong style="display:block;font-size:1.05rem;font-weight:800;color:#fff;line-height:1.25;">${escaparHtml(nomeBarbearia)}</strong>
                        ${nomeResponsavel && nomeResponsavel !== nomeBarbearia ? `<span style="display:block;font-size:0.82rem;opacity:0.8;margin-top:2px;">${escaparHtml(nomeResponsavel)}</span>` : ''}
                        <span style="display:inline-block;margin-top:6px;padding:2px 9px;border-radius:6px;background:rgba(250,204,21,0.14);border:1px solid rgba(250,204,21,0.4);color:#facc15;font-size:0.8rem;font-weight:700;letter-spacing:0.3px;">ID: ${escaparHtml(b.id)}</span>
                        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px;">
                          ${badgeSyncFirebase(b.conta)}
                          <span style="padding:2px 8px;border-radius:999px;font-size:0.74rem;font-weight:800;background:${val.bg};color:${val.color};border:1px solid ${val.border};">${val.texto}</span>
                          <span class="subfiltro-chip ${!val.suspensa && aberta ? 'ativo' : ''}">${val.suspensa ? 'Inativa' : aberta ? 'Aberta' : 'Fechada'}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        class="btn-acao-sm btn-editar"
                        data-toggle-menu-barb="${escaparHtml(b.id)}"
                        aria-label="Mais opções"
                        style="padding:4px 10px;font-size:1.1rem;line-height:1;"
                      >⋮</button>
                    </div>

                    ${
                      menuAberto
                        ? `
                      <div style="${estiloDropdownMenu()}">
                        <button type="button" class="btn-acao-sm btn-editar" style="text-align:left;" data-ver-dados-conta="${escaparHtml(b.conta.id)}">📄 Ver / Editar dados</button>
                        <button type="button" class="btn-acao-sm btn-editar" style="text-align:left;" data-gerir-cadeiras="${escaparHtml(b.id)}" data-gerir-cadeiras-nome="${escaparHtml(nomeBarbearia)}">💺 Cadeiras</button>
                        <button type="button" class="btn-acao-sm btn-editar" style="text-align:left;" data-adm-reset-senha="${escaparHtml(b.conta.id)}">🔑 Trocar senha</button>
                        <button type="button" class="btn-acao-sm btn-editar" style="text-align:left;" data-copiar-url-barb="${escaparHtml(b.id)}">🔗 Copiar link</button>
                        <button type="button" class="btn-acao-sm btn-editar" style="text-align:left;" data-edit-barb="${escaparHtml(b.id)}">✏️ Renomear</button>
                        <button type="button" class="btn-acao-sm btn-remover" style="text-align:left;" data-del-barb="${escaparHtml(b.id)}">🗑️ Excluir</button>
                      </div>
                    `
                        : ''
                    }

                    <span style="display:block;margin-top:8px;font-size:0.84rem;opacity:0.9;">${qtdFila} na fila</span>
                    ${
                      editando
                        ? `
                      <div class="auth-form" style="margin-top:8px;">
                        <input type="text" class="edit-barb-nome" value="${escaparHtml(nomeBarbearia)}" />
                        <div class="conta-linha-dupla">
                          <button type="button" class="btn-acao-sm btn-editar" data-salvar-barb="${escaparHtml(b.id)}">Salvar</button>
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
    const ativas = barbeiros.filter((b) => !obterStatusValidade(b.conta).suspensa).length;
    const vencendo = barbeiros.filter((b) => {
      const v = obterStatusValidade(b.conta);
      return !v.suspensa && v.diasRestantes <= ALERTA_DIAS;
    }).length;
    const vencidas = barbeiros.filter((b) => obterStatusValidade(b.conta).suspensa).length;
    const pixAdmin = obterPixAdmin();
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
          <p>Defina sua chave PIX e mensagem padrão para cobrar renovações manualmente (sem gateway).</p>
          <form id="formPixAdminCobranca" class="auth-form" style="margin-top:12px;">
            <label class="auth-campo"><span>Sua chave PIX</span><input type="text" id="pixAdminChave" value="${escaparHtml(pixAdmin.chave)}" placeholder="CPF, telefone, e-mail ou aleatória" /></label>
            <label class="auth-campo"><span>Valor padrão da mensalidade (R$)</span><input type="text" id="pixAdminValor" value="${escaparHtml(pixAdmin.valorMensalidade)}" placeholder="ex: 35,00" /></label>
            <label class="auth-campo"><span>Mensagem pronta de cobrança</span><textarea id="pixAdminMsg" rows="3" class="pix-copia-cola">${escaparHtml(pixAdmin.mensagem)}</textarea></label>
            <div class="conta-linha-dupla">
              <button type="submit" class="auth-submit">Salvar cobrança</button>
              <button type="button" id="btnCopiarMsgCobranca" class="auth-aba">Copiar mensagem</button>
            </div>
          </form>
        </article>
      `
          : subabaRel === 'indicacoes'
            ? `
        <article class="cartao-corpo">
          <h2>Indicações (2 CPFs novos = +30 dias)</h2>
          <p>A aprovação é <strong>manual</strong>: confira os indicados e clique em aprovar para liberar +30 dias grátis.</p>
          <ul class="painel-lista">
            ${
              indicacoes.length
                ? indicacoes
                    .map(
                      (ind) => `
                  <li class="painel-item" style="${ind.prontoParaBonus ? 'border-color:rgba(74,222,128,0.6);' : ''}">
                    <div class="painel-item-topo">
                      <div style="min-width:0;flex:1;">
                        <strong style="display:block;font-size:1.02rem;color:#fff;">${escaparHtml(ind.nome)}</strong>
                        <span style="display:inline-block;margin-top:4px;padding:2px 8px;border-radius:6px;background:rgba(250,204,21,0.14);border:1px solid rgba(250,204,21,0.4);color:#facc15;font-size:0.78rem;font-weight:700;">ID: ${escaparHtml(ind.barbeiroId)}</span>
                      </div>
                      <span class="subfiltro-chip ${ind.prontoParaBonus ? 'ativo' : ''}">${ind.pendentesCount}/2 indicações</span>
                    </div>
                    <span style="display:block;margin-top:8px;">Total histórico: ${ind.totalHistorico}</span>
                    ${
                      ind.prontoParaBonus
                        ? `
                      <div style="margin-top:8px;">
                        <button type="button" class="btn-chamar" data-aprovar-bonus="${escaparHtml(ind.barbeiroId)}">Aprovar e liberar +30d</button>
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
            <div class="admin-metrica"><strong>${vencendo}</strong><span>Vencendo (≤5d)</span></div>
            <div class="admin-metrica"><strong>${vencidas}</strong><span>Vencidas/Bloq.</span></div>
          </div>
          <ul class="painel-lista">
            ${
              barbeiros.length
                ? barbeiros
                    .map((b) => {
                      const val = obterStatusValidade(b.conta);
                      const vencTexto = new Date(Number(b.conta.expiraEm || Date.now())).toLocaleDateString('pt-BR');
                      return `
                  <li class="painel-item" style="${val.alerta ? `border-color:${val.border};` : ''}">
                    <div class="painel-item-topo" style="align-items:flex-start;gap:10px;">
                      <div style="min-width:0;flex:1;">
                        <strong style="display:block;font-size:1.05rem;font-weight:800;color:#fff;line-height:1.25;">${escaparHtml(b.nome)}</strong>
                        <span style="display:inline-block;margin-top:4px;padding:2px 9px;border-radius:6px;background:rgba(250,204,21,0.14);border:1px solid rgba(250,204,21,0.4);color:#facc15;font-size:0.8rem;font-weight:700;letter-spacing:0.3px;">ID: ${escaparHtml(b.id)}</span>
                      </div>
                      <div style="display:flex;flex-direction:column;align-items:flex-end;gap:5px;flex-shrink:0;">
                        ${badgeSyncFirebase(b.conta)}
                        <span style="padding:2px 8px;border-radius:999px;font-size:0.74rem;font-weight:800;background:${val.bg};color:${val.color};border:1px solid ${val.border};">${val.texto}</span>
                      </div>
                    </div>
                    <span style="display:block;margin-top:10px;font-size:0.84rem;opacity:0.85;">Vencimento: ${vencTexto}</span>
                    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px;">
                      <button type="button" class="btn-acao-sm" data-renovar-barb="${escaparHtml(b.id)}" style="background:rgba(22,163,74,0.18);color:#4ade80;border:1px solid rgba(74,222,128,0.45);">Renovar +30d</button>
                      <button type="button" class="btn-acao-sm btn-editar" data-bloquear-barb="${escaparHtml(b.id)}">${b.conta.bloqueadaManual ? 'Desbloquear' : 'Bloquear'}</button>
                      <button type="button" class="btn-acao-sm btn-remover" data-del-barb="${escaparHtml(b.id)}">Excluir</button>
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
    const tickets = lerJson(CHAVE_SUPORTE, []);
    const backupMeta = lerJson(CHAVE_BACKUP_META, null);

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
          <p>Exporte todos os dados em JSON ou restaure um backup anterior.</p>
          ${backupMeta?.ultimaRestauracao ? `<p style="font-size:0.84rem;margin-top:6px;">Última restauração: <strong>${new Date(backupMeta.ultimaRestauracao).toLocaleString('pt-BR')}</strong></p>` : ''}
          <div class="conta-linha-dupla" style="margin-top:12px;">
            <button type="button" id="btnExportarBackupJson" class="auth-submit">Exportar JSON</button>
            <label class="auth-aba ativa" style="display:flex;align-items:center;justify-content:center;cursor:pointer;">
              Importar JSON
              <input type="file" id="inputImportarBackupJson" accept="application/json,.json" style="display:none;" />
            </label>
          </div>
          <div style="margin-top:14px;">
            <button type="button" id="btnLimparFilasFantasmas" class="btn-perigo-conta">Limpar todas as filas de teste</button>
          </div>
          <div id="feedbackBackupAdmin" class="auth-erro" style="color:#4ade80;margin-top:10px;"></div>
        </article>
        ${renderizarAuditoriaRecente()}
      `
          : `
        <article class="cartao-corpo">
          <h2>Disparar Aviso Geral</h2>
          <p>Envie um aviso para todos os barbeiros e clientes no app.</p>
          <form id="formAvisoGeralAdmin" class="auth-form" style="margin-top:10px;">
            <label class="auth-campo"><span>Título</span><input type="text" id="avisoGeralTitulo" required placeholder="ex: Atualização no Na Régua" /></label>
            <label class="auth-campo"><span>Mensagem</span><input type="text" id="avisoGeralMsg" required placeholder="Digite o aviso..." /></label>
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
                    <strong>${escaparHtml(t.assunto)}</strong>
                    <span>${escaparHtml(t.mensagem)}</span>
                  </li>
                `
                    )
                    .join('')
                : '<li class="painel-item"><span>Nenhum chamado registrado.</span></li>'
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

    const contas = (window.NaReguaCorpo?.lerContas?.() || []).map((c) => garantirValidadeBarbeiro(c));
    const barbeiros = obterBarbeiros(contas);
    const fila = lerJson(CHAVE_FILA, []);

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
        salvarJson(CHAVE_PIX_ADMIN, {
          chave: document.getElementById('pixAdminChave')?.value.trim() || '',
          valorMensalidade: document.getElementById('pixAdminValor')?.value.trim() || '29,99',
          mensagem: document.getElementById('pixAdminMsg')?.value.trim() || ''
        });
        alert('Dados de cobrança PIX salvos!');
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
          const id = normalizarId(btn.dataset.renovarBarb);
          const atual = (window.NaReguaCorpo?.lerContas?.() || []).map((c) =>
            c.perfil === 'barbeiro' && normalizarId(c.barbeiroId || c.id) === id
              ? renovarValidade30Dias(garantirValidadeBarbeiro(c))
              : c
          );
          window.NaReguaCorpo?.salvarContas?.(atual);
          registrarAuditoria('renovacao', `Barbearia ${id} renovada +30 dias`);
          renderizarAdmin();
        });
      });

      sec.querySelectorAll('[data-bloquear-barb]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = normalizarId(btn.dataset.bloquearBarb);
          let novoEstado = false;
          const atual = (window.NaReguaCorpo?.lerContas?.() || []).map((c) => {
            if (c.perfil === 'barbeiro' && normalizarId(c.barbeiroId || c.id) === id) {
              novoEstado = !c.bloqueadaManual;
              return { ...c, bloqueadaManual: novoEstado };
            }
            return c;
          });
          window.NaReguaCorpo?.salvarContas?.(atual);
          registrarAuditoria('bloqueio', `Barbearia ${id} ${novoEstado ? 'bloqueada' : 'desbloqueada'}`);
          renderizarAdmin();
        });
      });

      sec.querySelectorAll('[data-aprovar-bonus]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = normalizarId(btn.dataset.aprovarBonus);
          if (!window.confirm(`Aprovar prêmio de indicação e liberar +30 dias grátis para ${id}?`)) return;
          const ok = window.NaReguaIndicacoes?.aprovarBonus30Dias?.(id);
          if (!ok) return;
          const atual = (window.NaReguaCorpo?.lerContas?.() || []).map((c) =>
            c.perfil === 'barbeiro' && normalizarId(c.barbeiroId || c.id) === id
              ? renovarValidade30Dias(garantirValidadeBarbeiro(c))
              : c
          );
          window.NaReguaCorpo?.salvarContas?.(atual);
          registrarAuditoria('bonus', `Bônus +30d aprovado para ${id}`);
          renderizarAdmin();
        });
      });

      sec.querySelectorAll('[data-del-barb]').forEach((btn) => {
        btn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          const id = normalizarId(btn.dataset.delBarb);
          menuAbertoBarbId = null;
          const alvos = contas.filter(
            (c) => c.perfil === 'barbeiro' && normalizarId(c.barbeiroId || c.id) === id
          );
          if (!window.confirm(`Excluir permanentemente a barbearia ${id}?`)) return;
          aplicarExclusaoESalvar(
            (c) => c.perfil === 'barbeiro' && normalizarId(c.barbeiroId || c.id) === id,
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
        registrarAuditoria('aviso', `Aviso geral: ${titulo}`);
        alert('Aviso geral enviado!');
        renderizarAdmin();
      });

      document.getElementById('btnExportarBackupJson')?.addEventListener('click', () => {
        const blob = new Blob([JSON.stringify(construirBackupPayload(), null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `naregua-backup-${new Date().toISOString().slice(0, 10)}.json`;
        a.click();
        URL.revokeObjectURL(url);
        registrarAuditoria('backup', 'Exportação JSON realizada');
        const fb = document.getElementById('feedbackBackupAdmin');
        if (fb) fb.textContent = 'Backup JSON exportado com sucesso.';
      });

      document.getElementById('inputImportarBackupJson')?.addEventListener('change', (ev) => {
        const file = ev.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          try {
            const ok = aplicarBackupPayload(JSON.parse(String(reader.result || '{}')));
            const fb = document.getElementById('feedbackBackupAdmin');
            if (fb) {
              fb.style.color = ok ? '#4ade80' : '#f87171';
              fb.textContent = ok ? 'Backup restaurado!' : 'Arquivo inválido.';
            }
            renderizarAdmin();
          } catch (_) {}
        };
        reader.readAsText(file);
      });

      document.getElementById('btnLimparFilasFantasmas')?.addEventListener('click', () => {
        if (!window.confirm('Tem certeza? Isso vai limpar todas as filas abertas.')) return;
        if (!window.confirm('Confirmação final: deseja mesmo zerar as filas de teste agora?')) return;
        salvarJson(CHAVE_FILA, []);
        registrarAuditoria('limpeza', 'Todas as filas ativas foram zeradas');
        document.dispatchEvent(new CustomEvent('naregua:fila-alterada', { detail: { fila: [] } }));
        renderizarAdmin();
      });
      return;
    }

    sec.innerHTML = renderizarAbaAdmin(contas, barbeiros, Array.isArray(fila) ? fila : [], sessao);

    sec.querySelectorAll('[data-adm-sub]').forEach((btn) => {
      btn.addEventListener('click', () => {
        subabaAdmin = btn.dataset.admSub || 'barbearias';
        menuAbertoBarbId = null;
        menuAbertoContaId = null;
        renderizarAdmin();
      });
    });

    sec.querySelectorAll('[data-contas-sub]').forEach((btn) => {
      btn.addEventListener('click', () => {
        subabaContas = btn.dataset.contasSub || 'clientes';
        menuAbertoContaId = null;
        renderizarAdmin();
      });
    });

    sec.querySelectorAll('[data-aprovar-sol]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.aprovarSol;
        window.NaReguaAprovacoes?.aprovarSolicitacao?.(id);
        registrarAuditoria('aprovacao', `Solicitação ${id} aprovada (+30d)`);
        renderizarAdmin();
      });
    });

    sec.querySelectorAll('[data-recusar-sol]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.recusarSol;
        window.NaReguaAprovacoes?.recusarSolicitacao?.(id);
        registrarAuditoria('recusa', `Solicitação ${id} recusada`);
        renderizarAdmin();
      });
    });

    document.getElementById('buscaBarbeariaIdAdmin')?.addEventListener('input', (ev) => {
      buscaBarbeariaId = ev.target.value;
      menuAbertoBarbId = null;
      renderizarAdmin();
    });

    document.getElementById('buscaContaAdmin')?.addEventListener('input', (ev) => {
      buscaConta = ev.target.value;
      menuAbertoContaId = null;
      renderizarAdmin();
    });

    document.getElementById('filtroSyncContaAdmin')?.addEventListener('change', (ev) => {
      filtroSyncConta = ev.target.value;
      menuAbertoContaId = null;
      renderizarAdmin();
    });

    sec.querySelectorAll('[data-toggle-menu-barb]').forEach((btn) => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const id = normalizarId(btn.dataset.toggleMenuBarb);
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
        if (conta) abrirModalDadosConta(conta);
      });
    });

    sec.querySelectorAll('[data-gerir-cadeiras]').forEach((btn) => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const id = normalizarId(btn.dataset.gerirCadeiras);
        const nome = btn.dataset.gerirCadeirasNome || id;
        menuAbertoBarbId = null;
        renderizarAdmin();
        abrirModalCadeiras(id, nome);
      });
    });

    document.getElementById('formCriarBarbeiroAdmin')?.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const nome = document.getElementById('novoBarbNome')?.value.trim();
      const cpfRaw = document.getElementById('novoBarbCpf')?.value.trim();
      const cpfLimpo = limparCpf(cpfRaw);
      const barbId = normalizarId(document.getElementById('novoBarbId')?.value);
      const email = String(document.getElementById('novoBarbEmail')?.value || '').trim().toLowerCase();
      const usuario = email;
      const senha = document.getElementById('novoBarbSenha')?.value || '123';
      const indicadorId = normalizarId(document.getElementById('novoBarbIndicador')?.value);
      const erroEl = document.getElementById('erroNovaBarbAdmin');

      if (!nome || !barbId || !email || cpfLimpo.length !== 11) {
        if (erroEl) erroEl.textContent = 'Preencha todos os campos, um e-mail válido e um CPF com 11 dígitos.';
        return;
      }

      const atual = window.NaReguaCorpo?.lerContas?.() || [];
      if (atual.some((c) => c.perfil === 'barbeiro' && limparCpf(c.cpf) === cpfLimpo)) {
        if (erroEl) erroEl.textContent = 'Já existe uma barbearia cadastrada com este CPF.';
        return;
      }
      if (
        atual.some(
          (c) =>
            normalizarId(c.barbeiroId) === barbId ||
            normalizarId(c.email) === email ||
            normalizarId(c.usuario) === usuario
        )
      ) {
        if (erroEl) erroEl.textContent = 'Este ID de barbearia ou e-mail já está em uso.';
        return;
      }

      const agora = Date.now();
      atual.push({
        id: `usr-${agora}`,
        nome,
        barbearia: nome,
        cpf: cpfLimpo,
        email,
        usuario,
        senha,
        perfil: 'barbeiro',
        barbeiroId: barbId,
        syncFirebase: false,
        firebaseUid: null,
        criadoEm: agora,
        expiraEm: agora + DIAS_VALIDADE * MS_DIA,
        bloqueadaManual: false,
        suspensa: false
      });
      window.NaReguaCorpo?.salvarContas?.(atual);
      window.NaReguaCorpo?.definirStatusLoja?.(barbId, true);
      registrarAuditoria('criacao', `Barbearia ${nome} (${barbId}) criada`);

      if (indicadorId) {
        const indConta = atual.find((c) => normalizarId(c.barbeiroId || c.id) === indicadorId);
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
        barbeiroEditandoId = normalizarId(btn.dataset.editBarb);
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
        const id = normalizarId(btn.dataset.salvarBarb);
        const novoNome = btn.closest('.painel-item')?.querySelector('.edit-barb-nome')?.value.trim();
        if (!novoNome) return;
        const atual = (window.NaReguaCorpo?.lerContas?.() || []).map((c) =>
          c.perfil === 'barbeiro' && normalizarId(c.barbeiroId || c.id) === id
            ? { ...c, nome: novoNome, barbearia: novoNome }
            : c
        );
        window.NaReguaCorpo?.salvarContas?.(atual);
        registrarAuditoria('renomear', `Barbearia ${id} -> ${novoNome}`);
        barbeiroEditandoId = null;
        renderizarAdmin();
      });
    });

    sec.querySelectorAll('[data-del-barb]').forEach((btn) => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const id = normalizarId(btn.dataset.delBarb);
        menuAbertoBarbId = null;
        const alvos = contas.filter(
          (c) => c.perfil === 'barbeiro' && normalizarId(c.barbeiroId || c.id) === id
        );
        if (!window.confirm(`Excluir a barbearia ${id}?`)) return;
        aplicarExclusaoESalvar(
          (c) => c.perfil === 'barbeiro' && normalizarId(c.barbeiroId || c.id) === id,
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
        const nova = window.prompt('Digite a nova senha para esta conta:');
        if (!nova || !nova.trim()) return;
        const atual = (window.NaReguaCorpo?.lerContas?.() || []).map((c) =>
          String(c.id) === String(id) ? { ...c, senha: nova.trim() } : c
        );
        window.NaReguaCorpo?.salvarContas?.(atual);
        registrarAuditoria('senha', `Senha alterada para conta ${id}`);
        alert('Senha atualizada!');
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
        if (ehSessaoAtual(alvo, sessao)) {
          alert('Você não pode excluir a conta da sessão ativa.');
          return;
        }
        if (!window.confirm(`Excluir a conta "${alvo.nome || alvo.email || alvo.usuario}"?`)) return;
        const chavesAlvo = new Set(chavesDeConta(alvo));
        aplicarExclusaoESalvar(
          (c) => String(c.id) === id || chavesDeConta(c).some((k) => chavesAlvo.has(k)),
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
    obterStatusValidade,
    obterCadeiras: obterCadeirasBarbearia,
    definirCatalogo: (cat) => {
      catalogoAtivo = ['admin', 'relatorio', 'suporte'].includes(cat) ? cat : 'admin';
      renderizarAdmin();
    }
  };
})();
