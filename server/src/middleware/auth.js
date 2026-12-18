import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { writeAuditLog } from '../db.js';

export function signAuthToken(user) {
  return jwt.sign(
    { sub: user.id, email: user.email, role: user.role, name: user.name },
    config.jwtSecret,
    { expiresIn: config.jwtExpiresIn }
  );
}

export function sanitizeUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    preferredLang: row.preferred_lang,
    createdAt: row.created_at,
  };
}

export function createAuthMiddleware(db) {
  function requireAuth(req, res, next) {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : null;
    if (!token) {
      return res.status(401).json({ error: 'Authentication required. Please sign in.' });
    }
    try {
      const payload = jwt.verify(token, config.jwtSecret);
      const user = db
        .prepare('SELECT id, name, email, role, preferred_lang, created_at FROM users WHERE id = ?')
        .get(payload.sub);
      if (!user) {
        return res.status(401).json({ error: 'Session is no longer valid. Please sign in again.' });
      }
      req.user = user;
      return next();
    } catch {
      return res.status(401).json({ error: 'Invalid or expired authentication token.' });
    }
  }

  function requireRole(...allowedRoles) {
    return (req, res, next) => {
      if (!req.user) {
        return res.status(401).json({ error: 'Authentication required.' });
      }
      if (!allowedRoles.includes(req.user.role)) {
        writeAuditLog(db, {
          userId: req.user.id,
          userEmail: req.user.email,
          userRole: req.user.role,
          action: 'access_denied',
          targetType: 'endpoint',
          targetId: `${req.method} ${req.originalUrl}`,
          details: { requiredRoles: allowedRoles, actualRole: req.user.role },
          ip: req.ip,
        });
        return res.status(403).json({
          error: `Forbidden: requires role ${allowedRoles.join(' or ')}. Your role is "${req.user.role}".`,
          requiredRoles: allowedRoles,
          yourRole: req.user.role,
        });
      }
      return next();
    };
  }

  return { requireAuth, requireRole };
}
