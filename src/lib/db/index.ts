import "server-only";
import { sql } from "drizzle-orm";
import type { PgliteDatabase } from "drizzle-orm/pglite";
import * as schema from "./schema";
import { BOOTSTRAP_SQL } from "./bootstrap";

// Les deux pilotes (PGlite en local, postgres-js en production) exposent la même
// API Drizzle Postgres. On type sur l'un des deux pour garder l'autocomplétion.
export type DB = PgliteDatabase<typeof schema>;

const SCHEMA_VERSION = "1";

type Holder = { db?: Promise<DB> };
const g = globalThis as unknown as { __registreDb?: Holder };
const holder: Holder = (g.__registreDb ??= {});

/**
 * URL Postgres. Vercel peut préfixer les variables d'une base liée (ex. STORAGE_DATABASE_URL,
 * NEON_POSTGRES_URL) : on accepte toute variable *DATABASE_URL ou *POSTGRES_URL contenant
 * une URL postgres. Les variantes « UNPOOLED » / « NON_POOLING » sont écartées.
 */
function databaseUrl(): string | undefined {
  const env = process.env;
  const isPg = (v: string | undefined) => !!v && /^postgres(ql)?:\/\//.test(v);
  for (const k of ["DATABASE_URL", "POSTGRES_URL"]) if (isPg(env[k])) return env[k];
  const key = Object.keys(env)
    .sort()
    .find((k) => /(^|_)(DATABASE_URL|POSTGRES_URL)$/.test(k) && isPg(env[k]));
  return key ? env[key] : undefined;
}

async function createDb(): Promise<DB> {
  const url = databaseUrl();
  let db: DB;
  if (url) {
    const { default: postgres } = await import("postgres");
    const { drizzle } = await import("drizzle-orm/postgres-js");
    const client = postgres(url, { prepare: false, max: 5, idle_timeout: 20 });
    db = drizzle({ client, schema }) as unknown as DB;
  } else {
    if (process.env.VERCEL) {
      throw new Error(
        "Base de données introuvable : aucune variable DATABASE_URL (ou *_DATABASE_URL) n'est définie pour ce déploiement. " +
          "Dans Vercel : Storage > votre base Neon > Connect Project (cocher Production), puis Deployments > Redeploy.",
      );
    }
    const { PGlite } = await import("@electric-sql/pglite");
    const { drizzle } = await import("drizzle-orm/pglite");
    const { dataDir, ensureWritable, migrateLegacyData } = await import("../data-dir");
    migrateLegacyData();
    const dir = process.env.PGLITE_DIR || `${dataDir()}/pglite`;
    // Un arrêt brutal du serveur (Ctrl+C, terminal fermé) laisse un verrou postmaster.pid
    // périmé. PGlite tourne dans ce processus et Next.js interdit deux serveurs de dev sur
    // le même projet : on peut le retirer. Postgres rejoue ensuite son WAL au démarrage.
    const { rmSync } = await import("node:fs");
    rmSync(/*turbopackIgnore: true*/ `${dir}/postmaster.pid`, { force: true });
    ensureWritable(dir);
    const client = new PGlite(dir);
    await client.waitReady;
    db = drizzle({ client, schema });
  }
  await bootstrap(db);
  return db;
}

async function bootstrap(db: DB) {
  try {
    const rows = await db.execute<{ value: string }>(
      sql`select value from app_meta where key = 'schema_version'`,
    );
    const list = Array.isArray(rows) ? rows : (rows as { rows: { value: string }[] }).rows;
    if (list[0]?.value === SCHEMA_VERSION) return;
  } catch {
    // table absente : première exécution
  }
  const statements = BOOTSTRAP_SQL.split(/;\s*\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  await db.transaction(async (tx) => {
    // Verrou pour éviter deux initialisations concurrentes (démarrages à froid parallèles).
    await tx.execute(sql`select pg_advisory_xact_lock(7428301)`);
    for (const stmt of statements) {
      await tx.execute(sql.raw(stmt));
    }
    await tx.execute(
      sql.raw(`CREATE TABLE IF NOT EXISTS app_meta (key text PRIMARY KEY, value text NOT NULL)`),
    );
    await tx.execute(
      sql`insert into app_meta (key, value) values ('schema_version', ${SCHEMA_VERSION})
          on conflict (key) do update set value = excluded.value`,
    );
  });
}

export function getDb(): Promise<DB> {
  if (!holder.db) {
    holder.db = createDb().catch((err) => {
      holder.db = undefined;
      throw err;
    });
  }
  return holder.db;
}

export { schema };
