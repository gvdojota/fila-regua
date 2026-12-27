(function () {
  const CHAVE_PWA_FECHADO = 'naregua_pwa_banner_fechado_v1';
  const CHAVE_NOTIF_FECHADO = 'naregua_notif_card_fechado_v1';
  const LINK_APK = 'https://github.com/gvdojota/fila-regua/releases/download/v1.0.0/na-regua.apk';
  const DEV_FEEDBACK = 'Desenvolvido por Gustavo Davi · Quer o app na barbearia? Feedback ou suporte';
  const DEV_WHATSAPP_EXIBICAO = '(21) 97637-7888';
  const DEV_WHATSAPP_LINK =
    'https://wa.me/5521976377888?text=' +
    encodeURIComponent('Olá Gustavo Davi! Queria falar sobre o app Na Régua (barbearia / feedback / suporte):');

  const ua = navigator.userAgent || '';
  const ehAndroid = /android/i.test(ua);
  const ehIOS = /iphone|ipad|ipod/i.test(ua);
  const emStandalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    window.navigator.standalone === true;

  let deferredPrompt = null;

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    document.dispatchEvent(new CustomEvent('naregua:pwa-pronto'));
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    document.getElementById('nrPwaBanner')?.remove();
  });

  async function acionarInstalacaoPwa() {
    if (!deferredPrompt) return false;
    const promptAtual = deferredPrompt;
    deferredPrompt = null;
    try {
      promptAtual.prompt();
      const escolha = await promptAtual.userChoice;
      return escolha?.outcome === 'accepted';
    } catch (_) {
      return false;
    }
  }

  window.NaReguaPWA = {
    podeInstalar: () => Boolean(deferredPrompt),
    instalar: acionarInstalacaoPwa
  };

  function iconeWhatsappSvg() {
    return `
      <svg class="nr-zap-icon" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
        <path fill="currentColor" d="M20.52 3.48A11.82 11.82 0 0 0 12.07 0C5.5 0 .16 5.34.16 11.91c0 2.1.55 4.15 1.6 5.96L0 24l6.3-1.65a11.86 11.86 0 0 0 5.77 1.47h.01c6.57 0 11.91-5.34 11.91-11.91 0-3.18-1.24-6.17-3.47-8.43zm-8.45 18.33h-.01a9.87 9.87 0 0 1-5.03-1.38l-.36-.21-3.74.98 1-3.65-.24-.37a9.85 9.85 0 0 1-1.51-5.27c0-5.45 4.44-9.89 9.9-9.89 2.64 0 5.12 1.03 6.99 2.9a9.83 9.83 0 0 1 2.89 7c0 5.45-4.44 9.89-9.88 9.89zm5.42-7.4c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.95 1.17-.17.2-.35.22-.65.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.49-1.77-1.66-2.07-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.07-.15-.67-1.61-.92-2.21-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48 0 1.46 1.07 2.88 1.22 3.08.15.2 2.1 3.2 5.08 4.49.71.31 1.26.49 1.69.63.71.23 1.36.2 1.87.12.57-.09 1.76-.72 2.01-1.41.25-.69.25-1.29.17-1.41-.07-.12-.27-.2-.57-.35z"/>
      </svg>
    `;
  }

  function montarBannerPwa() {
    if (emStandalone) return;
    if (localStorage.getItem(CHAVE_PWA_FECHADO) === '1') return;
    if (document.getElementById('nrPwaBanner')) return;

    const topo = document.getElementById('topoApp');
    if (!topo) return;

    const subtexto = ehAndroid
      ? 'Baixe o APK direto no Android'
      : ehIOS
        ? 'No iPhone: adicione à Tela de Início'
        : 'Acesso rápido e alertas da fila';

    const textoBotao = ehAndroid
      ? 'Baixar APK'
      : ehIOS
        ? 'Como instalar'
        : 'Instalar';

    const banner = document.createElement('div');
    banner.id = 'nrPwaBanner';
    banner.className = 'nr-pwa-banner';
    banner.innerHTML = `
      <div class="nr-pwa-info">
        <img src="./img/logo.jpeg" alt="Na Régua" onerror="this.style.display='none'" />
        <div>
          <strong>Instale o Na Régua</strong>
          <span>${subtexto}</span>
        </div>
      </div>
      <div class="nr-pwa-acoes">
        <button type="button" id="nrBtnInstalarPwa" class="nr-pwa-btn">${textoBotao}</button>
        <button type="button" id="nrBtnFecharPwa" class="nr-pwa-fechar" aria-label="Fechar">✕</button>
      </div>
    `;

    topo.parentNode.insertBefore(banner, topo);

    banner.querySelector('#nrBtnFecharPwa')?.addEventListener('click', () => {
      localStorage.setItem(CHAVE_PWA_FECHADO, '1');
      banner.remove();
    });

    banner.querySelector('#nrBtnInstalarPwa')?.addEventListener('click', async () => {
      if (ehAndroid) {
        const instalou = await acionarInstalacaoPwa();
        if (instalou) {
          banner.remove();
          return;
        }
        const a = document.createElement('a');
        a.href = LINK_APK;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.download = 'na-regua.apk';
        document.body.appendChild(a);
        a.click();
        a.remove();
        return;
      }

      if (ehIOS) {
        alert(
          'No iPhone (Safari):\n1. Toque no botão Compartilhar (quadrado com seta para cima).\n2. Role e toque em "Adicionar à Tela de Início".\n3. Confirme em "Adicionar".'
        );
        return;
      }

      const instalou = await acionarInstalacaoPwa();
      if (instalou) {
        banner.remove();
      } else {
        alert('No telemóvel: toque nos 3 pontos do navegador (ou Compartilhar no iPhone) e escolha "Adicionar à Tela de Início".');
      }
    });
  }

  function montarTicker() {
    if (document.getElementById('nrTickerWrap')) return;
    const topo = document.getElementById('topoApp');
    if (!topo) return;

    const wrap = document.createElement('div');
    wrap.id = 'nrTickerWrap';
    wrap.className = 'nr-ticker-wrap';
    wrap.innerHTML = `<div id="nrTickerTrack" class="nr-ticker-track"></div>`;
    topo.parentNode.insertBefore(wrap, topo.nextSibling);
    atualizarTicker();
  }

  function atualizarTicker() {
    const track = document.getElementById('nrTickerTrack');
    if (!track) return;
    let total = 0;
    try {
      const fila = window.NaReguaDB?.lerCacheLocal
        ? window.NaReguaDB.lerCacheLocal('naregua_fila_v2', [])
        : JSON.parse(localStorage.getItem('naregua_fila_v2') || '[]');
      total = Array.isArray(fila) ? fila.length : 0;
    } catch (_) {}
    track.textContent = `✂️ Na Régua · Fila em tempo real: ${total} cliente(s) a aguardar  •  🎁 Indique um amigo e ganhe desconto no próximo corte  •  ⚡ Ative as notificações para ser avisado na sua vez!`;
  }

  function montarCardNotif() {
    if (localStorage.getItem(CHAVE_NOTIF_FECHADO) === '1') return;
    if (!('Notification' in window) || Notification.permission !== 'default') return;
    if (document.getElementById('nrNotifBackdrop')) return;

    const backdrop = document.createElement('div');
    backdrop.id = 'nrNotifBackdrop';
    backdrop.className = 'nr-notif-backdrop';
    backdrop.innerHTML = `
      <div class="nr-notif-card" role="dialog" aria-modal="true" aria-label="Ativar notificações">
        <div class="nr-notif-topo">
          <img src="./img/logo.jpeg" alt="Na Régua" onerror="this.style.display='none'" />
          <div>
            <strong>Alertas da fila em tempo real</strong>
            <span>Avisamos quando for o próximo e na sua vez.</span>
          </div>
          <button type="button" id="nrNotifFechar" class="nr-notif-x" aria-label="Fechar">✕</button>
        </div>
        <button type="button" id="nrNotifAceitar" class="nr-notif-btn">Receber notificações</button>
      </div>
    `;
    document.body.appendChild(backdrop);

    const fechar = () => {
      localStorage.setItem(CHAVE_NOTIF_FECHADO, '1');
      backdrop.remove();
    };

    backdrop.querySelector('#nrNotifFechar')?.addEventListener('click', fechar);
    backdrop.addEventListener('click', (ev) => {
      if (ev.target === backdrop) fechar();
    });

    backdrop.querySelector('#nrNotifAceitar')?.addEventListener('click', async () => {
      try {
        await Notification.requestPermission();
      } catch (_) {}
      fechar();
    });
  }

  function montarDrawer() {
    if (document.getElementById('nrDrawerPanel')) return;

    const backdrop = document.createElement('div');
    backdrop.id = 'nrDrawerBackdrop';
    backdrop.className = 'nr-drawer-backdrop oculto-ux';
    document.body.appendChild(backdrop);

    const panel = document.createElement('aside');
    panel.id = 'nrDrawerPanel';
    panel.className = 'nr-drawer-panel oculto-ux';
    panel.innerHTML = `
      <div class="nr-drawer-topo">
        <strong style="color:var(--destaque);">Na Régua · Menu</strong>
        <button type="button" id="nrDrawerFechar" class="nr-pwa-fechar" aria-label="Fechar">✕</button>
      </div>
      <button type="button" class="nr-drawer-item" data-acao="inicio">🏠 Início / Fila</button>
      <button type="button" class="nr-drawer-item" data-acao="inbox">📥 Caixa de entrada</button>
      <button type="button" class="nr-drawer-item" data-acao="config">⚙️ Configuração & Temas</button>
      <button type="button" class="nr-drawer-item" data-acao="conta">👤 Minha Conta</button>
      <button type="button" class="nr-drawer-item" data-acao="sair" style="color:#fca5a5;">🚪 Sair</button>
    `;
    document.body.appendChild(panel);

    const fechar = () => {
      backdrop.classList.add('oculto-ux');
      panel.classList.add('oculto-ux');
    };
    const abrir = () => {
      backdrop.classList.remove('oculto-ux');
      panel.classList.remove('oculto-ux');
    };

    window.NaReguaAbrirDrawer = abrir;
    window.NaReguaFecharDrawer = fechar;

    backdrop.addEventListener('click', fechar);
    panel.querySelector('#nrDrawerFechar')?.addEventListener('click', fechar);

    panel.querySelectorAll('.nr-drawer-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        const acao = btn.dataset.acao;
        fechar();
        const sessao = window.NaReguaCorpo?.obterSessao?.();
        if (acao === 'inicio') {
          const aba =
            sessao?.perfil === 'admin'
              ? 'aba-admin'
              : sessao?.perfil === 'barbeiro'
                ? 'aba-barbeiro'
                : 'aba-cliente';
          window.NaReguaRodape?.ativarAba?.(aba);
        } else if (acao === 'inbox') {
          window.NaReguaCorpo?.marcarCaixaLida?.();
          window.NaReguaRodape?.ativarAba?.('aba-inbox');
        } else if (acao === 'config') {
          window.NaReguaRodape?.ativarAba?.('aba-config');
        } else if (acao === 'conta') {
          window.NaReguaCorpo?.abrirContaModal?.();
        } else if (acao === 'sair') {
          window.NaReguaAuth?.sairAdmin?.().catch(() => {});
          window.NaReguaCorpo?.sair?.();
        }
      });
    });
  }

  function montarCardsPromoCliente() {
    const abaCliente = document.getElementById('aba-cliente');
    if (!abaCliente) return;

    const sessao = window.NaReguaCorpo?.obterSessao?.();
    const existente = abaCliente.querySelector('.nr-promo-grid');
    if (!sessao || sessao.perfil !== 'cliente') {
      existente?.remove();
      return;
    }
    if (existente) return;

    const grid = document.createElement('div');
    grid.className = 'nr-promo-grid';
    grid.innerHTML = `
      <div class="nr-promo-card">
        <strong>🎁 Indique e Ganhe</strong>
        <span>Traga um amigo e ganhe desconto</span>
      </div>
      <div class="nr-promo-card">
        <strong>✂️ Fidelidade Na Régua</strong>
        <span>A cada 5 cortes, vantagens VIP</span>
      </div>
    `;
    abaCliente.prepend(grid);
  }

  function configurarRodapeAutoRetratil(footerApp, ativo) {
    if (!footerApp) return;
    if (!ativo) {
      footerApp.classList.remove('nr-rodape-auto', 'nr-rodape-oculto');
      return;
    }

    footerApp.classList.add('nr-rodape-auto');
    if (footerApp.dataset.nrAutoBound === '1') return;
    footerApp.dataset.nrAutoBound = '1';

    let ultimoY = window.scrollY || 0;
    const limiar = 10;

    const aoRolar = () => {
      if (!footerApp.classList.contains('nr-rodape-auto')) return;
      const atualY = Math.max(0, window.scrollY || 0);
      const delta = atualY - ultimoY;

      if (atualY <= 24) {
        footerApp.classList.remove('nr-rodape-oculto');
      } else if (delta > limiar) {
        footerApp.classList.add('nr-rodape-oculto');
      } else if (delta < -limiar) {
        footerApp.classList.remove('nr-rodape-oculto');
      }
      ultimoY = atualY;
    };

    window.addEventListener('scroll', aoRolar, { passive: true });
    document.addEventListener('focusin', (ev) => {
      if (ev.target && ev.target.matches('input, select, textarea')) {
        footerApp.classList.add('nr-rodape-oculto');
        setTimeout(() => {
          ev.target.scrollIntoView({ block: 'center', behavior: 'smooth' });
        }, 80);
      }
    });
    document.addEventListener('focusout', () => {
      setTimeout(() => {
        if ((window.scrollY || 0) < 120) {
          footerApp.classList.remove('nr-rodape-oculto');
        }
      }, 150);
    });
  }

  function montarFooterDev() {
    const footerApp = document.getElementById('rodapeApp') || document.getElementById('slot-footer');
    const sessao = window.NaReguaCorpo?.obterSessao?.();
    const temBarraAbas = Boolean(sessao && footerApp && footerApp.querySelector('.rodape-nav'));

    let devFooter = document.getElementById('nrDevFooter');
    if (!devFooter) {
      devFooter = document.createElement('div');
      devFooter.id = 'nrDevFooter';
      devFooter.className = 'nr-dev-footer';
      devFooter.innerHTML = `
        <div class="nr-dev-footer-inner">
          <span class="nr-dev-texto">
            ${DEV_FEEDBACK}
          </span>
          <a
            href="${DEV_WHATSAPP_LINK}"
            target="_blank"
            rel="noopener noreferrer"
            class="nr-dev-zap-btn"
            aria-label="Falar com Gustavo Davi no WhatsApp ${DEV_WHATSAPP_EXIBICAO}"
          >
            ${iconeWhatsappSvg()}
            <span>${DEV_WHATSAPP_EXIBICAO}</span>
          </a>
        </div>
      `;
    }

    const main = document.getElementById('corpoApp') || document.getElementById('slot-corpo');
    devFooter.classList.remove('com-barra-abas');
    if (main && devFooter.parentNode !== main) {
      main.appendChild(devFooter);
    } else if (!main && devFooter.parentNode !== document.body) {
      document.body.appendChild(devFooter);
    }

    document.body.classList.toggle('nr-com-footer-fixo', temBarraAbas);
    configurarRodapeAutoRetratil(footerApp, temBarraAbas);
  }

  window.NaReguaUX = {
    montarBannerPwa,
    atualizarTicker,
    montarCardsPromoCliente,
    montarFooterDev
  };

  function iniciar() {
    montarBannerPwa();
    montarTicker();
    montarDrawer();
    montarCardsPromoCliente();
    montarFooterDev();
    setTimeout(montarCardNotif, 1500);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', iniciar);
  } else {
    iniciar();
  }

  document.addEventListener('naregua:fila-alterada', atualizarTicker);
  document.addEventListener('naregua:estado-alterado', () => {
    atualizarTicker();
    montarCardsPromoCliente();
    montarFooterDev();
  });
  document.addEventListener('naregua:sessao-alterada', () => {
    atualizarTicker();
    montarCardsPromoCliente();
    setTimeout(montarFooterDev, 0);
  });
  document.addEventListener('naregua:perfil-alterado', () => {
    setTimeout(montarFooterDev, 0);
  });
})();