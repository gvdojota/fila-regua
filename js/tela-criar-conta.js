(function () {
  const WHATSAPP_ADMIN = '5521976377888';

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

  function abaCriarContaAtiva(corpo) {
    const authBox = corpo.querySelector('#authBox');
    if (!authBox || authBox.classList.contains('oculto')) return false;
    if (window.getComputedStyle(authBox).display === 'none') return false;

    const botoes = Array.from(authBox.querySelectorAll('button'));
    const abaCriar = botoes.find((b) => b.classList.contains('auth-aba') && texto(b) === 'criar conta');
    if (abaCriar) return abaCriar.classList.contains('ativa');
    return Boolean(
      botoes.find((b) => /criar conta de cliente|solicitar conta de barbeiro/.test(texto(b)))
    );
  }

  function encontrarCampo(form, regex) {
    const inputs = Array.from(form.querySelectorAll('input'));
    for (const input of inputs) {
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
    corpo.querySelectorAll('.nr-conta-subabas, #nrCamposBarbeiroExtra').forEach((el) => {
      if (!authBox || !authBox.contains(el)) {
        el.remove();
      }
    });
  }

  function aplicarTelaCriarConta() {
    const corpo = document.getElementById('corpoApp');
    if (!corpo) return;

    limparSobrasForaDoAuth(corpo);
    if (!abaCriarContaAtiva(corpo)) return;

    const authBox = corpo.querySelector('#authBox');
    if (!authBox) return;

    corpo.querySelectorAll('.nr-cta-barbearia-box, #nrCtaLoginBox').forEach((el) => el.remove());

    const form = authBox.querySelector('#authForm');
    if (!form) return;

    let subabas = form.querySelector('.nr-conta-subabas');
    const jaMontado = Boolean(subabas);

    if (!jaMontado) {
      subabas = document.createElement('div');
      subabas.className = 'nr-conta-subabas';
      subabas.innerHTML = `
        <span class="nr-conta-subabas-titulo">Tipo de conta</span>
        <div class="nr-conta-subabas-grid">
          <button type="button" class="nr-conta-subaba-btn ativa" data-tipo="cliente">Cliente</button>
          <button type="button" class="nr-conta-subaba-btn" data-tipo="barbeiro">Barbeiro</button>
        </div>
      `;
    }

    const extra = form.querySelector('#nrCamposBarbeiroExtra') || document.createElement('div');
    extra.id = 'nrCamposBarbeiroExtra';
    extra.className = 'nr-barbeiro-extra oculto-ux';
    if (!extra.dataset.nrInit) {
      extra.dataset.nrInit = '1';
      extra.innerHTML = `
        <label class="auth-campo">
          <span>Nome da barbearia *</span>
          <input id="nrBarbeariaNome" type="text" placeholder="Ex: Barbearia Na Régua" />
        </label>

        <label class="auth-campo">
          <span>ID de indicação (opcional)</span>
          <input id="nrIndicacaoId" type="text" placeholder="Ex: @barbeiro ou código" />
        </label>

        <div class="auth-campo">
          <span>Comprovante (obrigatório para aprovação) *</span>
          <label class="nr-file-btn" for="nrComprovanteFile">
            <span class="nr-file-icone" aria-hidden="true">📎</span>
            <span id="nrComprovanteNome">Anexar comprovante (imagem)</span>
          </label>
          <input id="nrComprovanteFile" class="nr-file-input-oculto" type="file" accept="image/*" />
          <img id="nrComprovantePreview" class="nr-comprovante-preview" alt="Pré-visualização do comprovante" />
        </div>
      `;
    }

    const btnSubmit = Array.from(form.querySelectorAll('button')).find((b) =>
      /criar conta|solicitar conta|cadastrar|registrar/.test(texto(b))
    );

    if (!jaMontado) {
      form.prepend(subabas);
      if (btnSubmit && !extra.parentElement) {
        btnSubmit.parentNode.insertBefore(extra, btnSubmit);
      }
    }

    const inputBarb = extra.querySelector('#nrBarbeariaNome');
    const inputIndicacao = extra.querySelector('#nrIndicacaoId');
    const inputComp = extra.querySelector('#nrComprovanteFile');
    const spanCompNome = extra.querySelector('#nrComprovanteNome');
    const imgPreview = extra.querySelector('#nrComprovantePreview');

    const { input: inputNome } = encontrarCampo(form, /nome completo|seu nome/);
    const { input: inputUser } = encontrarCampo(form, /usuário|usuario|user|email/);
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

    let ultimoPreviewUrl = form.dataset.nrPreviewUrl || '';
    function limparComprovante() {
      if (inputComp) inputComp.value = '';
      if (spanCompNome) spanCompNome.textContent = 'Anexar comprovante (imagem)';
      if (ultimoPreviewUrl) {
        URL.revokeObjectURL(ultimoPreviewUrl);
        ultimoPreviewUrl = '';
        form.dataset.nrPreviewUrl = '';
      }
      if (imgPreview) {
        imgPreview.style.display = 'none';
        imgPreview.removeAttribute('src');
      }
    }

    if (inputComp && !inputComp.dataset.nrBound) {
      inputComp.dataset.nrBound = '1';
      inputComp.addEventListener('change', () => {
        const arq = inputComp.files?.[0];
        limparComprovante();
        if (!arq) return;

        if (spanCompNome) spanCompNome.textContent = arq.name;
        if (imgPreview && arq.type.startsWith('image/')) {
          ultimoPreviewUrl = URL.createObjectURL(arq);
          form.dataset.nrPreviewUrl = ultimoPreviewUrl;
          imgPreview.src = ultimoPreviewUrl;
          imgPreview.style.display = 'block';
        }
      });
    }

    function aplicarModo(tipo) {
      const modoBarbeiro = tipo === 'barbeiro';
      form.dataset.nrModo = modoBarbeiro ? 'barbeiro' : 'cliente';

      subabas.querySelectorAll('.nr-conta-subaba-btn').forEach((b) => {
        b.classList.toggle('ativa', b.dataset.tipo === tipo);
      });
      extra.classList.toggle('oculto-ux', !modoBarbeiro);

      if (inputBarb) inputBarb.required = modoBarbeiro;
      if (inputComp) inputComp.required = modoBarbeiro;

      if (inputZap) inputZap.required = modoBarbeiro;
      if (spanZap) spanZap.textContent = modoBarbeiro ? 'WhatsApp *' : zapTextoOriginal;

      if (inputCpf) inputCpf.required = modoBarbeiro;
      if (spanCpf) spanCpf.textContent = modoBarbeiro ? 'CPF *' : cpfTextoOriginal;

      if (!modoBarbeiro) limparComprovante();

      if (btnSubmit) {
        btnSubmit.textContent = modoBarbeiro ? 'Solicitar Conta de Barbeiro' : textoOriginalBtn;
      }
    }

    if (!subabas.dataset.nrBound) {
      subabas.dataset.nrBound = '1';
      subabas.querySelectorAll('.nr-conta-subaba-btn').forEach((btn) => {
        btn.addEventListener('click', () => aplicarModo(btn.dataset.tipo));
      });
    }

    aplicarModo(form.dataset.nrModo === 'barbeiro' ? 'barbeiro' : 'cliente');

    if (!form.dataset.nrSubmitBound) {
      form.dataset.nrSubmitBound = '1';
      form.addEventListener('submit', (ev) => {
        if (form.dataset.nrModo !== 'barbeiro') return;
        if (ev.defaultPrevented || !form.checkValidity()) return;

        const inputEmailCadastro = form.querySelector('#authEmail');
        const nome = inputNome?.value?.trim() || 'Não informado';
        const usuario =
          (inputEmailCadastro?.value?.trim() || inputUser?.value?.trim()) || 'Não informado';
        const barbearia = inputBarb?.value?.trim() || 'Não informada';
        const zap = inputZap?.value?.trim() || 'Não informado';
        const cpf = inputCpf?.value?.trim() || 'Não informado';
        const indicacao = inputIndicacao?.value?.trim() || 'Nenhuma';
        const comprovante = inputComp?.files?.[0]?.name || '';

        if (window.NaReguaAprovacoes?.registrarSolicitacao) {
          window.NaReguaAprovacoes.registrarSolicitacao({
            nome,
            usuario,
            barbearia,
            telefone: zap,
            comprovante
          });
        }

        const msg = [
          'Olá GV! Acabei de solicitar minha conta de *Barbeiro* no Na Régua e aguardo aprovação:',
          `• Nome: ${nome}`,
          `• Usuário/E-mail: ${usuario}`,
          `• Barbearia: ${barbearia}`,
          `• WhatsApp: ${zap}`,
          `• CPF: ${cpf}`,
          `• Indicação: ${indicacao}`
        ].join('\n');

        const erroAntes = (document.getElementById('authErro')?.textContent || '').trim();
        setTimeout(() => {
          const authAtual = document.getElementById('authBox');
          const erroDepois = (document.getElementById('authErro')?.textContent || '').trim();
          if (!authAtual || authAtual.classList.contains('oculto')) return;
          if (erroDepois && erroDepois !== erroAntes) return;
          window.open(
            `https://wa.me/${WHATSAPP_ADMIN}?text=${encodeURIComponent(msg)}`,
            '_blank',
            'noopener,noreferrer'
          );
        }, 700);
      });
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