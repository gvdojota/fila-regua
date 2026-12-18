(function () {
  let audioCtx = null;

  function garantirAudio() {
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) audioCtx = new Ctx();
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
  }

  function tocarSomAlerta(tipo = 'padrao') {
    try {
      garantirAudio();
      if (!audioCtx) return;

      const agora = audioCtx.currentTime;
      const notas =
        tipo === 'promo'
          ? [523.25, 659.25, 783.99]
          : tipo === 'fila'
            ? [880, 1174.66]
            : [660, 880];

      notas.forEach((freq, i) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, agora + i * 0.14);
        gain.gain.setValueAtTime(0.001, agora + i * 0.14);
        gain.gain.exponentialRampToValueAtTime(0.22, agora + i * 0.14 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, agora + i * 0.14 + 0.25);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(agora + i * 0.14);
        osc.stop(agora + i * 0.14 + 0.28);
      });
    } catch (_) {}
  }

  async function pedirPermissao() {
    garantirAudio();
    if ('serviceWorker' in navigator) {
      try {
        await navigator.serviceWorker.register('./sw.js');
      } catch (_) {}
    }
    if ('Notification' in window && Notification.permission === 'default') {
      try {
        return await Notification.requestPermission();
      } catch (_) {}
    }
    return 'Notification' in window ? Notification.permission : 'denied';
  }

  async function dispararAlerta({ titulo, mensagem, tipo = 'padrao', tag = 'naregua-alerta' }) {
    const cfg = window.NaReguaCorpo?.obterConfigApp?.() || {};
    if (cfg.notificacaoCelular === false) return;

    if (cfg.somAlerta !== false) {
      tocarSomAlerta(tipo);
    }
    if (cfg.vibrarProximo !== false && navigator.vibrate) {
      try {
        navigator.vibrate([220, 100, 220]);
      } catch (_) {}
    }

    const antigo = document.querySelector('.toast-celular');
    if (antigo) antigo.remove();
    const toast = document.createElement('div');
    toast.className = 'toast-celular';
    toast.innerHTML = `<strong>${titulo}</strong><span>${mensagem}</span>`;
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 4500);

    if (!('Notification' in window) || Notification.permission !== 'granted') return;

    const opcoes = {
      body: mensagem,
      icon: './img/logo.jpeg',
      badge: './img/logo.jpeg',
      vibrate: [250, 120, 250],
      requireInteraction: true,
      tag,
      renotify: true
    };

    try {
      const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.ready : null;
      if (reg && reg.showNotification) {
        await reg.showNotification(titulo, opcoes);
      } else {
        new Notification(titulo, opcoes);
      }
    } catch (_) {}
  }

  document.addEventListener('pointerdown', garantirAudio, { once: true });

  window.NaReguaAlerta = {
    pedirPermissao,
    disparar: dispararAlerta,
    tocarSom: tocarSomAlerta
  };
})();
