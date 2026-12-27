(function () {
  const D = window.NaReguaCorpoDados;
  const M = window.NaReguaCorpoModais;
  if (!D || !M) return;

  function garantirEstruturaCorpo() {
    const main = document.getElementById('corpoApp') || document.getElementById('slot-corpo');
    if (!main) return null;

    let authBox = document.getElementById('authBox');
    if (!authBox) {
      authBox = document.createElement('section');
      authBox.id = 'authBox';
      authBox.className = 'auth-box cartao-corpo';
      authBox.innerHTML = `
        <h2>Bem-vindo ao Na Régua</h2>
        <p>Entre na sua conta para acompanhar a fila, agilizar o check-in ou continuar como visitante.</p>
        <div class="auth-abas" role="tablist">
          <button type="button" class="auth-aba ativa" data-modo="login">Entrar</button>
          <button type="button" class="auth-aba" data-modo="cadastro">Criar Conta</button>
        </div>
        <form id="authForm" class="auth-form" novalidate>
          <div id="camposCadastro" class="auth-form oculto">
            <label class="auth-campo"><span>Nome completo</span><input type="text" id="authNome" autocomplete="name" placeholder="Seu nome completo" /></label>
            <label class="auth-campo"><span>WhatsApp</span><input type="tel" id="authWhatsapp" autocomplete="tel" placeholder="(21) 99999-9999" /></label>
            <label class="auth-campo"><span>E-mail</span><input type="email" id="authEmail" required autocomplete="email" placeholder="voce@email.com" /></label>
            <label class="auth-campo"><span>CPF (opcional)</span><input type="text" id="authCpf" inputmode="numeric" placeholder="000.000.000-00" /></label>
          </div>
          <label class="auth-campo"><span>E-mail ou utilizador</span><input type="text" id="authUsuario" autocomplete="username" required placeholder="ex: gustavodavijj@gmail.com" /></label>
          <label class="auth-campo">
            <span>Senha</span>
            <div class="auth-senha-wrap">
              <input type="password" id="authSenha" autocomplete="current-password" required placeholder="A sua senha" />
              <button type="button" id="btnToggleSenha" class="auth-olho" aria-label="Mostrar senha">👁</button>
            </div>
          </label>
          <button type="button" id="btnEsqueciSenha" class="auth-link-btn">Esqueci a minha senha</button>
          <div id="authErro" class="auth-erro" aria-live="polite"></div>
          <button type="submit" id="authSubmit" class="auth-submit">Entrar na Conta</button>
        </form>
        <div class="auth-divisor">OU</div>
        <button type="button" id="btnVisitante" class="auth-visitante-btn">Entrar como Visitante</button>
      `;
      main.appendChild(authBox);
      ligarEventosAuth();
    }

    Object.entries(D.CONTEUDO_PERFIL).forEach(([id, info]) => {
      let sec = document.getElementById(id);
      if (!sec) {
        sec = document.createElement('section');
        sec.id = id;
        sec.className = 'secao-perfil oculto';
        main.appendChild(sec);
      } else {
        sec.classList.add('secao-perfil');
      }
      if (sec.dataset.pronto !== '1') {
        sec.dataset.pronto = '1';
        sec.innerHTML = `<article class="cartao-corpo"><h2>${info.titulo}</h2><p>${info.descricao}</p></article>`;
      }
    });

    return main;
  }

  function definirSessao(sessao, opts = {}) {
    const syncAuth = opts.syncAuth !== false;
    if (sessao) D.salvarJson(D.chaves.sessaoAtiva, D.removerSenhaDaConta(sessao));
    else {
      try {
        localStorage.removeItem(D.chaves.sessaoAtiva);
        const auth = D.obterAuthFirebase();
        if (syncAuth && auth?.currentUser) auth.signOut().catch(() => {});
      } catch (_) {}
    }

    if (sessao && sessao.perfil === 'cliente' && !sessao.visitante) {
      const temIdNaUrl = /[?&#](id|barbearia|barbeiro)=/i.test(window.location.href);
      if (!temIdNaUrl) {
        window.NaReguaEscolhaId?.marcarExigir?.(true);
      }
      window.NaReguaCliente?.definirCatalogo?.('checkin');
    }

    const perfil = sessao?.perfil || 'cliente';
    window.NaReguaPerfis?.definirPerfil?.(perfil);
    document.dispatchEvent(new CustomEvent(D.eventoSessao, { detail: { sessao } }));
    aplicarEstadoTela();
    window.NaReguaCabecalho?.renderizar?.();
    window.NaReguaRodape?.renderizar?.();
    window.NaReguaCliente?.renderizar?.();
    window.NaReguaBarbeiro?.renderizar?.();
    window.NaReguaAdmin?.renderizar?.();
    M.renderizarPaineisComuns();
  }

  function ligarEventosAuth() {
    const form = document.getElementById('authForm');
    if (!form || form.dataset.pronto === '1') return;
    form.dataset.pronto = '1';

    let modo = 'login';
    const abas = document.querySelectorAll('.auth-aba');
    const camposCadastro = document.getElementById('camposCadastro');
    const btnEsqueci = document.getElementById('btnEsqueciSenha');
    const submitBtn = document.getElementById('authSubmit');
    const erroEl = document.getElementById('authErro');
    const usuarioInputEl = document.getElementById('authUsuario');
    const usuarioLabel = usuarioInputEl?.closest('.auth-campo');
    const senhaInputEl = document.getElementById('authSenha');

    const emailInputCadastro = document.getElementById('authEmail');
    if (emailInputCadastro) emailInputCadastro.required = true;

    abas.forEach((btn) => {
      btn.addEventListener('click', () => {
        modo = btn.dataset.modo;
        const ehCadastro = modo === 'cadastro';

        abas.forEach((b) => b.classList.toggle('ativa', b === btn));
        camposCadastro?.classList.toggle('oculto', !ehCadastro);
        btnEsqueci?.classList.toggle('oculto', ehCadastro);

        if (usuarioLabel) usuarioLabel.classList.toggle('oculto', ehCadastro);
        if (usuarioInputEl) {
          usuarioInputEl.required = !ehCadastro;
          if (ehCadastro) usuarioInputEl.value = '';
          usuarioInputEl.autocomplete = ehCadastro ? 'off' : 'username';
        }
        if (senhaInputEl) {
          senhaInputEl.autocomplete = ehCadastro ? 'new-password' : 'current-password';
          if (ehCadastro) senhaInputEl.value = '';
        }

        submitBtn.textContent = ehCadastro ? 'Criar Conta de Cliente' : 'Entrar na Conta';
        if (erroEl) erroEl.textContent = '';
      });
    });

    document.getElementById('btnToggleSenha')?.addEventListener('click', () => {
      const input = document.getElementById('authSenha');
      if (!input) return;
      input.type = input.type === 'password' ? 'text' : 'password';
    });

    btnEsqueci?.addEventListener('click', M.abrirModalEsqueciSenha);

    document.getElementById('btnVisitante')?.addEventListener('click', () => {
      definirSessao({
        id: `visitante-${Date.now()}`,
        nome: 'Visitante',
        usuario: 'visitante',
        perfil: 'cliente',
        barbeiroId: null,
        visitante: true
      });
    });

    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const nome = document.getElementById('authNome')?.value.trim() || '';
      const whatsapp = document.getElementById('authWhatsapp')?.value.trim() || '';
      const email = D.normalizarEmail(document.getElementById('authEmail')?.value);
      const cpf = document.getElementById('authCpf')?.value.trim() || '';
      const usuarioInput =
        modo === 'cadastro'
          ? (email ? email.split('@')[0] : '')
          : (document.getElementById('authUsuario')?.value.trim() || '');
      const usuario = D.normalizarUsuario(usuarioInput);
      const senha = String(document.getElementById('authSenha')?.value || '').trim();
      const contas = D.lerContas();
      const auth = D.obterAuthFirebase();

      if (modo === 'login' && (!usuarioInput || !senha)) {
        if (erroEl) erroEl.textContent = 'Preencha e-mail/utilizador e senha.';
        return;
      }

      if (modo === 'cadastro') {
        if (!auth) {
          if (erroEl) erroEl.textContent = 'Firebase Authentication indisponível. Verifique a ligação e recarregue.';
          return;
        }
        if (!nome) {
          if (erroEl) erroEl.textContent = 'Informe o seu nome completo para criar conta.';
          return;
        }
        if (!email) {
          if (erroEl) erroEl.textContent = 'Informe um e-mail válido para criar conta e recuperar a senha.';
          return;
        }
        if (senha.length < 6) {
          if (erroEl) erroEl.textContent = 'A senha precisa ter pelo menos 6 caracteres (padrão Firebase).';
          return;
        }
        if (usuario && contas.some((c) => D.contaBateUsuario(c, usuario))) {
          if (erroEl) erroEl.textContent = 'Esse utilizador já existe.';
          return;
        }

        let uid = null;
        try {
          const cred = await auth.createUserWithEmailAndPassword(email, senha);
          uid = cred?.user?.uid || null;
        } catch (err) {
          if (erroEl) {
            erroEl.textContent =
              err?.code === 'auth/email-already-in-use'
                ? 'Esse e-mail já está registado no Firebase.'
                : 'Erro ao criar conta no Firebase. Tente novamente.';
          }
          return;
        }

        const novaConta = {
          id: uid || `cli-${Date.now()}`,
          firebaseUid: uid,
          syncFirebase: Boolean(uid),
          nome,
          whatsapp,
          email,
          cpf,
          usuario: usuario || D.normalizarUsuario(email.split('@')[0]),
          perfil: 'cliente',
          barbeiroId: null
        };
        contas.push(novaConta);
        D.salvarContas(contas);
        if (uid) {
          D.espelharContaAutenticadaNoEstado({ uid, email, displayName: nome }, novaConta);
        }
        if (erroEl) erroEl.textContent = '';
        definirSessao(D.removerSenhaDaConta({ ...novaConta }));
        return;
      }

      const contaExistente = contas.find(
        (c) =>
          (usuario && D.contaBateUsuario(c, usuario)) ||
          (c.email && String(c.email).toLowerCase() === usuarioInput.toLowerCase())
      );

      const emailLogin = usuarioInput.includes('@')
        ? usuarioInput.toLowerCase()
        : D.normalizarEmail(contaExistente?.email);

      let cred = null;
      let logouNoFirebase = false;

      if (auth && emailLogin) {
        try {
          cred = await auth.signInWithEmailAndPassword(emailLogin, senha);
          logouNoFirebase = Boolean(cred?.user?.uid);
        } catch (_) {
          logouNoFirebase = false;
        }
      }

      if (!logouNoFirebase) {
        const senhaLocalOk =
          contaExistente &&
          String(contaExistente.senha || '').trim() !== '' &&
          String(contaExistente.senha).trim() === senha;

        if (!senhaLocalOk) {
          if (erroEl) erroEl.textContent = 'E-mail ou senha inválidos.';
          return;
        }
      }

      const uidFirebase = cred?.user?.uid || contaExistente?.firebaseUid || null;
      const ehAdmin = uidFirebase === D.ADMIN_UID_FIREBASE;

      let perfilFirestore = null;
      if (logouNoFirebase && uidFirebase && window.NaReguaSync?.db) {
        try {
          const docUser = await window.NaReguaSync.db.collection('usuarios').doc(uidFirebase).get();
          if (docUser.exists && docUser.data()?.perfil) {
            perfilFirestore = String(docUser.data().perfil).trim().toLowerCase();
          }
        } catch (_) {}
      }

      const contaFinal = contaExistente || {
        id: uidFirebase || `usr-${Date.now()}`,
        nome: ehAdmin ? 'Admin Master' : emailLogin.split('@')[0],
        usuario: D.normalizarUsuario(emailLogin.split('@')[0]),
        email: emailLogin,
        perfil: ehAdmin ? 'admin' : (perfilFirestore || 'cliente'),
        barbeiroId: perfilFirestore === 'barbeiro' ? D.normalizarUsuario(emailLogin.split('@')[0]) : null
      };

      const perfilFinal = ehAdmin ? 'admin' : (perfilFirestore || contaFinal.perfil || 'cliente');

      if (perfilFinal === 'barbeiro') {
        const val = D.normalizarContaValidade(contaFinal);
        if (val.expiraEm && Date.now() >= Number(val.expiraEm)) {
          if (erroEl) erroEl.textContent = 'Esta barbearia está suspensa (30 dias expirados). Solicite renovação ao admin.';
          return;
        }
      }

      if (logouNoFirebase && cred?.user) {
        D.espelharContaAutenticadaNoEstado(cred.user, {
          ...contaFinal,
          perfil: perfilFinal
        });
      }

      if (erroEl) erroEl.textContent = '';
      definirSessao(
        D.removerSenhaDaConta({
          id: uidFirebase || contaFinal.id,
          nome: contaFinal.nome,
          whatsapp: contaFinal.whatsapp || '',
          email: contaFinal.email || emailLogin,
          cpf: contaFinal.cpf || '',
          foto: contaFinal.foto || null,
          usuario: D.normalizarUsuario(contaFinal.usuario) || usuario,
          perfil: perfilFinal,
          syncFirebase: logouNoFirebase || Boolean(contaFinal.syncFirebase || contaFinal.firebaseUid),
          firebaseUid: uidFirebase || null,
          barbeiroId: perfilFinal === 'barbeiro' ? (contaFinal.barbeiroId || contaFinal.id) : null
        })
      );
    });
  }

  function aplicarEstadoTela() {
    D.aplicarTema(D.obterTema());
    D.aplicarFonteTam(D.obterFonteTam());
    D.aplicarFonteFam(D.obterFonteFam());
    garantirEstruturaCorpo();

    const sessao = D.obterSessao();
    const authBox = document.getElementById('authBox');
    const footer = document.getElementById('rodapeApp') || document.getElementById('slot-footer');
    const secoes = document.querySelectorAll('.secao-perfil, .aba-secao');

    if (!sessao) {
      authBox?.classList.remove('oculto');
      footer?.classList.add('oculto');
      secoes.forEach((sec) => sec.classList.add('oculto'));
      return;
    }

    authBox?.classList.add('oculto');
    footer?.classList.remove('oculto');
    M.renderizarPaineisComuns();

    const abaPermitida =
      sessao.perfil === 'admin'
        ? 'aba-admin'
        : sessao.perfil === 'barbeiro'
          ? 'aba-barbeiro'
          : 'aba-cliente';

    secoes.forEach((sec) => {
      sec.classList.toggle('oculto', sec.id !== abaPermitida);
    });
  }

  document.addEventListener('naregua:auth-alterado', (ev) => {
    const user = ev?.detail?.user;
    const sessao = D.obterSessao();
    if (!user) {
      if (sessao && !sessao.visitante) {
        definirSessao(null, { syncAuth: false });
      }
      return;
    }

    const espelhada = D.espelharContaAutenticadaNoEstado(user, sessao || {});
    if (espelhada && (!sessao || sessao.visitante || sessao.email !== espelhada.email)) {
      definirSessao(D.removerSenhaDaConta(espelhada), { syncAuth: false });
    }
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', aplicarEstadoTela);
  } else {
    aplicarEstadoTela();
  }

  window.NaReguaCorpo = {
    montar: aplicarEstadoTela,
    obterSessao: D.obterSessao,
    definirSessao,
    obterConfigApp: D.obterConfigApp,
    alternarNotificacoes: D.alternarNotificacoes,
    lerContas: D.lerContas,
    salvarContas: D.salvarContas,
    espelharContaAutenticadaNoEstado: D.espelharContaAutenticadaNoEstado,
    obterStatusLoja: D.obterStatusLoja,
    definirStatusLoja: D.definirStatusLoja,
    enviarNotificacao: D.enviarNotificacao,
    contarNaoLidasCaixa: D.contarNaoLidasCaixa,
    marcarCaixaLida: D.marcarCaixaLida,
    limparCaixaEntrada: D.limparCaixaEntrada,
    abrirContaModal: M.abrirContaModal,
    sair: () => definirSessao(null)
  };

  document.addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false });
  document.addEventListener('gesturechange', (e) => e.preventDefault(), { passive: false });
})();