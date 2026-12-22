(function () {
  function texto(el) {
    return (el?.textContent || '').trim().toLowerCase();
  }

  function abaEntrarAtiva(corpo) {
    const botoes = Array.from(corpo.querySelectorAll('button'));
    const abaEntrar = botoes.find((b) => b.classList.contains('auth-aba') && texto(b) === 'entrar');
    if (abaEntrar) return abaEntrar.classList.contains('ativa');
    return Boolean(
      botoes.find((b) => texto(b).includes('entrar na conta')) &&
      !botoes.find((b) => /criar conta de cliente|solicitar conta de barbeiro/.test(texto(b)))
    );
  }

  function garantirOrdemBotoes(boxLogin) {
    const todos = Array.from(boxLogin.querySelectorAll('button, a'));
    const btnEntrar = todos.find((el) => texto(el).includes('entrar na conta'));
    const btnVisitante = todos.find((el) => texto(el).includes('entrar como visitante'));
    if (!btnEntrar || !btnVisitante) return;

    const blocoEntrar = btnEntrar.closest('.campo, .form-group, .auth-actions') || btnEntrar;
    const blocoVisitante = btnVisitante.closest('.campo, .form-group, .auth-actions') || btnVisitante;
    if (!blocoEntrar.parentElement || blocoEntrar.parentElement !== blocoVisitante.parentElement) return;

    const container = blocoEntrar.parentElement;
    const irmaos = Array.from(container.children);
    const idxEntrar = irmaos.indexOf(blocoEntrar);
    const idxVisitante = irmaos.indexOf(blocoVisitante);

    if (idxVisitante > idxEntrar) {
      const separadorOu = irmaos.slice(idxEntrar + 1, idxVisitante).find((el) => {
        const t = texto(el);
        return t === 'ou' || (t.length <= 4 && t.includes('ou'));
      });
      if (separadorOu && separadorOu.parentElement === container) {
        blocoEntrar.insertAdjacentElement('afterend', separadorOu);
        separadorOu.insertAdjacentElement('afterend', blocoVisitante);
      } else {
        blocoEntrar.insertAdjacentElement('afterend', blocoVisitante);
      }
    }
  }

  function aplicarTelaEntrar() {
    const corpo = document.getElementById('corpoApp');
    if (!corpo || !abaEntrarAtiva(corpo)) return;

    corpo.querySelectorAll('.nr-conta-subabas').forEach((el) => el.remove());
    corpo.querySelectorAll('#nrCamposBarbeiroExtra').forEach((el) => el.classList.add('oculto-ux'));

    const btnVisitante = Array.from(corpo.querySelectorAll('button')).find((b) =>
      texto(b).includes('entrar como visitante')
    );
    const boxLogin =
      btnVisitante?.closest('.auth-box, .cartao-corpo') ||
      corpo.querySelector('.auth-box, .cartao-corpo');

    if (!boxLogin) return;

    boxLogin.querySelectorAll('.nr-cta-barbearia-box, #nrCtaLoginBox').forEach((el) => el.remove());
    garantirOrdemBotoes(boxLogin);

    if (boxLogin.querySelector('#nrLinkBarbeiroLogin')) return;

    const wrap = document.createElement('div');
    wrap.id = 'nrLinkBarbeiroLogin';
    wrap.style.cssText =
      'margin-top:14px;padding-top:12px;border-top:1px solid rgba(255,255,255,0.08);text-align:center;font-size:0.82rem;color:var(--texto-secundario,#9cb5aa);display:flex;align-items:center;justify-content:center;gap:6px;flex-wrap:wrap;';
    wrap.innerHTML = `
      <span>É dono de barbearia?</span>
      <button
        type="button"
        class="nr-btn-ir-barbeiro"
        style="background:transparent;border:0;color:var(--destaque,#e5c158);font-size:0.82rem;font-weight:700;cursor:pointer;text-decoration:underline;text-underline-offset:3px;padding:0;"
      >
        Criar conta de barbeiro →
      </button>
    `;

    wrap.querySelector('.nr-btn-ir-barbeiro')?.addEventListener('click', () => {
      const abaCriar = Array.from(corpo.querySelectorAll('button')).find(
        (b) => texto(b) === 'criar conta'
      );
      if (abaCriar) abaCriar.click();

      setTimeout(() => {
        const subabaBarb = corpo.querySelector('.nr-conta-subaba-btn[data-tipo="barbeiro"]');
        if (subabaBarb) subabaBarb.click();
      }, 160);
    });

    boxLogin.appendChild(wrap);
  }

  let timer = null;
  function agendar() {
    clearTimeout(timer);
    timer = setTimeout(aplicarTelaEntrar, 80);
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