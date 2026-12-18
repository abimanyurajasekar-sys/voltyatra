const REDACTED_KEYS = new Set([
  'password',
  'password_hash',
  'passwordhash',
  'authorization',
  'cookie',
  'token',
  'jwt',
  'secret',
  'apikey',
  'api_key',
  'openchargemap_api_key',
  'ors_api_key',
]);

/**
 * Recursively redact sensitive keys so credentials, tokens, and secrets
 * never appear in application logs or audit payloads.
 */
export function redactSensitive(value, depth = 0) {
  if (depth > 5 || value === null || value === undefined) return value;
  if (typeof value === 'string') {
    if (/^Bearer\s+\S+/i.test(value)) return 'Bearer [REDACTED]';
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactSensitive(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (REDACTED_KEYS.has(k.toLowerCase())) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = redactSensitive(v, depth + 1);
      }
    }
    return out;
  }
  return value;
}

function emit(level, message, meta = {}) {
  if (process.env.NODE_ENV === 'test' && level !== 'error') return;
  const entry = {
    ts: new Date().toISOString(),
    level,
    msg: message,
    ...redactSensitive(meta),
  };
  const line = JSON.stringify(entry);
  if (level === 'error') {
    console.error(line);
  } else {
    console.log(line);
  }
}

export const logger = {
  info: (msg, meta) => emit('info', msg, meta),
  warn: (msg, meta) => emit('warn', msg, meta),
  error: (msg, meta) => emit('error', msg, meta),
};
