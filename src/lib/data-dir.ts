import "server-only";
import { chmodSync, cpSync, existsSync, readdirSync, rmSync, statSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const SYNCED_FOLDER = /onedrive|dropbox|google ?drive|icloud/i;

/**
 * Dossier des données locales (base PGlite et documents chiffrés).
 * Un dossier synchronisé (OneDrive, Dropbox…) verrouille les fichiers de la base
 * pendant leur envoi et empêche Postgres de redémarrer : dans ce cas, les données
 * vont dans ~/.registre-post-closing. DATA_DIR permet de choisir un autre emplacement.
 */
export function dataDir(): string {
  if (process.env.DATA_DIR) return process.env.DATA_DIR;
  const cwd = process.cwd();
  if (SYNCED_FOLDER.test(cwd)) return path.join(/*turbopackIgnore: true*/ os.homedir(), ".registre-post-closing");
  return path.join(/*turbopackIgnore: true*/ cwd, ".data");
}

/** Recopie une fois l'ancien dossier .data du projet vers le nouvel emplacement. */
export function migrateLegacyData() {
  const target = dataDir();
  const legacy = path.join(/*turbopackIgnore: true*/ process.cwd(), ".data");
  if (path.resolve(target) === path.resolve(legacy)) return;
  if (existsSync(path.join(/*turbopackIgnore: true*/ target, "pglite"))) return;
  if (!existsSync(path.join(/*turbopackIgnore: true*/ legacy, "pglite"))) return;
  cpSync(legacy, target, { recursive: true });
  rmSync(path.join(/*turbopackIgnore: true*/ target, "pglite", "postmaster.pid"), { force: true });
  console.log(`[registre] Données locales recopiées de ${legacy} vers ${target} (hors dossier synchronisé). L'ancien dossier .data peut être supprimé.`);
}

/**
 * Retire l'attribut « lecture seule » des dossiers et fichiers de la base. Sous Windows,
 * des dossiers marqués en lecture seule (vu dans un dossier OneDrive) empêchent PGlite
 * de créer son verrou et ses fichiers temporaires : la base refuse alors de démarrer.
 */
export function ensureWritable(dir: string) {
  if (!existsSync(dir)) return;
  const walk = (p: string) => {
    const st = statSync(p);
    if (st.isDirectory()) {
      if ((st.mode & 0o200) === 0) chmodSync(p, 0o777);
      for (const name of readdirSync(p)) walk(path.join(/*turbopackIgnore: true*/ p, name));
    } else if ((st.mode & 0o200) === 0) {
      chmodSync(p, 0o666);
    }
  };
  walk(dir);
}
