import { logger } from '../logger.js';

export function errorHandler(err, req, res, _next) {
  if (err?.code === 'LIMIT_FILE_SIZE') {
    return res.status(400).json({ error: 'Photo exceeds maximum allowed size (2 MB).' });
  }
  if (err?.name === 'ZodError') {
    return res.status(400).json({
      error: 'Validation failed',
      details: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    });
  }
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid JSON request body.' });
  }

  const status = Number.isInteger(err?.status) ? err.status : 500;
  if (status >= 500) {
    logger.error('Unhandled API error', {
      method: req.method,
      path: req.originalUrl,
      error: err?.message,
    });
  }

  return res.status(status).json({
    error: status >= 500 ? 'Internal server error. Please try again.' : err.message || 'Request failed.',
  });
}
