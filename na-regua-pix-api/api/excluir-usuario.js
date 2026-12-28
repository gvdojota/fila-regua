const admin = require('firebase-admin');

if (!admin.apps.length) {
  const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_KEY);
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount)
  });
}

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const { uid, email } = req.body || {};

    if (!uid && !email) {
      return res.status(400).json({ error: 'Informe uid ou email' });
    }

    let targetUid = uid;
    if (!targetUid && email) {
      const user = await admin.auth().getUserByEmail(String(email).trim().toLowerCase());
      targetUid = user.uid;
    }

    await admin.auth().deleteUser(targetUid);
    return res.status(200).json({ ok: true, uid: targetUid });
  } catch (err) {
    if (err.code === 'auth/user-not-found') {
      return res.status(200).json({ ok: true, aviso: 'Usuário já não existia no Auth' });
    }
    console.error('Erro ao excluir usuário no Firebase Auth:', err);
    return res.status(500).json({ error: err.message });
  }
};