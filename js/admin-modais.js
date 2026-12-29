(function () {
  const D = window.NaReguaAdminDados;
  if (!D) return;

  function abrirModalCadeiras(barbId, barbNome) {
    const id = D.normalizarId(barbId);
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
      const cadeiras = D.obterCadeirasBarbearia(id);
      backdrop.innerHTML = `
        <div class="modal-conta-card" role="dialog" aria-modal="true" aria-label="Cadeiras da barbearia">
          <div class="modal-conta-topo">
            <h2>Cadeiras · ${D.escaparHtml(barbNome || id)}</h2>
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
                      <strong>${D.escaparHtml(c.nome)}</strong>
                      <span style="display:block;font-size:0.78rem;color:${c.ativa ? '#4ade80' : '#f87171'};">
                        ${c.ativa ? 'Ativa no Check-in' : 'Desativada'}
                      </span>
                    </div>
                    <div style="display:flex;gap:6px;">
                      <button type="button" class="btn-acao-sm btn-editar" data-toggle-cad="${D.escaparHtml(c.id)}">
                        ${c.ativa ? 'Desativar' : 'Ativar'}
                      </button>
                      <button type="button" class="btn-acao-sm btn-remover" data-del-cad="${D.escaparHtml(c.id)}">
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
        const mapa = D.lerMapaCadeiras();
        const atual = Array.isArray(mapa[id]) ? mapa[id] : [];
        atual.push({ id: `cad-${Date.now()}`, nome, ativa: true });
        mapa[id] = atual;
        D.salvarMapaCadeiras(mapa);
        D.registrarAuditoria('cadeira', `Cadeira "${nome}" adicionada em ${id}`);
        renderizarModal();
      });

      backdrop.querySelectorAll('[data-toggle-cad]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const cid = btn.dataset.toggleCad;
          const mapa = D.lerMapaCadeiras();
          mapa[id] = (Array.isArray(mapa[id]) ? mapa[id] : []).map((c) =>
            String(c.id) === String(cid) ? { ...c, ativa: !(c.ativa !== false) } : c
          );
          D.salvarMapaCadeiras(mapa);
          renderizarModal();
        });
      });

      backdrop.querySelectorAll('[data-del-cad]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const cid = btn.dataset.delCad;
          if (!window.confirm('Excluir esta cadeira?')) return;
          const mapa = D.lerMapaCadeiras();
          mapa[id] = (Array.isArray(mapa[id]) ? mapa[id] : []).filter((c) => String(c.id) !== String(cid));
          D.salvarMapaCadeiras(mapa);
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
      const barbId = D.normalizarId(c.barbeiroId || '');
      const urlId = barbId ? (window.NaReguaPix?.construirUrlBarbearia?.(barbId) || '') : '';
      const criadoTexto = c.criadoEm ? new Date(Number(c.criadoEm)).toLocaleString('pt-BR') : 'Não informado';
      const vencTexto = c.expiraEm ? new Date(Number(c.expiraEm)).toLocaleDateString('pt-BR') : '—';
      const vencInput = c.expiraEm ? new Date(Number(c.expiraEm)).toISOString().slice(0, 10) : '';
      const temUidReal = Boolean(String(c.firebaseUid || '').trim());
      const syncTexto = temUidReal
        ? `Vinculado ao Firebase Auth (${c.firebaseUid})`
        : 'Sem UID do Firebase Auth (apenas local / naregua_contas_v2)';
      const podeExcluir = !D.ehSessaoAtual(c, sessao);
      const bloqueada = Boolean(c.bloqueadaManual || c.suspensa);

      const fila = D.lerJson(D.CHAVE_FILA, []);
      const historico = D.lerJson(D.CHAVE_HISTORICO, []);
      const freq = c.perfil === 'cliente' ? D.obterBarbeariaMaisFrequentada(c, fila, historico) : null;

      if (!modoEdicao) {
        backdrop.innerHTML = `
          <div class="modal-conta-card" role="dialog" aria-modal="true" aria-label="Dados cadastrais da conta">
            <div class="modal-conta-topo">
              <h2>Dados cadastrais</h2>
              <button type="button" id="btnFecharDadosBarbX" class="btn-acao-sm btn-editar">✕</button>
            </div>
            <div style="display:grid;gap:8px;font-size:0.9rem;margin-top:8px;">
              <div><strong>Nome:</strong> ${D.escaparHtml(c.nome || 'Não informado')}</div>
              ${c.perfil === 'barbeiro' ? `<div><strong>Barbearia:</strong> ${D.escaparHtml(c.barbearia || c.nome || 'Não informado')}</div>` : ''}
              <div><strong>Perfil:</strong> ${D.escaparHtml(c.perfil || 'cliente')}</div>
              <div><strong>Status:</strong> ${bloqueada ? '<span style="color:#f87171;">Bloqueada / Suspensa</span>' : '<span style="color:#4ade80;">Ativa</span>'}</div>
              ${barbId ? `<div><strong>ID da barbearia:</strong> ${D.escaparHtml(barbId)}</div>` : ''}
              ${freq ? `<div><strong>ID que mais frequenta:</strong> ${D.escaparHtml(freq.id)} (${freq.qtd} visita(s))</div>` : ''}
              <div><strong>E-mail:</strong> ${D.escaparHtml(c.email || 'Não informado')}</div>
              <div><strong>Utilizador:</strong> ${D.escaparHtml(c.usuario || 'Não informado')}</div>
              <div><strong>WhatsApp:</strong> ${D.escaparHtml(c.whatsapp || 'Não informado')}</div>
              <div><strong>CPF:</strong> ${D.escaparHtml(D.formatarCpf(c.cpf))}</div>
              <div><strong>Senha local:</strong> ${c.senha ? D.escaparHtml(c.senha) : '<em>Oculta / gerida pelo Firebase</em>'}</div>
              <div><strong>Status Firebase:</strong> ${D.escaparHtml(syncTexto)}</div>
              <div><strong>Criada em:</strong> ${criadoTexto}</div>
              ${c.perfil === 'barbeiro' ? `<div><strong>Vencimento:</strong> ${vencTexto}</div>` : ''}
              ${urlId ? `<div style="word-break:break-all;"><strong>Link:</strong> ${D.escaparHtml(urlId)}</div>` : ''}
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
          D.registrarAuditoria('senha', `Senha local alterada (${c.email || c.usuario || c.id})`);
          c.senha = nova.trim();
          alert('Senha local atualizada!');
          renderizarConteudoModal(c);
          window.NaReguaAdmin?.renderizar?.();
        });

        backdrop.querySelector('#btnRenovarModalBarb')?.addEventListener('click', () => {
          let atualizada = null;
          const atual = (window.NaReguaCorpo?.lerContas?.() || []).map((item) => {
            if (String(item.id) === String(c.id)) {
              atualizada = D.renovarValidade30Dias(D.garantirValidadeBarbeiro(item));
              return atualizada;
            }
            return item;
          });
          window.NaReguaCorpo?.salvarContas?.(atual);
          D.registrarAuditoria('renovacao', `Barbearia ${c.barbeiroId || c.id} renovada +30 dias`);
          renderizarConteudoModal(atualizada || c);
          window.NaReguaAdmin?.renderizar?.();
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
          D.registrarAuditoria(
            'bloqueio',
            `Conta ${c.nome || c.email || c.id} ${atualizada?.bloqueadaManual ? 'bloqueada' : 'desbloqueada'}`
          );
          renderizarConteudoModal(atualizada || c);
          window.NaReguaAdmin?.renderizar?.();
        });

        backdrop.querySelector('#btnExcluirModalConta')?.addEventListener('click', () => {
          if (!podeExcluir) return;
          if (!window.confirm(`Excluir permanentemente a conta "${c.nome || c.email || c.usuario}"?`)) return;
          const chavesAlvo = new Set(D.chavesDeConta(c));
          D.aplicarExclusaoESalvar(
            (item) => String(item.id) === String(c.id) || D.chavesDeConta(item).some((k) => chavesAlvo.has(k)),
            [c],
            `Conta ${c.email || c.usuario || c.id} excluída`
          );
          fechar();
          window.NaReguaAdmin?.renderizar?.();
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
              <input type="text" id="editContaNome" value="${D.escaparHtml(c.nome || '')}" required />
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
                <input type="text" id="editContaBarbearia" value="${D.escaparHtml(c.barbearia || c.nome || '')}" />
              </label>
              <label class="auth-campo">
                <span>ID da barbearia (link)</span>
                <input type="text" id="editContaBarbId" value="${D.escaparHtml(barbId)}" placeholder="ex: barbeariateste" />
              </label>
              <label class="auth-campo">
                <span>Data de vencimento</span>
                <input type="date" id="editContaVencimento" value="${D.escaparHtml(vencInput)}" />
              </label>
            </div>
            <label class="auth-campo">
              <span>E-mail</span>
              <input type="email" id="editContaEmail" value="${D.escaparHtml(c.email || '')}" />
            </label>
            <label class="auth-campo">
              <span>Utilizador</span>
              <input type="text" id="editContaUsuario" value="${D.escaparHtml(c.usuario || '')}" />
            </label>
            <label class="auth-campo">
              <span>WhatsApp</span>
              <input type="text" id="editContaWhatsapp" value="${D.escaparHtml(c.whatsapp || '')}" placeholder="(21) 99999-9999" />
            </label>
            <label class="auth-campo">
              <span>CPF</span>
              <input type="text" id="editContaCpf" value="${D.escaparHtml(D.formatarCpf(c.cpf) === 'Não informado' ? '' : D.formatarCpf(c.cpf))}" inputmode="numeric" placeholder="000.000.000-00" />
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
        const novoBarbId = D.normalizarId(backdrop.querySelector('#editContaBarbId')?.value || '');
        const vencStr = backdrop.querySelector('#editContaVencimento')?.value || '';
        const email = backdrop.querySelector('#editContaEmail')?.value.trim().toLowerCase() || '';
        const usuario = backdrop.querySelector('#editContaUsuario')?.value.trim().toLowerCase() || email;
        const whatsapp = backdrop.querySelector('#editContaWhatsapp')?.value.trim() || '';
        const cpfLimpo = D.limparCpf(backdrop.querySelector('#editContaCpf')?.value || '');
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
                  expiraEm: expiraEm || Date.now() + D.DIAS_VALIDADE * D.MS_DIA,
                  suspensa: Boolean(item.bloqueadaManual) || (expiraEm || Date.now()) <= Date.now()
                }
              : {})
          };
          return contaAtualizada;
        });

        window.NaReguaCorpo?.salvarContas?.(listaNova);
        D.registrarAuditoria('edicao', `Dados editados para ${nome} (${c.id})`);
        modoEdicao = false;
        renderizarConteudoModal(contaAtualizada || c);
        window.NaReguaAdmin?.renderizar?.();
      });
    };

    renderizarConteudoModal(conta);
    backdrop.classList.remove('oculto');
    backdrop.onclick = (ev) => {
      if (ev.target === backdrop) fechar();
    };
  }

  window.NaReguaAdminModais = {
    abrirModalCadeiras,
    abrirModalDadosConta
  };
})();