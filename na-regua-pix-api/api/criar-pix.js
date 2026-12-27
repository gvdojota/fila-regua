export default async function handler(req, res) {
  // Libera CORS para o seu site na-regua-f92a6.web.app
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ erro: 'Use POST' });

  const token = process.env.MERCADOPAGO_ACCESS_TOKEN;
  if (!token) {
    return res.status(500).json({ erro: 'MERCADOPAGO_ACCESS_TOKEN não configurado.' });
  }

  try {
    const { valor, descricao, email, referencia } = req.body || {};
    const amount = Number(valor);

    if (!amount || amount <= 0) {
      return res.status(400).json({ erro: 'Valor inválido.' });
    }

    const idempotencyKey = `${referencia || 'pix'}-${Date.now()}`;

    const mpResp = await fetch('https://api.mercadopago.com/v1/payments', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        'X-Idempotency-Key': idempotencyKey
      },
      body: JSON.stringify({
        transaction_amount: Number(amount.toFixed(2)),
        description: String(descricao || 'Na Régua - Pagamento PIX'),
        payment_method_id: 'pix',
        external_reference: String(referencia || ''),
        payer: {
          email: String(email || 'cliente@naregua.app')
        }
      })
    });

    const data = await mpResp.json();
    if (!mpResp.ok) {
      return res.status(mpResp.status).json({ erro: data.message || 'Erro no Mercado Pago', detalhes: data });
    }

    const tx = data.point_of_interaction?.transaction_data || {};

    return res.status(200).json({
      id: data.id,
      status: data.status,
      qr_code: tx.qr_code || '',
      qr_code_base64: tx.qr_code_base64 || '',
      ticket_url: tx.ticket_url || ''
    });
  } catch (err) {
    return res.status(500).json({ erro: 'Falha ao gerar PIX', detalhes: String(err) });
  }
}