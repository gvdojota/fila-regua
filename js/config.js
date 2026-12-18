(function () {
  window.NaReguaConfig = {
    chaves: {
      perfilAtivo: 'naregua_perfil_ativo_v2',
      sessaoAtiva: 'naregua_sessao_ativa_v2',
      contas: 'naregua_contas_v2',
      fila: 'naregua_fila_v2',
      statusLoja: 'naregua_status_loja_v2',
      notificacoes: 'naregua_notificacoes_v2',
      caixaEntrada: 'naregua_caixa_entrada_v2',
      configApp: 'naregua_config_app_v2',
      tema: 'naregua_tema_v2',
      pixBarbeiros: 'naregua_pix_barbeiros_v1'
    },
    perfisValidos: ['cliente', 'barbeiro', 'admin'],
    eventoPerfil: 'naregua:perfil-alterado',
    eventoSessao: 'naregua:sessao-alterada',
    eventoFila: 'naregua:fila-alterada',
    eventoEstado: 'naregua:estado-alterado',
    contasIniciais: [
      {
        id: 'cli-1',
        nome: 'Cliente Teste',
        usuario: 'cliente',
        senha: '123',
        perfil: 'cliente',
        barbeiroId: null
      },
      {
        id: 'barb-1',
        nome: 'Para',
        usuario: 'para',
        aliases: ['barbeiro', 'barb1'],
        senha: 'barbeariadopara',
        perfil: 'barbeiro',
        barbeiroId: 'barb-1'
      },
      {
        id: 'adm-1',
        nome: 'Admin Master',
        usuario: 'gvdojota',
        aliases: ['admin'],
        senha: 'Gv@37642868',
        perfil: 'admin',
        barbeiroId: null
      }
    ]
  };
})();
