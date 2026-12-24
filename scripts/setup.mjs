// Génère .env.local avec des secrets aléatoires pour le développement local.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";

const target = ".env.local";
if (existsSync(target)) {
  console.log(`${target} existe déjà, rien n'est modifié.`);
  process.exit(0);
}
let content = readFileSync(".env.example", "utf8");
content = content
  .replace(/^AUTH_SECRET=.*$/m, `AUTH_SECRET=${randomBytes(32).toString("base64url")}`)
  .replace(/^FILE_ENCRYPTION_KEY=.*$/m, `FILE_ENCRYPTION_KEY=${randomBytes(32).toString("base64")}`)
  .replace(/^CRON_SECRET=.*$/m, `CRON_SECRET=${randomBytes(24).toString("base64url")}`);
writeFileSync(target, content);
console.log(`${target} créé avec des secrets aléatoires.`);
