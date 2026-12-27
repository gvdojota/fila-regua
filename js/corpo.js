(function () {
  const cfg = window.NaReguaConfig || {};
  const chaves = cfg.chaves || {
    sessaoAtiva: 'naregua_sessao_ativa_v2',
    contas: 'naregua_contas_v2',
    fila: 'naregua_fila_v2',
    statusLoja: 'naregua_status_loja_v2',
    notificacoes: 'naregua_notificacoes_v2',
    caixaEntrada: 'naregua_caixa_entrada_v2',
    configApp: 'naregua_config_app_v2',
    tema: 'naregua_tema_v2'
  };
  const CHAVE_EXCLUIDAS = 'naregua_contas_excluidas_v1';
  const CHAVE_FONTE_TAM = 'naregua_fonte_v2';
  const CHAVE_FONTE_FAM = 'naregua_fonte_familia_v2';
  const contasIniciais = cfg.contasIniciais || [];
  const eventoSessao = cfg.eventoSessao || 'naregua:sessao-alterada';
  const eventoEstado = cfg.eventoEstado || 'naregua:estado-alterado';
  const ADMIN_UID_FIREBASE = 'YldgJhWvSHQKdS9UY5RPGP5DE1l1';

  const DIAS_VALIDADE = 30;
  const MS_DIA = 24 * 60 * 60 * 1000;

  const CONTEUDO_PERFIL = {
    'aba-cliente': { titulo: 'Cliente', descricao: 'Fila e check-in.' },
    'aba-barbeiro': { titulo: 'Barbeiro', descricao: 'Atendimento da cadeira.' },
    'aba-admin': { titulo: 'Admin', descricao: 'Visão geral da operação.' },
    'aba-notificacoes': { titulo: 'Caixa de entrada', descricao: 'Notificações recebidas no site.' },
    'aba-inbox': { titulo: 'Caixa de entrada', descricao: 'Notificações e avisos da fila.' },
    'aba-config': { titulo: 'Configuração', descricao: 'Preferências da aplicação.' }
  };

  const TEMAS = {
    dark: { nome: 'Grafite', desc: 'Carvão e esmeralda', cores: ['#0f172a', '#10b981'] },
    vinho: { nome: 'Vinho & Dourado', desc: 'Bordô escuro e ouro', cores: ['#2a0a12', '#facc15'] },
    claro: { nome: 'Branco', desc: 'Fundo claro e azul', cores: ['#f8fafc', '#2563eb'] },
    oled: { nome: 'Escuro OLED', desc: 'Preto absoluto e âmbar', cores: ['#000000', '#f59e0b'] },
    preto: { nome: 'Preto Carbono', desc: 'Preto total e prata', cores: ['#050505', '#e4e4e7'] },
    azul: { nome: 'Azul Meia-Noite', desc: 'Azul profundo e ciano', cores: ['#040b16', '#38bdf8'] },
    verde: { nome: 'Esmeralda Dark', desc: 'Verde escuro e menta', cores: ['#04120d', '#34d399'] }
  };

  const TAMANHOS_FONTE = [
    { id: 'pequena', rotulo: 'Pequena', desc: 'Texto compacto (14px)' },
    { id: 'normal', rotulo: 'Normal', desc: 'Padrão do app (16px)' },
    { id: 'grande', rotulo: 'Grande', desc: 'Leitura ampliada (17.5px)' },
    { id: 'extra', rotulo: 'Extra', desc: 'Máximo conforto (19px)' }
  ];

  const FAMILIAS_FONTE = [
    { id: 'jakarta', nome: 'Plus Jakarta Sans', css: '"Plus Jakarta Sans", system-ui, sans-serif' },
    { id: 'inter', nome: 'Inter', css: '"Inter", system-ui, sans-serif' },
    { id: 'poppins', nome: 'Poppins', css: '"Poppins", system-ui, sans-serif' },
    { id: 'roboto', nome: 'Roboto', css: '"Roboto", system-ui, sans-serif' }
  ];

  let modoTvAtivo = false;
  let menuTemaAberto = false;
  let menuTamFonteAberto = false;
  let menuFamFonteAberto = false;
  let opcoesClienteAberto = true;
  let opcoesGeraisAberto = true;
  const ultimasNotifFila = new Map();

  function obterAuthFirebase() {
    try {
      if (window.firebase && typeof window.firebase.auth === 'function') {
        if (window.firebase.apps && window.firebase.apps.length > 0) {
          return window.firebase.auth();
        }
      }
    } catch (_) {}
    return null;
  }

  function normalizarEmail(emailDigitado) {
    const limpo = String(emailDigitado || '').trim().toLowerCase();
    return limpo && limpo.includes('@') ? limpo : '';
  }

  function removerSenhaDaConta(conta) {
    if (!conta || typeof conta !== 'object') return conta;
    const copia = { ...conta };
    delete copia.senha;
    return copia;
  }

  function limparSenhaSeSincronizado(conta) {
    if (!conta || typeof conta !== 'object') return conta;
    if (conta.syncFirebase || conta.firebaseUid) {
      const copia = { ...conta };
      delete copia.senha;
      return copia;
    }
    return { ...conta };
  }

  function normalizarUsuario(valor) {
    return String(valor || '').trim().toLowerCase().replace(/^@+/, '');
  }

  function normalizarContaValidade(conta) {
    if (!conta || conta.perfil !== 'barbeiro') return conta;
    const agora = Date.now();
    const criadoEm = Number(conta.criadoEm) || agora;
    const expiraEm = Number(conta.expiraEm) || criadoEm + DIAS_VALIDADE * MS_DIA;
    return {
      ...conta,
      criadoEm,
      expiraEm,
      suspensa: expiraEm <= agora
    };
  }

  function lerJson(chave, fallback) {
    try {
      const raw = localStorage.getItem(chave);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return parsed ?? fallback;
    } catch (_) {
      return fallback;
    }
  }

  function salvarJson(chave, valor) {
    try {
      localStorage.setItem(chave, JSON.stringify(valor));
    } catch (_) {}
  }

  function obterConjuntoExcluidas() {
    const lista = lerJson(CHAVE_EXCLUIDAS, []);
    return new Set(
      (Array.isArray(lista) ? lista : [])
        .map((v) => normalizarUsuario(v))
        .filter(Boolean)
    );
  }

  function contaEstaExcluida(conta, excluidas) {
    if (!conta || !excluidas || excluidas.size === 0) return false;
    const chavesConta = [
      conta.id,
      conta.firebaseUid,
      conta.email,
      conta.usuario,
      conta.barbeiroId
    ]
      .map((v) => normalizarUsuario(v))
      .filter(Boolean);
    return chavesConta.some((k) => excluidas.has(k));
  }

  function obterTema() {
    const salvo = lerJson(chaves.tema, null);
    if (salvo && TEMAS[salvo]) return salvo;
    const attr = document.body?.dataset?.tema;
    return attr && TEMAS[attr] ? attr : 'dark';
  }

  function aplicarTema(temaId) {
    const id = TEMAS[temaId] ? temaId : 'dark';
    salvarJson(chaves.tema, id);
    if (document.body) document.body.dataset.tema = id;
  }

  function obterFonteTam() {
    const salva = lerJson(CHAVE_FONTE_TAM, 'normal');
    return TAMANHOS_FONTE.some((f) => f.id === salva) ? salva : 'normal';
  }

  function aplicarFonteTam(fonteId) {
    const id = TAMANHOS_FONTE.some((f) => f.id === fonteId) ? fonteId : 'normal';
    salvarJson(CHAVE_FONTE_TAM, id);
    if (document.documentElement) document.documentElement.dataset.fonte = id;
  }

  function obterFonteFam() {
    const salva = lerJson(CHAVE_FONTE_FAM, 'jakarta');
    return FAMILIAS_FONTE.some((f) => f.id === salva) ? salva : 'jakarta';
  }

  function aplicarFonteFam(famId) {
    const fam = FAMILIAS_FONTE.find((f) => f.id === famId) || FAMILIAS_FONTE[0];
    salvarJson(CHAVE_FONTE_FAM, fam.id);
    if (document.documentElement) document.documentElement.style.setProperty('--fonte-app', fam.css);
  }

  function emitirEstado() {
    document.dispatchEvent(new CustomEvent(eventoEstado));
    window.NaReguaCabecalho?.renderizar?.();
    renderizarPaineisComuns();
  }

  function lerContas() {
    const excluidas = obterConjuntoExcluidas();
    const contasSalvas = lerJson(chaves.contas, []);
    const mapa = new Map();
    contasIniciais.forEach((c) => {
      if (contaEstaExcluida(c, excluidas)) return;
      const limpa = limparSenhaSeSincronizado(c);
      const k = normalizarUsuario(limpa.usuario || limpa.id);
      if (k) mapa.set(k, normalizarContaValidade({ ...limpa }));
    });
    if (Array.isArray(contasSalvas)) {
      contasSalvas.forEach((c) => {
        if (!c || contaEstaExcluida(c, excluidas)) return;
        const limpa = limparSenhaSeSincronizado(c);
        const user = limpa.usuario || (limpa.email ? String(limpa.email).split('@')[0] : '');
        const k = normalizarUsuario(user || limpa.id);
        if (k) mapa.set(k, normalizarContaValidade({ ...limpa, usuario: user || k }));
      });
    }
    return Array.from(mapa.values());
  }

  function salvarContas(lista) {
    const excluidas = obterConjuntoExcluidas();
    const limpas = (Array.isArray(lista) ? lista : [])
      .filter((c) => c && !contaEstaExcluida(c, excluidas))
      .map((c) => normalizarContaValidade(limparSenhaSeSincronizado(c)));
    salvarJson(chaves.contas, limpas);
    emitirEstado();
  }

  function espelharContaAutenticadaNoEstado(user, extras = {}) {
    if (!user || !user.email) return null;
    const emailNorm = normalizarEmail(user.email);
    const excluidas = obterConjuntoExcluidas();
    if (excluidas.has(emailNorm) || excluidas.has(normalizarUsuario(user.uid))) {
      return null;
    }

    const usuarioBase = normalizarUsuario(extras.usuario || emailNorm.split('@')[0]);
    const ehAdmin = user.uid === ADMIN_UID_FIREBASE;
    const contas = lerContas();

    const idx = contas.findIndex(
      (c) =>
        (c.firebaseUid && c.firebaseUid === user.uid) ||
        (c.email && normalizarEmail(c.email) === emailNorm) ||
        contaBateUsuario(c, usuarioBase)
    );

    const anterior = idx >= 0 ? contas[idx] : {};
    const perfilFinal = ehAdmin
      ? 'admin'
      : (extras.perfil || anterior.perfil || 'barbeiro');

    const agora = Date.now();
    const contaEspelhada = normalizarContaValidade(
      limparSenhaSeSincronizado({
        ...anterior,
        ...extras,
        id: anterior.id || user.uid,
        firebaseUid: user.uid,
        syncFirebase: true,
        email: emailNorm,
        usuario: anterior.usuario || usuarioBase,
        nome: extras.nome || anterior.nome || user.displayName || emailNorm.split('@')[0],
        perfil: perfilFinal,
        barbeiroId:
          perfilFinal === 'barbeiro'
            ? normalizarUsuario(extras.barbeiroId || anterior.barbeiroId || usuarioBase)
            : (anterior.barbeiroId || null),
        criadoEm: anterior.criadoEm || agora,
        expiraEm:
          perfilFinal === 'barbeiro'
            ? (anterior.expiraEm || agora + DIAS_VALIDADE * MS_DIA)
            : anterior.expiraEm
      })
    );

    if (idx >= 0) contas[idx] = contaEspelhada;
    else contas.push(contaEspelhada);

    salvarContas(contas);
    return contaEspelhada;
  }

  function obterSessao() {
    const sessao = lerJson(chaves.sessaoAtiva, null);
    return sessao ? removerSenhaDaConta(sessao) : null;
  }

  function obterConfigApp() {
    return {
      notificacaoCelular: true,
      somAlerta: true,
      vibrarProximo: true,
      mostrarHorarioEstimado: true,
      confirmarRemoverFila: true,
      historicoSemanaRelatorio: true,
      ...lerJson(chaves.configApp, {})
    };
  }

  function salvarConfigApp(novaCfg) {
    const merged = { ...obterConfigApp(), ...novaCfg };
    salvarJson(chaves.configApp, merged);
    emitirEstado();
    window.NaReguaCliente?.renderizar?.();
    window.NaReguaBarbeiro?.renderizar?.();
    window.NaReguaAdmin?.renderizar?.();
  }

  function tocarBeepSuave() {
    if (window.NaReguaAlerta?.tocarSom) {
      window.NaReguaAlerta.tocarSom('padrao');
    }
  }

  function dispararToastCelular(titulo, mensagem) {
    let toast = document.getElementById('toastCelular');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'toastCelular';
      toast.className = 'toast-celular oculto';
      document.body.appendChild(toast);
    }
    toast.innerHTML = `<strong>🔔 ${titulo}</strong><span>${mensagem}</span>`;
    toast.classList.remove('oculto');
    clearTimeout(toast._timer);
    toast._timer = setTimeout(() => toast.classList.add('oculto'), 4200);
  }

  async function alternarNotificacoes() {
    const cfgApp = obterConfigApp();
    const vaiLigar = cfgApp.notificacaoCelular === false;
    if (vaiLigar) {
      if (window.NaReguaAlerta?.pedirPermissao) {
        await window.NaReguaAlerta.pedirPermissao();
      } else if ('Notification' in window && Notification.permission === 'default') {
        try {
          await Notification.requestPermission();
        } catch (_) {}
      }
    }
    salvarConfigApp({ notificacaoCelular: vaiLigar });
    if (window.NaReguaAlerta?.disparar && vaiLigar) {
      window.NaReguaAlerta.disparar({
        titulo: '🔔 Notificações ativadas',
        mensagem: 'Receberá alertas da fila e da barbearia com som no telemóvel.',
        tipo: 'padrao',
        tag: 'notif-status'
      });
    } else {
      dispararToastCelular(
        vaiLigar ? 'Notificações ativadas' : 'Notificações desativadas',
        vaiLigar
          ? 'Receberá avisos da fila e do atendimento no site.'
          : 'Alertas de notificação pausados neste aparelho.'
      );
    }
  }

  function enviarNotificacao({ destinoPerfil = 'todos', destinoUsuario = null, barbeiroId = null, titulo, mensagem, tipo = 'padrao' }) {
    const sessao = obterSessao();
    if (tipo === 'fila') {
      if (!sessao || sessao.visitante || sessao.perfil !== 'cliente') {
        return;
      }
      const assinatura = `${destinoPerfil}|${normalizarUsuario(destinoUsuario)}|${titulo}|${mensagem}`;
      const agora = Date.now();
      const anterior = ultimasNotifFila.get(assinatura) || 0;
      if (agora - anterior < 15000) {
        return;
      }
      ultimasNotifFila.set(assinatura, agora);
    }

    const item = {
      id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      destinoPerfil,
      destinoUsuario: destinoUsuario ? normalizarUsuario(destinoUsuario) : null,
      barbeiroId: barbeiroId || null,
      titulo,
      mensagem,
      lida: false,
      criadaEm: Date.now()
    };

    const lista = lerJson(chaves.notificacoes, []);
    lista.unshift(item);
    salvarJson(chaves.notificacoes, lista.slice(0, 60));

    const inbox = lerJson(chaves.caixaEntrada, []);
    inbox.unshift({
      id: item.id,
      destinoPerfil,
      destinoUsuario: item.destinoUsuario,
      remetente: barbeiroId || 'Sistema',
      assunto: titulo,
      corpo: mensagem,
      lida: false,
      criadaEm: item.criadaEm
    });
    salvarJson(chaves.caixaEntrada, inbox.slice(0, 80));

    const cfgApp = obterConfigApp();
    const serveParaSessao =
      sessao &&
      (destinoPerfil === 'todos' ||
        destinoPerfil === sessao.perfil ||
        (destinoUsuario && normalizarUsuario(destinoUsuario) === normalizarUsuario(sessao.usuario)));

    if (serveParaSessao && cfgApp.notificacaoCelular !== false) {
      if (window.NaReguaAlerta?.disparar) {
        window.NaReguaAlerta.disparar({
          titulo,
          mensagem,
          tipo,
          tag: `notif-${item.id}`
        });
      } else {
        dispararToastCelular(titulo, mensagem);
        if (cfgApp.somAlerta !== false) tocarBeepSuave();
        if (cfgApp.vibrarProximo && 'vibrate' in navigator) {
          try {
            navigator.vibrate([120, 60, 120]);
          } catch (_) {}
        }
        if ('Notification' in window && Notification.permission === 'granted') {
          try {
            new Notification(titulo, { body: mensagem });
          } catch (_) {}
        }
      }
    }

    emitirEstado();
  }

  function obterStatusLoja(barbeiroId = '') {
    const mapa = lerJson(chaves.statusLoja, {});
    const atual = barbeiroId ? mapa[barbeiroId] : null;
    return { aberta: atual ? atual.aberta !== false : true, atualizadoEm: atual?.atualizadoEm || null };
  }

  function definirStatusLoja(barbeiroId, aberta) {
    const sessao = obterSessao();
    const idAlvo = String(barbeiroId || sessao?.barbeiroId || sessao?.id || '').toLowerCase();
    if (!idAlvo) return;
    const mapa = lerJson(chaves.statusLoja, {});
    mapa[idAlvo] = { aberta: Boolean(aberta), atualizadoEm: Date.now() };
    salvarJson(chaves.statusLoja, mapa);

    if (sessao && (sessao.perfil === 'barbeiro' || sessao.perfil === 'admin')) {
      enviarNotificacao({
        destinoPerfil: 'todos',
        barbeiroId: idAlvo,
        titulo: aberta ? '🟢 Barbearia aberta!' : '🔴 Barbearia fechada',
        mensagem: aberta
          ? `A cadeira ${idAlvo} abriu para novos check-ins.`
          : `A cadeira ${idAlvo} encerrou novos check-ins.`,
        tipo: 'padrao'
      });
    }

    emitirEstado();
    window.NaReguaBarbeiro?.renderizar?.();
    window.NaReguaCliente?.renderizar?.();
    window.NaReguaAdmin?.renderizar?.();
  }

  function itensVisiveis(lista, sessao) {
    if (!sessao) return [];
    if (sessao.perfil === 'admin') return lista;
    const user = normalizarUsuario(sessao.usuario);
    return lista.filter(
      (i) =>
        i.destinoPerfil === 'todos' ||
        i.destinoPerfil === sessao.perfil ||
        (i.destinoUsuario && normalizarUsuario(i.destinoUsuario) === user)
    );
  }

  function contarNaoLidasCaixa(sessao) {
    const lista = lerJson(chaves.caixaEntrada, []);
    return itensVisiveis(lista, sessao).filter((i) => !i.lida).length;
  }

  function marcarCaixaLida() {
    const atual = lerJson(chaves.caixaEntrada, []).map((m) => ({ ...m, lida: true }));
    salvarJson(chaves.caixaEntrada, atual);
    emitirEstado();
  }

  function limparCaixaEntrada() {
    salvarJson(chaves.caixaEntrada, []);
    salvarJson(chaves.notificacoes, []);
    emitirEstado();
  }

  function formatarHora(ts) {
    try {
      return new Date(ts).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    } catch (_) {
      return '--:--';
    }
  }

  function contaBateUsuario(conta, usuario) {
    if (!conta) return false;
    const candidatos = [
      conta.usuario,
      conta.email ? String(conta.email).split('@')[0] : '',
      ...(Array.isArray(conta.aliases) ? conta.aliases : [])
    ];
    return candidatos.some((item) => normalizarUsuario(item) === usuario);
  }

  function abrirModalEsqueciSenha() {
    let backdrop = document.getElementById('modalRecuperarSenha');
    if (!backdrop) {
      backdrop = document.createElement('div');
      backdrop.id = 'modalRecuperarSenha';
      backdrop.className = 'modal-conta-backdrop oculto';
      document.body.appendChild(backdrop);
    }

    backdrop.innerHTML = `
      <div class="modal-conta-card" role="dialog" aria-modal="true" aria-label="Recuperar senha">
        <div class="modal-conta-topo">
          <h2>Redefinir senha</h2>
          <button type="button" id="btnFecharRecupX" class="btn-acao-sm btn-editar">✕</button>
        </div>
        <p style="margin:0 0 12px;color:var(--texto-secundario);font-size:0.88rem;">
          Informe o e-mail cadastrado na sua conta para receber o link oficial de redefinição do Firebase.
        </p>
        <form id="formRecupSenha" class="auth-form">
          <label class="auth-campo"><span>E-mail cadastrado</span><input type="email" id="recupEmail" required placeholder="voce@email.com" /></label>
          <div id="recupMsg" class="auth-erro"></div>
          <div class="conta-acoes-stack">
            <button type="submit" class="auth-submit">Enviar link de redefinição</button>
            <button type="button" id="btnFecharRecup" class="auth-aba">Cancelar</button>
          </div>
        </form>
      </div>
    `;

    backdrop.classList.remove('oculto');
    const fechar = () => backdrop.classList.add('oculto');

    backdrop.querySelector('#btnFecharRecupX')?.addEventListener('click', fechar);
    backdrop.querySelector('#btnFecharRecup')?.addEventListener('click', fechar);
    backdrop.addEventListener('click', (ev) => {
      if (ev.target === backdrop) fechar();
    });

    backdrop.querySelector('#formRecupSenha')?.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const email = normalizarEmail(backdrop.querySelector('#recupEmail')?.value);
      const msgEl = backdrop.querySelector('#recupMsg');
      const auth = obterAuthFirebase();

      if (!email) {
        if (msgEl) {
          msgEl.style.color = '#f87171';
          msgEl.textContent = 'Informe um e-mail válido.';
        }
        return;
      }

      if (!auth) {
        if (msgEl) {
          msgEl.style.color = '#f87171';
          msgEl.textContent = 'Firebase Auth não inicializado.';
        }
        return;
      }

      try {
        await auth.sendPasswordResetEmail(email);
        if (msgEl) {
          msgEl.style.color = '#4ade80';
          msgEl.textContent = 'Link enviado! Verifique a caixa de entrada e o spam.';
        }
        setTimeout(fechar, 1400);
      } catch (_) {
        if (msgEl) {
          msgEl.style.color = '#f87171';
          msgEl.textContent = 'Não foi possível enviar. Verifique se o e-mail está correto.';
        }
      }
    });
  }

  function renderizarModoTv() {
    let overlay = document.getElementById('modoTvOverlay');
    if (!modoTvAtivo) {
      overlay?.remove();
      return;
    }

    const fila = lerJson(chaves.fila, []);
    const atual = fila[0] || null;
    const proximo = fila[1] || null;

    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'modoTvOverlay';
      overlay.className = 'modal-conta-backdrop';
      document.body.appendChild(overlay);
    }

    overlay.innerHTML = `
      <div class="modal-conta-card" style="width:min(100%,680px);text-align:center;">
        <div class="modal-conta-topo">
          <h2>📺 Modo TV · Na Régua</h2>
          <button type="button" id="btnFecharTv" class="btn-acao-sm btn-editar">✕</button>
        </div>
        <div class="destaque-cadeira">
          <div class="destaque-cadeira-tag">NA CADEIRA AGORA</div>
          <div class="destaque-cadeira-nome" style="font-size:2rem;">${atual ? atual.nome : 'Cadeira livre'}</div>
          <div class="destaque-cadeira-sub">${atual ? `${atual.servicoNome || 'Corte Social'}${atual.barbeiroId ? ` · ${atual.barbeiroId}` : ''}` : 'A aguardar próximo cliente'}</div>
        </div>
        <div class="proximo-box" style="margin-top:14px;">
          <div>
            <small>Próximo</small>
            <strong>${proximo ? proximo.nome : 'Nenhum'}</strong>
          </div>
          <span class="subfiltro-chip ativo">${fila.length} na fila</span>
        </div>
      </div>
    `;

    overlay.querySelector('#btnFecharTv')?.addEventListener('click', () => {
      modoTvAtivo = false;
      renderizarModoTv();
    });
  }

  function abrirContaModal() {
    const sessao = obterSessao();
    if (!sessao) return;

    const contas = lerContas();
    const contaAtual =
      contas.find((c) => normalizarUsuario(c.usuario) === normalizarUsuario(sessao.usuario)) || sessao;

    let backdrop = document.getElementById('modalContaBackdrop');
    if (!backdrop) {
      backdrop = document.createElement('div');
      backdrop.id = 'modalContaBackdrop';
      backdrop.className = 'modal-conta-backdrop oculto';
      document.body.appendChild(backdrop);
    }

    const fotoAtual = contaAtual.foto || sessao.foto || './img/logo.jpeg';
    const cpfValor = contaAtual.cpf || sessao.cpf || 'Não informado';
    const temCpf = Boolean(contaAtual.cpf || sessao.cpf);

    backdrop.innerHTML = `
      <div class="modal-conta-card" role="dialog" aria-modal="true" aria-label="Sua Conta">
        <div class="modal-conta-topo">
          <h2>Sua Conta</h2>
          <button type="button" id="btnFecharContaX" class="btn-acao-sm btn-editar">✕</button>
        </div>

        <div class="conta-avatar-box">
          <img id="contaAvatarPreview" src="${fotoAtual}" alt="Foto de perfil" class="conta-avatar-img" onerror="this.style.display='none'" />
          <div>
            <strong>${contaAtual.nome || sessao.nome || 'Utilizador'}</strong>
            <div class="fila-card-meta">${sessao.visitante ? 'Modo visitante' : `Perfil: ${sessao.perfil}`}</div>
            <label class="btn-acao-sm btn-editar" style="display:inline-block;margin-top:6px;">
              📷 Trocar foto
              <input type="file" id="contaFotoInput" accept="image/*" style="display:none;" />
            </label>
          </div>
        </div>

        <form id="formEditarConta" class="auth-form">
          <label class="auth-campo"><span>CPF (não pode ser editado)</span><input type="text" value="${cpfValor}" ${temCpf ? 'disabled' : 'readonly'} /></label>
          <label class="auth-campo"><span>Nome</span><input type="text" id="contaNome" value="${contaAtual.nome || sessao.nome || ''}" required /></label>
          <label class="auth-campo"><span>WhatsApp</span><input type="text" id="contaWhatsapp" value="${contaAtual.whatsapp || ''}" placeholder="(21) 99999-9999" /></label>
          <label class="auth-campo"><span>E-mail</span><input type="email" id="contaEmail" value="${contaAtual.email || ''}" placeholder="voce@email.com" /></label>
          <label class="auth-campo"><span>Nova Senha no Firebase (deixe vazio para manter)</span><input type="password" id="contaNovaSenha" placeholder="Mínimo 6 caracteres" /></label>
          <div id="contaMsg" class="auth-erro"></div>

          <div class="conta-acoes-stack">
            <button type="submit" class="auth-submit">💾 Salvar Perfil</button>
            <div class="conta-linha-dupla">
              <button type="button" id="btnSairContaModal" class="auth-aba">🚪 Sair</button>
              <button type="button" id="btnFecharContaModal" class="auth-aba">Fechar</button>
            </div>
            <button type="button" id="btnExcluirContaModal" class="btn-perigo-conta">🗑️ Excluir a minha conta permanentemente</button>
          </div>
        </form>
      </div>
    `;

    backdrop.classList.remove('oculto');

    let fotoPendente = contaAtual.foto || sessao.foto || null;
    backdrop.querySelector('#contaFotoInput')?.addEventListener('change', (ev) => {
      const file = ev.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        fotoPendente = String(reader.result || '');
        const img = backdrop.querySelector('#contaAvatarPreview');
        if (img && fotoPendente) {
          img.src = fotoPendente;
          img.style.display = 'block';
        }
      };
      reader.readAsDataURL(file);
    });

    const fechar = () => backdrop.classList.add('oculto');
    backdrop.querySelector('#btnFecharContaX')?.addEventListener('click', fechar);
    backdrop.querySelector('#btnFecharContaModal')?.addEventListener('click', fechar);
    backdrop.addEventListener('click', (ev) => {
      if (ev.target === backdrop) fechar();
    });

    backdrop.querySelector('#btnSairContaModal')?.addEventListener('click', () => {
      fechar();
      definirSessao(null);
    });

    backdrop.querySelector('#formEditarConta')?.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const nome = backdrop.querySelector('#contaNome')?.value.trim();
      const whatsapp = backdrop.querySelector('#contaWhatsapp')?.value.trim();
      const email = normalizarEmail(backdrop.querySelector('#contaEmail')?.value);
      const novaSenha = String(backdrop.querySelector('#contaNovaSenha')?.value || '').trim();
      const msgEl = backdrop.querySelector('#contaMsg');

      if (!nome) {
        if (msgEl) msgEl.textContent = 'Informe o seu nome.';
        return;
      }

      const auth = obterAuthFirebase();
      if (novaSenha) {
        if (novaSenha.length < 6) {
          if (msgEl) {
            msgEl.style.color = '#f87171';
            msgEl.textContent = 'A nova senha no Firebase precisa ter pelo menos 6 caracteres.';
          }
          return;
        }
        if (auth?.currentUser) {
          try {
            await auth.currentUser.updatePassword(novaSenha);
          } catch (_) {
            if (msgEl) {
              msgEl.style.color = '#f87171';
              msgEl.textContent = 'Por segurança, saia e entre novamente antes de trocar a senha.';
            }
            return;
          }
        }
      }

      const lista = lerContas();
      const idx = lista.findIndex((c) => normalizarUsuario(c.usuario) === normalizarUsuario(sessao.usuario));
      const atualizada = limparSenhaSeSincronizado({
        ...(idx >= 0 ? lista[idx] : contaAtual),
        nome,
        whatsapp,
        email: email || contaAtual.email || '',
        foto: fotoPendente || contaAtual.foto || null
      });
      if (idx >= 0) lista[idx] = atualizada;
      salvarContas(lista);

      if (auth?.currentUser) {
        espelharContaAutenticadaNoEstado(auth.currentUser, atualizada);
      }

      definirSessao({
        ...sessao,
        nome: atualizada.nome,
        whatsapp: atualizada.whatsapp,
        email: atualizada.email,
        foto: atualizada.foto
      });

      if (msgEl) {
        msgEl.style.color = '#4ade80';
        msgEl.textContent = 'Perfil salvo.';
      }
      setTimeout(fechar, 450);
    });

    backdrop.querySelector('#btnExcluirContaModal')?.addEventListener('click', async () => {
      const msgEl = backdrop.querySelector('#contaMsg');
      if (sessao.visitante) {
        fechar();
        definirSessao(null);
        return;
      }
      if (!window.confirm('Deseja mesmo excluir esta conta permanentemente?')) return;
      const auth = obterAuthFirebase();
      try {
        if (auth?.currentUser) await auth.currentUser.delete();
      } catch (err) {
        if (msgEl) {
          msgEl.style.color = '#f87171';
          msgEl.textContent =
            err?.code === 'auth/requires-recent-login'
              ? 'Entre novamente para confirmar a exclusão da conta.'
              : 'Não foi possível excluir a conta no Firebase.';
        }
        return;
      }
      const restante = lerContas().filter(
        (c) => normalizarUsuario(c.usuario) !== normalizarUsuario(sessao.usuario)
      );
      salvarContas(restante);
      fechar();
      definirSessao(null);
    });
  }

  function renderizarCaixaHtml(sessao) {
    const todas = lerJson(chaves.caixaEntrada, []);
    const visiveis = itensVisiveis(todas, sessao);
    return `
      <div class="painel-stack">
        <article class="cartao-corpo">
          <div class="painel-topo">
            <h2>Caixa de entrada</h2>
            <button type="button" class="btn-acao-sm btn-remover btn-limpar-caixa">Limpar caixa</button>
          </div>
          <p>Notificações e avisos da fila recebidos no site.</p>
          <ul class="painel-lista">
            ${
              visiveis.length
                ? visiveis
                    .slice(0, 30)
                    .map(
                      (m) => `
                  <li class="painel-item ${m.lida ? '' : 'nao-lida'}">
                    <div class="painel-item-topo">
                      <span>${m.remetente || 'Sistema'}</span>
                      <span>${formatarHora(m.criadaEm)}</span>
                    </div>
                    <strong>${m.assunto}</strong>
                    <span>${m.corpo}</span>
                  </li>
                `
                    )
                    .join('')
                : '<li class="painel-item"><span>Caixa de entrada vazia.</span></li>'
            }
          </ul>
        </article>
      </div>
    `;
  }

  function renderizarPaineisComuns() {
    const sessao = obterSessao();
    const secNotif = document.getElementById('aba-notificacoes');
    const secInbox = document.getElementById('aba-inbox');
    const secConfig = document.getElementById('aba-config');

    if (secNotif && sessao) {
      secNotif.innerHTML = renderizarCaixaHtml(sessao);
      secNotif.querySelector('.btn-limpar-caixa')?.addEventListener('click', limparCaixaEntrada);
    }

    if (secInbox && sessao) {
      secInbox.innerHTML = renderizarCaixaHtml(sessao);
      secInbox.querySelector('.btn-limpar-caixa')?.addEventListener('click', limparCaixaEntrada);
    }

    if (secConfig && sessao) {
      const cfgApp = obterConfigApp();
      const temaAtual = obterTema();
      const tamAtualId = obterFonteTam();
      const famAtualId = obterFonteFam();

      const infoTemaAtual = TEMAS[temaAtual] || TEMAS.dark;
      const infoTamAtual = TAMANHOS_FONTE.find((f) => f.id === tamAtualId) || TAMANHOS_FONTE[1];
      const infoFamAtual = FAMILIAS_FONTE.find((f) => f.id === famAtualId) || FAMILIAS_FONTE[0];
      const permissaoNativa = 'Notification' in window ? Notification.permission : 'indisponível';
      const statusNotifTexto =
        permissaoNativa === 'granted'
          ? 'Ativada ✅'
          : permissaoNativa === 'denied'
            ? 'Bloqueada no navegador'
            : permissaoNativa === 'default'
              ? 'Toque para ativar os alertas da fila'
              : 'Não suportado neste navegador';
      const isCliente = sessao.perfil === 'cliente';

      secConfig.innerHTML = `
        <div class="painel-stack">
          <article class="cartao-corpo">
            <h2>Configuração</h2>
            <p>Aparência, fonte, monitor TV, notificações e sessão.</p>

            <div class="config-sec-header" style="cursor:default;margin-top:12px;">
              <span>🎨 APARÊNCIA E TEMAS</span>
            </div>

            <div class="tema-dropdown-wrap">
              <button type="button" id="btnToggleTemas" class="tema-select-bar" aria-expanded="${menuTemaAberto ? 'true' : 'false'}">
                <div style="display:flex;align-items:center;gap:10px;min-width:0;">
                  <span style="display:flex;gap:4px;flex:0 0 auto;">
                    <span style="width:14px;height:14px;border-radius:999px;background:${infoTemaAtual.cores[0]};border:1px solid #8886;"></span>
                    <span style="width:14px;height:14px;border-radius:999px;background:${infoTemaAtual.cores[1]};border:1px solid #8886;"></span>
                  </span>
                  <div style="min-width:0;">
                    <strong style="display:block;">Tema: ${infoTemaAtual.nome}</strong>
                    <span class="fila-card-meta">${infoTemaAtual.desc} · Toque para trocar</span>
                  </div>
                </div>
                <span class="tema-seta ${menuTemaAberto ? 'aberta' : ''}">▾</span>
              </button>
              ${
                menuTemaAberto
                  ? `
                <div class="config-temas-grid">
                  ${Object.entries(TEMAS)
                    .map(
                      ([id, t]) => `
                    <button type="button" class="config-tema-card ${temaAtual === id ? 'ativo' : ''}" data-tema="${id}">
                      <div>
                        <strong>${t.nome}</strong>
                        <div class="fila-card-meta">${t.desc}</div>
                      </div>
                      <span style="display:flex;gap:4px;">
                        <span style="width:14px;height:14px;border-radius:999px;background:${t.cores[0]};border:1px solid #8886;"></span>
                        <span style="width:14px;height:14px;border-radius:999px;background:${t.cores[1]};border:1px solid #8886;"></span>
                      </span>
                    </button>
                  `
                    )
                    .join('')}
                </div>
              `
                  : ''
              }
            </div>

            <div class="tema-dropdown-wrap">
              <button type="button" id="btnToggleTamFonte" class="tema-select-bar" aria-expanded="${menuTamFonteAberto ? 'true' : 'false'}">
                <div style="min-width:0;">
                  <strong style="display:block;">Tamanho da fonte: ${infoTamAtual.rotulo}</strong>
                  <span class="fila-card-meta">${infoTamAtual.desc} · Toque para trocar</span>
                </div>
                <span class="tema-seta ${menuTamFonteAberto ? 'aberta' : ''}">▾</span>
              </button>
              ${
                menuTamFonteAberto
                  ? `
                <div class="config-temas-grid">
                  ${TAMANHOS_FONTE.map(
                    (f) => `
                    <button type="button" class="config-tema-card ${tamAtualId === f.id ? 'ativo' : ''}" data-fonte-tam="${f.id}">
                      <div>
                        <strong>${f.rotulo}</strong>
                        <div class="fila-card-meta">${f.desc}</div>
                      </div>
                    </button>
                  `
                  ).join('')}
                </div>
              `
                  : ''
              }
            </div>

            <div class="tema-dropdown-wrap">
              <button type="button" id="btnToggleFamFonte" class="tema-select-bar" aria-expanded="${menuFamFonteAberto ? 'true' : 'false'}">
                <div style="min-width:0;">
                  <strong style="display:block;">Tipo de fonte: ${infoFamAtual.nome}</strong>
                  <span class="fila-card-meta">Toque para trocar o estilo do texto</span>
                </div>
                <span class="tema-seta ${menuFamFonteAberto ? 'aberta' : ''}">▾</span>
              </button>
              ${
                menuFamFonteAberto
                  ? `
                <div class="config-temas-grid">
                  ${FAMILIAS_FONTE.map(
                    (f) => `
                    <button type="button" class="config-tema-card ${famAtualId === f.id ? 'ativo' : ''}" data-fonte-fam="${f.id}" style="font-family:${f.css};">
                      <div>
                        <strong>${f.nome}</strong>
                        <div class="fila-card-meta">Exemplo de texto Na Régua</div>
                      </div>
                    </button>
                  `
                  ).join('')}
                </div>
              `
                  : ''
              }
            </div>

            <div class="painel-lista" style="margin-top:14px;">
              <strong>📺 EXIBIÇÃO PARA MONITOR / TV</strong>
              <button type="button" id="btnAbrirModoTv" class="auth-aba ativa">📺 Abrir Modo TV</button>
            </div>

            ${
              isCliente
                ? `
              <div class="painel-lista" style="margin-top:14px;">
                <button type="button" id="btnToggleOpcoesCliente" class="config-sec-header" aria-expanded="${opcoesClienteAberto ? 'true' : 'false'}">
                  <span>👤 OPÇÕES DO CLIENTE</span>
                  <span class="tema-seta ${opcoesClienteAberto ? 'aberta' : ''}">▾</span>
                </button>
                ${
                  opcoesClienteAberto
                    ? `
                  <label class="config-check-linha">
                    <input type="checkbox" id="chkVibrarProximo" ${cfgApp.vibrarProximo ? 'checked' : ''} />
                    <span>Vibrar telemóvel quando estiver próximo ou na sua vez</span>
                  </label>
                  <label class="config-check-linha">
                    <input type="checkbox" id="chkHorarioEstimado" ${cfgApp.mostrarHorarioEstimado ? 'checked' : ''} />
                    <span>Mostrar horário estimado de atendimento na fila</span>
                  </label>
                `
                    : ''
                }
              </div>
            `
                : ''
            }

            <div class="painel-lista" style="margin-top:14px;">
              <button type="button" id="btnToggleOpcoesGerais" class="config-sec-header" aria-expanded="${opcoesGeraisAberto ? 'true' : 'false'}">
                <span>⚙️ OPÇÕES GERAIS (TODOS OS PERFIS)</span>
                <span class="tema-seta ${opcoesGeraisAberto ? 'aberta' : ''}">▾</span>
              </button>
              ${
                opcoesGeraisAberto
                  ? `
                <label class="config-check-linha">
                  <input type="checkbox" id="chkNotifSite" ${cfgApp.notificacaoCelular !== false ? 'checked' : ''} />
                  <span>Ativar notificações no site e telemóvel</span>
                </label>
                <label class="config-check-linha">
                  <input type="checkbox" id="chkSomAlerta" ${cfgApp.somAlerta !== false ? 'checked' : ''} />
                  <span>Tocar som suave ao receber alerta</span>
                </label>
                <label class="config-check-linha">
                  <input type="checkbox" id="chkConfirmarRemover" ${cfgApp.confirmarRemoverFila ? 'checked' : ''} />
                  <span>Pedir confirmação antes de remover cliente da fila</span>
                </label>
                <label class="config-check-linha">
                  <input type="checkbox" id="chkHistoricoSemana" ${cfgApp.historicoSemanaRelatorio ? 'checked' : ''} />
                  <span>Exibir histórico da semana no Relatório</span>
                </label>
              `
                  : ''
              }
            </div>

            <div class="painel-lista" style="margin-top:14px;">
              <div class="config-linha">
                <div>
                  <strong>Notificações do navegador</strong>
                  <span style="display:block;font-size:0.84rem;color:var(--texto-secundario);">${statusNotifTexto}</span>
                </div>
                ${
                  permissaoNativa === 'granted'
                    ? '<span class="admin-pill">OK</span>'
                    : '<button type="button" id="btnPermissaoNotif" class="btn-chamar">Ativar</button>'
                }
              </div>
            </div>

            <div class="conta-acoes-stack" style="margin-top:14px;">
              <button type="button" id="btnTrocarIdConfig" class="auth-aba">🔄 Trocar ID</button>
              <button type="button" id="btnSairConfig" class="btn-perigo-conta">🚪 Sair</button>
              <button type="button" id="btnConcluidoConfig" class="auth-submit">Concluído</button>
            </div>
          </article>
        </div>
      `;

      secConfig.querySelector('#btnToggleTemas')?.addEventListener('click', () => {
        menuTemaAberto = !menuTemaAberto;
        renderizarPaineisComuns();
      });
      secConfig.querySelectorAll('[data-tema]').forEach((btn) => {
        btn.addEventListener('click', () => {
          aplicarTema(btn.dataset.tema);
          menuTemaAberto = false;
          renderizarPaineisComuns();
        });
      });

      secConfig.querySelector('#btnToggleTamFonte')?.addEventListener('click', () => {
        menuTamFonteAberto = !menuTamFonteAberto;
        renderizarPaineisComuns();
      });
      secConfig.querySelectorAll('[data-fonte-tam]').forEach((btn) => {
        btn.addEventListener('click', () => {
          aplicarFonteTam(btn.dataset.fonteTam);
          menuTamFonteAberto = false;
          renderizarPaineisComuns();
        });
      });

      secConfig.querySelector('#btnToggleFamFonte')?.addEventListener('click', () => {
        menuFamFonteAberto = !menuFamFonteAberto;
        renderizarPaineisComuns();
      });
      secConfig.querySelectorAll('[data-fonte-fam]').forEach((btn) => {
        btn.addEventListener('click', () => {
          aplicarFonteFam(btn.dataset.fonteFam);
          menuFamFonteAberto = false;
          renderizarPaineisComuns();
        });
      });

      secConfig.querySelector('#btnToggleOpcoesCliente')?.addEventListener('click', () => {
        opcoesClienteAberto = !opcoesClienteAberto;
        renderizarPaineisComuns();
      });
      secConfig.querySelector('#btnToggleOpcoesGerais')?.addEventListener('click', () => {
        opcoesGeraisAberto = !opcoesGeraisAberto;
        renderizarPaineisComuns();
      });
      secConfig.querySelector('#btnAbrirModoTv')?.addEventListener('click', () => {
        modoTvAtivo = true;
        renderizarModoTv();
      });

      secConfig.querySelector('#chkVibrarProximo')?.addEventListener('change', (ev) => salvarConfigApp({ vibrarProximo: ev.target.checked }));
      secConfig.querySelector('#chkHorarioEstimado')?.addEventListener('change', (ev) => salvarConfigApp({ mostrarHorarioEstimado: ev.target.checked }));
      secConfig.querySelector('#chkNotifSite')?.addEventListener('change', (ev) => salvarConfigApp({ notificacaoCelular: ev.target.checked }));
      secConfig.querySelector('#chkSomAlerta')?.addEventListener('change', (ev) => salvarConfigApp({ somAlerta: ev.target.checked }));
      secConfig.querySelector('#chkConfirmarRemover')?.addEventListener('change', (ev) => salvarConfigApp({ confirmarRemoverFila: ev.target.checked }));
      secConfig.querySelector('#chkHistoricoSemana')?.addEventListener('change', (ev) => salvarConfigApp({ historicoSemanaRelatorio: ev.target.checked }));

      secConfig.querySelector('#btnPermissaoNotif')?.addEventListener('click', async () => {
        if (window.NaReguaAlerta?.pedirPermissao) {
          await window.NaReguaAlerta.pedirPermissao();
        } else if ('Notification' in window) {
          try {
            await Notification.requestPermission();
          } catch (_) {}
        }
        renderizarPaineisComuns();
      });
      secConfig.querySelector('#btnTrocarIdConfig')?.addEventListener('click', () => definirSessao(null));
      secConfig.querySelector('#btnSairConfig')?.addEventListener('click', () => definirSessao(null));
      secConfig.querySelector('#btnConcluidoConfig')?.addEventListener('click', () => {
        const abaVoltar =
          sessao.perfil === 'admin'
            ? 'aba-admin'
            : sessao.perfil === 'barbeiro'
              ? 'aba-barbeiro'
              : 'aba-cliente';
        window.NaReguaRodape?.ativarAba?.(abaVoltar);
      });
    }
  }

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

    Object.entries(CONTEUDO_PERFIL).forEach(([id, info]) => {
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
    if (sessao) salvarJson(chaves.sessaoAtiva, removerSenhaDaConta(sessao));
    else {
      try {
        localStorage.removeItem(chaves.sessaoAtiva);
        const auth = obterAuthFirebase();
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
    document.dispatchEvent(new CustomEvent(eventoSessao, { detail: { sessao } }));
    aplicarEstadoTela();
    window.NaReguaCabecalho?.renderizar?.();
    window.NaReguaRodape?.renderizar?.();
    window.NaReguaCliente?.renderizar?.();
    window.NaReguaBarbeiro?.renderizar?.();
    window.NaReguaAdmin?.renderizar?.();
    renderizarPaineisComuns();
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

    btnEsqueci?.addEventListener('click', abrirModalEsqueciSenha);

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
      const email = normalizarEmail(document.getElementById('authEmail')?.value);
      const cpf = document.getElementById('authCpf')?.value.trim() || '';
      const usuarioInput =
        modo === 'cadastro'
          ? (email ? email.split('@')[0] : '')
          : (document.getElementById('authUsuario')?.value.trim() || '');
      const usuario = normalizarUsuario(usuarioInput);
      const senha = String(document.getElementById('authSenha')?.value || '').trim();
      const contas = lerContas();
      const auth = obterAuthFirebase();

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
        if (usuario && contas.some((c) => contaBateUsuario(c, usuario))) {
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
          usuario: usuario || normalizarUsuario(email.split('@')[0]),
          perfil: 'cliente',
          barbeiroId: null
        };
        contas.push(novaConta);
        salvarContas(contas);
        if (uid) {
          espelharContaAutenticadaNoEstado({ uid, email, displayName: nome }, novaConta);
        }
        if (erroEl) erroEl.textContent = '';
        definirSessao(removerSenhaDaConta({ ...novaConta }));
        return;
      }

      const contaExistente = contas.find(
        (c) =>
          (usuario && contaBateUsuario(c, usuario)) ||
          (c.email && String(c.email).toLowerCase() === usuarioInput.toLowerCase())
      );

      const emailLogin = usuarioInput.includes('@')
        ? usuarioInput.toLowerCase()
        : normalizarEmail(contaExistente?.email);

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
      const ehAdmin = uidFirebase === ADMIN_UID_FIREBASE;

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
        usuario: normalizarUsuario(emailLogin.split('@')[0]),
        email: emailLogin,
        perfil: ehAdmin ? 'admin' : (perfilFirestore || 'cliente'),
        barbeiroId: perfilFirestore === 'barbeiro' ? normalizarUsuario(emailLogin.split('@')[0]) : null
      };

      const perfilFinal = ehAdmin ? 'admin' : (perfilFirestore || contaFinal.perfil || 'cliente');

      if (perfilFinal === 'barbeiro') {
        const val = normalizarContaValidade(contaFinal);
        if (val.expiraEm && Date.now() >= Number(val.expiraEm)) {
          if (erroEl) erroEl.textContent = 'Esta barbearia está suspensa (30 dias expirados). Solicite renovação ao admin.';
          return;
        }
      }

      if (logouNoFirebase && cred?.user) {
        espelharContaAutenticadaNoEstado(cred.user, {
          ...contaFinal,
          perfil: perfilFinal
        });
      }

      if (erroEl) erroEl.textContent = '';
      definirSessao(
        removerSenhaDaConta({
          id: uidFirebase || contaFinal.id,
          nome: contaFinal.nome,
          whatsapp: contaFinal.whatsapp || '',
          email: contaFinal.email || emailLogin,
          cpf: contaFinal.cpf || '',
          foto: contaFinal.foto || null,
          usuario: normalizarUsuario(contaFinal.usuario) || usuario,
          perfil: perfilFinal,
          syncFirebase: logouNoFirebase || Boolean(contaFinal.syncFirebase || contaFinal.firebaseUid),
          firebaseUid: uidFirebase || null,
          barbeiroId: perfilFinal === 'barbeiro' ? (contaFinal.barbeiroId || contaFinal.id) : null
        })
      );
    });
  }

  function aplicarEstadoTela() {
    aplicarTema(obterTema());
    aplicarFonteTam(obterFonteTam());
    aplicarFonteFam(obterFonteFam());
    garantirEstruturaCorpo();

    const sessao = obterSessao();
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
    renderizarPaineisComuns();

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
    const sessao = obterSessao();
    if (!user) {
      if (sessao && !sessao.visitante) {
        definirSessao(null, { syncAuth: false });
      }
      return;
    }

    const espelhada = espelharContaAutenticadaNoEstado(user, sessao || {});
    if (espelhada && (!sessao || sessao.visitante || sessao.email !== espelhada.email)) {
      definirSessao(removerSenhaDaConta(espelhada), { syncAuth: false });
    }
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', aplicarEstadoTela);
  } else {
    aplicarEstadoTela();
  }

  window.NaReguaCorpo = {
    montar: aplicarEstadoTela,
    obterSessao,
    definirSessao,
    obterConfigApp,
    alternarNotificacoes,
    lerContas,
    salvarContas,
    espelharContaAutenticadaNoEstado,
    obterStatusLoja,
    definirStatusLoja,
    enviarNotificacao,
    contarNaoLidasCaixa,
    marcarCaixaLida,
    limparCaixaEntrada,
    abrirContaModal,
    sair: () => definirSessao(null)
  };
  document.addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false });
  document.addEventListener('gesturechange', (e) => e.preventDefault(), { passive: false });
})();