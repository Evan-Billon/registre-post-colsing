import "server-only";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { decrypt, encrypt } from "./crypto";
import { dataDir } from "./data-dir";


function useBlob() {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN);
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
    });
    return `blob:${key}`;
  }
  if (process.env.VERCEL) throw new Error("BLOB_READ_WRITE_TOKEN manquant : liez un store Vercel Blob au projet.");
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
    const res = await get(key, { access: "private", useCache: false });
    if (!res || !res.stream) throw new Error("Document introuvable dans le stockage.");
    payload = Buffer.from(await new Response(res.stream).arrayBuffer());
  } else {
    payload = await readFile(path.join(/*turbopackIgnore: true*/ dataDir(), "files", key));
  }
  return decrypt(payload);
}
