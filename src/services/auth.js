import crypto from 'node:crypto';
import argon2 from 'argon2';

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

function safeEqual(a, b) {
  // Comparaison en temps constant, même si les longueurs diffèrent
  return crypto.timingSafeEqual(Buffer.from(sha256(a)), Buffer.from(sha256(b)));
}

export function createAuthService({ db, config }) {
  const { username: adminUser, passwordHash, sessionHours } = config.admin;

  const s = {
    insert: db.prepare(
      'INSERT INTO admin_sessions (token_hash, username, ip, user_agent, expires_at) VALUES (?, ?, ?, ?, ?)',
    ),
    get: db.prepare('SELECT * FROM admin_sessions WHERE token_hash = ? AND expires_at > ?'),
    delete: db.prepare('DELETE FROM admin_sessions WHERE token_hash = ?'),
    purgeExpired: db.prepare('DELETE FROM admin_sessions WHERE expires_at <= ?'),
  };

  // Hash factice : on fait toujours un argon2.verify, même si l'identifiant est
  // faux, pour ne pas révéler par le temps de réponse si l'identifiant existe.
  let dummyHash;
  const getDummyHash = async () => (dummyHash ??= await argon2.hash(crypto.randomBytes(16).toString('hex')));

  async function verifyCredentials(username, password) {
    if (!passwordHash) return false;
    const userOk = safeEqual(username, adminUser);
    const hash = userOk ? passwordHash : await getDummyHash();
    let passOk = false;
    try {
      passOk = await argon2.verify(hash, password);
    } catch {
      passOk = false;
    }
    return userOk && passOk;
  }

  function createSession(username, { ip, userAgent } = {}) {
    const token = crypto.randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + sessionHours * 3600_000);
    s.insert.run(sha256(token), username, ip ?? null, (userAgent ?? '').slice(0, 300), expiresAt.toISOString());
    return { token, expiresAt };
  }

  function getSession(token) {
    if (!token || typeof token !== 'string' || token.length > 100) return null;
    return s.get.get(sha256(token), new Date().toISOString()) ?? null;
  }

  const destroySession = (token) => token && s.delete.run(sha256(token));
  const purgeExpired = () => s.purgeExpired.run(new Date().toISOString()).changes;

  return { verifyCredentials, createSession, getSession, destroySession, purgeExpired };
}
