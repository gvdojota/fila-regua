export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'GET') {
    return res.status(405).json({ erro: 'Método não permitido.' });
  }

  const id = String(req.query?.id || '').trim();
  if (!id) {
    return res.status(400).json({ erro: 'Informe o ID do pagamento.' });
  }

  const accessToken = process.env.MERCADOPAGO_ACCESS_TOKEN || process.env.MP_ACCESS_TOKEN;
  if (!accessToken) {
    return res.status(500).json({ erro: 'MP_ACCESS_TOKEN não configurado na Vercel.' });
  }

  try {
    const resp = await fetch(`https://api.mercadopago.com/v1/payments/${encodeURIComponent(id)}`, {
      headers: {
        Authorization: `Bearer ${accessToken}`
      }
    });

    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      return res.status(resp.status).json({
        erro: data.message || 'Erro ao consultar pagamento no Mercado Pago.'
      });
    }

    return res.status(200).json({
      id: data.id,
      status: data.status, // 'pending' | 'approved' | 'rejected' | 'cancelled'
      status_detail: data.status_detail
    });
  } catch (err) {
    return res.status(500).json({ erro: err?.message || 'Erro interno ao consultar PIX.' });
  }
}