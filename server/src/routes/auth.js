import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { writeAuditLog } from '../db.js';
import { sanitizeUser, signAuthToken } from '../middleware/auth.js';
import { loginSchema, registerSchema, validateBody } from '../validation/schemas.js';

export function createAuthRouter(db, { requireAuth, authLimiter }) {
  const router = Router();

  router.post('/login', authLimiter, validateBody(loginSchema), (req, res) => {
    const email = req.validated.email.toLowerCase();
    const { password } = req.validated;

    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    const valid = user ? bcrypt.compareSync(password, user.password_hash) : false;

    if (!user || !valid) {
      writeAuditLog(db, {
        userEmail: email,
        userRole: user?.role ?? 'unknown',
        action: 'login_failed',
        targetType: 'auth',
        targetId: email,
        details: { reason: 'invalid_credentials' },
        ip: req.ip,
      });
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const token = signAuthToken(user);
    writeAuditLog(db, {
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: 'login',
      targetType: 'auth',
      targetId: String(user.id),
      details: { role: user.role },
      ip: req.ip,
    });

    return res.json({
      token,
      user: sanitizeUser(user),
    });
  });

  // Public registration always creates a "driver" account (prevents self-elevation).
  router.post('/register', authLimiter, validateBody(registerSchema), (req, res) => {
    const { name, password, preferredLang } = req.validated;
    const email = req.validated.email.toLowerCase();

    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const passwordHash = bcrypt.hashSync(password, 10);
    const info = db
      .prepare('INSERT INTO users (name, email, password_hash, role, preferred_lang) VALUES (?, ?, ?, ?, ?)')
      .run(name, email, passwordHash, 'driver', preferredLang);

    const user = db
      .prepare('SELECT id, name, email, role, preferred_lang, created_at FROM users WHERE id = ?')
      .get(info.lastInsertRowid);

    const token = signAuthToken(user);
    writeAuditLog(db, {
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: 'register',
      targetType: 'user',
      targetId: String(user.id),
      details: { role: 'driver' },
      ip: req.ip,
    });

    return res.status(201).json({
      token,
      user: sanitizeUser(user),
    });
  });

  router.get('/me', requireAuth, (req, res) => {
    return res.json({ user: sanitizeUser(req.user) });
  });

  return router;
}
