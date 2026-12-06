import test from 'node:test';
import assert from 'node:assert/strict';
import { parseClientUrls, validateEnv } from '../src/config/env.js';

const VALID_ENV = {
  PORT: '3001',
  CLIENT_URL: 'http://localhost:5173',
  MONGODB_URI: 'mongodb://localhost:27017/aara-kallan',
  NODE_ENV: 'development',
};

test('validateEnv succeeds with valid environment variables', () => {
  const cfg = validateEnv(VALID_ENV);
  assert.equal(cfg.port, 3001);
  assert.deepEqual(cfg.clientUrls, ['http://localhost:5173']);
  assert.equal(cfg.mongodbUri, 'mongodb://localhost:27017/aara-kallan');
  assert.equal(cfg.nodeEnv, 'development');
});

test('validateEnv supports comma-separated CLIENT_URL origins', () => {
  const urls = parseClientUrls('http://localhost:5173/, https://aarakallan.example.com/');
  assert.deepEqual(urls, ['http://localhost:5173', 'https://aarakallan.example.com']);

  const cfg = validateEnv({
    ...VALID_ENV,
    CLIENT_URL: 'http://localhost:5173/, https://aarakallan.example.com/',
  });
  assert.deepEqual(cfg.clientUrls, ['http://localhost:5173', 'https://aarakallan.example.com']);
});

test('validateEnv throws meaningful error when required variables are missing', () => {
  assert.throws(
    () => validateEnv({}),
    (err) => {
      assert.match(err.message, /PORT is missing/);
      assert.match(err.message, /CLIENT_URL is missing/);
      assert.match(err.message, /MONGODB_URI is missing/);
      assert.match(err.message, /NODE_ENV is missing/);
      assert.match(err.message, /backend\/\.env\.example/);
      return true;
    }
  );
});

test('validateEnv rejects invalid PORT, CLIENT_URL, MONGODB_URI, and NODE_ENV', () => {
  assert.throws(
    () =>
      validateEnv({
        PORT: '99999',
        CLIENT_URL: 'not-a-url',
        MONGODB_URI: 'http://wrong-scheme',
        NODE_ENV: 'staging',
      }),
    (err) => {
      assert.match(err.message, /PORT "99999" is invalid/);
      assert.match(err.message, /CLIENT_URL contains invalid URL/);
      assert.match(err.message, /MONGODB_URI is invalid/);
      assert.match(err.message, /NODE_ENV "staging" is invalid/);
      return true;
    }
  );
});
