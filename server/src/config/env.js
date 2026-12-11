/**
 * Startup environment validation using Zod.
 * - In production, refuses to start if required variables are missing/invalid
 *   or if any dev-only variable is set.
 * - Error messages strictly list ONLY variable NAMES, never values.
 */
import { z } from 'zod';

export const DEV_ONLY_ENV_VARS = [
  'DEV_AUTH_BYPASS',
  'DEV_BYPASS_UID',
  'DEV_BYPASS_EMAIL',
  'FIREBASE_AUTH_EMULATOR_HOST',
];

const NEO4J_SCHEMES = ['neo4j://', 'neo4j+s://', 'neo4j+ssc://', 'bolt://', 'bolt+s://', 'bolt+ssc://'];

const nonEmpty = z.string().trim().min(1);

const productionEnvSchema = z.object({
  NODE_ENV: z.literal('production'),
  PORT: z
    .string()
    .optional()
    .refine((v) => v === undefined || v === '' || (/^\d+$/.test(v) && Number(v) >= 1 && Number(v) <= 65535), {
      message: 'Invalid PORT',
    }),
  CORS_ORIGIN: nonEmpty.refine((val) => {
    const origins = val.split(',').map((s) => s.trim()).filter(Boolean);
    if (origins.length === 0) return false;
    return origins.every((o) => {
      if (o === '*' || o.includes('*')) return false;
      try {
        const parsed = new URL(o);
        return parsed.protocol === 'http:' || parsed.protocol === 'https:';
      } catch {
        return false;
      }
    });
  }, { message: 'Invalid CORS_ORIGIN' }),
  NEO4J_URI: nonEmpty.refine((val) => NEO4J_SCHEMES.some((s) => val.startsWith(s)), {
    message: 'Invalid NEO4J_URI',
  }),
  NEO4J_USERNAME: nonEmpty,
  NEO4J_PASSWORD: nonEmpty,
  FIREBASE_PROJECT_ID: nonEmpty,
  FIREBASE_CLIENT_EMAIL: nonEmpty.refine(
    (val) => val.includes('@') && val.endsWith('.gserviceaccount.com'),
    { message: 'Invalid FIREBASE_CLIENT_EMAIL' }
  ),
  FIREBASE_PRIVATE_KEY: nonEmpty,
  DEMO_USER_ID: z.string().optional(),
  DEMO_UID: z.string().optional(),
});

const nonProdEnvSchema = z.object({
  NODE_ENV: z.string().optional(),
  PORT: z
    .string()
    .optional()
    .refine((v) => v === undefined || v === '' || (/^\d+$/.test(v) && Number(v) >= 1 && Number(v) <= 65535), {
      message: 'Invalid PORT',
    }),
});

/**
 * Validate environment object without logging or leaking values.
 *
 * @param {Record<string, string | undefined>} [env=process.env]
 * @returns {{ ok: boolean, missingOrInvalid: string[], forbiddenDevVars: string[], errorMessage: string | null }}
 */
export function validateEnv(env = process.env) {
  const mode = env.NODE_ENV || 'development';

  if (mode !== 'production') {
    const result = nonProdEnvSchema.safeParse(env);
    if (result.success) {
      return { ok: true, missingOrInvalid: [], forbiddenDevVars: [], errorMessage: null };
    }
    const invalidNames = [...new Set(result.error.issues.map((i) => String(i.path[0])))];
    return {
      ok: false,
      missingOrInvalid: invalidNames,
      forbiddenDevVars: [],
      errorMessage: `[env] Invalid environment variable(s): ${invalidNames.join(', ')}`,
    };
  }

  // Production checks: reject any set dev-only variables
  const forbiddenDevVars = DEV_ONLY_ENV_VARS.filter((name) => {
    const val = env[name];
    return val !== undefined && String(val).trim() !== '';
  });

  const result = productionEnvSchema.safeParse(env);
  const missingOrInvalid = result.success
    ? []
    : [...new Set(result.error.issues.map((i) => String(i.path[0])))];

  if (forbiddenDevVars.length === 0 && missingOrInvalid.length === 0) {
    return { ok: true, missingOrInvalid: [], forbiddenDevVars: [], errorMessage: null };
  }

  const parts = [];
  if (missingOrInvalid.length > 0) {
    parts.push(`Missing or invalid required production variable(s): ${missingOrInvalid.join(', ')}`);
  }
  if (forbiddenDevVars.length > 0) {
    parts.push(`Forbidden dev-only variable(s) set in production: ${forbiddenDevVars.join(', ')}`);
  }

  return {
    ok: false,
    missingOrInvalid,
    forbiddenDevVars,
    errorMessage: `[env] Production environment validation failed. ${parts.join(' | ')}`,
  };
}

/**
 * Validate process.env and terminate with exit(1) if invalid.
 * Never prints variable values.
 */
export function validateEnvOrExit(env = process.env) {
  const res = validateEnv(env);
  if (!res.ok) {
    console.error(res.errorMessage);
    process.exit(1);
  }
  return res;
}

// Enforce automatically before Firebase/Neo4j SDKs initialize when running in production
if (process.env.NODE_ENV === 'production' && !process.env.VITEST) {
  validateEnvOrExit(process.env);
}
