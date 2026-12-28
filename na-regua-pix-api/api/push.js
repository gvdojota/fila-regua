const webpush = require('web-push');

webpush.setVapidDetails(
  process.env.VAPID_EMAIL || 'mailto:contato@naregua.app',
  process.env.VAPID_PUBLIC_KEY,
  process.env.VAPID_PRIVATE_KEY
);

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const { subscriptions, titulo, mensagem, tag } = req.body || {};

    if (!Array.isArray(subscriptions) || !subscriptions.length) {
      return res.status(400).json({ error: 'Nenhuma subscription informada' });
    }

    const payload = JSON.stringify({
      title: titulo || 'Na Régua',
      body: mensagem || 'Atualização na fila!',
      tag: tag || 'naregua-push'
    });

    const opcoes = {
      TTL: 60,
      urgency: 'high'
    };

    const resultados = await Promise.allSettled(
      subscriptions.map((sub) => webpush.sendNotification(sub, payload, opcoes))
    );

    const enviados = resultados.filter((r) => r.status === 'fulfilled').length;
    const falhas = resultados.filter((r) => r.status === 'rejected').length;

    return res.status(200).json({ ok: true, enviados, falhas });
  } catch (err) {
    console.error('Erro ao enviar Web Push:', err);
    return res.status(500).json({ error: err.message });
  }
};