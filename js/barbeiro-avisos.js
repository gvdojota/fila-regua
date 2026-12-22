(function () {
  const WHATSAPP_ADMIN = '5521976377888';

  function texto(el) {
    return (el?.textContent || '').trim().toLowerCase();
  }

  function ehVisivel(el) {
    if (!el) return false;
    if (el.classList?.contains('oculto') || el.classList?.contains('oculto-ux')) return false;
    const st = window.getComputedStyle(el);
    return st.display !== 'none' && st.visibility !== 'hidden';
  }

  function ehAbaEntrarAtiva(corpo) {
    const botoes = Array.from(corpo.querySelectorAll('button'));
    // 1º: checa qual aba principal (.auth-aba) está ativa
    const abaEntrar = botoes.find((b) => b.classList.contains('auth-aba') && texto(b) === 'entrar');
    if (abaEntrar) return abaEntrar.classList.contains('ativa');

    // 2º: fallback pelo botão de submit visível
    const btnEntrar = botoes.find((b) => ehVisivel(b) && texto(b).includes('entrar na conta'));
    const btnCriar = botoes.find(
      (b) => ehVisivel(b) && /criar conta de cliente|solicitar conta de barbeiro|cadastrar|registrar/.test(texto(b))
    );
    return Boolean(btnEntrar && !btnCriar);
  }

  function criarCtaBarbearia(corpo) {
    const cta = document.createElement('div');
    cta.className = 'nr-cta-barbearia-box';
    cta.innerHTML = `
      <strong>Quer ter o app na sua barbearia?</strong>
      <span>Crie sua conta de barbeiro, envie o comprovante e aguarde a aprovação de 30 dias.</span>
      <div class="nr-cta-acoes">
        <button type="button" class="btn-primary nr-btn-ir-barbeiro">Criar conta de barbeiro</button>
        <a
          class="nr-btn-zap-cta"
          target="_blank"
          rel="noopener noreferrer"
          href="https://wa.me/${WHATSAPP_ADMIN}?text=${encodeURIComponent('Olá GV! Quero ter o Na Régua na minha barbearia.')}"
        >
          Falar no WhatsApp
        </a>
      </div>
    `;

    cta.querySelector('.nr-btn-ir-barbeiro')?.addEventListener('click', () => {
      const abaCriar = Array.from(corpo.querySelectorAll('button')).find(
        (b) => texto(b) === 'criar conta'
      );
      if (abaCriar) abaCriar.click();

      setTimeout(() => {
        const subabaBarb = corpo.querySelector('.nr-conta-subaba-btn[data-tipo="barbeiro"]');
        if (subabaBarb) subabaBarb.click();
        corpo.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 150);
    });

    return cta;
  }

  function organizarTelaEntrar(corpo) {
    // Limpa subabas de Criar Conta
    corpo.querySelectorAll('.nr-conta-subabas').forEach((el) => el.remove());
    corpo.querySelectorAll('#nrCamposBarbeiroExtra').forEach((el) => el.classList.add('oculto-ux'));

    const btnVisitante = Array.from(corpo.querySelectorAll('button')).find(
      (b) => texto(b).includes('entrar como visitante')
    );
    const boxLogin =
      btnVisitante?.closest('.auth-box, .cartao-corpo') ||
      corpo.querySelector('.auth-box, .cartao-corpo');

    if (boxLogin && !corpo.querySelector('.nr-cta-barbearia-box')) {
      boxLogin.appendChild(criarCtaBarbearia(corpo));
    }
  }

  function organizarTelaCriarConta(corpo) {
    // Remove o card "Quer ter o app na sua barbearia?" no Criar Conta
    corpo.querySelectorAll('.nr-cta-barbearia-box').forEach((el) => el.remove());

    const form = Array.from(corpo.querySelectorAll('form')).find((f) => ehVisivel(f));
    if (!form) return;

    if (!form.querySelector('.nr-conta-subabas')) {
      const subabas = document.createElement('div');
      subabas.className = 'nr-conta-subabas';
      subabas.innerHTML = `
        <button type="button" class="nr-conta-subaba-btn ativa" data-tipo="cliente">Cliente</button>
        <button type="button" class="nr-conta-subaba-btn" data-tipo="barbeiro">Barbeiro</button>
      `;

      const extra = form.querySelector('#nrCamposBarbeiroExtra') || document.createElement('div');
      extra.id = 'nrCamposBarbeiroExtra';
      extra.className = 'nr-barbeiro-extra oculto-ux';
      if (!extra.innerHTML.trim()) {
        extra.innerHTML = `
          <input id="nrBarbeariaNome" type="text" placeholder="Nome da barbearia (obrigatório)" />
          <label for="nrComprovanteFile">Comprovante (opcional no app)</label>
          <input id="nrComprovanteFile" type="file" accept="image/*" />
        `;
      }

      const btnSubmit = Array.from(form.querySelectorAll('button')).find((b) =>
        /criar conta|solicitar conta|cadastrar|registrar/.test(texto(b))
      );

      form.prepend(subabas);
      if (btnSubmit && !extra.parentElement) {
        btnSubmit.parentNode.insertBefore(extra, btnSubmit);
      }

      const textoOriginal = btnSubmit ? btnSubmit.textContent.trim() : 'Criar Conta';

      subabas.querySelectorAll('.nr-conta-subaba-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const ehBarbeiro = btn.dataset.tipo === 'barbeiro';
          subabas.querySelectorAll('.nr-conta-subaba-btn').forEach((b) => {
            b.classList.toggle('ativa', b.dataset.tipo === btn.dataset.tipo);
          });
          extra.classList.toggle('oculto-ux', !ehBarbeiro);
          if (btnSubmit) {
            btnSubmit.textContent = ehBarbeiro ? 'Solicitar Conta de Barbeiro' : textoOriginal;
          }
        });
      });
    }
  }

  function aplicarRegrasUI() {
    const corpo = document.getElementById('corpoApp');
    if (!corpo) return;

    if (ehAbaEntrarAtiva(corpo)) {
      organizarTelaEntrar(corpo);
    } else {
      organizarTelaCriarConta(corpo);
    }
  }

  let timer = null;
  function agendar() {
    if (timer) clearTimeout(timer);
    timer = setTimeout(aplicarRegrasUI, 80);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', agendar);
  } else {
    agendar();
  }

  document.addEventListener('click', (ev) => {
    if (ev.target && ev.target.closest('button, a')) agendar();
  });
  document.addEventListener('naregua:estado-alterado', agendar);
  document.addEventListener('naregua:perfil-alterado', agendar);
  document.addEventListener('naregua:sessao-alterada', agendar);
})();