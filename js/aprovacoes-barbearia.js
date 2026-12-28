(function () {
  const CHAVE_SOLICITACOES = 'naregua_solicitacoes_barbeiro_v1';
  const CHAVE_APROVADOS = 'naregua_barbearias_aprovadas_v1';
  const DIAS_APROVACAO = 30;
  const MS_30_DIAS = DIAS_APROVACAO * 24 * 60 * 60 * 1000;
  const META_INDICACOES = 2;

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
      document.dispatchEvent(new CustomEvent('naregua:estado-alterado'));
    } catch (_) {}
  }

  function normalizar(v) {
    return String(v || '').trim().toLowerCase();
  }

  function escapar(texto) {
    return String(texto || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function lerSolicitacoes() {
    const lista = lerJson(CHAVE_SOLICITACOES, []);
    return Array.isArray(lista) ? lista : [];
  }

  function salvarSolicitacoes(lista) {
    salvarJson(CHAVE_SOLICITACOES, Array.isArray(lista) ? lista : []);
  }

  function lerAprovados() {
    const mapa = lerJson(CHAVE_APROVADOS, {});
    return mapa && typeof mapa === 'object' ? mapa : {};
  }

  function salvarAprovados(mapa) {
    salvarJson(CHAVE_APROVADOS, mapa && typeof mapa === 'object' ? mapa : {});
  }

  function extrairIndicacao(solicitacao) {
    if (!solicitacao) return '';
    if (solicitacao.indicacao && String(solicitacao.indicacao).trim()) {
      return String(solicitacao.indicacao).trim();
    }
    const comp = String(solicitacao.comprovante || '');
    const match = comp.match(/indicado por:\s*(.+)$/i);
    return match && match[1] ? match[1].trim() : '';
  }

  function contarIndicacoes() {
    const lista = lerSolicitacoes();
    const mapa = new Map();

    lista.forEach((s) => {
      if (!s || s.status !== 'aprovada') return;
      const indBruto = extrairIndicacao(s);
      if (!indBruto) return;

      const chave = normalizar(indBruto).replace(/^@+/, '');
      if (!chave) return;

      const atual = mapa.get(chave) || {
        chave,
        nome: indBruto,
        total: 0,
        mesesGratis: 0,
        indicados: []
      };

      atual.total += 1;
      atual.mesesGratis = Math.floor(atual.total / META_INDICACOES);
      atual.indicados.push(s.barbearia || s.nome || s.usuario);
      mapa.set(chave, atual);
    });

    return Array.from(mapa.values()).sort((a, b) => b.total - a.total);
  }

  function registrarSolicitacao({
    nome,
    usuario,
    barbearia,
    telefone = '',
    comprovante = '',
    indicacao = ''
  }) {
    const nomeLimpo = String(nome || '').trim();
    const userLimpo = normalizar(usuario).replace(/^@+/, '');
    const barbLimpa = String(barbearia || '').trim();
    const indLimpa = String(indicacao || '').trim() || extrairIndicacao({ comprovante });

    if (!barbLimpa) {
      return { ok: false, erro: 'Informe o nome da barbearia.' };
    }

    const lista = lerSolicitacoes();
    const existenteIdx = lista.findIndex(
      (s) =>
        s.status === 'pendente' &&
        normalizar(s.usuario).replace(/^@+/, '') === userLimpo
    );

    if (existenteIdx !== -1) {
      lista[existenteIdx] = {
        ...lista[existenteIdx],
        nome: nomeLimpo || lista[existenteIdx].nome,
        barbearia: barbLimpa,
        telefone: String(telefone || lista[existenteIdx].telefone || '').trim(),
        comprovante: String(comprovante || lista[existenteIdx].comprovante || '').trim(),
        indicacao: indLimpa || lista[existenteIdx].indicacao || '',
        atualizadoEm: Date.now()
      };
      salvarSolicitacoes(lista);
      return { ok: true, solicitacao: lista[existenteIdx], duplicado: true };
    }

    const nova = {
      id: `sol-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      nome: nomeLimpo || barbLimpa,
      usuario: userLimpo || `barb-${Date.now()}`,
      barbearia: barbLimpa,
      telefone: String(telefone || '').trim(),
      comprovante: String(comprovante || '').trim(),
      indicacao: indLimpa,
      status: 'pendente',
      criadoEm: Date.now()
    };

    lista.unshift(nova);
    salvarSolicitacoes(lista);
    return { ok: true, solicitacao: nova };
  }

  function aprovarSolicitacao(solicitacaoId, origem = 'admin') {
    const lista = lerSolicitacoes();
    const idx = lista.findIndex((s) => s.id === solicitacaoId);
    if (idx === -1) return false;

    const item = lista[idx];
    const agora = Date.now();
    const expiraEm = agora + MS_30_DIAS;

    lista[idx] = {
      ...item,
      status: 'aprovada',
      aprovadoPor: origem,
      aprovadoEm: agora,
      expiraEm
    };
    salvarSolicitacoes(lista);

    const aprovados = lerAprovados();
    aprovados[item.usuario] = {
      usuario: item.usuario,
      barbearia: item.barbearia,
      nome: item.nome,
      aprovadoPor: origem,
      aprovadoEm: agora,
      expiraEm
    };
    salvarAprovados(aprovados);

    try {
      const contas = window.NaReguaCorpo?.lerContas?.() || [];
      let alterou = false;
      let contaAprovada = null;

      const atualizadas = contas.map((c) => {
        if (
          c &&
          (normalizar(c.usuario) === normalizar(item.usuario) ||
            normalizar(c.email) === normalizar(item.usuario))
        ) {
          alterou = true;
          const barbId = normalizar(c.barbeiroId || item.usuario);
          contaAprovada = {
            ...c,
            perfil: 'barbeiro',
            barbeiroId: barbId,
            barbearia: item.barbearia || c.barbearia || c.nome,
            suspensa: false,
            aprovada: true,
            aprovadaEm: agora,
            expiraEm
          };
          return contaAprovada;
        }
        return c;
      });

      if (alterou && window.NaReguaCorpo?.salvarContas) {
        window.NaReguaCorpo.salvarContas(atualizadas);
      }

      // Atualiza sessão ativa se for a mesma conta logada no momento
      const sessaoAtual = window.NaReguaCorpo?.obterSessao?.();
      if (
        sessaoAtual &&
        (normalizar(sessaoAtual.usuario) === normalizar(item.usuario) ||
          normalizar(sessaoAtual.email) === normalizar(item.usuario))
      ) {
        const novaSessao = {
          ...sessaoAtual,
          perfil: 'barbeiro',
          barbeiroId: contaAprovada?.barbeiroId || normalizar(item.usuario),
          barbearia: item.barbearia || sessaoAtual.barbearia || sessaoAtual.nome,
          suspensa: false,
          aprovada: true,
          expiraEm
        };
        if (window.NaReguaCorpo?.salvarSessao) {
          window.NaReguaCorpo.salvarSessao(novaSessao);
        } else {
          try {
            localStorage.setItem('naregua_sessao_v2', JSON.stringify(novaSessao));
          } catch (_) {}
        }
        document.dispatchEvent(new CustomEvent('naregua:sessao-alterada', { detail: { sessao: novaSessao } }));
      }

      const uid = contaAprovada?.firebaseUid || contaAprovada?.id;
      if (uid && window.NaReguaSync?.db) {
        window.NaReguaSync.db
          .collection('usuarios')
          .doc(String(uid))
          .set(
            {
              email: contaAprovada.email || '',
              usuario: contaAprovada.usuario || item.usuario,
              perfil: 'barbeiro',
              barbeiroId: contaAprovada.barbeiroId || normalizar(item.usuario),
              barbearia: contaAprovada.barbearia || item.barbearia || '',
              aprovada: true,
              suspensa: false,
              expiraEm
            },
            { merge: true }
          )
          .catch(() => {});
      }
    } catch (_) {}

    return true;
  }

  function aprovarPorUsuario(usuarioOuEmail, origem = 'mercadopago') {
    const alvo = normalizar(usuarioOuEmail).replace(/^@+/, '');
    if (!alvo) return false;
    const lista = lerSolicitacoes();
    const sol = lista.find(
      (s) => normalizar(s.usuario).replace(/^@+/, '') === alvo
    );
    if (!sol) return false;
    return aprovarSolicitacao(sol.id, origem);
  }

  function recusarSolicitacao(solicitacaoId) {
    const lista = lerSolicitacoes();
    const filtrada = lista.filter((s) => s.id !== solicitacaoId);
    if (filtrada.length === lista.length) return false;
    salvarSolicitacoes(filtrada);
    return true;
  }

  function estaAprovadoEAtivo(usuarioOuId) {
    const chave = normalizar(usuarioOuId).replace(/^@+/, '');
    if (!chave) return false;
    const aprovados = lerAprovados();
    const reg = aprovados[chave];
    if (!reg) return false;
    return Number(reg.expiraEm || 0) > Date.now();
  }

  function formatarData(ts) {
    if (!ts) return '-';
    try {
      return new Date(Number(ts)).toLocaleDateString('pt-BR');
    } catch (_) {
      return '-';
    }
  }

  function renderizarPainelAdmin(container) {
    if (!container) return;
    const lista = lerSolicitacoes();
    const pendentes = lista.filter((s) => s.status === 'pendente');
    const aprovadas = lista.filter((s) => s.status === 'aprovada');
    const indicacoes = contarIndicacoes();

    container.innerHTML = `
      <div class="cartao-corpo" id="nrCardAprovacoesAdmin">
        <div class="admin-topo">
          <h3 style="margin:0;">Aprovações (30d)</h3>
          <span class="badge-pendente">${pendentes.length} pendente(s)</span>
        </div>

        <ul class="painel-lista" style="margin-top:10px;">
          ${
            pendentes.length
              ? pendentes
                  .map((s) => {
                    const ind = extrairIndicacao(s);
                    return `
                  <li class="painel-item">
                    <strong>${escapar(s.barbearia)}</strong>
                    <span>@${escapar(s.usuario)} · ${escapar(s.nome)} · ${formatarData(s.criadoEm)}</span>
                    <span style="font-size:0.78rem;opacity:0.8;">Conta criada como Cliente até pagar ou aprovar.</span>
                    ${ind ? `<span style="color:#facc15;font-weight:700;">🎁 Indicado por: ${escapar(ind)}</span>` : ''}
                    <div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap;">
                      <button type="button" class="btn-acao-sm btn-editar" data-aprovar-id="${escapar(s.id)}">Aprovar 30 dias</button>
                      <button type="button" class="btn-acao-sm btn-remover" data-recusar-id="${escapar(s.id)}">Recusar</button>
                    </div>
                  </li>
                `;
                  })
                  .join('')
              : '<li class="painel-item"><span>Nenhuma solicitação pendente no momento.</span></li>'
          }
        </ul>

        <div style="margin-top:16px;padding-top:12px;border-top:1px solid var(--borda-suave);">
          <div class="admin-topo">
            <h4 style="margin:0;">🎁 Indicações (${META_INDICACOES} = 1 mês grátis)</h4>
            <span class="nr-badge nr-badge-ok">${indicacoes.length} indicador(es)</span>
          </div>

          <ul class="painel-lista" style="margin-top:8px;">
            ${
              indicacoes.length
                ? indicacoes
                    .map((item) => {
                      const liberado = item.mesesGratis > 0;
                      const progresso = item.total % META_INDICACOES;
                      return `
                    <li class="painel-item">
                      <div class="painel-topo">
                        <strong>${escapar(item.nome)}</strong>
                        <span class="nr-badge ${liberado ? 'nr-badge-ok' : 'nr-badge-alerta'}">
                          ${item.total}/${META_INDICACOES} indicações
                        </span>
                      </div>
                      <span style="font-size:0.82rem;color:var(--texto-secundario);">
                        Barbearias: ${item.indicados.map(escapar).join(', ')}
                      </span>
                      ${
                        liberado
                          ? `<span style="color:#4ade80;font-weight:700;font-size:0.84rem;">🎉 ${item.mesesGratis} mês(es) grátis liberado(s)!${progresso > 0 ? ` (${progresso}/${META_INDICACOES} para o próximo)` : ''}</span>`
                          : `<span style="font-size:0.8rem;color:var(--texto-secundario);">Falta ${META_INDICACOES - item.total} indicação aprovada para liberar 1 mês grátis.</span>`
                      }
                    </li>
                  `;
                    })
                    .join('')
                : '<li class="painel-item"><span>Nenhuma indicação contabilizada ainda.</span></li>'
            }
          </ul>
        </div>

        ${
          aprovadas.length
            ? `
          <h4 style="margin:14px 0 6px;">Aprovadas recentemente</h4>
          <ul class="painel-lista">
            ${aprovadas
              .slice(0, 10)
              .map((s) => {
                const ind = extrairIndicacao(s);
                const origemTxt = s.aprovadoPor === 'mercadopago' ? ' · Pago via PIX' : '';
                return `
                <li class="painel-item">
                  <strong>${escapar(s.barbearia)} (@${escapar(s.usuario)})</strong>
                  <span>Vence em: ${formatarData(s.expiraEm)}${origemTxt}${ind ? ` · Indicado por: ${escapar(ind)}` : ''}</span>
                </li>
              `;
              })
              .join('')}
          </ul>
        `
            : ''
        }
      </div>
    `;

    container.querySelectorAll('[data-aprovar-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        aprovarSolicitacao(btn.getAttribute('data-aprovar-id'), 'admin');
        renderizarPainelAdmin(container);
      });
    });

    container.querySelectorAll('[data-recusar-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        recusarSolicitacao(btn.getAttribute('data-recusar-id'));
        renderizarPainelAdmin(container);
      });
    });
  }

  window.NaReguaAprovacoes = {
    lerSolicitacoes,
    lerAprovados,
    extrairIndicacao,
    contarIndicacoes,
    registrarSolicitacao,
    aprovarSolicitacao,
    aprovarPorUsuario,
    recusarSolicitacao,
    estaAprovadoEAtivo,
    renderizarPainelAdmin
  };
})();