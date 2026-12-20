import { describe, it, expect } from 'vitest';
import { spawnSync } from 'child_process';
import path from 'path';
import os from 'os';
import { fileURLToPath } from 'url';
import { validateEnv, DEV_ONLY_ENV_VARS } from '../src/config/env.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const serverEntryPath = path.resolve(__dirname, '../src/index.js');

const validProdEnv = {
  NODE_ENV: 'production',
  PORT: '3001',
  CORS_ORIGIN: 'https://synapse.example.com',
  NEO4J_URI: 'neo4j+s://example.databases.neo4j.io',
  NEO4J_USERNAME: 'neo4j',
  NEO4J_PASSWORD: 'super-secret-password-value',
  FIREBASE_PROJECT_ID: 'synapse-prod',
  FIREBASE_CLIENT_EMAIL: 'firebase-adminsdk@synapse-prod.iam.gserviceaccount.com',
  FIREBASE_PRIVATE_KEY: '-----BEGIN PRIVATE KEY-----\\nFAKEKEYDATA\\n-----END PRIVATE KEY-----\\n',
};

describe('Startup Environment Validation (env.js)', () => {
  it('accepts a valid production environment configuration', () => {
    const res = validateEnv({ ...validProdEnv });
    expect(res.ok).toBe(true);
    expect(res.missingOrInvalid).toEqual([]);
    expect(res.forbiddenDevVars).toEqual([]);
    expect(res.errorMessage).toBeNull();
  });

  it('rejects missing required variables in production and lists ONLY variable names (never values)', () => {
    const env = { ...validProdEnv };
    delete env.NEO4J_URI;
    delete env.FIREBASE_PRIVATE_KEY;

    const res = validateEnv(env);
    expect(res.ok).toBe(false);
    expect(res.missingOrInvalid).toContain('NEO4J_URI');
    expect(res.missingOrInvalid).toContain('FIREBASE_PRIVATE_KEY');
    expect(res.errorMessage).toContain('NEO4J_URI');
    expect(res.errorMessage).toContain('FIREBASE_PRIVATE_KEY');
    // Must NEVER leak any secret value
    expect(res.errorMessage).not.toContain('super-secret-password-value');
    expect(res.errorMessage).not.toContain('synapse-prod');
  });

  it('rejects invalid CORS_ORIGIN (wildcard), non-service-account FIREBASE_CLIENT_EMAIL, and invalid NEO4J_URI without exposing values', () => {
    const res = validateEnv({
      ...validProdEnv,
      CORS_ORIGIN: '*',
      NEO4J_URI: 'http://not-a-neo4j-uri',
      FIREBASE_CLIENT_EMAIL: 'not-a-service-account@example.com',
    });
    expect(res.ok).toBe(false);
    expect(res.missingOrInvalid).toContain('CORS_ORIGIN');
    expect(res.missingOrInvalid).toContain('NEO4J_URI');
    expect(res.missingOrInvalid).toContain('FIREBASE_CLIENT_EMAIL');
    expect(res.errorMessage).not.toContain('*');
    expect(res.errorMessage).not.toContain('http://not-a-neo4j-uri');
    expect(res.errorMessage).not.toContain('not-a-service-account@example.com');
  });

  it.each(DEV_ONLY_ENV_VARS)(
    'refuses production startup if dev-only variable %s is set (never printing its value)',
    (devVar) => {
      const secretMarker = `secret-dev-val-for-${devVar}`;
      const res = validateEnv({
        ...validProdEnv,
        [devVar]: secretMarker,
      });
      expect(res.ok).toBe(false);
      expect(res.forbiddenDevVars).toContain(devVar);
      expect(res.errorMessage).toContain(devVar);
      expect(res.errorMessage).not.toContain(secretMarker);
    }
  );

  it('allows development defaults when NODE_ENV is development or test', () => {
    const resDev = validateEnv({ NODE_ENV: 'development' });
    const resTest = validateEnv({ NODE_ENV: 'test' });
    expect(resDev.ok).toBe(true);
    expect(resTest.ok).toBe(true);
  });

  it('exits with code 1 when launching server entrypoint in production with missing/dev env vars', () => {
    // Run in os.tmpdir() so dotenv does not load any workspace .env file
    const proc = spawnSync(process.execPath, [serverEntryPath], {
      cwd: os.tmpdir(),
      env: {
        PATH: process.env.PATH,
        NODE_ENV: 'production',
        NEO4J_PASSWORD: 'do-not-leak-this-password',
        DEV_AUTH_BYPASS: 'true',
      },
      encoding: 'utf8',
    });

    expect(proc.status).toBe(1);
    expect(proc.stderr).toContain('CORS_ORIGIN');
    expect(proc.stderr).toContain('NEO4J_URI');
    expect(proc.stderr).toContain('DEV_AUTH_BYPASS');
    expect(proc.stderr).not.toContain('do-not-leak-this-password');
  });

  it('starts cleanly with only the required Render production variables (without optional PORT or DEMO_USER_ID)', () => {
    const renderRequiredOnly = {
      NODE_ENV: 'production',
      CORS_ORIGIN: 'https://my-synapse.vercel.app',
      NEO4J_URI: 'neo4j+s://example.databases.neo4j.io',
      NEO4J_USERNAME: 'neo4j',
      NEO4J_PASSWORD: 'super-secret-password-value',
      FIREBASE_PROJECT_ID: 'synapse-prod',
      FIREBASE_CLIENT_EMAIL: 'firebase-adminsdk@synapse-prod.iam.gserviceaccount.com',
      FIREBASE_PRIVATE_KEY: '-----BEGIN PRIVATE KEY-----\\nFAKEKEYDATA\\n-----END PRIVATE KEY-----\\n',
    };
    const res = validateEnv(renderRequiredOnly);
    expect(res).toEqual({
      ok: true,
      missingOrInvalid: [],
      forbiddenDevVars: [],
      errorMessage: null,
    });
  });
});
