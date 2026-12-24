import "server-only";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { decrypt, encrypt } from "./crypto";
import { dataDir } from "./data-dir";


/** Jeton Vercel Blob, y compris si le store a été lié avec un préfixe personnalisé. */
function blobToken(): string | undefined {
  const env = process.env;
  if (env.BLOB_READ_WRITE_TOKEN) return env.BLOB_READ_WRITE_TOKEN;
  const key = Object.keys(env)
    .sort()
    .find((k) => k.endsWith("_READ_WRITE_TOKEN") && env[k]?.startsWith("vercel_blob_rw_"));
  return key ? env[key] : undefined;
}

function useBlob() {
  return Boolean(blobToken());
}

/** Stocke un fichier chiffré et renvoie sa clé de stockage. */
export async function storeEncrypted(key: string, plain: Buffer): Promise<string> {
  const payload = encrypt(plain);
  if (useBlob()) {
    const { put } = await import("@vercel/blob");
    await put(key, payload, {
      access: "private",
      contentType: "application/octet-stream",
      addRandomSuffix: false,
      token: blobToken(),
    });
    return `blob:${key}`;
  }
  if (process.env.VERCEL) {
    throw new Error(
      "Stockage des documents introuvable : aucun jeton Vercel Blob pour ce déploiement. " +
        "Dans Vercel : Storage > Create > Blob (accès Private), Connect Project, puis Redeploy.",
    );
  }
  const file = path.join(/*turbopackIgnore: true*/ dataDir(), "files", key);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, payload);
  return `file:${key}`;
}

export async function readDecrypted(storageKey: string): Promise<Buffer> {
  const [scheme, ...rest] = storageKey.split(":");
  const key = rest.join(":");
  let payload: Buffer;
  if (scheme === "blob") {
    const { get } = await import("@vercel/blob");
    const res = await get(key, { access: "private", useCache: false, token: blobToken() });
    if (!res || !res.stream) throw new Error("Document introuvable dans le stockage.");
    payload = Buffer.from(await new Response(res.stream).arrayBuffer());
  } else {
    payload = await readFile(path.join(/*turbopackIgnore: true*/ dataDir(), "files", key));
  }
  return decrypt(payload);
}
