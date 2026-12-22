(function () {
  const CHAVE_INDICACOES = 'naregua_indicacoes_v1';
  const META_BONUS = 2;

  function lerJson(chave, fallback) {
    try {
      const raw = localStorage.getItem(chave);
      return raw ? JSON.parse(raw) : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function salvarJson(chave, valor) {
    try {
      localStorage.setItem(chave, JSON.stringify(valor));
    } catch (_) {}
  }

  function limparCpf(v) {
    return String(v || '').replace(/\D/g, '');
  }

  function normId(v) {
    return String(v || '').trim().toLowerCase();
  }

  function obterLista() {
    const lista = lerJson(CHAVE_INDICACOES, []);
    return Array.isArray(lista) ? lista : [];
  }

  function salvarLista(lista) {
    salvarJson(CHAVE_INDICACOES, lista);
    document.dispatchEvent(new CustomEvent('naregua:estado-alterado'));
  }

  function registrarIndicacao({ indicadorId, indicadorCpf, indicadoId, indicadoNome, indicadoCpf }) {
    const indCpf = limparCpf(indicadorCpf);
    const novoCpf = limparCpf(indicadoCpf);
    if (!indicadorId || !novoCpf || novoCpf.length !== 11) {
      return { ok: false, motivo: 'CPF do indicado inválido.' };
    }
    if (indCpf && indCpf === novoCpf) {
      return { ok: false, motivo: 'Autoindicação não é permitida.' };
    }

    const lista = obterLista();
    // Antifraude: cada CPF indicado só pode contar uma única vez na história do app
    if (lista.some((i) => limparCpf(i.indicadoCpf) === novoCpf)) {
      return { ok: false, motivo: 'Este CPF já foi usado em uma indicação anterior.' };
    }

    lista.unshift({
      id: `ind-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      indicadorId: normId(indicadorId),
      indicadorCpf: indCpf,
      indicadoId: normId(indicadoId),
      indicadoNome: String(indicadoNome || indicadoId).trim(),
      indicadoCpf: novoCpf,
      consumidaEmBonus: false,
      criadaEm: Date.now()
    });

    salvarLista(lista);
    return { ok: true };
  }

  function obterResumoPorBarbeiro(barbeiros) {
    const lista = obterLista();
    return (Array.isArray(barbeiros) ? barbeiros : []).map((b) => {
      const id = normId(b.id);
      const pendentes = lista.filter((i) => normId(i.indicadorId) === id && !i.consumidaEmBonus);
      const totalHistorico = lista.filter((i) => normId(i.indicadorId) === id).length;
      const prontoParaBonus = pendentes.length >= META_BONUS;
      return {
        barbeiroId: id,
        nome: b.nome,
        cpf: b.conta?.cpf || '',
        pendentesCount: pendentes.length,
        totalHistorico,
        prontoParaBonus,
        pendentes
      };
    });
  }

  function aprovarBonus30Dias(barbeiroId) {
    const id = normId(barbeiroId);
    const lista = obterLista();
    const pendentesIds = lista
      .filter((i) => normId(i.indicadorId) === id && !i.consumidaEmBonus)
      .slice(0, META_BONUS)
      .map((i) => i.id);

    if (pendentesIds.length < META_BONUS) return false;

    const atualizada = lista.map((i) =>
      pendentesIds.includes(i.id)
        ? { ...i, consumidaEmBonus: true, aprovadoEm: Date.now() }
        : i
    );
    salvarLista(atualizada);
    return true;
  }

  window.NaReguaIndicacoes = {
    META_BONUS,
    limparCpf,
    obterLista,
    registrarIndicacao,
    obterResumoPorBarbeiro,
    aprovarBonus30Dias
  };
})();