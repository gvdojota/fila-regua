(function () {
  const CHAVE_CONTAS =
    window.NaReguaConfig?.chaves?.contas || 'naregua_contas_v2';
  const CHAVE_SESSAO =
    window.NaReguaConfig?.chaves?.sessaoAtiva || 'naregua_sessao_ativa_v2';

  function lerContas() {
    try {
      const raw = localStorage.getItem(CHAVE_CONTAS);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }

  function salvarContas(lista) {
    localStorage.setItem(CHAVE_CONTAS, JSON.stringify(lista));
    const evento =
      window.NaReguaConfig?.eventoEstado || 'naregua:estado-alterado';
    document.dispatchEvent(
      new CustomEvent(evento, { detail: { origem: 'admin-contas' } })
    );
  }

  function escapar(texto) {
    return String(texto || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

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

  function renderizarPainel(container) {
    const contas = lerContas();
    const sessao = obterSessao();
    const ehAdmin =
      sessao && (sessao.perfil === 'admin' || sessao.role === 'admin');

    if (!ehAdmin) {
      container.innerHTML = '';
      return;
    }

    container.innerHTML = `
      <section id="aba-admin-contas" class="card-painel" style="margin-top:16px;padding:16px;border-radius:14px;border:1px solid rgba(255,255,255,0.12);">
        <h3 style="margin:0 0 8px;">Gerenciar Contas (Admin e Barbeiros)</h3>
        <p style="margin:0 0 14px;opacity:0.8;font-size:13px;">
          Salvo no navegador (localStorage). Cria contas, altera senhas e remove barbeiros sem mexer no código.
        </p>

        <form id="form-nova-conta-admin" style="display:grid;gap:8px;margin-bottom:16px;">
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px;">
            <input id="conta-nome" type="text" placeholder="Nome (ex.: Para)" required />
            <input id="conta-usuario" type="text" placeholder="Usuário (ex.: para)" required />
            <input id="conta-senha" type="password" placeholder="Senha inicial" required />
            <select id="conta-perfil">
              <option value="barbeiro">Barbeiro</option>
              <option value="admin">Admin</option>
            </select>
          </div>
          <button type="submit">Salvar / Criar Conta</button>
        </form>

        <div id="lista-contas-admin" style="display:grid;gap:10px;">
          ${
            contas
              .map(
                (c, idx) => `
            <div data-idx="${idx}" style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;padding:10px;border-radius:10px;background:rgba(255,255,255,0.04);">
              <div>
                <strong>${escapar(c.nome || c.usuario || 'Conta')}</strong>
                <span style="opacity:0.75;font-size:12px;">
                  @${escapar(c.usuario || '')} · ${escapar(c.perfil || 'cliente')}
                </span>
              </div>
              <div style="display:flex;flex-wrap:wrap;gap:6px;">
                <input type="password" class="nova-senha-conta" placeholder="Nova senha" style="width:130px;" />
                <button type="button" class="btn-trocar-senha">Alterar senha</button>
                ${
                  c.perfil !== 'admin'
                    ? '<button type="button" class="btn-remover-conta">Remover</button>'
                    : ''
                }
              </div>
            </div>
          `
              )
              .join('') ||
            '<p style="opacity:0.7;">Nenhuma conta encontrada em ' +
              escapar(CHAVE_CONTAS) +
              '.</p>'
          }
        </div>
      </section>
    `;

    const form = container.querySelector('#form-nova-conta-admin');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const nome = container.querySelector('#conta-nome').value.trim();
        const usuario = container
          .querySelector('#conta-usuario')
          .value.trim()
          .toLowerCase();
        const senha = container.querySelector('#conta-senha').value;
        const perfil = container.querySelector('#conta-perfil').value;

        if (!usuario || !senha) return;

        const atual = lerContas();
        const existenteIdx = atual.findIndex(
          (item) => String(item.usuario || '').toLowerCase() === usuario
        );

        const novaConta = {
          id:
            existenteIdx >= 0
              ? atual[existenteIdx].id
              : `${perfil}-${Date.now()}`,
          nome: nome || usuario,
          usuario,
          senha,
          perfil,
          barbeiroId:
            perfil === 'barbeiro'
              ? existenteIdx >= 0 && atual[existenteIdx].barbeiroId
                ? atual[existenteIdx].barbeiroId
                : `barb-${Date.now()}`
              : null
        };

        if (existenteIdx >= 0) {
          atual[existenteIdx] = { ...atual[existenteIdx], ...novaConta };
        } else {
          atual.push(novaConta);
        }

        salvarContas(atual);
        renderizarPainel(container);
      });
    }

    container.querySelectorAll('.btn-trocar-senha').forEach((btn) => {
      btn.addEventListener('click', () => {
        const card = btn.closest('[data-idx]');
        const idx = Number(card && card.dataset.idx);
        const input = card && card.querySelector('.nova-senha-conta');
        const novaSenha = input ? input.value : '';
        if (!novaSenha || Number.isNaN(idx)) return;

        const atual = lerContas();
        if (!atual[idx]) return;
        atual[idx].senha = novaSenha;
        salvarContas(atual);
        input.value = '';
        alert(`Senha de @${atual[idx].usuario} atualizada no localStorage.`);
      });
    });

    container.querySelectorAll('.btn-remover-conta').forEach((btn) => {
      btn.addEventListener('click', () => {
        const card = btn.closest('[data-idx]');
        const idx = Number(card && card.dataset.idx);
        if (Number.isNaN(idx)) return;

        const atual = lerContas();
        atual.splice(idx, 1);
        salvarContas(atual);
        renderizarPainel(container);
      });
    });
  }

  function montar() {
    const alvo =
      document.querySelector('#aba-admin') ||
      document.querySelector('#slot-corpo');
    if (!alvo) return;

    let host = document.querySelector('#host-admin-contas');
    if (!host) {
      host = document.createElement('div');
      host.id = 'host-admin-contas';
      alvo.appendChild(host);
    }
    renderizarPainel(host);
  }

  window.NaReguaAdminContas = { montar };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', montar);
  } else {
    montar();
  }

  const eventoSessao =
    window.NaReguaConfig?.eventoSessao || 'naregua:sessao-alterada';
  document.addEventListener(eventoSessao, montar);
})();