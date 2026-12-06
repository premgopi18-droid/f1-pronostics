# Déploiement & configuration des crons

Guide opérationnel pour déployer l'application et configurer les tâches planifiées.

---

## Mise en place des notifications Web Push

### Qu'est-ce que VAPID ?

VAPID (Voluntary Application Server Identification) est un standard W3C — une paire de clés cryptographiques générée une fois qui prouve au navigateur que les notifications viennent bien de ton serveur. Aucun service tiers, aucun coût, les données passent directement de ton serveur Vercel au navigateur de l'utilisateur.

Comparaison des alternatives :

| Option | Coût | Tiers | Adapté PWA | Migration future |
|---|---|---|---|---|
| **Web Push + VAPID** (notre choix) | Gratuit | Aucun | ✅ | Ajouter FCM/APNs en parallèle si app native |
| Firebase Cloud Messaging | Gratuit | Google | ✅ | Dépendance Google |
| OneSignal / Pusher Beams | Freemium | Leurs serveurs | ✅ | Données chez eux |

Si on ajoute une app native Expo plus tard, on ajoute FCM/APNs *en complément* — le code Web Push actuel reste intact.

### Étapes pour activer les notifications (à faire une seule fois)

#### Étape 1 — Générer les clés VAPID

```bash
npx web-push generate-vapid-keys
```

Sortie :
```
Public Key:  Bxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
Private Key: xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
```

> Ces clés ne changent jamais (ou alors tous les abonnés doivent se réabonner). Les noter dans un endroit sûr.

#### Étape 2 — Configurer les variables d'environnement

Dans `.env.local` (dev local) :

```env
NEXT_PUBLIC_VAPID_PUBLIC_KEY=Bxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
VAPID_PRIVATE_KEY=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
VAPID_SUBJECT=mailto:ton-email@example.com
```

Sur Vercel (prod) : Settings → Environment Variables → ajouter les 3 variables ci-dessus.

> `VAPID_SUBJECT` : un email ou une URL qui identifie le serveur push. En cas de problème, les services push peuvent contacter à cette adresse. N'a pas besoin d'être fonctionnel.

> `NEXT_PUBLIC_VAPID_PUBLIC_KEY` est envoyée au navigateur (normale). `VAPID_PRIVATE_KEY` ne doit **jamais** être exposée côté client.

#### Étape 3 — Vérifier la migration Supabase

S'assurer que ces colonnes existent sur `grands_prix` :
- `notified_open_at TIMESTAMPTZ` — pose NULL, mis à jour lors de l'envoi
- `notified_scores_at TIMESTAMPTZ` — idem

Et que `push_subscriptions` a une contrainte `UNIQUE (endpoint)`.

