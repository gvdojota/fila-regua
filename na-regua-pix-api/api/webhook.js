export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(200).send('OK');

  const token = process.env.MERCADOPAGO_ACCESS_TOKEN;
  const paymentId = req.body?.data?.id || req.query?.['data.id'] || req.query?.id;

  if (!paymentId || !token) {
    return res.status(200).json({ recebido: true });
  }

  try {
    const mpResp = await fetch(`https://api.mercadopago.com/v1/payments/${paymentId}`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    const pagamento = await mpResp.json();

    console.log('Webhook MP recebido:', {
      id: pagamento.id,
      status: pagamento.status,
      referencia: pagamento.external_reference
    });

    // No próximo passo conectamos aqui a atualização automática no Firestore
    return res.status(200).json({ ok: true, status: pagamento.status });
  } catch (err) {
    console.error('Erro no webhook:', err);
    return res.status(200).json({ ok: false });
  }
}