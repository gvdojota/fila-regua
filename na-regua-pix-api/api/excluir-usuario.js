import admin from 'firebase-admin';

const ADMIN_UID = 'YldgJhWvSHQKdS9UY5RPGP5DE1l1';

function initAdmin() {
  if (admin.apps.length) return;
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_KEY;
  if (!raw) throw new Error('FIREBASE_SERVICE_ACCOUNT_KEY não está definida na Vercel');
  const serviceAccount = JSON.parse(raw);
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount)
  });
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  try {
    initAdmin();

    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Token de autenticação ausente' });
    }

    const idToken = authHeader.slice(7).trim();
    const decoded = await admin.auth().verifyIdToken(idToken);

    if (decoded.uid !== ADMIN_UID) {
      return res.status(403).json({ error: 'Apenas o Admin pode excluir contas' });
    }

    const { uid, email } = req.body || {};
    if (!uid && !email) {
      return res.status(400).json({ error: 'Informe uid ou email' });
    }

    const db = admin.firestore();
    let targetUid = uid ? String(uid).trim() : '';

    if (!targetUid && email) {
      const emailLimpo = String(email).trim().toLowerCase();
      try {
        const user = await admin.auth().getUserByEmail(emailLimpo);
        targetUid = user.uid;
      } catch (err) {
        if (err.code !== 'auth/user-not-found') throw err;
        const snap = await db.collection('usuarios').where('email', '==', emailLimpo).limit(1).get();
        if (!snap.empty) targetUid = snap.docs[0].id;
      }
    }

    if (!targetUid) {
      return res.status(200).json({ ok: true, aviso: 'Usuário não encontrado no Auth nem no Firestore' });
    }

    if (targetUid === ADMIN_UID) {
      return res.status(400).json({ error: 'Não é permitido excluir a conta Admin' });
    }

    let deletedAuth = false;
    try {
      await admin.auth().deleteUser(targetUid);
      deletedAuth = true;
    } catch (err) {
      if (err.code !== 'auth/user-not-found') throw err;
    }

    const userDocRef = db.collection('usuarios').doc(targetUid);
    const userDocSnap = await userDocRef.get();
    let deletedFirestore = false;
    if (userDocSnap.exists) {
      await userDocRef.delete();
      deletedFirestore = true;
    }

    return res.status(200).json({
      ok: true,
      uid: targetUid,
      deletedAuth,
      deletedFirestore
    });
  } catch (err) {
    console.error('Erro ao excluir usuário:', err);
    return res.status(500).json({ error: err.message });
  }
}
