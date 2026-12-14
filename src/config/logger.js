const winston = require('winston');
const env = require('./env');

const { combine, timestamp, errors, json, colorize, printf } = winston.format;

const SENSITIVE_KEYS = new Set([
  'password',
  'currentpassword',
  'newpassword',
  'token',
  'accesstoken',
  'refreshtoken',
  'tokenhash',
  'authorization',
  'cookie',
  'secret',
]);

function redactSensitive(value) {
  if (Array.isArray(value)) {
    return value.map(redactSensitive);
  }
  if (value && typeof value === 'object') {
    const cleaned = {};
    for (const [key, val] of Object.entries(value)) {
      if (SENSITIVE_KEYS.has(key.toLowerCase())) {
        cleaned[key] = '[REDACTED]';
      } else {
        cleaned[key] = redactSensitive(val);
      }
    }
    return cleaned;
  }
  return value;
}

const redactFormat = winston.format((info) => redactSensitive(info));

const devFormat = combine(
  colorize({ all: true }),
  timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
  errors({ stack: true }),
  redactFormat(),
  printf(({ timestamp: ts, level, message, stack, ...meta }) => {
    const metaString = Object.keys(meta).length ? ` ${JSON.stringify(meta)}` : '';
    if (stack) {
      return `${ts} [${level}]: ${message}\n${stack}${metaString}`;
    }
    return `${ts} [${level}]: ${message}${metaString}`;
  })
);

const prodFormat = combine(
  timestamp(),
  errors({ stack: true }),
  redactFormat(),
  json()
);

const logger = winston.createLogger({
  level: env.isTest ? 'error' : env.LOG_LEVEL,
  defaultMeta: { service: 'freelanceflow-api' },
  format: env.isProduction ? prodFormat : devFormat,
  transports: [new winston.transports.Console()],
});

module.exports = logger;
