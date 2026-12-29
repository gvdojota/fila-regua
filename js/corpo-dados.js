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

  function usuarioParaEmailLogin(usuarioOuEmail) {
    const raw = String(usuarioOuEmail || '').trim().toLowerCase();
    if (!raw) return '';
    // Mantém compatibilidade com contas antigas criadas com e-mail real
    if (raw.includes('@') && raw.includes('.')) return raw;
    const limpo = raw.replace(/^@+/, '').replace(/[^a-z0-9._-]/g, '');
    return limpo ? `${limpo}@naregua.app` : '';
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

  function contaBateUsuario(conta, usuario) {
    if (!conta) return false;
    const candidatos = [
      conta.usuario,
      conta.email ? String(conta.email).split('@')[0] : '',
      ...(Array.isArray(conta.aliases) ? conta.aliases : [])
    ];
    return candidatos.some((item) => normalizarUsuario(item) === usuario);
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
    window.NaReguaCorpoModais?.renderizarPaineisComuns?.();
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
        emailRecuperacao: extras.emailRecuperacao || anterior.emailRecuperacao || '',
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
      if (!sessao || sessao.visitante || sessao.perfil !== 'cliente') return;
      const assinatura = `${destinoPerfil}|${normalizarUsuario(destinoUsuario)}|${titulo}|${mensagem}`;
      const agora = Date.now();
      const anterior = ultimasNotifFila.get(assinatura) || 0;
      if (agora - anterior < 15000) return;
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

  window.NaReguaCorpoDados = {
    chaves,
    eventoSessao,
    eventoEstado,
    ADMIN_UID_FIREBASE,
    DIAS_VALIDADE,
    MS_DIA,
    CONTEUDO_PERFIL,
    TEMAS,
    TAMANHOS_FONTE,
    FAMILIAS_FONTE,
    obterAuthFirebase,
    normalizarEmail,
    usuarioParaEmailLogin,
    removerSenhaDaConta,
    limparSenhaSeSincronizado,
    normalizarUsuario,
    normalizarContaValidade,
    lerJson,
    salvarJson,
    contaBateUsuario,
    obterTema,
    aplicarTema,
    obterFonteTam,
    aplicarFonteTam,
    obterFonteFam,
    aplicarFonteFam,
    emitirEstado,
    lerContas,
    salvarContas,
    espelharContaAutenticadaNoEstado,
    obterSessao,
    obterConfigApp,
    salvarConfigApp,
    alternarNotificacoes,
    enviarNotificacao,
    obterStatusLoja,
    definirStatusLoja,
    itensVisiveis,
    contarNaoLidasCaixa,
    marcarCaixaLida,
    limparCaixaEntrada,
    formatarHora
  };
})();