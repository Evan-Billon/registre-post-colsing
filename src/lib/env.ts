import "server-only";

export function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v) {
    throw new Error(
      `Variable d'environnement ${name} manquante. En local, lancez \`npm run setup\` ; sur Vercel, ajoutez-la dans Settings > Environment Variables.`,
    );
  }
  return v;
}

export function appUrl(): string {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, "");
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`;
  return "http://localhost:3000";
}

export function signupAllowed(): boolean {
  return (process.env.ALLOW_SIGNUP ?? "true") !== "false";
}
