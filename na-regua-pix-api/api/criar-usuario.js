import admin from 'firebase-admin';

function initFirebaseAdmin() {
  if (admin.apps.length) return admin.app();

  const rawServiceAccount = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (rawServiceAccount) {
    const parsed = JSON.parse(rawServiceAccount);
    return admin.initializeApp({
      credential: admin.credential.cert(parsed)
    });
  }

  return admin.initializeApp({
    credential: admin.credential.applicationDefault()
  });
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ erro: 'Método não permitido.' });
  }

  try {
    const { email, senha, nome, barbeiroId, cpf } = req.body || {};
    const emailLimpo = String(email || '').trim().toLowerCase();
    const senhaLimpa = String(senha || '');
    const nomeLimpo = String(nome || '').trim();

    if (!emailLimpo || senhaLimpa.length < 6) {
      return res.status(400).json({
        erro: 'Informe um e-mail válido e uma senha com pelo menos 6 caracteres.'
      });
    }

    initFirebaseAdmin();

    const userRecord = await admin.auth().createUser({
      email: emailLimpo,
      password: senhaLimpa,
      displayName: nomeLimpo || emailLimpo
    });

    const db = admin.firestore();
    await db
      .collection('usuarios')
      .doc(userRecord.uid)
      .set(
        {
          uid: userRecord.uid,
          email: emailLimpo,
          nome: nomeLimpo || emailLimpo,
          perfil: 'barbeiro',
          barbeiroId: barbeiroId || null,
          cpf: cpf || null,
          criadoEm: admin.firestore.FieldValue.serverTimestamp()
        },
        { merge: true }
      );

    return res.status(201).json({
      uid: userRecord.uid,
      email: userRecord.email
    });
  } catch (err) {
    const codigo = err?.code || '';
    if (codigo === 'auth/email-already-exists') {
      return res.status(409).json({ erro: 'Este e-mail já está cadastrado no Firebase Auth.' });
    }
    return res.status(500).json({
      erro: err?.message || 'Erro interno ao criar usuário no Firebase.'
    });
  }
}