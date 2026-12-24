# Registre post-closing

> Après le closing, ne ratez plus une échéance du protocole.

Registre des obligations datées d'une cession de PME : earn-out, ajustement de prix, séquestre, garantie d'actif et de passif, non-concurrence, accompagnement du cédant, crédit vendeur. Avec extraction assistée des clauses, validation humaine obligatoire, alertes par e-mail et journal de preuve exportable en PDF.

MVP construit à partir du PRD v0.2 (23/12/2026).

## Ce que fait le MVP

| PRD | Implémentation |
|---|---|
| Création de dossier | **On dépose le protocole, tout est extrait** : parties, société cédée, date de closing, prix et toutes les échéances. Saisie manuelle possible |
| Rôles, invitations | Invitations par lien (cabinet, avocat, acquéreur, cédant, expert-comptable) |
| Dépôt des documents | PDF, DOCX, TXT par glisser-déposer ; l'extraction démarre dès le dépôt (sauf pièces justificatives) ; chiffrés en AES-256-GCM ; empreinte SHA-256 au journal |
| Extraction assistée | Claude (`claude-opus-5-5`, sortie structurée, lit aussi les PDF scannés) si `ANTHROPIC_API_KEY` est défini, sinon heuristique locale sans IA (PDF texte uniquement) |
| Validation humaine obligatoire | Chaque proposition est relue face à l'extrait source, corrigée puis validée ; les alertes ne s'activent qu'après validation |
| Registre | Responsable, bénéficiaire, montant ou formule, échéance, statut (à venir, en cours, notifiée, contestée, soldée, expirée) |
| Alertes J-90, J-30, J-7, jour J | Cron quotidien Vercel ; destinataires filtrables par rôle ; aucune alerte envoyée en double (contrainte d'unicité) |
| Accusé de lecture, relance J-7 | Lien signé dans chaque e-mail ; relance automatique si l'alerte J-7 ou jour J n'est pas lue après 48 h |
| Journal de preuve | Horodaté, chaîné par hash SHA-256 (toute altération est détectée), export PDF |
| Traçabilité | Toute modification d'une clause validée crée une version avec son motif, sans écrasement silencieux |
| Vue portefeuille | Échéances en retard et à 90 jours, montants en jeu, dossiers à risque, clauses à valider |
| Saisie manuelle guidée | Pour les clients qui refusent le dépôt du protocole |
| Cloisonnement | Accès par dossier uniquement (404 sinon) ; seuls le cabinet et l'avocat valident et modifient |

## Tester en local

Prérequis : Node.js 20 ou plus récent. Pas besoin de Docker ni de Postgres : en local, la base est un Postgres embarqué (PGlite).

Les données locales (base et documents chiffrés) sont dans `.data/`, sauf si le projet est dans un dossier synchronisé (OneDrive, Dropbox, Google Drive, iCloud). Dans ce cas, elles vont dans `~/.registre-post-closing` : la synchro verrouille les fichiers de la base et l'empêche de redémarrer. `DATA_DIR` permet de choisir un autre emplacement.

```bash
npm install
npm run setup     # crée .env.local avec des secrets aléatoires
npm run dev       # http://localhost:3000
```

1. Créez un espace cabinet sur `/inscription`.
2. **Nouveau dossier** : déposez le PDF du protocole. Le dossier est créé avec ses parties, sa date de closing et toutes ses échéances, proposées dans **Registre** pour validation.
3. Ou cliquez sur **Charger un dossier de démonstration** : un dossier fictif avec des obligations à différentes échéances.
4. Sur le portefeuille, **Lancer les alertes maintenant** simule le cron quotidien. Sans clé Resend, les e-mails ne partent pas mais sont visibles dans **E-mails envoyés**.
5. Dans **Journal de preuve**, vérifiez la chaîne d'intégrité et exportez le PDF.

Autres commandes :

```bash
npm run smoke      # test bout en bout de la logique métier sur une base jetable
npm run typecheck
npm run build
```

Pour repartir d'une base vide : arrêtez le serveur et supprimez le dossier de données (`.data/` ou `~/.registre-post-closing`).

### Activer l'extraction par Claude

Ajoutez dans `.env.local` :

```
ANTHROPIC_API_KEY=sk-ant-...
```

L'extraction envoie le document à l'API Anthropic. Les fallbacks côté serveur sont activés (`fallbacks: "default"`) : si le modèle refuse une requête, l'API la relance sur un modèle de repli. À valider avec les avocats côté confidentialité, puisque c'est le critère d'adoption n° 1 du PRD.

## Déployer sur Vercel

1. **Pousser le dépôt sur GitHub**, puis l'importer dans Vercel (*Add New… > Project*).
2. **Base de données** : onglet *Storage > Create Database > Neon (Postgres)*, région **Frankfurt (eu-central-1)**. Vercel ajoute `DATABASE_URL` automatiquement. Les tables se créent au premier appel.
3. **Stockage des documents** : *Storage > Create > Blob*, région UE. Vercel ajoute `BLOB_READ_WRITE_TOKEN`.
4. **Variables d'environnement** (*Settings > Environment Variables*) :

   | Variable | Valeur |
   |---|---|
   | `AUTH_SECRET` | `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"` |
   | `FILE_ENCRYPTION_KEY` | `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"` (ne jamais la changer ensuite) |
   | `CRON_SECRET` | une chaîne aléatoire (Vercel l'envoie au cron) |
   | `APP_URL` | `https://votre-projet.vercel.app` |
   | `RESEND_API_KEY`, `EMAIL_FROM` | pour l'envoi réel des e-mails ([resend.com](https://resend.com), domaine vérifié) |
   | `ANTHROPIC_API_KEY` | optionnel, pour l'extraction assistée |
   | `ALLOW_SIGNUP` | `false` pour fermer les inscriptions publiques pendant le pilote |

5. **Redéployer.** Les fonctions tournent à Francfort (`fra1`, voir `vercel.json`) et le cron d'alertes passe chaque jour à 6 h UTC.

## Architecture

- Next.js 16 (App Router, server actions), TypeScript, Tailwind CSS 4
- Drizzle ORM : PGlite en local, `postgres` (Neon) en production
- Auth : e-mail et mot de passe (bcrypt), session JWT en cookie httpOnly
- Fichiers : chiffrement AES-256-GCM côté serveur, puis disque local ou Vercel Blob privé
- `src/lib/alerts.ts` : moteur d'alertes · `src/lib/journal.ts` : journal chaîné · `src/lib/extraction/` : extraction

## Limites connues du MVP

- La clé de chiffrement est unique pour toute l'instance (pas de clé par cabinet ni de KMS).
- Pas de réinitialisation de mot de passe ni de double authentification.
- Sur Vercel, une requête ne peut pas dépasser 4,5 Mo : un protocole plus lourd (annexes scannées) est refusé avec un message explicite. Pour lever la limite, il faudra un envoi direct vers Vercel Blob depuis le navigateur.
- Sans clé Anthropic, l'heuristique ne lit que les PDF contenant du texte, pas les scans, et peut manquer des clauses rédigées autrement. Pour un usage réel, l'extraction assistée est nécessaire.
- Le cron de Vercel Hobby passe une fois par jour. C'est suffisant pour des alertes J-x, mais un échec n'est rattrapé que le lendemain : prévoir un monitoring du cron.
- L'heuristique locale est volontairement prudente (confiance « faible ») : elle sert de démonstration hors ligne, pas de substitut à l'extraction assistée.
- Le schéma SQL est créé par `src/lib/db/bootstrap.ts`. Pour le faire évoluer, ajoutez des instructions idempotentes et incrémentez `SCHEMA_VERSION`.
