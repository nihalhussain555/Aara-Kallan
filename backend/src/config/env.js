import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const BACKEND_ROOT = path.resolve(__dirname, '../..');
const DEFAULT_ENV_PATH = path.join(BACKEND_ROOT, '.env');

const VALID_NODE_ENVS = ['development', 'production', 'test'];

// Render assigns its own port and routes everything through 0.0.0.0.
export const DEFAULT_HOST = '0.0.0.0';

export function loadBackendEnv(envPath = DEFAULT_ENV_PATH) {
  if (fs.existsSync(envPath)) {
    dotenv.config({ path: envPath });
  } else {
    dotenv.config();
  }
}

export function parseClientUrls(rawValue) {
  if (typeof rawValue !== 'string') return [];
  return rawValue
    .split(',')
    .map((item) => item.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}

function isValidHttpUrl(value) {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function validateEnv(env = process.env) {
  const errors = [];
  const warnings = [];

  // PORT
  const rawPort = env.PORT;
  const port = Number(rawPort);
  if (!rawPort || String(rawPort).trim() === '') {
    errors.push('PORT is missing (expected a port number between 1 and 65535, e.g. 3001).');
  } else if (!Number.isInteger(port) || port < 1 || port > 65535) {
    errors.push(`PORT "${rawPort}" is invalid (expected an integer between 1 and 65535).`);
  }

  // HOST is optional; binding every interface is what PaaS routing (Render) needs.
  const rawHost = typeof env.HOST === 'string' ? env.HOST.trim() : '';
  const host = rawHost || DEFAULT_HOST;

  // CLIENT_URL
  const clientUrls = parseClientUrls(env.CLIENT_URL);
  if (clientUrls.length === 0) {
    errors.push('CLIENT_URL is missing (expected frontend origin URL, e.g. http://localhost:5173).');
  } else {
    const invalidUrls = clientUrls.filter((url) => !isValidHttpUrl(url));
    if (invalidUrls.length > 0) {
      errors.push(
        `CLIENT_URL contains invalid URL(s): ${invalidUrls.join(', ')} (expected http:// or https:// origins).`
      );
    }
    if (env.NODE_ENV === 'production' && clientUrls.some((url) => /localhost|127\.0\.0\.1/.test(url))) {
      warnings.push(
        'CLIENT_URL still points at a localhost origin while NODE_ENV=production, so the deployed '
        + 'frontend will be rejected by CORS. Set it to the public frontend URL.'
      );
    }
  }

  // MONGODB_URI is optional: rooms live in server memory and no driver is installed.
  const mongodbUri = typeof env.MONGODB_URI === 'string' ? env.MONGODB_URI.trim() : '';
  if (mongodbUri && !/^mongodb(\+srv)?:\/\/.+/.test(mongodbUri)) {
    errors.push(
      'MONGODB_URI is invalid (must start with mongodb:// or mongodb+srv://).'
    );
  }
  if (!mongodbUri) {
    warnings.push(
      'MONGODB_URI is not set — rooms are kept in server memory only, so live games end on every '
      + 'restart or scale-out. Set an Atlas URI when permanent game storage is added.'
    );
  }

  // NODE_ENV
  const nodeEnv = typeof env.NODE_ENV === 'string' ? env.NODE_ENV.trim() : '';
  if (!nodeEnv) {
    errors.push(
      `NODE_ENV is missing (expected one of: ${VALID_NODE_ENVS.join(', ')}).`
    );
  } else if (!VALID_NODE_ENVS.includes(nodeEnv)) {
    errors.push(
      `NODE_ENV "${nodeEnv}" is invalid (expected one of: ${VALID_NODE_ENVS.join(', ')}).`
    );
  }

  if (errors.length > 0) {
    const message = [
      'Backend environment configuration error:',
      ...errors.map((err) => `  - ${err}`),
      'Create backend/.env from backend/.env.example and set all required variables.',
    ].join('\n');
    throw new Error(message);
  }

  return {
    port,
    host,
    clientUrls,
    clientUrl: clientUrls[0],
    mongodbUri: mongodbUri || null,
    nodeEnv,
    jwtSecret: env.JWT_SECRET ? String(env.JWT_SECRET) : undefined,
    warnings,
  };
}
