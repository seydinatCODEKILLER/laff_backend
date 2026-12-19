/**
 * Global setup Vitest des tests E2E.
 *
 * Prépare une base de données dédiée (`laff_test`) sur le serveur PostgreSQL
 * pointé par DATABASE_URL (jamais la base de développement), y applique les
 * migrations, puis publie l'URL dans process.env pour les workers de test.
 *
 * Utilisation locale : `pnpm db:up && pnpm test:e2e`
 * (le conteneur Docker doit tourner ; la base `laff_test` est créée si
 * absente, vos données de dev dans `laff` ne sont jamais touchées).
 *
 * Pour cibler un autre serveur : TEST_DATABASE_URL=... pnpm test:e2e
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Client } from 'pg';

const TEST_DB = 'laff_test';

/** Lit .env à la racine (sans écraser process.env) — ConfigModule la lira
 *  aussi au démarrage de l'app, ici on n'a besoin que de DATABASE_URL. */
function readDotEnv(): Record<string, string> {
  const path = new URL('../.env', import.meta.url);
  if (!existsSync(path)) return {};
  const vars: Record<string, string> = {};
  for (const line of readFileSync(path, 'utf-8').split('\n')) {
    const match = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!match) continue;
    const value = match[2].replace(/^["']|["']$/g, '');
    vars[match[1]] = value;
  }
  return vars;
}

/** Remplace le nom de la base dans une URL PostgreSQL. */
function withDatabase(url: string, database: string) {
  const parsed = new URL(url);
  parsed.pathname = `/${database}`;
  return parsed.toString();
}

export async function setup() {
  const dotenv = readDotEnv();
  const sourceUrl = process.env.TEST_DATABASE_URL?.trim() ||
    process.env.DATABASE_URL?.trim() ||
    dotenv.DATABASE_URL;

  if (!sourceUrl) {
    throw new Error(
      'DATABASE_URL manquante : définissez-la dans .env (ou TEST_DATABASE_URL).',
    );
  }

  let testUrl: string;
  if (process.env.TEST_DATABASE_URL?.trim()) {
    // Serveur explicite : on considère que la base existe déjà.
    testUrl = process.env.TEST_DATABASE_URL.trim();
  } else {
    testUrl = withDatabase(sourceUrl, TEST_DB);
    // Créer la base de test si absente (via la base système "postgres").
    const admin = new Client({ connectionString: withDatabase(sourceUrl, 'postgres') });
    await admin.connect();
    try {
      await admin.query(`CREATE DATABASE "${TEST_DB}"`);
      console.log(`[e2e] base « ${TEST_DB} » créée`);
    } catch (error) {
      if ((error as { code?: string }).code !== '42P04') throw error;
    } finally {
      await admin.end();
    }
  }

  // Appliquer les migrations sur la base de test.
  execFileSync(
    process.execPath,
    ['node_modules/prisma/build/index.js', 'migrate', 'deploy'],
    {
      cwd: fileURLToPath(new URL('..', import.meta.url)),
      env: { ...process.env, DATABASE_URL: testUrl },
      stdio: 'inherit',
    },
  );

  // L'app de test doit pointer sur la base de test (priorité sur .env).
  process.env.DATABASE_URL = testUrl;

  // Valeurs par défaut pour les variables requises, si absentes
  // (utile en CI, où aucun .env n'existe).
  const defaults: Record<string, string> = {
    NODE_ENV: 'test',
    PORT: '3000',
    FRONTEND_URL: 'http://localhost:3001',
    JWT_ACCESS_SECRET: 'e2e-jwt-secret-0123456789abcdef0123456789abcdef',
    CLOUDINARY_CLOUD_NAME: 'test-cloud',
    CLOUDINARY_API_KEY: 'test-key',
    CLOUDINARY_API_SECRET: 'test-secret',
    LAFF_COMMISSION_PERCENT: '20',
    MAIL_HOST: 'localhost',
    MAIL_PORT: '1025',
    MAIL_USER: 'test@example.com',
    MAIL_PASSWORD: 'test-password',
  };
  for (const [key, value] of Object.entries(defaults)) {
    process.env[key] ??= value;
  }

  console.log(`[e2e] base de test prête : ${testUrl}`);
}