Ces changements sont définis dans la migration `supabase/migrations/20260617160000_push_notifications.sql` (PR #15) — idempotente. L'appliquer (`supabase db push`) puis vérifier via Supabase Dashboard → Table Editor.

#### Étape 4 — Déployer sur Vercel (HTTPS obligatoire)

Le navigateur refuse d'activer le Push API sur HTTP. En local, les notifications ne fonctionneront pas sauf via ngrok ou similaire. Tester directement sur une Vercel preview URL.

#### Étape 5 — Tester l'abonnement

1. Ouvrir l'app sur la preview URL Vercel.
2. Cliquer "Activer les notifications" sur la home.
3. Autoriser dans la popup navigateur.
4. Vérifier dans Supabase Dashboard → Table `push_subscriptions` qu'une ligne apparaît.

#### Étape 6 — Tester un envoi manuel

```bash
# Déclenche la notif "résultats disponibles" si un GP est finalisé sans notif
curl -X POST https://votre-domaine.vercel.app/api/scores/trigger \
  -H "x-cron-secret: <CRON_SECRET>"

# Déclenche la notif "pronostics ouverts" si un GP démarre dans < 48h
curl -X POST https://votre-domaine.vercel.app/api/f1/sync \
  -H "x-cron-secret: <CRON_SECRET>"
```

Vérifier les colonnes `notified_open_at` / `notified_scores_at` dans Supabase pour confirmer l'envoi.

#### Envoi de test à la demande (`/api/dev/test-push`)

Pour vérifier la livraison Web Push **immédiatement**, sans dépendre des crons ni de la dédup (ces déclencheurs ne repartent pas une fois leur flag posé) :

```bash
# Push de test à TOUS les abonnements
curl -H "x-cron-secret: <CRON_SECRET>" https://votre-domaine.vercel.app/api/dev/test-push

# Cibler un seul utilisateur (éviter de notifier les autres)
curl -H "x-cron-secret: <CRON_SECRET>" \
  "https://votre-domaine.vercel.app/api/dev/test-push?userId=<uuid>"
```

La réponse JSON renvoie `subscriptionsTargeted` (0 ⇒ personne d'abonné) et le `payload` envoyé. Contrairement aux autres routes `/api/dev/*`, celle-ci **fonctionne en production** (c'est là que VAPID et les abonnements existent) ; elle reste protégée par `CRON_SECRET`. Sans clés VAPID, elle renvoie un `503` explicite plutôt qu'un no-op silencieux.

### Comportement si les clés VAPID ne sont pas configurées

`sendPushToAll()` détecte l'absence de clés et **skip silencieusement** sans crasher. Les crons continuent de fonctionner normalement — les notifications sont juste désactivées. Pas de 500, pas d'alerte.

---

## Variables d'environnement

À configurer dans Vercel → Project Settings → Environment Variables.

| Variable | Valeur | Où la trouver |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `https://<ref>.supabase.co` | Supabase Dashboard → Project Settings → API |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_…` | Supabase Dashboard → Project Settings → API → anon/public |
| `NEXT_PUBLIC_SITE_URL` | `https://votre-domaine.vercel.app` | URL du projet Vercel |
| `SUPABASE_SECRET_KEY` | `sb_secret_…` | Supabase Dashboard → Project Settings → API → service_role |
| `CRON_SECRET` | chaîne aléatoire forte | Générer avec `openssl rand -base64 32` |
| `F1_SEASON` | `2025` (ou année en cours) | Manuel — à mettre à jour chaque saison |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | clé publique VAPID | `npx web-push generate-vapid-keys` |
| `VAPID_PRIVATE_KEY` | clé privée VAPID | idem (ne jamais exposer côté client) |
| `VAPID_SUBJECT` | `mailto:admin@boxbox.app` | Identifiant du serveur push (email ou URL) |

> **`SUPABASE_SECRET_KEY` bypasse le RLS.** Ne jamais la préfixer `NEXT_PUBLIC_` ni l'exposer côté client.

---

## Premier déploiement

1. Pusher la branche `main` sur GitHub (déjà fait si le repo existe).
2. Importer le projet sur [vercel.com](https://vercel.com) → New Project → sélectionner le repo.
3. Renseigner toutes les variables ci-dessus dans l'écran de configuration avant de cliquer Deploy.
4. Vérifier que la migration Supabase est bien appliquée (toutes les tables existent).
5. Générer les clés VAPID si pas encore fait : `npx web-push generate-vapid-keys` — copier les deux valeurs dans Vercel + `.env.local`.
6. Tester les routes cron manuellement (voir section **Test manuel** ci-dessous).

---

## Crons Vercel Hobby (filet de sécurité, 1×/jour)

### Ce que fait `vercel.json`

```json
{
  "crons": [
    { "path": "/api/f1/sync",        "schedule": "0 23 * * *"  },
    { "path": "/api/scores/trigger", "schedule": "30 23 * * *" }
  ]
}
```

- **23:00 UTC** — synchronise le calendrier F1 et les résultats de sessions du jour.
- **23:30 UTC** — déclenche le scoring (calcule les points, résout les items).

Les deux s'enchaînent : sync d'abord, trigger ensuite. Si Jolpica n'a pas encore publié les résultats à 23:00, le trigger de 23:30 détectera l'absence et ne fera rien — les données arriveront lors du prochain appel (cron-job.org le lendemain, ou trigger manuel).

### Limitations du plan Hobby

- Maximum **2 jobs** par projet.
- Fréquence minimale : **1×/jour** (pas de toutes-les-10-min sur Hobby).
- Délai potentiel : jusqu'à 24h avant qu'un résultat soit scoré.
- C'est pour ça que cron-job.org est le système **primaire** (voir ci-dessous).

### Authentification Vercel → route

Vercel déclenche ses cron jobs avec une requête **GET** et injecte automatiquement `Authorization: Bearer <CRON_SECRET>`, à condition que `CRON_SECRET` soit défini comme variable d'environnement dans le projet. Les deux routes exportent un handler `GET` **et** `POST` (cron-job.org et les exemples curl ci-dessous utilisent POST) ; `isCronAuthorized()` accepte aussi bien le header Bearer que `x-cron-secret`.

> Sans `CRON_SECRET` défini sur Vercel, toutes les requêtes cron retournent 401 et sont ignorées silencieusement par Vercel (pas d'alerte). **Vérifier que la variable est bien configurée.**

> Le `maxDuration` des deux routes est porté à 60 s dans `vercel.json` (la valeur par défaut Hobby ~10 s est trop courte pour `/api/f1/sync`, qui enchaîne plusieurs appels Jolpica/OpenF1 sur tout le calendrier).

---

## Crons cron-job.org (primaire)

cron-job.org permet des jobs gratuits illimités avec fréquence jusqu'à toutes les 5 min. On l'utilise pour réduire le délai de scoring à ~15-30 min après chaque session.

### Créer un compte

→ [cron-job.org](https://cron-job.org) → Sign up (gratuit).

### Jobs configurés (4 jobs)

| Job | URL | Expression crontab | Jours |
|---|---|---|---|
| Sync week-end | `/api/f1/sync` | `*/10 * * * 5,6,0` | Ven/Sam/Dim |
| Trigger week-end | `/api/scores/trigger` | `5,15,25,35,45,55 * * * 5,6,0` | Ven/Sam/Dim |
| Sync semaine | `/api/f1/sync` | `*/30 * * * 1,2,3,4` | Lun–Jeu |
| Trigger semaine | `/api/scores/trigger` | `15,45 * * * 1,2,3,4` | Lun–Jeu |

Tous les jobs utilisent la méthode **POST** avec le header `x-cron-secret: <CRON_SECRET>`.

**Cadence week-end (ven–dim)** : sync toutes les 10 min, trigger toutes les 10 min décalé de 5 min → délai pipeline ~10-15 min après que Jolpica publie les résultats. Couvre toutes les sessions du week-end (EL, qualifs, sprint, course) sans gestion de fenêtres horaires par session.

> **Notif « Session imminente » (T-10 min, cf. specs §3.6)** : émise par `/api/f1/sync` quand une session démarre dans ≤ 10 min, donc seulement si le cron tourne dans la fenêtre `[T-10, T]`. Toutes les sessions F1 (EL, qualifs, sprint, course) ont lieu **ven–dim** : le sync week-end à `*/10` couvre par construction le T-10 de chacune. Aucune session ne tombe lun–jeu, donc la cadence `*/30` en semaine n'a pas à couvrir cette notif.

**Cadence semaine (lun–jeu)** : sync toutes les 30 min, trigger toutes les 30 min décalé de 15 min → suffisant pour maintenir le calendrier et les pilotes à jour hors week-end de course.

### Pourquoi décaler sync et trigger ?

`/api/f1/sync` récupère et stocke les résultats depuis Jolpica/OpenF1. `/api/scores/trigger` calcule les scores à partir de ce qui est en base. Le décalage (5 min le week-end, 15 min en semaine) garantit que sync a terminé avant que trigger lise la DB.

---

## Ce que font les trois routes

### `POST /api/f1/sync`

1. Récupère depuis Jolpica : calendrier, pilotes, constructeurs, résultats de toutes les sessions passées non confirmées.
2. Fait des upserts en base : `grands_prix`, `drivers`, `constructors`, `sessions`, `session_results`.
3. Marque une session `results_confirmed_at = now()` quand les résultats sont disponibles et stockés.

**Idempotent** : peut être appelé N fois sans effet de bord.

### `POST /api/scores/trigger`

**Phase 1 — Base scores** : pour chaque session confirmée non encore scorée (par ligue), calcule les points de position + fastest lap pour chaque joueur et stocke dans `base_scores`.

**Phase 2 — Items** : pour chaque GP dont toutes les sessions sont scorées mais les items non résolus, applique les effets (`applyItemEffects`), met à jour `final_scores`, marque les items `effect_applied`, pose `scoring_finalized_at` sur le GP.

**Idempotent** : les UPSERT et les checks `IS NULL` sur `results_confirmed_at` / `scoring_finalized_at` rendent chaque appel safe.

**Phase 3 — Clôture de saison (#268)** : à chaque appel, `closeSeason` (`lib/season/close-season.ts`) vérifie si la saison est à clôturer. C'est un no-op (1 à 2 lectures légères, aucun appel Jolpica) tant qu'un GP n'est pas finalisé, puis une fois la saison clôturée. Le champ `seasonClosure` de la réponse donne l'état :
- `deferred` : ce run a finalisé un GP, la clôture part au passage suivant (run plus léger, pas de risque de coupure à 60 s entre le claim et l'envoi du push) ;
- `gps-pending` : un GP n'est pas encore finalisé ;
- `quiet-hours` : nuit à Paris (00 h – 8 h), réessai au matin ;
- `standings-stale` : Jolpica n'intègre pas encore (entièrement) la dernière manche : la hausse du total depuis la manche précédente n'égale pas les points distribués par la course + le sprint. Réessai au passage suivant, avec un `console.warn` ;
- `standings-unavailable` : classement vide, réessai, avec un `console.warn` ;
- `closed`, `already-closed` ;
- `error` : loguée, sans faire échouer le reste du run.

⚠️ Le trigger ne regarde que la saison courante (`getCurrentSeason()`). Une saison pas encore clôturée au 1er janvier (sans `F1_SEASON` épinglé) doit être finie à la main avec `?season=YYYY` (voir ci-dessous).

### `POST /api/scores/season`

Clôture de saison : scores WDC/WCC pour tous les membres de toutes les ligues, push « champion » par ligue, marqueur `season_closures`. **Automatique depuis #268** via le trigger. Cette route ne sert plus qu'à **forcer un recalcul** (par exemple après une correction des classements officiels).

`?season=YYYY` cible une saison passée (par défaut : la saison courante). L'appel manuel est délibéré : pas de pause la nuit, et un contrôle `stale` est passé outre, avec un `console.warn`. C'est la seule issue si le contrôle ne passe jamais (ex. pénalité d'écurie qui décale le total WCC). Un classement vide (`unavailable`) bloque toujours. `maxDuration` 60 s (vercel.json).

1. Vérifie que tous les GP non annulés de la saison sont finalisés (`scoring_finalized_at`).
2. Récupère les classements officiels WDC et WCC de la dernière manche **et** de la précédente depuis Jolpica, sans cache Next.js (sinon la réponse d'avant la correction serait resservie). Récupère aussi les points distribués par cette manche (`/results` + `/sprint`). Vérifie que la manche annoncée est la bonne et que la hausse du total depuis la manche précédente égale exactement ces points. Le `round` seul ne suffit pas : Jolpica annonce la nouvelle manche avant d'y ajouter les points.
3. Pour chaque ligue et chaque membre : applique `computeSeasonScore` (barème Δ=0→8, Δ=1→3, Δ=2→1, bonus podium +15) et upsert dans `season_scores`.
4. Mémorise le ou les champions de chaque ligue (`league_season_champions`, #269), puis les annonce (push dédoublonné par `league_champion_notifications` : jamais renvoyé lors d'un recalcul).
5. Pose le marqueur `season_closures`.

> **Rattrapage #269** : une saison clôturée avant le déploiement de #269 n'a aucune ligne dans `league_season_champions`. La carte « Palmarès » de la page ligue reste alors dans son état « aucune saison terminée », alors que la page palmarès, elle, s'affiche correctement. Un appel `POST /api/scores/season?season=YYYY` écrit ces lignes, sans renvoyer le push champion.

**Idempotent** : UPSERT sur `user_id, league_id, season`, push dédoublonné.

Retourne `200` avec `{ "status": "closed", "leaguesScored": 3, "championsAnnounced": 3, "totalWdcPredictions": 18, "totalWccPredictions": 15 }`. Sinon, sans rien écrire :
- `409` `gps-pending` : un GP n'est pas encore finalisé ;
- `503` `standings-unavailable` : classements officiels vides (mauvaise année, incident Jolpica) ;
- `503` `standings-stale` : Jolpica n'a pas encore intégré la dernière manche ;
- `404` `no-calendar` : aucun GP pour la saison.

---

## Test manuel

Pour déclencher les routes sans attendre le cron :

```bash
# Sync F1 (calendrier + résultats)
curl -X POST https://votre-domaine.vercel.app/api/f1/sync \
  -H "x-cron-secret: <CRON_SECRET>"

# Trigger scoring GP
curl -X POST https://votre-domaine.vercel.app/api/scores/trigger \
  -H "x-cron-secret: <CRON_SECRET>"

# Recalcul forcé de la fin de saison (normalement automatique, #268)
curl -X POST https://votre-domaine.vercel.app/api/scores/season \
  -H "x-cron-secret: <CRON_SECRET>"
```

En local (dev) :

```bash
# Ajouter CRON_SECRET dans .env.local, puis :
curl -X POST http://localhost:3000/api/f1/sync \
  -H "x-cron-secret: <valeur depuis .env.local>"
```

Les routes retournent un JSON avec le nombre d'opérations effectuées :
- Sync : `{ "gps": 24, "sessionsConfirmed": 2 }`
- Trigger : `{ "sessionsScored": 1, "gpsFinalized": 0 }`
- Season : `{ "status": "closed", "leaguesScored": 3, "championsAnnounced": 3, "totalWdcPredictions": 18, "totalWccPredictions": 15 }`

---

## Cycle de vie d'un week-end GP

```
Jeudi                  → rien (pas de session scorée)
Vendredi (sprint WE)   → sync détecte sprint_qualifying → trigger score sprint_qualifying
Samedi                 → sync confirme qualifying results → trigger score qualifying (base_scores)
                         (sprint WE) → sync confirme sprint_race → trigger score sprint_race
Dimanche               → sync confirme race results → trigger score race (base_scores)
                       → toutes les sessions du GP scorées → Phase 2 : items résolus
                       → scoring_finalized_at posé → UI bascule en mode "définitif"
```

---

## Checklist de mise en prod

- [ ] Variables d'environnement renseignées sur Vercel
- [ ] `CRON_SECRET` identique sur Vercel ET dans la config cron-job.org
- [ ] Migration Supabase à jour (`supabase db push` ou appliquer les fichiers dans `supabase/migrations/`)
- [ ] Test manuel des deux routes via curl → réponse 200 avec JSON attendu
- [ ] 4 jobs cron-job.org créés (+ 2 optionnels pour semaines sprint)
- [ ] Vérifier les logs Vercel après le premier GP pour confirmer le bon déroulement
