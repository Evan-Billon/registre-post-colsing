import Link from "next/link";
import { notFound } from "next/navigation";
import { AuthShell } from "@/components/auth-shell";
import { ActionForm, SubmitButton } from "@/components/forms";
import { signup } from "@/app/actions/auth";
import { signupAllowed } from "@/lib/env";

export const dynamic = "force-dynamic";

export default function SignupPage() {
  if (!signupAllowed()) notFound();
  return (
    <AuthShell title="Créer un espace cabinet" subtitle="Pour les conseils M&A et avocats qui suivent des dossiers après closing.">
      <ActionForm action={signup} className="space-y-4">
        <div>
          <label className="lbl">Nom du cabinet</label>
          <input name="cabinet" className="input" required />
        </div>
        <div>
          <label className="lbl">Votre nom</label>
          <input name="name" className="input" required autoComplete="name" />
        </div>
        <div>
          <label className="lbl">E-mail professionnel</label>
          <input name="email" type="email" className="input" required autoComplete="email" />
        </div>
        <div>
          <label className="lbl">Mot de passe (10 caractères minimum)</label>
          <input name="password" type="password" className="input" required minLength={10} autoComplete="new-password" />
        </div>
        <SubmitButton className="btn-primary w-full">Créer le compte</SubmitButton>
      </ActionForm>
      <p className="mt-4 text-center text-sm text-muted">
        Déjà inscrit ? <Link href="/login" className="link">Se connecter</Link>
      </p>
    </AuthShell>
  );
}
