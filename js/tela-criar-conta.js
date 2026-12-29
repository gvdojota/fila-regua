(function () {
  const PIX_API_URL = 'https://na-regua-pix-api-v1.vercel.app/api/criar-pix';
  const PIX_STATUS_URL = 'https://na-regua-pix-api-v1.vercel.app/api/verificar-pix';
  const VALOR_PLANO_BARBEIRO = 25.90;

  let modoPagarDepois = false;
  let intervaloVerificacao = null;

  function injetarEstilosFix() {
    if (document.getElementById('nr-fix-criar-conta')) return;
    const style = document.createElement('style');
    style.id = 'nr-fix-criar-conta';
    style.textContent = `
      #nrAvisoPlanoBarbeiro {
        padding: 10px 12px !important;
        border-radius: 10px !important;
        border: 1px solid rgba(74, 222, 128, 0.45) !important;
        background: rgba(22, 163, 74, 0.14) !important;
        margin: 10px 0 6px !important;
        text-align: left !important;
      }
      #nrAvisoPlanoBarbeiro.oculto-ux {
        display: none !important;
      }
      #nrCamposBarbeiroExtra {
        display: grid !important;
        gap: 10px !important;
        margin: 6px 0 10px !important;
      }
      #nrCamposBarbeiroExtra.oculto-ux {
        display: none !important;
      }
      .nr-indicacao-card {
        padding: 10px 12px !important;
        border-radius: 10px !important;
        border: 1px solid rgba(212, 175, 55, 0.38) !important;
        background: rgba(212, 175, 55, 0.08) !important;
        display: grid !important;
        gap: 6px !important;
      }
      .nr-indicacao-card small {
        color: #facc15 !important;
        font-size: 0.78rem !important;
        line-height: 1.3 !important;
      }
      #nrWrapPagarDepois {
        text-align: center !important;
        margin-top: 8px !important;
      }
      #nrWrapPagarDepois.oculto-ux {
        display: none !important;
      }
      #btnPagarDepoisDiscreto {
        background: transparent !important;
        border: none !important;
        color: rgba(255, 255, 255, 0.65) !important;
        font-size: 0.8rem !important;
        text-decoration: underline !important;
        cursor: pointer !important;
        padding: 4px 8px !important;
      }
      #btnPagarDepoisDiscreto:hover {
        color: #facc15 !important;
      }
      #modalPixCadastroBarbeiro {
        z-index: 99999 !important;
      }
    `;
    document.head.appendChild(style);
  }

  function texto(el) {
    return (el?.textContent || '').trim().toLowerCase();
  }

  function formatarTelefone(v) {
    const d = String(v || '').replace(/\D/g, '').slice(0, 11);
    if (d.length <= 2) return d;
    if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
    if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
    return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  }

  function formatarCpf(v) {
    const d = String(v || '').replace(/\D/g, '').slice(0, 11);
    if (d.length <= 3) return d;
    if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`;
    if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`;
    return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
  }

  function formatarMoeda(v) {
    return Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  }

  function abaCriarContaAtiva(corpo) {
    const authBox = corpo.querySelector('#authBox');
    if (!authBox || authBox.classList.contains('oculto')) return false;
    if (window.getComputedStyle(authBox).display === 'none') return false;

    const botoes = Array.from(authBox.querySelectorAll('button'));
    const abaCriar = botoes.find((b) => b.classList.contains('auth-aba') && texto(b) === 'criar conta');
    if (abaCriar) return abaCriar.classList.contains('ativa');
    return Boolean(
      botoes.find((b) =>
        /criar conta de cliente|solicitar conta de barbeiro|assinar plano barbeiro|pagar r\$/.test(texto(b))
      )
    );
  }

  function encontrarCampo(form, regex) {
    const inputs = Array.from(form.querySelectorAll('input'));
    for (const input of inputs) {
      if (input.closest('#nrCamposBarbeiroExtra')) continue;
      const id = (input.id || '').toLowerCase();
      const name = (input.name || '').toLowerCase();
      const placeholder = (input.placeholder || '').toLowerCase();
      const label = input.closest('label');
      const span = label?.querySelector('span');
      const rotulo = texto(span || label);

      if (regex.test(id) || regex.test(name) || regex.test(placeholder) || regex.test(rotulo)) {
        return { input, span };
      }
    }
    return { input: null, span: null };
  }

  function limparSobrasForaDoAuth(corpo) {
    const authBox = corpo.querySelector('#authBox');
    corpo.querySelectorAll('.nr-conta-subabas, #nrAvisoPlanoBarbeiro, #nrCamposBarbeiroExtra, #nrWrapPagarDepois').forEach((el) => {
      if (!authBox || !authBox.contains(el)) {
        el.remove();
      }
    });
  }

  function esconderRestosDeComprovante(form) {
    form.querySelectorAll('label, div, span, p, small').forEach((el) => {
      if (el.closest('#nrAvisoPlanoBarbeiro') || el.closest('#nrCamposBarbeiroExtra') || el.closest('#nrWrapPagarDepois')) return;
      const t = texto(el);
      if ((t.includes('comprovante (opcional') || t === 'comprovante') && el.children.length <= 2) {
        el.style.display = 'none';
      }
    });
  }

  function pararVerificacao() {
    if (intervaloVerificacao) {
      clearInterval(intervaloVerificacao);
      intervaloVerificacao = null;
    }
  }

  async function gerarPixPlanoMercadoPago({ nome, usuario, barbearia, email, indicacao }) {
    const resposta = await fetch(PIX_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        valor: VALOR_PLANO_BARBEIRO,
        descricao: `Plano Mensal Na Regua - ${barbearia}${indicacao ? ` (Ind: ${indicacao})` : ''}`,
        email: email || (String(usuario).includes('@') ? usuario : 'barbeiro@naregua.app'),
        referencia: `plano-${String(usuario || nome || Date.now()).replace(/[^a-zA-Z0-9_-]/g, '')}-${Date.now()}`
      })
    });

    const dados = await resposta.json().catch(() => ({}));
    if (!resposta.ok) {
      throw new Error(dados.erro || dados.message || 'Não foi possível gerar o PIX no Mercado Pago.');
    }
    return dados;
  }

  async function verificarStatusPix(pagamentoId) {
    const resp = await fetch(`${PIX_STATUS_URL}?id=${encodeURIComponent(pagamentoId)}`);
    if (!resp.ok) return null;
    return resp.json().catch(() => null);
  }

  function liberarContaComoBarbeiro({ nome, usuario, barbearia, zap, indicacao, solicitacaoId }) {
    if (solicitacaoId && window.NaReguaAprovacoes?.aprovarSolicitacao) {
      window.NaReguaAprovacoes.aprovarSolicitacao(solicitacaoId);
    } else if (window.NaReguaAprovacoes?.registrarSolicitacao) {
      const reg = window.NaReguaAprovacoes.registrarSolicitacao({
        nome,
        usuario,
        barbearia,
        telefone: zap,
        indicacao,
        comprovante: 'Mercado Pago PIX (Aprovado automaticamente)'
      });
      if (reg?.solicitacao?.id && window.NaReguaAprovacoes?.aprovarSolicitacao) {
        window.NaReguaAprovacoes.aprovarSolicitacao(reg.solicitacao.id);
      }
    }

    try {
      const sessao = window.NaReguaCorpo?.obterSessao?.();
      if (sessao && window.NaReguaCorpo?.definirSessao) {
        const normalizar = (v) => String(v || '').trim().toLowerCase();
        if (normalizar(sessao.email) === normalizar(usuario) || normalizar(sessao.usuario) === normalizar(usuario)) {
          window.NaReguaCorpo.definirSessao({
            ...sessao,
            perfil: 'barbeiro',
            barbeiroId: normalizar(sessao.barbeiroId || usuario),
            barbearia
          });
        }
      }
    } catch (_) {}

    document.dispatchEvent(new CustomEvent('naregua:estado-alterado'));
    document.dispatchEvent(new CustomEvent('naregua:sessao-alterada'));
  }

  function abrirModalPixCadastroBarbeiro({ nome, usuario, barbearia, zap, email, indicacao, solicitacaoId }) {
    pararVerificacao();

    let backdrop = document.getElementById('modalPixCadastroBarbeiro');
    if (!backdrop) {
      backdrop = document.createElement('div');
      backdrop.id = 'modalPixCadastroBarbeiro';
      backdrop.className = 'modal-conta-backdrop oculto';
      document.body.appendChild(backdrop);
    }

    backdrop.innerHTML = `
      <div class="modal-conta-card" role="dialog" aria-modal="true" aria-label="Pagamento Plano Barbeiro">
        <div class="modal-conta-topo">
          <h2>Ativar Conta Barbeiro</h2>
          <button type="button" id="btnFecharPixCadX" class="btn-acao-sm btn-editar">✕</button>
        </div>
        <div id="conteudoPixCad" style="text-align:center;padding:12px 0;">
          <p style="margin:0 0 6px;opacity:0.9;">Gerando PIX no Mercado Pago...</p>
          <strong style="font-size:1.25rem;color:#4ade80;">${formatarMoeda(VALOR_PLANO_BARBEIRO)} / 30 dias</strong>
        </div>
      </div>
    `;

    backdrop.classList.remove('oculto');
    const fechar = () => {
      pararVerificacao();
      backdrop.classList.add('oculto');
    };
    backdrop.querySelector('#btnFecharPixCadX')?.addEventListener('click', fechar);
    backdrop.addEventListener('click', (ev) => {
      if (ev.target === backdrop) fechar();
    });

    gerarPixPlanoMercadoPago({ nome, usuario, barbearia, email, indicacao })
      .then((dados) => {
        if (window.NaReguaAprovacoes?.registrarSolicitacao && dados.id) {
          const reg = window.NaReguaAprovacoes.registrarSolicitacao({
            nome,
            usuario,
            barbearia,
            telefone: zap,
            indicacao,
            comprovante: `Mercado Pago PIX #${dados.id} (Pendente)${indicacao ? ` · Indicado por: ${indicacao}` : ''}`
          });
          if (reg?.solicitacao?.id) solicitacaoId = reg.solicitacao.id;
        }

        const area = backdrop.querySelector('#conteudoPixCad');
        if (!area) return;

        const imgHtml = dados.qr_code_base64
          ? `<img src="data:image/png;base64,${dados.qr_code_base64}" alt="QR Code PIX Mercado Pago" style="width:210px;height:210px;border-radius:12px;background:#fff;padding:8px;margin:8px auto;display:block;" />`
          : '';

        area.innerHTML = `
          <p style="margin:0 0 4px;font-size:0.9rem;opacity:0.9;">Barbearia: <strong>${barbearia}</strong></p>
          ${indicacao ? `<p style="margin:0 0 6px;font-size:0.82rem;color:#facc15;">Indicado por: <strong>${indicacao}</strong></p>` : ''}
          <strong style="font-size:1.35rem;color:#4ade80;display:block;margin-bottom:6px;">${formatarMoeda(VALOR_PLANO_BARBEIRO)}</strong>
          <small id="statusPixCadTexto" style="display:block;margin-bottom:8px;color:#facc15;">Aguardando pagamento... assim que pagar, sua conta vira Barbeiro automaticamente!</small>
          ${imgHtml}
          <label class="auth-campo" style="text-align:left;margin-top:10px;">
            <span>PIX Copia e Cola</span>
            <textarea id="textareaPixCad" readonly rows="3" style="width:100%;font-size:0.78rem;resize:none;padding:8px;border-radius:8px;border:1px solid var(--borda-suave);background:rgba(0,0,0,0.2);color:inherit;">${dados.qr_code || ''}</textarea>
          </label>
          <div class="conta-acoes-stack" style="margin-top:10px;">
            <button type="button" id="btnCopiarPixCad" class="auth-submit">Copiar código PIX</button>
            <button type="button" id="btnFecharPixCadBtn" class="auth-aba">Fechar e pagar depois (ficar como Cliente)</button>
          </div>
          <small style="display:block;margin-top:8px;opacity:0.72;">ID do pagamento: ${dados.id || '—'}</small>
        `;

        area.querySelector('#btnFecharPixCadBtn')?.addEventListener('click', fechar);
        area.querySelector('#btnCopiarPixCad')?.addEventListener('click', async () => {
          const btn = area.querySelector('#btnCopiarPixCad');
          try {
            await navigator.clipboard.writeText(dados.qr_code || '');
            if (btn) btn.textContent = 'Código PIX copiado!';
          } catch (_) {
            const ta = area.querySelector('#textareaPixCad');
            ta?.select();
            document.execCommand?.('copy');
            if (btn) btn.textContent = 'Código PIX copiado!';
          }
          setTimeout(() => {
            if (btn) btn.textContent = 'Copiar código PIX';
          }, 2200);
        });

        if (dados.id) {
          intervaloVerificacao = setInterval(async () => {
            const st = await verificarStatusPix(dados.id);
            if (!st) return;

            if (st.status === 'approved') {
              pararVerificacao();
              liberarContaComoBarbeiro({ nome, usuario, barbearia, zap, indicacao, solicitacaoId });
              const statusEl = backdrop.querySelector('#statusPixCadTexto');
              if (statusEl) {
                statusEl.style.color = '#4ade80';
                statusEl.innerHTML = '<strong>Pagamento aprovado!</strong> Sua conta já foi liberada como Barbeiro (30 dias).';
              }
              setTimeout(fechar, 2200);
            }
          }, 4000);
        }
      })
      .catch((erro) => {
        const area = backdrop.querySelector('#conteudoPixCad');
        if (!area) return;
        area.innerHTML = `
          <p style="color:#f87171;margin:8px 0 8px;">${erro.message || 'Erro ao gerar PIX.'}</p>
          <small style="display:block;margin-bottom:12px;opacity:0.8;">Você pode tentar novamente ou usar "Pagar depois" para criar como Cliente.</small>
          <button type="button" id="btnFecharPixCadErro" class="auth-aba">Fechar</button>
        `;
        area.querySelector('#btnFecharPixCadErro')?.addEventListener('click', fechar);
      });
  }

  function aplicarTelaCriarConta() {
    injetarEstilosFix();

    const corpo = document.getElementById('corpoApp');
    if (!corpo) return;

    limparSobrasForaDoAuth(corpo);
    if (!abaCriarContaAtiva(corpo)) return;

    const authBox = corpo.querySelector('#authBox');
    if (!authBox) return;

    corpo.querySelectorAll('.nr-cta-barbearia-box, #nrCtaLoginBox').forEach((el) => el.remove());

    const form = authBox.querySelector('#authForm');
    if (!form) return;

    esconderRestosDeComprovante(form);

    let subabas = form.querySelector('.nr-conta-subabas');
    if (!subabas) {
      subabas = document.createElement('div');
      subabas.className = 'nr-conta-subabas';
      subabas.innerHTML = `
        <span class="nr-conta-subabas-titulo" style="display:block;margin-bottom:6px;">Tipo de conta</span>
        <div class="nr-conta-subabas-grid">
          <button type="button" class="nr-conta-subaba-btn ativa" data-tipo="cliente">Cliente</button>
          <button type="button" class="nr-conta-subaba-btn" data-tipo="barbeiro">Barbeiro</button>
        </div>
      `;
      form.prepend(subabas);
    }

    let avisoPlano = form.querySelector('#nrAvisoPlanoBarbeiro');
    if (!avisoPlano) {
      avisoPlano = document.createElement('div');
      avisoPlano.id = 'nrAvisoPlanoBarbeiro';
      avisoPlano.className = 'oculto-ux';
      avisoPlano.innerHTML = `
        <strong style="color:#4ade80;display:block;font-size:0.95rem;">Plano Barbeiro · ${formatarMoeda(VALOR_PLANO_BARBEIRO)} / 30 dias</strong>
        <small style="opacity:0.88;display:block;margin-top:2px;">Pagou agora? Já entra como <strong>Barbeiro</strong> automaticamente. Se preferir pagar depois, entra como <strong>Cliente</strong> até a aprovação.</small>
      `;
      subabas.insertAdjacentElement('afterend', avisoPlano);
    } else if (avisoPlano.previousElementSibling !== subabas) {
      subabas.insertAdjacentElement('afterend', avisoPlano);
    }

    let extra = form.querySelector('#nrCamposBarbeiroExtra');
    if (!extra || !extra.querySelector('#nrIndicacaoId')) {
      if (extra) extra.remove();
      extra = document.createElement('div');
      extra.id = 'nrCamposBarbeiroExtra';
      extra.className = 'nr-barbeiro-extra oculto-ux';
      extra.innerHTML = `
        <label class="auth-campo">
          <span>Nome da barbearia *</span>
          <input id="nrBarbeariaNome" type="text" placeholder="Ex: Barbearia Na Régua" required />
        </label>

        <div class="nr-indicacao-card">
          <label class="auth-campo" style="margin:0;">
            <span>Quem te indicou? (opcional)</span>
            <input id="nrIndicacaoId" type="text" placeholder="Ex: @barbeiro ou nome da barbearia" />
          </label>
          <small>🎁 <strong>Ganhe 1 mês grátis:</strong> a cada <strong>2 indicações</strong> concluídas, você ganha 30 dias na faixa!</small>
        </div>
      `;
    }

    const btnSubmit =
      form.querySelector('#authSubmit') ||
      Array.from(form.querySelectorAll('button')).find((b) =>
        /criar conta|solicitar conta|assinar plano|pagar r\$|cadastrar|registrar/.test(texto(b))
      );

    if (btnSubmit) {
      btnSubmit.parentNode.insertBefore(extra, btnSubmit);
    }

    let wrapPagarDepois = form.querySelector('#nrWrapPagarDepois');
    if (!wrapPagarDepois && btnSubmit) {
      wrapPagarDepois = document.createElement('div');
      wrapPagarDepois.id = 'nrWrapPagarDepois';
      wrapPagarDepois.className = 'oculto-ux';
      wrapPagarDepois.innerHTML = `
        <button type="button" id="btnPagarDepoisDiscreto">Pagar depois (criar como Cliente e aguardar aprovação)</button>
      `;
      btnSubmit.insertAdjacentElement('afterend', wrapPagarDepois);
    }

    const inputBarb = extra.querySelector('#nrBarbeariaNome');
    const inputIndicacao = extra.querySelector('#nrIndicacaoId');

    const { input: inputNome } = encontrarCampo(form, /nome completo|seu nome/);
    const { input: inputUser } = encontrarCampo(form, /usuário|usuario|user/);
    const { input: inputZap, span: spanZap } = encontrarCampo(form, /whats|zap|telefone|99999/);
    const { input: inputCpf, span: spanCpf } = encontrarCampo(form, /cpf|000\.000/);

    const zapTextoOriginal = spanZap ? spanZap.dataset.nrOrig || spanZap.textContent : 'WhatsApp';
    if (spanZap && !spanZap.dataset.nrOrig) spanZap.dataset.nrOrig = spanZap.textContent;

    const cpfTextoOriginal = spanCpf ? spanCpf.dataset.nrOrig || spanCpf.textContent : 'CPF (opcional)';
    if (spanCpf && !spanCpf.dataset.nrOrig) spanCpf.dataset.nrOrig = spanCpf.textContent;

    const textoOriginalBtn = btnSubmit
      ? btnSubmit.dataset.nrOrig || btnSubmit.textContent.trim()
      : 'Criar Conta de Cliente';
    if (btnSubmit && !btnSubmit.dataset.nrOrig) btnSubmit.dataset.nrOrig = btnSubmit.textContent.trim();

    if (inputZap && !inputZap.dataset.nrMask) {
      inputZap.dataset.nrMask = '1';
      inputZap.addEventListener('input', () => {
        inputZap.value = formatarTelefone(inputZap.value);
      });
    }

    if (inputCpf && !inputCpf.dataset.nrMask) {
      inputCpf.dataset.nrMask = '1';
      inputCpf.addEventListener('input', () => {
        inputCpf.value = formatarCpf(inputCpf.value);
      });
    }

    function aplicarModo(tipo) {
      const modoBarbeiro = tipo === 'barbeiro';
      form.dataset.nrModo = modoBarbeiro ? 'barbeiro' : 'cliente';

      subabas.querySelectorAll('.nr-conta-subaba-btn').forEach((b) => {
        b.classList.toggle('ativa', b.dataset.tipo === tipo);
      });
      avisoPlano.classList.toggle('oculto-ux', !modoBarbeiro);
      extra.classList.toggle('oculto-ux', !modoBarbeiro);
      if (wrapPagarDepois) wrapPagarDepois.classList.toggle('oculto-ux', !modoBarbeiro);

      if (inputBarb) inputBarb.required = modoBarbeiro;
      if (inputZap) inputZap.required = modoBarbeiro;
      if (spanZap) spanZap.textContent = modoBarbeiro ? 'WhatsApp *' : zapTextoOriginal;

      if (inputCpf) inputCpf.required = modoBarbeiro;
      if (spanCpf) spanCpf.textContent = modoBarbeiro ? 'CPF *' : cpfTextoOriginal;

      if (btnSubmit) {
        btnSubmit.textContent = modoBarbeiro
          ? `Pagar ${formatarMoeda(VALOR_PLANO_BARBEIRO)} via PIX e Criar Conta`
          : textoOriginalBtn;
      }
    }

    if (!subabas.dataset.nrBound) {
      subabas.dataset.nrBound = '1';
      subabas.querySelectorAll('.nr-conta-subaba-btn').forEach((btn) => {
        btn.addEventListener('click', () => aplicarModo(btn.dataset.tipo));
      });
    }

    const btnPagarDepois = form.querySelector('#btnPagarDepoisDiscreto');
    if (btnPagarDepois && !btnPagarDepois.dataset.nrBound) {
      btnPagarDepois.dataset.nrBound = '1';
      btnPagarDepois.addEventListener('click', () => {
        if (!form.reportValidity()) return;
        modoPagarDepois = true;
        if (typeof form.requestSubmit === 'function') {
          form.requestSubmit(btnSubmit || undefined);
        } else {
          form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
        }
      });
    }

    aplicarModo(form.dataset.nrModo === 'barbeiro' ? 'barbeiro' : 'cliente');

    if (!form.dataset.nrSubmitBound) {
      form.dataset.nrSubmitBound = '1';
      form.addEventListener(
        'submit',
        () => {
          if (form.dataset.nrModo !== 'barbeiro') return;
          if (!form.checkValidity()) return;

          const inputEmailCadastro = form.querySelector('#authEmail');
          const inputUsuarioReal = form.querySelector('#authUsuario');
          const nome = inputNome?.value?.trim() || 'Não informado';
          const usuario =
            inputUsuarioReal?.value?.trim() ||
            inputUser?.value?.trim() ||
            inputEmailCadastro?.value?.trim() ||
            'Não informado';
          const barbearia = inputBarb?.value?.trim() || 'Não informada';
          const zap = inputZap?.value?.trim() || 'Não informado';
          const email = inputEmailCadastro?.value?.trim() || '';
          const indicacao = inputIndicacao?.value?.trim() || '';

          let solicitacaoId = null;
          if (window.NaReguaAprovacoes?.registrarSolicitacao) {
            const reg = window.NaReguaAprovacoes.registrarSolicitacao({
              nome,
              usuario,
              barbearia,
              telefone: zap,
              indicacao,
              comprovante: indicacao
                ? `Mercado Pago PIX (Pendente) · Indicado por: ${indicacao}`
                : 'Mercado Pago PIX (Pendente)'
            });
            solicitacaoId = reg?.solicitacao?.id || null;
          }

          if (modoPagarDepois) {
            modoPagarDepois = false;
            return;
          }

          abrirModalPixCadastroBarbeiro({
            nome,
            usuario,
            barbearia,
            zap,
            email,
            indicacao,
            solicitacaoId
          });
        },
        true
      );
    }
  }

  let timer = null;
  function agendar() {
    clearTimeout(timer);
    timer = setTimeout(aplicarTelaCriarConta, 80);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', agendar);
  } else {
    agendar();
  }
  document.addEventListener('click', (ev) => {
    if (ev.target?.closest('button, a')) agendar();
  });
  document.addEventListener('naregua:estado-alterado', agendar);
  document.addEventListener('naregua:sessao-alterada', agendar);
})();