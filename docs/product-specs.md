# Spécifications Produit — Application de Pronostics F1

> Version : 0.1 — Brouillon initial
> Dernière mise à jour : Juin 2026
> Auteurs : à compléter

---

## 1. Vue d'ensemble

### Description

Application web (PWA) de pronostics Formula 1 entre amis. Les utilisateurs rejoignent des ligues privées, soumettent leurs pronostics avant chaque week-end de Grand Prix et s'affrontent via un système de points. Un système d'items stratégiques permet d'interagir avec les autres joueurs de la ligue.

### Philosophie produit

- **Simple à prendre en main** — un ami doit pouvoir rejoindre une ligue et soumettre son premier pronostic en moins de 3 minutes
- **Mobile-first** — l'essentiel de l'usage se fait sur téléphone, autour des week-ends de course
- **Stratégique** — les items ajoutent une couche de jeu au-delà du simple pronostic
- **Accessible** — pas d'installation requise, partage via lien URL

---

## 2. Utilisateurs cibles

- Fans de Formule 1 souhaitant animer leur groupe d'amis autour des courses
- Groupes de 2 à 20 personnes
- Usage principalement mobile, autour des week-ends de Grand Prix

---

## 3. Fonctionnalités principales

### 3.1 Authentification & Profil

- Connexion via Google OAuth uniquement (v1 — décision juin 2026)
- Email/password et Apple Sign In ajoutables facilement via Supabase Auth si besoin ultérieur
- Profil utilisateur : pseudo, avatar
- Historique personnel des pronostics et scores
- **Pseudo** : modifiable (sous réserve de disponibilité)
- **Email** : non modifiable après inscription
- **Avatar** : choix parmi une sélection d'avatars prédéfinis (casques F1) — **upload d'image personnalisée optionnelle** (les casques restent le défaut/fallback), cf. §Avatar
- **Suppression de compte** : possible à tout moment (conformité RGPD). **L'utilisateur est immédiatement retiré de toutes ses ligues** (toutes saisons confondues) — son slot est libéré et un nouveau membre peut rejoindre. Ses scores et pronostics passés sont conservés en base (liés à l'UUID anonymisé) pour l'intégrité des calculs passés, mais il n'apparaît plus dans les classements actifs. **Anonymisation** : le pseudo est écrasé par une valeur neutre (et l'avatar retiré), et toutes les données d'authentification (email, identité Google, métadonnées OAuth) sont effacées — il n'y a pas de hard-delete du compte car les scores conservés y référencent encore. L'email d'origine est libéré : l'utilisateur peut se ré-inscrire avec la même adresse (nouveau compte, repartant de zéro) et rejoindre de nouveau les mêmes ligues sans conflit. Si le joueur supprimé était admin, le rôle est automatiquement transféré au membre le plus ancien (par date d'entrée dans la ligue) dont le compte est encore actif ; si aucun membre actif n'existe, la ligue reste sans admin actif jusqu'à la fin de saison.

### 3.2 Ligues

- Création d'une ligue privée avec nom personnalisé
- Invitation de membres via lien unique
- Un utilisateur peut appartenir à plusieurs ligues

#### Périmètre multi-ligue

| Élément | Portée | Raison |
|---|---|---|
| **Prédictions** | Globale — une prédiction par session, scorée dans toutes les ligues | On prénostique la course une fois, pas une fois par ligue |
| **Items GP** (shield, block_driver, wild_card, double_points…) | Par ligue par saison — 1 exemplaire de chaque item par ligue | Les items ciblent des membres d'une ligue spécifique |
| **Items saison** (wdc_move, wcc_move) | Globaux — 1 par user par saison, toutes ligues confondues | La prédiction saison est globale ; avoir plusieurs ligues ne doit pas donner plus d'utilisations |
| **Scores** | Par ligue — chaque ligue a son propre classement | Chaque ligue est une compétition indépendante |
- Classement général de la ligue sur la saison (cumulatif)
- Score du week-end : affichage des points marqués par chaque membre sur le GP (informatif, pas un classement formel)

#### Rôles & administration

- Le créateur de la ligue est automatiquement **admin**
- L'admin peut **régénérer le lien d'invitation** ou **fermer les inscriptions** (toggle ouvert/fermé) pour empêcher de nouveaux membres de rejoindre
- L'admin ne peut pas exclure un membre — si besoin, l'alternative est de créer une nouvelle ligue
- L'admin définit le **nombre maximum de membres** à la création (entre 2 et 20)
- **Hard cap absolu : 20 joueurs** — cohérent avec le groupe d'amis visé et le nombre de pilotes sur la grille
- L'admin peut **nommer un autre membre admin** à tout moment (transfert de rôle)

#### Quitter une ligue (v1)

- **En cours de saison** : autorisé à tout moment.
  - Les scores et pronostics passés sont **conservés** et restent dans l'historique de la ligue (intégrité des données)
  - Le joueur apparaît en "Ancien membre" grisé dans le classement — il n'est plus actif
  - Son slot est libéré — un nouveau membre peut rejoindre si les inscriptions sont ouvertes
  - **Retour** : possible via le lien d'invitation si les inscriptions sont ouvertes et une place disponible. Ses scores passés sont récupérés — pas de pénalité, pas de remise à zéro. Le retour est décidé par l'admin via le toggle inscriptions (pas de réinvitation explicite requise).
  - **Si l'admin quitte** : le rôle est automatiquement transféré au membre actif le plus ancien (par date d'entrée dans la ligue) — même règle que pour la suppression de compte.
- **Suppression d'une ligue** : non disponible en cours de saison

### 3.3 Pronostics

#### Week-end classique (3 pronostics)

| Pronostic | Description | Verrouillage |
|---|---|---|
| Top 10 Qualifications | Ordre exact des 10 premiers (Q1/Q2/Q3) | Début des qualifications (Q1) |
| Ordre complet Course | Ordre exact de toute la grille engagée (nombre de pilotes au départ — 22 en 2026) | Départ de la course |
| Meilleur tour en course | 1 pilote parmi les 22 | Départ de la course |

#### Week-end sprint (5 pronostics)

Format 2026 : Sprint Qualifying (vendredi) → Sprint Race (samedi matin) → Qualifications GP (samedi après-midi) → Course (dimanche).

| Pronostic | Description | Verrouillage |
|---|---|---|
| Top 5 Sprint Qualifying | Ordre exact des 5 premiers | Début de la Sprint Qualifying (vendredi) |
| Top 8 Sprint Race | Ordre exact des 8 premiers (seuls les top 8 marquent des points en sprint) | Départ du Sprint (samedi matin) |
| Top 10 Qualifications | Ordre exact des 10 premiers (Q1/Q2/Q3) | Début des qualifications GP (samedi après-midi) |
| Ordre complet Course | Ordre exact de toute la grille engagée (nombre de pilotes au départ — 22 en 2026) | Départ de la course (dimanche) |
| Meilleur tour en course | 1 pilote parmi les 22 | Départ de la course (dimanche) |

**Règle générale** : chaque pronostic peut être modifié librement jusqu'au début de la session correspondante. Le verrouillage est par session, pas par week-end.

**Fuseaux horaires** : toutes les heures de session sont stockées en UTC en base de données et converties en heure locale de l'utilisateur dans l'UI. Les deadlines, comptes à rebours et notifications respectent le fuseau horaire de l'appareil.

**Visibilité des pronostics** : les pronostics des autres membres de la ligue sont invisibles jusqu'au verrouillage de la session. Une fois verrouillés, ils deviennent visibles par tous les membres. Raison : autoriser la lecture avant le verrou donnerait un avantage informationnel injuste puisque les pronostics sont encore modifiables.

**Résultats F1 pendant le weekend** : les résultats officiels des sessions (qualifications, sprints) sont affichés dans l'app dès leur confirmation par Jolpica — les utilisateurs s'en servent pour ajuster leurs pronostics de course jusqu'au dimanche.

**Pré-remplissage du prono course avec la grille de départ** (décidé 2026-07-26) : quand la grille de départ d'une course est connue et que la course n'a pas commencé, le formulaire de pronostic s'ouvre **pré-rempli dans l'ordre de la grille** — si et seulement si l'utilisateur n'a **aucun pronostic enregistré** pour cette session (on n'écrase jamais une saisie sauvegardée).

- **Source** : la **grille de départ réelle** (pénalités et départs pit lane inclus), via l'endpoint OpenF1 `/starting_grid` — pas le classement des qualifications. Importée en base par le cron de sync (les pages ne lisent que Supabase), re-synchronisée à chaque passage jusqu'au départ pour capter les pénalités tardives.
- **Fallback** : si la grille réelle n'est pas (encore) disponible, on pré-remplit avec le **classement des qualifications** (`session_results`), et le libellé affiché le dit honnêtement (« ordre des qualifications » vs « grille de départ »).
- **Course principale** : grille complète pré-remplie. **Sprint Race** (week-end sprint) : même principe avec la grille du sprint (issue de la Sprint Qualifying) — les 8 premiers de la grille pré-remplis dans le classement.
- **Brouillon, pas soumission** : le pré-remplissage n'enregistre rien — l'utilisateur doit valider pour que le prono existe. Un bandeau signale explicitement que l'ordre proposé vient de la grille et n'est pas un prono déjà fait.
- **Bouton « Repartir de la grille de départ »** : visible dès que la grille est connue et la session non verrouillée, **y compris quand un prono existe déjà** — il réinitialise le formulaire (localement) à l'ordre de la grille, sans sauvegarder.
- **Équité** : aucun avantage informationnel — la grille est publique et identique pour tous ; c'est uniquement de l'UX (ordonner 22 pilotes à la main est la saisie la plus pénible de l'app).

**Résultats des essais libres (informatifs, non scorés)** : les classements des trois séances d'essais libres (EL1, EL2, EL3) sont affichés dans la page résultats du GP. Objectif : aider l'utilisateur à ajuster son pronostic **Top 10 Qualifications**, qui reste modifiable jusqu'au début de la Q1 — les EL3 (samedi matin) se terminent avant ce verrou. Ces résultats sont **purement informatifs** : aucun pronostic ni score ne porte dessus.

> **Isolation des sessions EL** : les essais libres sont stockés dans la table `sessions` (types `practice_1/2/3`) mais doivent être **exclus de toutes les requêtes hors page résultats** — pronostics, scoring, items, home, vues ligue — via le filtre `.in('type', SCOREABLE_SESSION_TYPES)`. Sans ce filtre, une session EL traitée comme une session scorée fait planter le rendu (`SESSION_LABEL[type]` undefined → `t(undefined)`) et décale la deadline items sur l'EL1. Seule la page résultats lit explicitement les types EL.

> **Source de données** : Jolpica **n'expose pas** les résultats d'essais libres (seulement leurs horaires via `FirstPractice`/`SecondPractice`/`ThirdPractice`) — vérifié, l'endpoint résultats renvoie 404. La donnée provient donc du **fallback OpenF1**, qui fournit les sessions de practice et les temps au tour. Sur les week-ends sprint, seule l'EL1 précède la Sprint Qualifying (format 2026) : le bénéfice y est plus marginal.
>
> **Rapprochement de session OpenF1 — par date, pas par nom de circuit** : le `circuit_short_name` OpenF1 (« Catalunya », « Interlagos »…) ne correspond pas toujours à la locality Jolpica (« Montmeló », « São Paulo »…). On ne filtre donc plus par circuit (ça renvoyait des EL vides) : on récupère toutes les sessions OpenF1 de l'année pour le nom de séance, puis on retient celle dont la date est la plus proche de l'horaire Jolpica (fenêtre de 2 j — les GP sont espacés d'au moins ~6 j). Même mécanique pour la Sprint Qualifying.
>
> **Accès OpenF1 pendant une session live** : OpenF1 restreint désormais l'accès global (y compris à l'historique) aux utilisateurs **authentifiés** *tant qu'une session est en cours* (offre payante). Sans clé API, l'accès se rouvre dès la fin du live. Conséquence : les jours de piste, les EL ne sont pas récupérées en direct mais **backfillées au prochain créneau hors-live** par le cron (qui retente tant que le résultat est vide). Acceptable car les EL sont **informatives et non scorées** — aucune deadline n'en dépend. Une clé API OpenF1 (payante) ne serait nécessaire que si l'on voulait garantir le live.
>
> **Résilience de `/api/f1/sync`** : la confirmation de chaque session est **isolée** (try/catch par session). Un échec de source — OpenF1 bloqué pendant un live (403), réseau, etc. — est logué et la session est sautée, sans avorter le reste de la sync ni les notifications (même classe de bug que la contrainte EL de #121). Le cron retente au passage suivant.

> **Meilleur tour en course — publication Jolpica partielle** (décision 06/09/2026, incident Monza 2026 — #239) : Jolpica publie parfois le classement de la course **avant** le bloc `FastestLap` (à Monza, toujours absent 6 h après l'arrivée). Une course terminée a forcément un meilleur tour : un résultat sans aucun `fastest_lap` est une **publication incomplète, pas une information**. Règle : (1) si le classement Jolpica ne porte aucun meilleur tour, la sync le demande à **OpenF1** (`/laps`, meilleur `lap_duration` de la course — Jolpica reste primaire car il ne compte que les tours valides) ; (2) si aucune source ne l'a, la **confirmation de la course est différée** (même mécanisme que #212, mais **fenêtre dédiée de 6 h après le départ** — décision review PR #240 : différer la course retient toutes les positions pour un bonus de 7, et les pannes OpenF1 connues sont courtes ; le cron repasse toutes les 10 min le week-end, soit ~24 tentatives) — au-delà, on confirme sans meilleur tour avec une erreur visible dans les logs et un rattrapage manuel. Le fallback OpenF1 a été validé sur les 12 courses 2026 précédentes (12/12 concordances avec Jolpica, aucun tour aberrant) : pas de garde-fou de vraisemblance. Pas de rattrapage automatique après finalisation : Wild Card (moitié du score) et Double points (×2) dépendent du score de base, bonus inclus — les deltas d'items déjà résolus seraient faussés.

> **Pilote disqualifié d'une séance** (décision 01\11\2026, incident GP du Mexique 2026 — Lawson disqualifié des qualifs après la séance, MGU-K) : le pilote est **classé dernier de CETTE séance** (comme le classement officiel FIA qui le liste en « DSQ » en bas, et la grille qui le fait partir dernier) ; les pilotes derrière lui remontent d'une place. Il n'est **jamais retiré** ni de la séance, ni des autres séances du week-end (EL, course), ni des pronos : il reste sélectionnable normalement, sans badge (le badge « Absent du week-end ? » est réservé aux pilotes qui ne roulent pas). Points : équivalent à « absent du classement » pour un prono top 10 (crédit partiel limité à ±2).

> **Sanctions d'après-séance : révision automatique + finalisation différée** (décision 02\11\2026, #259 — au Mexique, pénalités de course de Piastri, Colapinto et Gasly décidées dans la nuit ; Jolpica ne les avait toujours pas 24 h après, OpenF1 si) :
> - **Finalisation du GP** (items résolus, scores définitifs, notif « résultats ») au plus tard de **12 h après le départ de la course** et **3 h après la confirmation de la course** (Jolpica publie parfois 10 à 14 h après le départ : la course doit pouvoir être révisée avant d'être finalisée) — et **jamais entre minuit et 8 h, heure de Paris** : une échéance nocturne est reportée à 8 h (pas de push « résultats » ou « item joué contre toi » en pleine nuit). Mexique (départ 21 h Paris) ⇒ lundi 9 h ; course européenne (15 h Paris) ⇒ lundi 8 h ; Australie (6 h Paris) ⇒ dimanche 18 h. Entre-temps, l'accueil affiche « Scores provisoires — items et scores définitifs après les décisions des commissaires » avec un lien vers les résultats.
> - **Révision** : jusqu'à 1 h avant la finalisation (marge entre les deux crons), chaque séance scorée (qualifs, sprint qualif, sprint, course) est recomparée au classement officiel OpenF1 à chaque passage du cron ; une différence est appliquée et les scores de la séance sont recalculés par le moteur habituel. Sans position officielle ⇒ derrière les classés : abandons dans leur ordre, puis disqualifiés (règle ci-dessus). Jamais de révision sur une donnée incomplète (pilote absent du classement officiel — fréquent en sprint qualif —, position en double ; tracé dans les logs) ni après la finalisation.
> - **Notif « 📝 {GP} — scores corrigés »** : un push à tous, **une seule fois par séance révisée**, renvoyant vers les résultats du GP — seulement si des scores existaient déjà (une séance révisée avant son premier scoring est annoncée par la notif « scores calculés », déjà juste).
> - Jolpica reste la source de la confirmation initiale ; OpenF1 sert de source de révision (chronométrage officiel, à jour des décisions des commissaires).

**Visibilité des scores pendant le weekend (Option B)** : les scores de prédiction sont affichés session par session au fil du weekend, mais marqués **"provisoire"** jusqu'à la finalisation du GP. Les items sont résolus uniquement à la finalisation, **au plus tôt 12 h après le départ de la course, jamais la nuit** (#259 — le temps des décisions des commissaires) — le score définitif (avec items) est révélé à ce moment-là. Un indicateur visuel clair distingue "score provisoire" et "score définitif". Exemple : un joueur voit "22 pts en qualif (provisoire)" le samedi — un Wild Card peut réduire ce score dimanche.

> Raison : afficher les scores progressifs crée de l'engagement tout le weekend et permet aux joueurs de situer leur position avant la course. La révélation des items reste un moment fort du dimanche.

#### Sur la saison (modifiable jusqu'aux qualifications du premier GP suivant l'inscription)

| Pronostic | Description | Verrouillage |
|---|---|---|
| Classement pilotes (WDC) | Ordre du top 10 pilotes en fin de saison (sur 22) | Début des qualifications du **premier GP suivant la date d'inscription** de l'utilisateur (per-user) |
| Classement constructeurs (WCC) | Ordre complet des 11 écuries en fin de saison | Début des qualifications du **premier GP suivant la date d'inscription** de l'utilisateur (per-user) |

> **Deadline per-user** (décidé en review PR #88) : la deadline de soumission est calculée par utilisateur — les qualifications du premier GP **strictement postérieur** à sa date d'inscription. Un utilisateur présent avant le début de saison garde la deadline Q1 GP1 (comportement historique). Un utilisateur inscrit mi-saison peut donc soumettre son pronostic WDC/WCC jusqu'aux qualifs du prochain GP.
>
> Compromis assumé : un inscrit mi-saison connaît déjà une partie du classement au moment de prédire — c'est acceptable car les pronostics saison sont scorés contre le **classement officiel final** (cf. §3.4), identique pour tous quelle que soit la date de soumission. Cohérent avec la règle « GPs finalisés ignorés pour les nouvelles ligues mi-saison » (PR #74).

#### Tracé du circuit sur la page de pronostic (décidé 2026-07-02, #153)

En haut de `/predictions/[gpId]`, entre le header et les onglets, un **tracé SVG du circuit** contextualise les pronostics. Purement visuel, non interactif, sans librairie externe (projection TypeScript maison).

- **Source** : dépôt public `bacinger/f1-circuits` (GeoJSON, ~40 circuits F1). La *Feature* complète (géométrie + `properties`) est stockée telle quelle dans la table Supabase `circuit_tracks` (JSONB, lecture publique RLS), clé = id bacinger (ex. `mc-1929`).
- **Sync** : `POST /api/admin/sync-circuits` (protégé `CRON_SECRET` via `isCronAuthorized`) — fetch le fichier maître bacinger → upsert de tous les circuits. Appel manuel au déploiement / si un tracé change (pas de cron Vercel). Alternative de seed : script one-off réutilisant `createServiceClient`.
- **Mapping** : `lib/f1/circuit-mapping.ts` associe le nom Jolpica (`grands_prix.circuit`, ex. « Autodromo Nazionale di Monza ») à l'id bacinger. Noms vérifiés contre la prod (saison 2026). Circuit non mappé ou absent en base → **aucun tracé affiché (fallback gracieux)**.
- **Projection** (`lib/f1/circuit-svg.ts`) : normalisation lat/lng vers le viewBox avec **correction de distorsion longitudinale `cos(latitudeMoyenne)`** (1° de longitude ≠ 1° de latitude hors équateur), **ratio d'aspect préservé** (jamais d'écrasement horizontal), tracé centré. Tests Vitest `circuit-svg.test.ts`.
- **Rendu retenu** (`app/ui/circuit-track.tsx`, Server Component présentational) : **glow rouge** (accent), **animation de tracé au chargement** (`stroke-dashoffset`, keyframe `bx-draw`, respecte `prefers-reduced-motion`), **damier départ/arrivée** au 1ᵉʳ point, **flèche de sens** de parcours. Bandeau de stats sous le tracé : **longueur** (donnée bacinger), **nombre de tours** et **nombre de virages** (fallback si absent). Le composant reçoit `laps`/`turns` en props (résolus par la page). Écartés : 1er GP / altitude, dégradé de trait, numéros de virages.
  - **Repère damier/flèche** : dérivés de l'ordre brut des coordonnées bacinger (1ᵉʳ point + tangente) — pas garantis de refléter la vraie ligne de départ/arrivée ni le sens de course. Choix assumé pour un repère visuel ; override par circuit possible plus tard si un tracé s'affiche « à l'envers ».
  - **Tours (auto, #174)** : plus de mapping saisi à la main. Le nombre de tours de la course est dérivé des résultats F1 — le cron `/api/f1/sync` capture les tours du vainqueur à la confirmation de la course et les stocke dans `grands_prix.race_laps` (via `fetchRaceLaps` + `setRaceLaps`). La page lit la valeur de la **dernière édition disputée du circuit** (lookup par `grands_prix.circuit`, `race_laps` non nul, plus récent) → toujours à jour, se remplit tout seul après la 1ʳᵉ course d'un nouveau circuit (ex. Madring). Les éditions passées ont été backfillées.
  - **Virages (curés, #174)** : aucune source exploitable (ni bacinger, ni Jolpica, ni OpenF1) et scraping Wikipédia écarté (fragile, valeur qui ne bouge qu'à une reconfiguration physique). Table curée `TURNS_BY_CIRCUIT` (`lib/f1/circuit-static-data.ts`, clé = id bacinger). **Checklist de revue annuelle** (début de saison) : (1) revérifier les circuits reconfigurés ; (2) ajouter les nouveaux tracés du calendrier ; (3) mettre à jour la ligne « Dernière vérification » du fichier. Dernière vérification : **2026**.
- **Contrainte cross-browser** : jamais de `var(--x)` dans un attribut SVG `fill`/`stroke` (non résolu par Safari) — on utilise `currentColor` + classe de thème (`text-foreground` / `text-primary`).

### 3.4 Système de scoring

Système **Option B** retenu — exact + crédit partiel. Valeurs des points ajustables, structure verrouillée.

#### Barème qualifications principales et course (inchangé)

| Résultat | Points |
|---|---|
| Position exacte | 5 pts |
| Écart de ±1 position | 2 pts |
| Écart de ±2 positions | 1 pt |
| Écart > 2 ou pilote absent du classement | 0 pt |

#### Barème Sprint Qualifying et Sprint Race (réduit)

Sessions secondaires — barème volontairement plus faible pour refléter leur poids moindre.

| Résultat | Points |
|---|---|
| Position exacte | 3 pts |
| Écart de ±1 position | 1 pt |
| Tout le reste | 0 pt |

#### Bonus course uniquement

| Bonus | Points |
|---|---|
| Meilleur tour en course correct | +7 pts |

> Pas de bonus pole position — déjà récompensée par le score exact de P1 en qualifications.

#### Pronostics saison — WDC (top 10 pilotes) et WCC (11 écuries) — attribués en fin de saison

Même barème pour WDC et WCC :

| Résultat | Points |
|---|---|
| Position exacte | 8 pts |
| Écart de ±1 position | 3 pts |
| Écart de ±2 positions | 1 pt |
| Écart > 2 | 0 pt |

**Bonus podium** : si les positions P1, P2 et P3 sont toutes les trois exactes → +15 pts supplémentaires (applicable indépendamment pour WDC et WCC).

**Clôture de saison automatique (décision 06/12/2026, #268)** : les points WDC/WCC sont attribués **sans intervention**, dès que **tous** les GP non annulés de la saison sont finalisés (items résolus, délai des commissaires écoulé), jamais la nuit (00 h – 8 h, Paris) et jamais dans le run cron qui vient de finaliser un GP. Garde-fou : on n'écrit rien tant que les classements officiels Jolpica n'intègrent pas la dernière course. Jolpica annonce la nouvelle manche **avant** d'y ajouter les points (constaté à Abu Dhabi 2026) : on vérifie donc que la hausse du total depuis la manche précédente égale exactement les points distribués par la course et le sprint de cette manche, pour le WDC comme pour le WCC (validé sur les fins de saison 2024 et 2025, sprint compris). Sinon, le cron réessaie au passage suivant. Un blocage prolongé est logué, y compris un GP resté non finalisé plus de 7 jours. Le recalcul manuel peut passer outre ce contrôle, jamais un classement vide. Le classement de la ligue devient alors définitif et le champion est annoncé (§3.6). Un recalcul manuel reste possible (`/api/scores/season`, `?season=YYYY` pour une saison passée), sans renvoyer l'annonce.

#### Pondération qualifications vs course

Même barème **par position** (5/2/1) pour les qualifications et la course. En revanche, le **poids total de la course est volontairement plus élevé** : on y pronostique l'ordre complet de la grille (~22 positions) contre le top 10 en qualifications, et le bonus meilleur tour (+7) ne s'applique qu'à la course. La course est donc la session la plus déterminante du week-end — c'est assumé.

#### Gestion des saisons

**V1 : reset annuel** — scores, classements et items repartent à zéro à chaque saison.

**Passage à une nouvelle saison (report automatique)** : la ligue est une entité persistante. Au démarrage d'une nouvelle saison, chaque ligue existante reconduit automatiquement ses membres (nouvelles lignes `league_members`) et réinitialise le stock d'items. Les données des saisons passées (scores, pronostics, items joués) ne sont jamais écrasées. Aucune action requise des joueurs. Les règles détaillées (date de bascule, intersaison, « Ne pas continuer », capacité) sont dans le bloc **Bascule de saison et intersaison** ci-dessous. **Non implémenté à ce jour → #272** (à livrer avant mars 2027).

**Nouveau joueur pendant l'intersaison (décision 06/12/2026, #272)** : un joueur qui rejoint une ligue **après la clôture de la saison N** (#268) est inscrit **uniquement en N+1**. Il n'apparaît jamais dans le classement final ni dans le palmarès de la saison N. L'app doit savoir afficher la ligue à ce joueur pendant l'intersaison (saison N terminée, N+1 en préparation), sans attendre la bascule.

**Bascule de saison et intersaison (décisions 06/12/2026, #272)**. Proto de bout en bout validé : https://claude.ai/artifact/Hy1pQxP6vdCkdZejoyYZnx
- **Quand** : la saison courante de l'app passe de N à N+1 **au 1er janvier, heure de Paris**, automatiquement, au premier passage du cron de l'année. **Garde-fou** : si N n'est pas clôturée au 1er janvier, la bascule attend sa clôture. La saison courante ne dépend plus d'un réglage manuel : `getCurrentSeason()` (aujourd'hui année UTC ou `F1_SEASON`, `lib/api/cron.ts`) et `docs/deployment.md` (`F1_SEASON` « à mettre à jour chaque saison ») changent avec l'implémentation.
- **Décembre, la célébration** (de la clôture au 31 décembre) : l'app reste sur N (classement final, palmarès, animation du champion). Les items N sont inutilisables (plus aucun GP) : « nouveau stock le 1er janvier ». La page ligue indique « Saison N terminée · reprise le 1er janvier » et liste les **inscrits pour N+1**. Un nouveau venu voit la ligue en « Saison N+1 en préparation », avec le classement final N en lecture seule. Il n'a ni carte dorée ni animation.
- **À la bascule** : les membres de N sont reconduits en N+1 (admin conservé), sauf ceux qui ont choisi de ne pas continuer, et les nouveaux venus déjà inscrits sont gardés. Les items sont remis à neuf : `user_items` par ligue (1 par item, 3 boucliers) et `user_season_items` (1 « Coup de clé à molette » et 1 « Boost turbo » par joueur, global à toutes ses ligues). Le classement N+1 repart de zéro, avec un badge « Nouveau » sur les arrivants. Opération idempotente.
- **Ligue créée pendant l'intersaison** : elle est créée dans la saison courante (N) puis reconduite au 1er janvier comme les autres, pour que son créateur garde l'accès à ses paramètres (lien d'invitation, admin). Ses invités la rejoignent directement en N+1. Une saison N sans aucun point n'apparaît pas au palmarès.
- **Capacité pendant l'intersaison** : le plafond de membres (`max_members`) de N+1 se compte sur **les membres de N qui continuent + les nouveaux venus déjà inscrits**. Une ligue pleine refuse les nouveaux venus en décembre, ce qui garantit que la reconduction ne dépasse jamais le plafond. Un membre qui choisit de ne pas continuer libère sa place.
- **Pronos de championnat N+1** (WDC/WCC) : **ouverts dès le 1er janvier**, jusqu'aux qualifs du premier GP (deadline par joueur inchangée : premier GP suivant l'inscription). Une carte « Pronos championnat » est mise en avant sur la page ligue pendant la préparation.
- **« Ne pas continuer en N+1 »** : en décembre, un lien discret sur la page ligue (avec confirmation, réversible jusqu'à la bascule). Le membre n'est pas reconduit. Il garde l'accès à son historique et au palmarès (rubrique « Anciennes ligues ») et peut revenir avec le lien d'invitation (dans la limite des places). **Si l'admin ne continue pas** : même règle que « Quitter une ligue », le rôle passe automatiquement au membre reconduit le plus ancien. Si personne ne continue, la ligue n'a plus de membre en N+1 et reste consultable par ses anciens membres.
- **Ligue où personne n'a marqué en N** : **reconduite quand même** (choix par défaut, le plus simple et sans perte : la ligue reste disponible). À revoir si des ligues fantômes s'accumulent.
- **Lecture des profils d'une saison à l'autre** : un membre doit voir les pseudos et avatars des membres des autres saisons de sa ligue (palmarès, classement final N vu par un nouveau venu). **Élargir uniquement la policy de lecture de `profiles`** avec un nouveau helper « même ligue, toutes saisons ». **Ne pas modifier `shared_league`** : les policies de lecture des pronos verrouillés (`predictions`, `fastest_lap_predictions`, `season_predictions`) l'utilisent aussi, et l'élargir exposerait des pronos d'une autre saison.

**Objectif long terme : cumul multi-saisons** avec palmarès par ligue, historique des pronostics, stats personnelles sur plusieurs saisons. Le schéma de données doit anticiper cela dès le départ (colonne `season` sur toutes les tables concernées, jamais d'écrasement de données passées) même si l'UI v1 n'expose que la saison en cours.

#### Pronostic non soumis ou incomplet

- Chaque session est indépendante — oublier les qualifications n'empêche pas de soumettre pour la course
- Un pronostic incomplet (moins de positions remplies que la longueur attendue de la session : 10 en qualif, toute la grille engagée en course, 5 en sprint qualif, 8 en sprint race) est **invalide** — traité comme une non-soumission
- Score = **0 point** pour la session concernée
- Un statut spécifique est affiché dans le classement pour signaler la non-participation (libellé humoristique à définir dans l'UI)
- **Feedback honnête sur le partiel** (décision 21\08\2026, audit) : un enregistrement incomplet reste possible (sauvegarde progressive) mais est présenté comme un **brouillon** — message « Brouillon enregistré (n\/total) — complète ton prono pour qu'il rapporte des points » au lieu de « Pronostic enregistré ! », et le **✓ d'onglet n'apparaît que pour un prono complet**. Il ne doit jamais être possible de croire un prono validé alors qu'il vaudra 0 point.

#### Changements de pilotes / écuries en cours de saison

- **Listes de pilotes pour les pronostics GP** : synchronisées depuis Jolpica avant chaque session — les remplaçants apparaissent automatiquement, aucun impact utilisateur
- **Pilote forfait pour un GP** : il **reste sélectionnable** (la liste est par saison, pas par GP — aucune source fiable ne donne les engagés avant le week-end). Le pronostiquer rapporte 0 pt sur cette ligne (règle « pilote absent du classement »). Atténuation : le pré-remplissage du prono course utilise la grille de départ réelle, qui ne contient que les vrais partants.
  - **Signal « absent du week-end ? »** (décidé 20/08/2026, livré 21/08/2026 — issue #211) : la liste de pronos reflète les **engagés réels du GP** dès qu'une session **fiable** du week-end a été observée (`gp_lineups.observed_at` — une session est fiable **H+2 h 30 après son début** (durée max + latence de bascule OpenF1, cf. #214), **H+4 pour la course** (drapeaux rouges — décision 21\08\2026, #218) ; ne pas resserrer sous 2 h 30 sans calibration sur plusieurs GP). Trois effets, affichage seulement — **jamais de filtre dur ni de blocage à la validation** :
    - l'**écurie affichée** d'un pilote est celle du line-up observé du week-end (mapping explicite libellés OpenF1 → écuries internes), prioritaire sur la « dernière course disputée » — un pilote échangé apparaît sous sa vraie écurie du week-end AVANT la course ;
    - un pilote de la saison **jamais observé** alors que d'autres l'ont été porte un badge « Absent du week-end ? » et est relégué en fin de liste. Le « ? » est voulu : un titulaire qui saute les EL1 (run rookie) est badgé à tort quelques heures, auto-corrigé à la session fiable suivante ;
    - avant la première observation fiable (jeudi, vendredi matin) : liste saison classique, aucun signal.
    - **Titulaire remplacé en cours de week-end** (décision 01\11\2026, #255 — Ocon remplacé par Hirakawa au Mexique après l'EL2) : un line-up qui **fait foi** (session fiable **hors EL1**) retire l'observation d'un pilote qui n'y figure plus **et dont le baquet est occupé** (son écurie y compte déjà 2 pilotes) → le badge réapparaît. Une simple absence ne suffit pas : OpenF1 omet parfois un pilote qui a couru (Lawson, absent du `/drivers` de l'EL3 du Mexique alors que classé P9). Jamais sur l'EL1 : un titulaire remplacé par un rookie y est absent sans l'être du GP. Même règle pour la baseline de la notif line-up du GP suivant.
  - **Remplaçant inscrit automatiquement depuis OpenF1** (décision 01\11\2026, #255 — révise le « non retenu » du 20/08) : cas réel au Mexique 2026, Jolpica listait Hirakawa **sans trigramme** (comme les rookies des EL1) → jamais importé, impossible à pronostiquer, ligne de qualif écartée. Règles :
    - un pilote présent dans le line-up OpenF1 d'une session **fiable hors EL1** (EL2, EL3, qualifs, sprint…) et inconnu de `drivers` est **créé** : trigramme OpenF1, numéro, prénom/nom, écurie du line-up. Il devient pronostiquable et la notif line-up part (« Hirakawa remplace Ocon chez Haas F1 Team ») ;
    - **les rookies des EL1 ne sont jamais inscrits** (séance réservée aux roulages jeunes pilotes) — la liste de pronos reste celle des vrais engagés ;
    - jamais d'écrasement : si Jolpica crée le pilote entre-temps, sa ligne reste ; s'il lui donne plus tard le même trigramme, la sync Jolpica retombe sur cette ligne (numéro conservé) ;
    - un pilote dont le **numéro appartient déjà à un pilote connu** n'est pas inscrit (même pilote sous un autre trigramme — pas de doublon) ;
    - **résultats Jolpica sans trigramme** (qualifs, sprint, course) : rattachés au pilote par **numéro de voiture**, jamais sur un pilote qui a déjà sa propre ligne dans le résultat ; une ligne inattribuable est écartée et loguée en erreur (pilote non pronostiquable, aucun point n'en dépend, les positions des autres restent celles de la source) ;
    - **pilote omis par OpenF1** (décision 01\11\2026, #257 — Lawson absent du `/drivers` de l'EL3 du Mexique, 28 tours courus) : un numéro absent du `/drivers` d'une session est rattaché au pilote connu de la saison qui porte ce numéro (EL, sprint qualif, grille, meilleur tour) — sinon le classement restait « différé » indéfiniment ;
    - délai : l'inscription a lieu quand la session suivant l'annonce devient fiable (H+2 h 30). Au Mexique (annonce samedi matin), Hirakawa aurait été pronostiquable vers 20:00 UTC samedi, avant les qualifs de 21:00.
    - Limites assumées : remplacement annoncé avant l'EL1 d'un **week-end sprint** → pronostiquable seulement une fois la sprint qualif fiable (trop tard pour elle, à temps pour le sprint et la suite) ; remplacement du dimanche matin → non pronostiquable pour la course (aucune session fiable avant le départ) ; rookie qui roulerait en EL2 → inscrit (cas non observé en 2026) ; trigramme Jolpica différent de celui d'OpenF1 → doublon à fusionner à la main.
  - **Liste saison > nombre de partants** (décidé 21\08\2026 — premier cas réel : 23 pilotes saison à Zandvoort après l'ajout de Lawson) : le formulaire **course** classe **exactement `POSITIONS_TO_SCORE.race` (22) pilotes**, jamais « toute la liste ». Quand la liste dépasse ce nombre :
    - les pilotes en surplus (badgés absents en priorité, relégués en fin de liste) démarrent dans une section **« Non classés »** sous la liste classée, avec une ligne d'explication (« probablement pas au départ — 0 point s'il ne court pas ») ;
    - chaque ligne classée gagne un bouton retirer (×) et la section non classés un bouton Ajouter (désactivé à 22\22) → échange possible, **jamais de blocage dur** (le signal absence reste une déduction) ;
    - sous-titre et compteur adaptés (« Classe les 22 partants », `n/22`), enregistrement possible uniquement à 22 exactement ;
    - si un pilote badgé « Absent du week-end ? » est classé quand même (course, qualifs ou sprint) : **avertissement inline** rappelant la conséquence (0 point s'il ne court pas) — choix éclairé, pas d'interdiction ;
    - à 22 pilotes pile (cas nominal), le formulaire course reste l'ordre complet actuel, sans section ni compteur.
- **Pronostics saison WDC/WCC** : scorés contre le classement officiel final en fin de saison, quels que soient les changements de line-up en cours d'année
- **Item joué sur un pilote qui ne prend finalement pas le départ** : l'item est **consommé sans effet** (cas rarissime en F1) + notification envoyée à l'utilisateur pour l'informer
- **Échange de baquet en cours de saison** (décision 19/08/2026) : deux cas distincts — **temporaire** (remplacement d'un GP, ex. réserviste qui dépanne puis rend le volant) et **définitif** (transfert). Les deux sont couverts par le même mécanisme : **l'écurie est attribuée par course**, pas par saison. Les résultats de course Jolpica incluent l'écurie de chaque pilote pour cette course → stockée dans `session_results` au sync. Conséquences :
  - **Item « It must be the water ! »** (`no_points_team`) : résolu contre le **duo réel de la course** (écuries des résultats), plus contre le mapping saison — un joueur qui vise Red Bull le week-end où Lawson remplace Hadjar est évalué sur Verstappen + Lawson, pas sur le line-up nominal.
  - **Label « écurie actuelle »** d'un pilote (affichage) : dérivé de sa **dernière course disputée** (fallback : standings Jolpica). La règle précédente « dernière écurie de la liste standings » restait fausse après un remplacement temporaire (l'écurie d'origine, déjà présente dans la liste, ne repasse jamais en dernière position au retour du pilote).
  - Pendant le week-end de l'échange, le label affiché peut rester celui d'avant (les données ne bougent qu'une fois la course courue) — assumé, purement cosmétique, aucun impact points.
  - **Vues rétrospectives** (résultats d'un GP passé, récap podium) : affichent l'écurie du pilote **ce jour-là** (`session_results`), pas son écurie actuelle — un GP d'il y a 6 mois reste historiquement juste après un transfert.
  - **Validation** : le code écurie d'un item `no_points_team` est validé côté serveur contre la table `constructors` de la saison (même règle que les pronos WCC) ; une écurie introuvable à la résolution ⇒ item **sans effet** (jamais de bonus par défaut).
- **Notification « changement de line-up »** (décision 19/08/2026) : quand un pilote roule pour une écurie différente de celle de sa dernière apparition (remplacement, échange de baquet), une **notif push est envoyée à tous les joueurs** avant la course. Détection automatique pendant le sync via OpenF1 (liste des pilotes de la première session du week-end disponible — EL1 dès le vendredi), en comparant au line-up du GP précédent (même source ⇒ pas de problème de normalisation des noms d'écurie). Un seul push agrégé par GP (« Lawson pilote pour Red Bull ce week-end »), dédup par claim atomique, pas de préférence dédiée (événement rare et à fort enjeu — même logique que les notifs deadline). En attendant la feature : annonce manuelle possible via `/api/admin/announce`.
  - **Pilote remplacé nommé** (décision 01\11\2026, #255) : quand l'écurie d'arrivée avait au GP précédent exactement un pilote absent du GP courant, le push le nomme — « Hirakawa remplace Ocon chez Haas F1 Team ce week-end ». Ambigu ou échange de baquet (les deux pilotes toujours en piste) → formulation habituelle.
  - **Baseline sans les titulaires remplacés** : un pilote non observé du GP précédent dont le baquet était occupé par deux pilotes observés est exclu de la baseline — son retour au GP suivant est donc notifié (« Ocon remplace Hirakawa »). Un pilote simplement omis par OpenF1 reste dans la baseline (pas de fausse notif).

#### Annulation ou report d'un GP

- **GP reporté** : les pronostics soumis restent valides et éditables jusqu'au début des sessions à la nouvelle date (règle de verrouillage habituelle)
- **GP annulé** : les pronostics sont annulés (rien à scorer) et les items joués sur ce GP sont **restitués** à l'utilisateur
- **Exception** : si le GP annulé est le dernier de la saison, les items ne sont pas restitués (fin de saison — inutile)
- Cas rarissime en F1, mais la règle est posée pour éviter toute ambiguïté

#### Séance annulée d'un commun accord dans une ligue (décision 22/11/2026)

- Une ligue peut décider, d'un commun accord entre ses membres, d'**annuler une séance** (ex. personne d'autre n'a pronostiqué) : les pronos de cette séance sont **neutralisés** et rapportent **0 pt** à tout le monde — points et positions exactes (départage) compris.
- **Opération manuelle en base, pas de feature** (cas rare), **avant la finalisation du GP** (`scoring_finalized_at` null) :
  1. `update predictions set is_valid = false where session_id = <séance> and user_id in (<membres de la ligue>)` — toujours restreindre aux membres, jamais toute la séance (la neutralisation toucherait toutes les ligues au prochain recalcul).
  2. `delete from scores where session_id = <séance> and league_id = <ligue>`. Supprimer le score seul ne suffit pas : le cron le recalcule au passage suivant. L'ordre 1 → 2 compte : on évite ainsi qu'un passage du cron en cours réécrive le score.
  3. Revérifier après le passage suivant du cron que la ligne `scores` n'est pas revenue.
- **Réversible tant que le GP n'est pas finalisé** : remettre `is_valid = true`, et le cron recalcule. Après la finalisation, le cron ne rescore plus la séance : il faudrait recalculer à la main.
- **Jamais sur la course** : la finalisation du GP exige au moins un score course. Une course annulée dans la seule ligue qui la score bloquerait la finalisation du GP (items jamais résolus, pas de push « résultats définitifs »).
- ⚠️ `predictions` est **commune à toutes les ligues** : si un joueur concerné est aussi dans une autre ligue, l'invalidation y annule aussi son prono (au prochain recalcul, par ex. une révision du classement). Dans ce cas, ne pas invalider : il faudrait une vraie annulation par ligue (feature à concevoir si le besoin se répète).
- **Items visant la séance** (blocage, double, wild card) : sans score cible, ils restent sans effet mais sont consommés. Avant la finalisation, les retirer et restituer l'exemplaire (`user_items.uses_remaining + 1`), comme pour un GP annulé. Après la finalisation, un wild card aurait déjà transféré des points dans le `final_score` de l'attaquant.
- **Affichage côté joueur** : le prono apparaît « Pronostic invalide » sur le détail du GP et « sans prono » dans la comparaison. C'est attendu : le prono a été neutralisé, le joueur n'a pas fait d'erreur.
- Les membres de la ligue sont prévenus par un push ciblé : `/api/dev/test-push?userId=…&title=…&body=…&url=…` avec le header `x-cron-secret`, un appel par membre (cf. pièges d'encodage curl sous Windows : passer title et body par fichiers UTF-8, `MSYS_NO_PATHCONV=1`).
- Précédent : qualif du GP de Las Vegas 2026, ligue « Les Théoristes » — seul Premou avait pronostiqué (27 pts annulés).

#### Cas particuliers (DNF, voiture de sécurité, drapeaux rouges)

Le résultat officiel FIA (via Jolpica API) fait foi, sans ajustement. Les abandons et perturbations de course font partie du jeu. À reconsidérer si les retours joueurs montrent que c'est trop frustrant.

#### Départage (égalité de points en fin de saison)

1. Plus grand nombre de positions exactes sur la saison

> Tiebreaker #2 (tête-à-tête dernière course) non retenu pour l'instant — cas trop improbable en pratique.

### 3.5 Système d'items

Les items sont des actions stratégiques qu'un utilisateur peut jouer contre (ou pour se protéger de) d'autres membres de sa ligue.

#### Règles générales

- Chaque utilisateur reçoit **1 exemplaire de chaque item par ligue par saison** (règle par défaut pour tout nouvel item, offensif ou non)
- Exception : le **bouclier est utilisable 3 fois par ligue par saison**
- Maximum **1 item joué par ligue par week-end de GP** par utilisateur (chaque ligue est indépendante — un joueur dans plusieurs ligues peut agir dans chacune)
- Plusieurs utilisateurs peuvent cibler le même utilisateur sur un même week-end (1 item par attaquant)
- **Items jouables uniquement sur le GP courant** (décidé 2026-07-01) : on ne peut pas jouer d'item sur un GP futur tant qu'un GP est en cours. Le **GP courant** = le premier GP non annulé dont le scoring n'est pas finalisé (`scoring_finalized_at IS NULL`, plus petit `round`) — même notion que la Home. Il le reste depuis avant son week-end jusqu'à la finalisation de son scoring (dimanche soir) ; le GP suivant ne s'ouvre aux items qu'à ce moment-là. Enforcement **serveur** dans l'action `playItem` (le `gpId` doit être le GP courant — les Server Actions sont des endpoints publics), pas seulement dans l'UI.
- **Deadline items GP — deux paliers** (décidé 2026-07-01) : la fenêtre pour poser un item dépend de l'item, pas d'un verrou unique.

  | Palier | Items | Deadline dure |
  |---|---|---|
  | **Avant les qualifs** | Bouclier, Wild Card, Dernier tour de magie | Début de la 1ʳᵉ session scorée (Q1, ou Sprint Qualifying en week-end sprint) |
  | **Avant la course** | Bloquer un pilote, On va trancher dans le vif !, Il est de retour !, "It must be the water !", Move de la FIA | Départ de la course |

  Raison du palier « avant les qualifs » : Wild Card (vole la moitié des points) et Dernier tour de magie (×2) sont les plus gros *swings* du jeu — les garder **aveugles** (posés avant toute info de grille) préserve le risque. Les items « avant la course » profitent tous de la grille de qualif, mais avec un enjeu plus chirurgical.

- **Règle de ciblage par session** : pour un item à session (Bloquer un pilote, Wild Card, Dernier tour de magie), seules les sessions **pas encore démarrées** au moment où l'item est posé sont sélectionnables — même si la deadline dure de l'item n'est pas atteinte. Une session déjà courue disparaît du menu. En pratique cette règle ne contraint que **Bloquer un pilote** : posé le vendredi il peut viser SQ / SR / Qualif / Course, posé le dimanche matin il ne reste que la Course. Pour les items « avant les qualifs », qualif et course sont toujours à venir au moment de jouer → aucune session n'est jamais grisée. Enforcement serveur : `session_ciblée.starts_at > now` (même pattern que le verrouillage des pronostics).

- **États d'indisponibilité (UI)** : chaque item indisponible est **grisé** avec un motif explicite, plutôt que masqué. Cas à couvrir :
  - **GP futur** (round > GP courant) → page items verrouillée, message « Disponible après le GP en cours ».
  - **GP passé / finalisé** → verrouillé (message distinct d'un GP futur : la fenêtre est passée, pas à venir).
  - **Slot hebdo déjà pris** : un item déjà joué ce week-end → tous les autres grisés (« 1 item / week-end »).
  - **Stock saison épuisé** (`uses_remaining = 0`) → grisé « épuisé » — cas **distinct** du slot hebdo (plus aucun exemplaire de la saison, ex. Wild Card déjà utilisée à un GP précédent).
  - **Deadline de palier passée** → grisé « verrouillé ». Le grisage est **par palier** : en cours de week-end (entre Q1 et la course), les items « avant les qualifs » sont grisés pendant que les items « avant la course » restent jouables.

- **Jamais de report silencieux d'un item vers un autre GP** (décidé 2026-07-01, suite à un incident réel) : la page « Jouer un item » affiche **toujours le GP concerné en évidence**. Si un item est trop tard pour ce GP, il est **refusé/grisé** — il ne bascule jamais implicitement sur le GP suivant. Un joueur ne doit jamais pouvoir croire qu'il joue pour le GP X alors que l'item compte pour le GP X+1. La règle « GP courant uniquement » ci-dessus garantit d'ailleurs qu'aucun item ne peut être posé sur un GP futur tant que le GP en cours n'est pas finalisé.
- **Items saison** (Coup de clé à molette, Boost turbo) : ne consomment PAS le slot hebdomadaire — ils ont leur propre deadline (avant le dernier GP). Un joueur peut jouer un item GP ET un item saison sur le même week-end.

#### Items disponibles

##### Items de base

| Item | Type | Utilisations/saison | Effet |
|---|---|---|---|
| **Bloquer un pilote** | Offensif | 1 | L'utilisateur choisit un pilote ET une session (Sprint Qualifying, Sprint Race, Qualifications ou Course). Ce pilote ne rapporte aucun point de **position** à l'utilisateur visé pour cette session. Le bonus meilleur tour (prédiction séparée) n'est pas affecté. Impossible de couvrir plusieurs sessions avec un seul item. En pratique, cibler une session sprint est peu intéressant vu le barème réduit. |
| **Bouclier** | Défensif | 3 | Annule tous les items offensifs reçus pour ce week-end de GP |

##### Bonus de prédiction (points si pronostic correct)

| Item | Utilisations/saison | Effet | Points |
|---|---|---|---|
| **On va trancher dans le vif !** | 1 | Choisir un pilote qui ne finira pas la course (DNF). Vérifié sur résultat officiel. DNS (pilote qui n'a pas pris le départ) ne compte pas — item wasted. | +8 pts |
| **Il est de retour !** | 1 | Choisir un pilote dont la position en grille (qualifications) est > 10, et qui finira dans le top 5 de la course. Si le pilote n'a pas de position en qualif (pit lane start, DNS qualif) → éligible par défaut. **Les deux critères sont obligatoires** (part hors du top 10 ET finit top 5). | +8 pts |
| **"It must be the water !"** | 1 | Choisir une écurie dont les 2 pilotes ne marquent aucun point en course | +12 pts |
| **Move de la FIA** ⚠️ | 1 | Choisir un pilote qui recevra une pénalité en course — vérifié via OpenF1 race control messages | +10 pts |

> ⚠️ **Move de la FIA** — *Nice to have*. Faisable via les messages race control OpenF1, mais nécessite du parsing de texte (pas une donnée structurée). À implémenter uniquement si une source propre et fiable est trouvée.

> **« Il est de retour ! » — points inchangés malgré le nouveau palier** (décidé 2026-07-01) : bien que l'item soit désormais posé *après* les qualifs (grille connue, donc le critère « part hors top 10 » est trivial à satisfaire au moment de jouer), on garde **8 pts**. La difficulté réelle reste l'arrivée top 5 d'un pilote de fond de grille, jugée suffisante pour le barème. Pas de rééquilibrage.

##### Modificateurs de score

| Item | Type | Utilisations/saison | Effet |
|---|---|---|---|
| **Dernier tour de magie** | Personnel | 1 | Double les points de ta course OU de tes qualifications pour un GP (au choix) |
| **Wild Card** | Offensif | 1 | Transfère la moitié des points d'un adversaire (sur sa course ou ses qualifications) vers son propre score — vol réel (`floor(points / 2)`, arrondi à l'entier inférieur), pas suppression |

##### Modificateurs de pronostic saison (utilisables avant le dernier GP)

| Item | Utilisations/saison | Effet |
|---|---|---|
| **Coup de clé à molette** | 1 | Extraire 1 pilote de sa position actuelle dans ton pronostic WDC et le réinsérer à une nouvelle position — les autres se décalent (pull & shift, pas swap) |
| **Boost turbo** | 1 | Extraire 1 écurie de sa position actuelle dans ton pronostic WCC et la réinsérer à une nouvelle position — les autres se décalent (pull & shift, pas swap) |

#### Résolution des items

Ordre strict d'application pour chaque GP :

1. **Collecte** — tous les items joués pour ce GP sont rassemblés
2. **Boucliers** — annulation de tous les items offensifs entrants pour les joueurs protégés
3. **Bloquer un pilote** — le pilote ciblé est mis à 0 pts pour la session visée dans le score de la victime
4. **Wild Card** — la moitié des points de la session ciblée est **transférée** de la victime à l'attaquant (vol réel, pas suppression). Montant volé = `floor(points / 2)`, appliqué symétriquement : la victime perd ce montant, l'attaquant le gagne (ex: 17 pts → vol de 8 ; victime garde 9, attaquant reçoit 8). Conséquence : **tous les scores restent entiers** — aucune demi-unité possible
5. **Dernier tour de magie** — ×2 appliqué en dernier sur le score résultant du joueur
6. **Score final** calculé et enregistré

> **Ordre** : le Wild Card vole sur le score déjà réduit par le bloc éventuel. Le Dernier tour de magie s'applique toujours en dernier.
>
> **Wild Cards simultanés** : si plusieurs joueurs se volent mutuellement sur le même GP, chaque vol est calculé sur le score original de la victime (avant que celle-ci n'ait encaissé ses propres gains). Résolution en parallèle, pas en cascade.
>
> **Interaction Wild Card + Dernier tour de magie** : si une victime joue ×2 sur une session et se fait voler dessus, l'ordre steal-then-double la remet quasi entière (elle double ce qui lui reste), mais l'attaquant conserve quand même sa moitié volée. Comportement intentionnel — légèrement favorable à la victime, et amusant.
>
> **Wild Card sur une victime à 0 point** : si la victime a 0 point sur la session ciblée, le vol est de 0 — mais la Wild Card est quand même **consommée**. Jouer une Wild Card sur quelqu'un sans score est un coup raté ; c'est un risque assumé par l'attaquant.

> Le bouclier se joue **en aveugle** — avant de savoir si on est ciblé. Les attaques ne sont révélées qu'après la course, en même temps que les résultats. Le bouclier peut donc échouer si personne ne t'a ciblé — c'est une part du jeu.

### 3.6 Notifications

Les notifications sont envoyées via Web Push (standard ouvert, compatible iOS 16.4+ et Android).

| Notification | Déclencheur |
|---|---|
| Week-end de GP approche | J-2 avant `grands_prix.weekend_starts_at` (= **début du GP** = 1ère session de compétition : sprint qualif en week-end sprint, sinon qualif — **hors essais libres**) |
| Rappel pronos J-1 | 24h avant le début de la **première session qui verrouille pronos + items** du week-end (Sprint Qualifying sur week-end sprint, Qualifications sinon) — une seule notif par GP. Calé sur la session-deadline, pas sur la qualif principale, pour rester pertinent en week-end sprint où la deadline tombe le vendredi. |
| Deadline pronostic qualifications | 1h avant le début des qualifications |
| Deadline pronostic course | 1h avant le départ — verrouille aussi les **items du palier « avant la course »** (Bloquer un pilote non encore posé, bonus de prédiction) |
| Rappel « tu peux encore ajuster » | 2h après le début de **chaque session non-finale** du week-end (SQ, SR, Qualif), pour rappeler que le prono de la **session suivante** est toujours modifiable (ex. ajuster sa course avec la grille de qualif). Une seule notif par session via claim atomique ; envoyée uniquement si la session suivante n'a pas encore démarré. Un prono se verrouille au *début* de sa session (`sessionLockState`), donc la fenêtre d'ajustement reste ouverte. |
| Session imminente (« ça va commencer ») | **10 min avant le début de chaque session** (essais libres inclus), pour ne pas la louper. Une seule notif par session (dédup atomique par session). **Configurable par l'utilisateur** — voir la préférence ci-dessous. |
| Rattrapage à l'activation des push | **Au moment où l'utilisateur active les notifications**, s'il existe une session-deadline scorable (pronos + items) dans les **2h** à venir. Couvre le cas où l'on s'abonne en plein week-end, après le passage des crons de rappel (J-1, 1h). Envoyée au seul utilisateur qui vient de s'abonner (`sendPushToUser`), best-effort (n'échoue jamais l'abonnement), pas de dédup (one-shot par abonnement). **Pas de filtre par ligue** — aligné sur les autres rappels qui notifient tous les abonnés ; la fenêtre de 2h est ajustable (`CATCH_UP_DEADLINE_WINDOW_MS`). |
| Scores provisoires disponibles | Après chaque session (qualif, sprint) — scores de base sans items |
| Résultats définitifs publiés | À la finalisation du GP (≥ 12 h après le départ, jamais la nuit, #259) — scores finaux avec items résolus |
| Item joué contre vous | Après la course, en même temps que les résultats définitifs — surprise révélée avec les scores |
| Classement mis à jour | Après chaque calcul de score (provisoire ou définitif) — fusionné dans la catégorie "Résultats & scores" dans les réglages utilisateur |
| Champion de ligue (#268) | À la clôture de saison, une fois les points WDC/WCC attribués. Un push **par ligue**, à ses seuls membres, **identique pour tous et sans nommer le champion** (décision 06/12/2026, pour le suspense) : « 🏁 {ligue} : la saison {saison} est bouclée ! » / « Le champion est connu. Ouvre vite pour découvrir qui l'emporte 🏆 ». La révélation se fait dans l'app (animation #270, à venir). Champion = premier du classement final (départage aux positions exactes, §Départage) ; égalité parfaite → **co-champions**. Ligue où personne n'a marqué : pas de push. **Une seule fois par ligue et par saison**, même si un recalcul change le champion. Catégorie « Résultats & scores ». |
| Annonce produit / nouvelle feature | **Envoi manuel** (admin) — annonce d'une nouvelle feature, d'un correctif notable ou d'un message produit. Opt-in dédié, indépendant du calendrier F1 — voir §Annonces produit ci-dessous. |

> **Préférence « Session imminente »** : l'utilisateur choisit le périmètre de cette notif dans ses réglages — **toutes les sessions** / **sessions à enjeu uniquement** (Sprint Qualifying, Qualifications, Sprint Race, Course — celles où un prono/item se verrouille) / **aucune**. Par défaut : sessions à enjeu. Raison : une notif avant *chaque* session (EL1/2/3 inclus) peut atteindre 6 notifs/week-end dont 3 purement informatives — le choix évite la fatigue tout en couvrant ceux qui veulent tout suivre.
>
> ⚠️ **Prérequis infra** : la page de préférences notif actuelle est un MVP à **toggle global** (tous les types partagent un seul interrupteur d'abonnement, cf. `app/profile/notifications/page.tsx`). Cette préférence par-périmètre suppose un **vrai stockage de préférences notif par utilisateur** (colonne/table dédiée + lecture côté envoi). À construire avec cette feature, ou à mutualiser avec un futur chantier « préférences notif par catégorie ».

#### Annonces produit (« Nouveautés ») — décision 2026-07-01

Canal **manuel** pour annoncer une nouvelle feature, un correctif notable ou un message produit à l'ensemble des utilisateurs — **push Web Push + surface in-app**. Distinct des notifs automatiques du calendrier F1 : c'est l'équipe qui décide quand et quoi envoyer.

**Périmètre v1** :

- **Opt-in dédié** — nouvelle préférence `profiles.notif_announcements` (bool, défaut `true`), **indépendante** de `notif_imminence_scope`. Un utilisateur qui a coupé les rappels de session peut garder (ou couper) les annonces produit, et inversement. Réglable dans la page notifications du profil.
- **Push + page « Nouveautés »** — chaque annonce est poussée en Web Push **et** listée sur une page in-app `/whats-new`, alimentée par la même source. La page rattrape ceux qui n'ont pas reçu le push (iOS non installé, opt-out, appareil hors ligne). Le push ouvre l'`url` de l'annonce (feature concernée ou `/whats-new`).
- **Historique & dédup** — table `announcements` (source de vérité) : chaque annonce y est enregistrée **une fois** puis diffusée. L'envoi est **idempotent par annonce** (un flag `sent_at` empêche le double broadcast si le déclencheur est rejoué), même principe que les colonnes `notified_*` de `grands_prix`.
- **Déclenchement manuel** — endpoint admin protégé par le secret `CRON_SECRET` (même modèle que `/api/dev/test-push`), prenant `title` / `body` / `url` : il crée la ligne `announcements` puis broadcast via un nouveau `sendAnnouncement()` filtrant sur `notif_announcements = true`. **Pas d'UI de composition en v1** (un `curl` suffit).
- **Forme** — titre court + une phrase ; emoji ludique pour une feature (🆕 / 🏁), ton sobre pour un correctif ; **toujours** une `url` interne cliquable. Regrouper les petits correctifs pour éviter le spam.

**Hors v1 (différé)** : UI admin de composition/programmation, ciblage par ligue, badge « non lu » sur l'entrée Nouveautés, catégorisation des annonces.

> **Cohérence infra** : `sendAnnouncement()` suit le patron de `sendImminencePush` (`lib/push/send.ts`) — sélection des `profiles` filtrés sur la préférence, puis jointure `push_subscriptions`. La colonne `notif_announcements` **mutualise** le chantier « vrai stockage de préférences notif par utilisateur » déjà noté pour la préférence « Session imminente » ci-dessus. L'endpoint `/api/dev/test-push` (déjà actif en prod, broadcast à tous via `sendPushToAll`) reste le **fallback niveau 0** pour un envoi ponctuel avant la livraison de ce chantier.

### 3.7 Installation (PWA)

L'app est installable sur l'écran d'accueil. Prérequis techniques : Web App Manifest (`app/manifest.ts`), `apple-touch-icon` pour iOS (les icônes du manifest sont ignorées par iOS), et un service worker doté d'un handler `fetch` — sa présence est exigée par Chrome pour juger l'app installable et émettre `beforeinstallprompt`.

⚠️ **`/manifest.webmanifest` et `/sw.js` doivent être servis publiquement** (exclus du proxy d'auth, cf. `proxy.ts`). Le navigateur récupère le manifest **sans cookies** (lien non-crédentialé) : si le proxy le redirige vers `/login`, le manifest n'est jamais chargé et l'app n'est **jamais installable**, même connecté. C'était la cause d'un blocage complet de l'installabilité.

Deux surfaces incitent à installer :

| Surface | Visibilité | Comportement par plateforme |
|---|---|---|
| **Bannière sticky** (haut de page, fermable, persistée en localStorage) | Réservée aux cas **réellement installables** : prompt Android capté ou iOS Safari. Volontairement peu intrusive. | Android : bouton « Installer » (prompt natif). iOS Safari : consigne Partager → « Sur l'écran d'accueil ». |
| **Entrée « Installer l'app »** (réglages profil) | **Permanente** tant que l'app n'est pas installée, sur toutes les plateformes (pas de gating sur la détection du moteur : des navigateurs comme Brave neutralisent `beforeinstallprompt` mais installent via leur menu). Indépendante du dismiss de la bannière. | Android/desktop avec prompt capté : bouton (install en un tap). iOS Safari : consigne Partager. Sinon (Brave, Chromium avant capture du prompt, etc.) : renvoi vers le menu du navigateur. |

iOS n'expose pas de prompt programmatique (`beforeinstallprompt`) : l'installation y est manuelle via Safari. Les autres navigateurs iOS (Chrome/Firefox/Edge) sont exclus de la détection « iOS » car ils ne peuvent pas ajouter à l'écran d'accueil. La fin d'installation (event `appinstalled`) masque immédiatement les deux surfaces, sans attendre un rechargement. Sur iOS 16.4+, les push notifications **n'arrivent que si l'app est installée** — l'incitation à l'installation conditionne donc l'activation des notifs.

---

## 4. Données F1

Stratégie double API — sources complémentaires, toutes deux gratuites et sans authentification requise.

| API | Rôle | Quand |
|---|---|---|
| **Jolpica API** (successeur d'Ergast) | Calendrier, résultats officiels finaux, pilotes, écuries | Source principale — déclenche le calcul des scores |
| **OpenF1 API** | Résultats préliminaires en temps réel pendant/juste après une session | Fallback pour afficher les résultats plus rapidement avant confirmation officielle |

- Synchronisation automatique du calendrier en début de saison (Jolpica)
- Mise à jour des résultats après chaque session (Jolpica en source principale, OpenF1 en fallback rapide)
- Déclenchement automatique du calcul des scores après résultats officiels Jolpica

---

## 5. Stack technique (résumé)

| Composant | Technologie | Licence |
|---|---|---|
| Frontend | Next.js App Router + Tailwind CSS + shadcn/ui | MIT |
| Backend API | Next.js Route Handlers (dans le même projet) | MIT |
| Tâches planifiées | Cron externe gratuit (cron-job.org) toutes les 10 min — automatique. Trigger manuel admin en backup. Vercel Hobby cron 1×/jour en filet de sécurité | — |
| Base de données | PostgreSQL (via Supabase) | Apache 2.0 |
| Authentification | Supabase Auth | Apache 2.0 |
| Temps réel | Supabase Realtime | Apache 2.0 |
| Notifications push | Web Push API | Standard ouvert |
| Hébergement | Vercel | — |
| Données F1 | Jolpica API (principal) + OpenF1 API (fallback) | Open |

> **Philosophie portabilité** : Supabase = couche données uniquement (PostgreSQL standard + Auth + Realtime). Toute la logique métier est dans Next.js — déplaçable sur n'importe quel hébergeur Node.js. Pas de lock-in sur les Edge Functions Supabase.

> **Décision (juin 2026) — deux clients Supabase, frontière de sécurité.** La couche `/lib/data/` est appelée par le cron (scoring + sync F1) sans utilisateur connecté ; elle utilise donc un client **service-role** (`createServiceClient()`, clé `SUPABASE_SECRET_KEY`) qui **bypasse le RLS** pour lire/écrire les données de tous les joueurs. Toute lecture/écriture **déclenchée par une action utilisateur** (soumettre/voir ses pronos, afficher les pronos de la ligue après deadline, leaderboard à l'écran) passe au contraire par le client **cookie/RLS** (`createClient()`) et **jamais** par `/lib/data/`, pour que les policies (secret des pronos avant deadline, restriction co-membre de ligue) s'appliquent. Détail dans [architecture.md](architecture.md) (« Frontière des clients Supabase »).

### Architecture du projet Next.js

Voir [docs/architecture.md](architecture.md) pour le détail complet des couches, patterns et règles d'import.

```
/app
  /page.tsx                        → page d'accueil
  /leagues/[id]/                   → pages ligue
  /predictions/                    → formulaires de pronostics
  /leaderboard/                    → classements
  /api/
    /f1/sync/route.ts              → synchronisation calendrier + résultats Jolpica (cron)
    /scores/trigger/route.ts       → déclenchement scoring (cron 1×/heure + admin manuel)
    /predictions/route.ts
    /leagues/route.ts
    /notifications/route.ts
/components/
/lib/
  /scoring/                        → moteur de scoring PUR (zéro Supabase)
    constants.ts, types.ts, base-score.ts, resolve-items.ts, season-score.ts
  /data/                           → persistance (seul endroit qui touche Supabase)
  /f1/jolpica.ts, openf1.ts
  supabase.ts
```

---

## 6. Évolutions futures envisagées

### Suivi en direct des courses (v2)

Affichage des positions en temps réel pendant le déroulement d'un GP, permettant aux utilisateurs de suivre l'évolution de leurs pronostics en cours de course.

Architecture prévue :
- Supabase Edge Function poll OpenF1 toutes les 3 secondes pendant la session live
- Mise à jour d'une table `live_positions` dans Supabase
- Supabase Realtime diffuse les changements à tous les clients connectés

> Décision : non inclus dans la v1 — les pronostics étant verrouillés avant la course, le suivi live est un bonus et non un élément core.

### Palmarès & stats multi-saisons

Objectif explicite post-v1 : suivi cumulatif sur plusieurs saisons dans une même ligue.
- Palmarès : champion de ligue par saison, records, séries
  - **Page palmarès par ligue — planifiée (décision 06/12/2026, #269)** : `/leagues/[id]/palmares`, proto validé (champion en titre, podium de la dernière saison, tableau d'honneur dès 2 saisons, saisons dépliables, records de la ligue). **Accès (décision 06/12/2026)** : une carte « Palmarès » sous le classement de la page ligue, à 3 états : saison en cours sans saison terminée → discrète (« Palmarès de la ligue · Course au titre et records ») ; saison qui vient de se terminer et animation pas encore vue par ce chemin → **dorée + pastille « Nouveau »** (« Saison N terminée · Découvre qui remporte la ligue ») ; sinon → discrète (« Palmarès · K saisons · Champion en titre : X (N) », + « · n titres » dès 2 titres). **Plusieurs saisons** : en cours de saison, le champion en titre reste en tête (avec son n-ième titre) et un bandeau résume la course au titre (leader, top 3) ; tableau d'honneur dès 2 saisons terminées ; une ligne dépliable par saison ; records sur toutes les saisons, avec l'année. Proto du parcours complet validé : https://claude.ai/artifact/ESiF8anFSjaHm3W3RbgtmJ. Le palmarès **recalcule** les classements des saisons passées à partir des scores (même formule que le classement de la ligue) ; une saison terminée où personne n'a marqué n'y figure pas. **Égalité parfaite** (mêmes points et mêmes positions exactes, décision 06/12/2026, #275) : même place pour les joueurs concernés, et la suivante saute (1, 2, 2, 4), partout où une place s'affiche (classement final déplié, podium, animation) ; deux 3es ex æquo comptent tous les deux un podium au tableau d'honneur. Un membre **sans aucun point** n'a ni place partagée ni podium (classement dans l'ordre). Le podium affiché garde 3 marches : en cas d'égalité pour la 3e place, un seul des 3es y figure, le classement déplié les montre tous. Les champions mémorisés à la clôture (`league_season_champions`) ne servent qu'à la carte d'accès. ⚠️ Le passage des membres à la saison suivante n'est pas implémenté (#272, à livrer avant mars 2027), et la lecture des profils d'une saison à l'autre est à élargir avec lui. Avatars : **photo de profil** de chaque membre (cerclée de la couleur de son casque), **casque si pas de photo** — via `UserAvatar`, comme partout ailleurs ; vaut aussi pour l'animation (#270). Les protos n'affichent que des casques par simplicité.
  - **Animation « révélation du champion » (décision 06/12/2026, #270)** : feux de départ qui s'allument puis s'éteignent, puis coupe, casque du champion et confettis. Elle ne se joue **qu'après la fin d'une saison, à deux moments indépendants, chacun au plus une fois par membre et par saison** (décision 06/12/2026) : **(1)** au clic sur le push « champion de ligue » (#268), qui ouvre le palmarès ; **(2)** à la **première entrée sur le palmarès depuis l'app** (page ligue). Un membre qui a cliqué la notif la revoit donc une fois en passant par la ligue (2 fois max). Jamais en cours de saison. « Déjà vue » est mémorisé **côté serveur** (fiable d'un appareil à l'autre). Tap pour passer à la fin ; `prefers-reduced-motion` affiche directement l'écran final.
  - **« Mes stats » dans le palmarès (décisions 07/12/2026)** : une partie de stats individuelles, à côté des records de la ligue.
    - **Contenu** : le GP qui t'a rapporté le plus de points ; le pilote et l'écurie qui t'ont rapporté le plus ; le pilote et l'écurie **les moins rentables** (le moins de points par pronostic, parmi ceux choisis au moins 5 fois, pour ne pas désigner un pilote choisi une seule fois) ; ton **pire ennemi** (le joueur qui t'a pris le plus de points via ses items) et ton **meilleur adversaire** (celui à qui tu en as pris le plus).
    - **Positions exactes (décision 07/12/2026, #285)** : le **nombre** de positions exactes et le **taux** (« 47 positions exactes · 12 % de tes 392 positions pronostiquées »), sur la période choisie. Le nombre vient des scores enregistrés, comme le départage du classement : il est donc identique au `●N` du classement et au record « positions exactes en une saison ». Le taux se calcule sur les positions pronostiquées des séances scorées. Il est arrondi à l'entier, et borné pour que l'arrondi ne contredise jamais le nombre : jamais « 0 % » s'il y a au moins une exacte (1 % au minimum), jamais « 100 % » tant que tout n'est pas exact (99 % au maximum). Les séances annulées par la ligue ne comptent pas, et les items n'ont pas d'effet sur ce chiffre. **Pas de rappel du record de la ligue** : il est déjà affiché juste au-dessus, dans les records.
    - **Rivalités et boucliers (décision 07/12/2026, #287)** : les attaques annulées par un bouclier entrent dans les rivalités. Proto validé (cas réel Premou / Lenux) : https://claude.ai/artifact/Y7EBUmBJSU1fkqngzgDJ2x.
      - **Attaque** : un « Bloquer un pilote » ou une Wild Card révélés, entre toi et un autre joueur, quel qu'en soit le résultat (réussie, annulée, ou sans effet).
      - **Coût réel** : les points vraiment pris (ce qui a compté au classement). **Points annulés** : ce qu'une attaque annulée par un bouclier aurait pris. Pour Bloquer, ce sont les points de position du pilote visé dans le prono de la cible, sur la séance visée. Pour la Wild Card, c'est la moitié, arrondie vers le bas, du score de base de la cible sur la séance visée. **Chaque attaque annulée est chiffrée seule**, comme si elle était la seule sur cette séance : si une Wild Card et un « Bloquer » annulés visent la même séance de la même cible, la Wild Card est chiffrée sur le score de base, sans retirer le blocage (le moteur l'aurait appliqué avant le vol). Cas rare, assumé : le chiffrer exactement demanderait de lire les attaques des autres joueurs. **Total tenté** = coût réel + points annulés.
      - **Ton pire ennemi / Ton meilleur adversaire** : celui qui t'a le plus **coûté**, celui à qui tu as le plus **coûté**. Le gros chiffre est le coût réel, sans signe, avec « t'a coûté » / « tu lui as coûté ». Si un bouclier a annulé des points dans cette rivalité, une ligne l'indique : « a tenté de te prendre 43 pts · 25 évités grâce à ton bouclier » / « tu as tenté de lui prendre 31 pts · 19 perdus contre son bouclier ». Départage : coût réel, puis nombre d'attaques, puis un ordre stable.
      - **Ton traître / Ta proie** (cartes « sournoises ») : celui qui a **tenté** de te prendre le plus, celui à qui tu as **tenté** de prendre le plus, boucliers compris. Le gros chiffre est le total tenté (« a tenté de te prendre 20 pts » / « tu as tenté de lui prendre 20 pts »), le détail dit ce qu'a fait le bouclier (« tous évités grâce à ton bouclier », « 25 évités grâce à ton bouclier » / « tous perdus contre son bouclier »…). Départage : total tenté, puis coût réel, puis nombre d'attaques, puis ordre stable. **Affichée seulement si elle désigne un autre joueur** que le pire ennemi (traître) ou le meilleur adversaire (proie) : sinon elle répéterait la même info. Elle n'apparaît donc que quand un bouclier a changé l'histoire. Look à part : bordure en pointillés, couleur ambre, icône œil (traître) ou cible (proie). Une seule carte sournoise : pleine largeur.
      - **Nombre d'attaques** (détail de chaque carte) : toutes les attaques de la rivalité, annulées comprises.
      - **Cartes de coût vides** : « Personne ne t'a encore attaqué. » / « Tu n'as encore attaqué personne. » ; mais si des attaques ont eu lieu sans rien coûter (annulées par un bouclier, ou sans effet comme un blocage sur un pilote à 0 pt), « Aucune attaque ne t'a encore coûté de points. » / « Aucune de tes attaques n'a encore coûté de points. ».
      - Exemple réel (Les Théoristes 2026) : la Wild Card de Lenux sur Premou en Italie, annulée par son bouclier, aurait pris 20 pts. Premou voit pire ennemi Victor (14 pts), meilleur adversaire Lenux (14 pts) et traître Lenux (20 pts tentés, tous évités). Lenux voit pire ennemi Premou (14 pts), meilleur adversaire Victor (5 pts) et proie Premou (20 pts tentés, tous perdus contre son bouclier).
    - **Période** : **toutes saisons par défaut** (comme les records et le tableau d'honneur), avec un sélecteur pour zoomer sur une saison, affiché dès qu'il y en a au moins deux.
    - **Visibilité** : chacun ne voit que **ses propres stats** pour l'instant.
    - **Points d'un pilote ou d'une écurie** (validé) : points de position, plus le **meilleur tour** du pilote choisi, plus les **items liés à un pilote ou une écurie** (« On va trancher dans le vif », « Il est de retour ! », « It must be the water »). Exclus : Double points, Wild Card et Bloquer un pilote, qui ne tiennent à aucun pilote (ils comptent dans le meilleur GP et dans ennemi / adversaire). Le détail s'affiche sous la stat (« dont 21 de meilleur tour, 8 d'items »).
    - **Pilote bloqué par un adversaire** (décision 07/12/2026) : les points de position retirés par « Bloquer un pilote » sont **déduits** de ce pilote et de son écurie (on ne compte que ce qu'il t'a vraiment rapporté) ; le détail l'indique (« 5 pts bloqués »). Ces points restent aussi comptés dans « pire ennemi ». À égalité, le meilleur GP retenu est le plus récent.
    - **Confidentialité** : uniquement des séances verrouillées et scorées, et des items déjà révélés.
    - **Mise à jour** : en continu pendant la saison, recalculées à chaque ouverture du palmarès. Pilotes et écuries bougent dès qu'une séance est scorée ; les items et les rivalités, une fois résolus (après la course) ; le meilleur GP ne retient que des GP finalisés, pour qu'un GP en cours ne s'y place pas avec des points provisoires.
- Historique complet des pronostics et scores
- Stats personnelles (taux de positions exactes, pilotes les mieux prédits, etc.)

> **Contrainte architecture (à respecter dès la v1)** : toutes les tables `predictions`, `scores`, `user_items`, `items_played`, `league_members` doivent avoir une colonne `season` (ex. `2026`). Ne jamais écraser les données d'une saison passée — créer de nouvelles lignes.

### Application native (iOS / Android)

Migration possible vers Expo (React Native) en réutilisant le même backend Supabase. Le frontend web et l'application native peuvent coexister simultanément.

### Assistant IA de pronostics

Un assistant basé sur Claude (Anthropic) pourrait aider les utilisateurs à affiner leurs pronostics avant chaque GP :
- Analyse des performances récentes des pilotes
- Historique de la piste
- Météo prévue
- Prise en compte des habitudes de pronostic de l'utilisateur

### Nouveaux items stratégiques

- D'autres types d'items pourront être ajoutés selon les retours des joueurs
- Le système est conçu pour être extensible sans refonte

### Commercialisation

- Le stack choisi est production-ready et scalable
- Point d'attention : vérifier la licence d'utilisation des données F1 avant toute commercialisation

---

## 7. Design & UX (décisions juin 2026)

> **Source de vérité visuelle** : prototype interactif **BoxBox** sur Claude Design — projet « Boxbox », fichier `BoxBox.dc.html` ([claude.ai/design](https://claude.ai/design/p/33e383a1-a58e-441f-a3c4-3c5d3920fb31?file=BoxBox.dc.html)). Copie stable dans le repo : [`docs/design/`](design/) (`BoxBox-shareable.html` ouvrable hors-ligne + screenshots). Couvre tous les écrans (login, onboarding, home, ligues, pronos, résultats, profil, predict, recap, WDC/WCC, création/join de ligue, league-detail, gp-results, compare, admin, notifications). Tokens et polices déjà câblés dans [`app/globals.css`](../app/globals.css) et [`app/layout.tsx`](../app/layout.tsx). Le prototype est une maquette HTML (runtime propriétaire) — les écrans restent à implémenter en React/shadcn.

### Identité visuelle

- **Dark theme uniquement** — pas de light mode. Cohérent avec l'esthétique F1 moderne.
- **Palette couleurs** :
  - Fond principal : `#15151E` (near-black bleuté, fond officiel site F1)
  - Surface (cards, modals) : `#1E1E2A`
  - Bordures : `#2A2A3A`
  - Accent : `#FF1801` (F1 Red officiel)
  - Accent transparent : `#FF18011A` (badges, états)
  - Gold : `#F2C94C` (scores & points — omniprésent dans l'UI)
  - Gold transparent : `#F2C94C24` (fonds de badges « meilleur score »)
  - Texte primaire : `#FFFFFF`
  - Texte secondaire : `#A0A0B0`
  - Texte muted : `#606070`
  - Succès : `#22C55E`
  - Warning : `#F59E0B`
  - Danger : `#EF4444`
- **Typographie** :
  - **Titres** : Titillium Web (proche de la police officielle F1 TV)
  - **Chiffres** (scores, positions, points, countdown) : Rajdhani — condensée et anguleuse, donne le punch « racing » là où les chiffres sont omniprésents (classements, points)
  - **Corps / labels** : Inter (neutre, lisibilité mobile)
  - Toutes gratuites (Google Fonts)
- **Pas de texture fibre carbone** — esthétique flat, accents rouges sparingly

### Internationalisation (i18n)

- **Cible** : l'app vise l'international, mais **lance en français uniquement**.
- **Approche A — « i18n-ready »** (décidée 2026-06-22) : toute chaîne UI passe par une clé de catalogue (`lib/i18n/fr.ts`, accès `t('…')`), **aucun texte affiché en dur**. Une seule locale active (FR), **pas de routing `/[locale]` ni de switcher** pour l'instant.
- **Évolution** : ajouter une langue = ajouter un catalogue de même forme ; l'implémentation de `t()` pourra être remplacée (ex. next-intl) sans toucher aux écrans.

### Theming (multi-thème)

- **Cible** : thèmes **couleur par écurie** (Ferrari, Mercedes, McLaren…) en priorité, mais l'archi est prête pour des **skins complets** (couleurs + polices + rayons).
- **Approche « theme-ready »** (décidée 2026-06-22) : tout est en **tokens CSS sémantiques** (`--primary`, `--surface-2`, `--radius*`, `--font-*`) dans `app/globals.css`. `:root` = thème par défaut (BoxBox). Un thème = surcharge des tokens dans un scope `[data-theme="…"]`.
- **Règle absolue** : les composants n'utilisent **jamais de couleur brute** (pas de `bg-red-600`, pas de `rgba()` de marque) — uniquement des tokens → re-thème automatique.
- **Différé** : le switcher (UI de sélection + persistance cookie/profil + application SSR sans flash) sera construit plus tard, sans réécrire les écrans.

### Navigation principale (bottom nav — 5 tabs)

La bottom nav est présente sur **toutes les pages** de l'app authentifiée. Exceptions (pré-authentification uniquement) : page de login, onboarding étape 1 & 2, `/join/[token]` non connecté.

```
🏠 Home  |  🏆 Ligues  |  📋 Mes Pronos  |  🏁 GP Résultats  |  👤 Profil
```

| Tab | Contenu |
|---|---|
| **Home** | Card GP précédent (résultats rapides) + Card prochain GP (CTA pronostic + countdown) + CTAs "Créer une ligue" / "Rejoindre" |
| **Ligues** | Liste des ligues, classements, items par ligue |
| **Mes Pronos** | Tous mes pronostics : GPs (session par session) + saison (WDC/WCC) |
| **GP Résultats** | Calendrier de la saison + résultats officiels de chaque GP |
| **Profil** | Pseudo, avatar, notifications, accessibilité, gestion du compte |

### Transitions entre écrans & mutations optimistes (décision 2026-09-22, #242)

- **Transition de vue entre écrans** : un `<ViewTransition enter/exit="bx-page" default="none">` autour du contenu de page (`app/components/page-transition.tsx`), monté par **`app/template.tsx`** — ré-instancié à chaque navigation, donc l'ancienne page **sort** et la nouvelle **entre** (jamais « update »). Conséquences voulues : une mutation en transition à l'intérieur d'une page (switch optimiste, `router.refresh`, révélation skeleton → contenu) n'anime **pas** l'écran ; l'ancienne page sort à sa propre géométrie (pas de morph de boîte, pas de désalignement si elle était scrollée). Animation sobre : sortie en fondu rapide (150 ms), entrée en fondu + léger glissement vers le haut (210 ms, décalée après la sortie). La bottom nav reste ancrée (hors de l'enveloppe). Le flag `experimental.viewTransition` est déclaré mais sans effet runtime en Next 16.2.9 (React canary vendu). Typings via `types/react-canary.d.ts`. Support : animation dessinée là où `view-transition-class` existe (Chrome 125+, Safari 18.2+) ; Safari 18.0–18.1 = fondu UA par défaut ; sans View Transitions API = cut sec.
- **Coupé** par `prefers-reduced-motion` et `.reduce-motion` : durée et délai à 0 sur les `::view-transition-*` (pseudo-éléments sur `<html>`, hors de portée du `*` ; `fill-mode: both` garde l'état final → swap net).
- **Mutations optimistes** quand l'état est binaire et réversible : bascule des inscriptions admin (`useOptimistic`, retour automatique à l'état confirmé si l'action échoue), préférences de notifications (déjà en place). Les valeurs qui viennent du serveur (ex. code d'invitation régénéré) sont **relues depuis les props** : une action qui `revalidatePath` embarque le re-render de la page dans sa réponse, un état local divergerait. Après un item joué, l'écran de confirmation reste affiché pendant que la page se rafraîchit en arrière-plan (plus de texte « Mise à jour de la page… »).

### Page d'accueil (Home) — structure

- **GP-centric** : le GP en cours / prochain est l'élément central, pas la ligue
- **2 cards GP** toujours visibles : résultats du précédent GP + pronostic du prochain GP
- **Card GP précédent = podium officiel + score brut global** (décision 2026-06-22, affinée) : la Home étant GP-centric, elle affiche le podium officiel + le **score brut de l'utilisateur** (`base_score`, **global** car identique quelle que soit la ligue — il ne dépend que de la prédiction vs le résultat) + un lien « voir mon recap ». Elle n'affiche **pas** le **score final ni les items**, qui sont **spécifiques à chaque ligue** → ceux-ci restent dans la page de ligue.
- **2 CTAs** toujours visibles : "Créer une ligue" + "Rejoindre via lien" (pour inviter ou rejoindre)
- L'avatar de l'utilisateur est affiché dans la nav et dans tous les écrans sociaux (classement, révélation items, comparaison pronos)

### Onboarding

**Page de login** : fond `#15151E` avec glow rouge radial centré derrière le logo (option C — sobre et premium). Un seul CTA "Continuer avec Google". Pas de light mode.

**Workflow onboarding en 2 étapes** (premier lancement uniquement, obligatoire — pas de skip) :

```
Login Google
    ↓
Étape 1 — Pseudo
  → Champ texte + validation temps réel (disponibilité via API)
  → "Suivant" désactivé tant que pseudo invalide ou déjà pris
    ↓
Étape 2 — Avatar
  → Grille d'avatars prédéfinis (casques F1 stylisés flat)
  → "C'est parti !" pour confirmer
    ↓
  Si token d'invitation en attente → auto-join ligue → /leagues/[id]
  Sinon → Home (état vide) → CTA "Créer une ligue" ou "Rejoindre via lien"
```

**Parcours invité (parcours le plus critique)** : le token d'invitation est sauvegardé avant le Google OAuth et survit à l'onboarding. Après completion des 2 étapes, la ligue est rejointe automatiquement et l'utilisateur atterrit sur `/leagues/[id]` — jamais sur une Home vide.

**Pronostics sans ligue** : un utilisateur peut soumettre ses pronostics sans appartenir à une ligue (les pronos sont globaux). Ses scores seront calculés rétroactivement dans toutes les ligues qu'il rejoindra ensuite.

### Avatar

- **Style** : casques F1 stylisés (illustration flat) — ~12-16 options en v1
- **Implémentation** (décision 2026-06-22, remplace l'ancien système d'emojis) : `avatar_key` stocke l'`id` d'un casque du catalogue `lib/profile/avatars.ts` (couleur). Rendu via `AvatarHelmet` / `UserAvatar`. Sélection via `HelmetPicker` (partagé onboarding + profil).
- **Casque = couleur obligatoire** (décision 2026-07-01) : le choix d'un casque est **toujours requis** (onboarding + profil) → `avatar_key` est **toujours renseigné** (plus de `null`). La couleur du casque est l'**identité couleur du joueur** (cf. page GP Résultats, « couleur de l'avatar = couleur du joueur ») → garantie pour 100 % des joueurs, même ceux qui mettent une photo.
- **Upload perso** (décision 2026-07-01) : photo personnalisée **optionnelle**, posée **par-dessus** la couleur — l'avatar est **circulaire avec un anneau de la couleur du casque**. Ordre de rendu résolu par `UserAvatar` (source unique) : si `avatar_url` → photo circulaire + anneau `avatar_key` ; sinon → casque `avatar_key`. La photo est un habillage, jamais un remplacement de la couleur.
  - **Anneau toujours présent** (décision 2026-07-01, homogénéité) : l'avatar porte **toujours** l'anneau, même sans photo — dans ce cas l'anneau prend la couleur du casque (raccord invisible). Résultat : diamètre et structure identiques pour tous les avatars d'une liste (classement), qu'ils aient une photo ou non.
  - **Avec photo, la forme du casque (visière/reflet) n'est pas affichée** — seule la **couleur** subsiste, via l'anneau (compromis validé explicitement le 2026-07-01 : l'identité joueur = la couleur, pas la forme). Le casque complet reste visible pour les utilisateurs sans photo.
  - **Anneau proportionnel à la taille** (ratio, comme les ombres de `AvatarHelmet`) : lisible aussi bien en nav (~40px) que sur le profil (~96px).
  - **Nouvelle colonne** `profiles.avatar_url` (TEXT, nullable) — chemin/URL de la photo dans Storage ; `avatar_key` toujours présent en parallèle (couleur/anneau + fallback si la photo est retirée).
  - **Traitement 100 % côté client** avant upload (zéro coût serveur, zéro impact perf) : rejet à l'input des non-images ou fichiers **> 5 Mo** → **crop carré interactif** (`react-easy-crop`, glisser/zoomer) → **resize 256×256** → **compression** (`canvas.toBlob`). Résultat : quelques dizaines de Ko max quelle que soit la photo d'origine.
  - **Format de sortie WebP, repli JPEG** (cross-browser) : l'encodage WebP via `canvas.toBlob` n'est pas garanti sur les anciens Safari/iOS (repli silencieux en PNG = plus lourd). **Détecter le support WebP et retomber sur JPEG** sinon. Adapter aussi l'extension du fichier stocké au format réellement produit.
  - **UI d'édition** : sélecteur de couleur (`HelmetPicker`, choix de base toujours visible) + zone photo optionnelle par-dessus (upload + preview + « retirer la photo »). Disponible **onboarding (étape 2) ET profil** (décision 2026-07-01) → l'éditeur photo (upload + crop + compression) est un **composant réutilisable partagé** entre les deux, jamais dupliqué.
  - **`UserAvatar` = vraie source unique d'affichage** (décision 2026-07-01) : constat d'archi — aujourd'hui plusieurs écrans (leaderboard, admin, GP résultats) rendent `AvatarHelmet` **en direct** et ne passeraient donc jamais par la photo. Le ticket #167 doit **migrer ces écrans sur `UserAvatar`** (qui reçoit `avatarKey` + `avatarUrl` et arbitre photo+anneau | casque). `AvatarHelmet` reste la **primitive « casque coloré » pure** (couleur/taille), `UserAvatar` la compose. Là où la **couleur joueur** est utilisée pour autre chose que l'avatar (barres d'accent GP résultats), on continue de la dériver via `getHelmet`.
  - **Flux d'upload** : le navigateur compresse puis **upload le blob dans Storage** (client browser, RLS) sous un **nom unique** (`{user_id}/<uuid>.<ext>`) → cache-busting gratuit (l'URL change à chaque photo, pas de CDN périmé) → l'action serveur persiste l'URL dans `avatar_url` (+ authz) → **l'ancien fichier est supprimé** (au remplacement comme au « retirer »).
  - **Préservation croisée pseudo/avatar** : `updateProfile` écrit pseudo **et** avatar ensemble ; chaque formulaire doit **réémettre les champs qu'il ne modifie pas** (edit-pseudo réémet `avatar_key` **et** `avatar_url` ; edit-avatar réémet `pseudo`) — sinon modifier le pseudo effacerait la photo.
  - **Marqueur « moi » vs anneau couleur** : l'avatar portant désormais toujours un anneau de couleur, le marqueur « moi » ne doit **pas** ajouter un 2e anneau (`ring-primary`) autour de l'avatar → distinguer « moi » via le fond teinté + `pseudo (moi)` déjà en place (cf. §GP résultats), pas via un anneau redondant. **Point de départ retenu (2026-07-01)** ; à réévaluer après coup si la distinction « moi » manque de force (autre canal possible : liseré externe avec offset).
  - **Cross-browser** : le proto et l'implémentation doivent fonctionner sur tous les navigateurs, **Safari/WebKit inclus** (repli JPEG ci-dessus ; jamais de `var(--x)` dans un attribut SVG `fill`/`stroke`).
  - **Proto de référence** : `docs/mockups/avatar-upload.html` (onboarding étape 2 + édition profil, crop + compression fonctionnels, aperçu nav/classement).
- **Stockage** : Supabase Storage — bucket dédié `avatars`, chemin `{user_id}/…`, **écriture protégée par RLS** (chaque utilisateur n'écrit/écrase/supprime que son propre fichier). **Lecture publique** (décision 2026-07-01 : URL directe + cache CDN, simple et rapide ; un avatar n'est pas une donnée sensible). **Limite de taille au niveau du bucket** en backstop serveur si le client est contourné. Plan **free** suffisant (avatars de quelques dizaines de Ko). Migrable sans lock-in (Storage open source + compatible S3).
  - **Suppression de compte** : l'anonymisation doit aussi effacer le fichier Storage + remettre `avatar_url` à null (cf. RPC `delete_own_account`).
- **Règle pseudo** : modifiable 1 fois par mois, maximum 5 fois par saison
- **Validation pseudo** : 3-20 caractères, lettres/chiffres/underscore uniquement
- L'avatar est affiché : dans la nav, dans les classements de ligue, dans la révélation des items, dans la comparaison des pronostics

**Header Profil — stat "pts cette saison"** (décision 2026-06-23) : affiche le **score brut** de la saison = somme de `base_score` **dédoublonnée par session** (même logique que la Home, cf. *Card GP précédent*). `base_score` est identique quelle que soit la ligue → on ne le compte qu'une fois par session, sinon un membre multi-ligues verrait ses points multipliés. Le score final/les items (spécifiques à chaque ligue) restent dans la page de ligue.

### Tab Ligues

**Card de ligue** (une par ligue) :
- Nom de la ligue + badge admin si applicable
- Position dans la ligue / nombre de membres + points saison
- Ligne items GP disponibles : icônes avec compteur restant, épuisés grisés (items saison exclus des cards)
- Pas de "X membres ont pronostiqué" en v1

**Comportements** :
- Pas d'alerte deadline sur les cards — bannière sticky en haut du tab pendant le race weekend
- Ordre : chronologique (date d'adhésion, plus ancienne d'abord) ; ligues avec deadline active remontent pendant le race weekend ; ligues terminées/inactives en bas
- CTA "+" dans le header pour créer ou rejoindre une ligue
- État vide (aucune ligue) : CTA plein écran

**Détail d'une ligue** (page scrollable, pas de tabs internes) :

```
Classement saison (membres + badge admin fusionnés — pas de tab Membres séparé)
  ↓
Scores du dernier GP / GP en cours
  ↓
Mes items disponibles + [Jouer un item] → bottom sheet multi-étapes
  ↓
Aperçu saison (3 derniers GPs en mini tableau) + [Voir tous les GPs →]
  ↓
Palmarès (vide en v1, structure en place)
```

- `/leagues/[id]/saison` : page dédiée avec tous les GPs de la saison et points par membre
- Responsive desktop : layout 2 colonnes (sidebar classement + contenu principal)
- Partager le lien d'invitation : accessible à tous les membres (pas admin only)
- ⚙️ admin : régénérer lien, ouvrir/fermer inscriptions, transférer rôle admin

**Flow "Jouer un item"** (bottom sheet, étapes) :
1. Sélectionner l'item
2. Configurer (cible membre si offensif / session / pilote selon l'item)
3. Récap + confirmation irréversible

**Étape de confirmation renforcée** (décidé 2026-08-28 — retour utilisateur : la confirmation existante n'était pas *perçue* comme un point de non-retour) :
- Le récap s'ouvre dans une **bottom sheet** (composant `BottomSheet` existant) au clic sur « Continuer → » — rupture visuelle nette avec le formulaire, au lieu d'une section inline qui ressemble à une étape de plus.
- **Récap en phrase complète** décrivant l'effet concret de l'item (ex. « Tu vas jouer **Blocage pilote** contre **Victor** : **VER** ne lui rapportera aucun point sur la **Course**. »), pas une liste de champs.
- **Avertissement d'irréversibilité explicite** : « Action définitive — tu n'as qu'un item ce week-end. » (en plus de la note existante sur la résolution dimanche / adversaire non prévenu).
- Bouton de soumission renommé **« Confirmer et jouer »** (au lieu de « Jouer cet item »), plus un bouton secondaire « Annuler » qui referme la sheet sans rien perdre de la configuration.
- Non retenu : double confirmation supplémentaire (checkbox, hold-to-confirm) — deux paliers suffisent, le problème était la lisibilité du second, pas son absence.

### Bloc « Qui est prêt ? » (décision 2026-08-21, maquette validée le même jour)

Sur la **page détail d'une ligue** (une occurrence par ligue — si l'utilisateur a plusieurs ligues, chaque page montre ses propres membres), un bloc récapitulatif montrant qui a rempli ses pronos pour le **GP en cours ou à venir**, sans jamais révéler leur contenu.

**Design validé sur maquette** (canvas « Qui est prêt ? ») :
- Placement : **juste sous le classement**, dans une card standard (`rounded-2xl border bg-card`), section avec heading uppercase habituel
- En-tête de card : code pays (font-numeric) + nom du GP + sous-titre circuit/« Week-end sprint » + badge d'état (« En cours » gold-soft)
- Pastilles façon **rampe de feux F1** : boîtier sombre circulaire (`#0D0D14`, bord `border`) contenant le feu — vert avec halo (glow) = envoyé ; rouge avec **pulse doux** (respecte `prefers-reduced-motion`/`.reduce-motion`) = manquant, encore temps ; éteint (gris sombre, sans halo) = verrouillé sans prono
- Colonnes : libellés sessions existants (Sprint Qualifs / Sprint / Qualifs / Course) + jour abrégé ; lignes : avatar (UserAvatar 26px) + pseudo (« Toi » pour soi)
- Légende sous la grille (Envoyé / Manquant / Trop tard), séparée par un trait `border-t`

- **Grille membres × sessions pronosticables** du GP (week-end sprint : qualifs sprint, course sprint, qualifs, course ; sinon qualifs + course)
- **Pastilles façon feux F1** :
  - 🟢 vert = prono soumis (valide)
  - 🔴 rouge = pas de prono et la session n'a pas commencé → actionnable, on peut encore prévenir la personne
  - ⚫ éteint/gris = session verrouillée sans prono → trop tard, purement informatif
- Ne montre **que des booléens** (soumis / pas soumis) — jamais les entrées. Implémentation : RPC ou server action (service role) qui renvoie uniquement `membre × session → soumis`, car la RLS actuelle sur `predictions` interdit de lire les pronos des co-membres avant le début de session
- Le prono fastest lap n'est pas représenté en v1 (une seule pastille par session)
- La règle « pas de "X membres ont pronostiqué" sur les **cards** de ligue » reste valable — ce bloc vit dans le détail de la ligue
- **Différé (pas en v1)** : bouton « pinger » un membre en retard (push « X te rappelle de remplir tes pronos »)

### Tab Mes Pronos

**Structure de la page** (scrollable) :
- Pronostics saison (WDC/WCC) + items saison (Coup de clé à molette, Boost turbo)
- GP en cours / prochain avec sessions et statuts
- Historique des GPs passés avec scores

**Page de soumission d'un pronostic** — plein écran par session :

| Élément | Décision |
|---|---|
| Format | Page plein écran (pas modal) |
| Navigation | Flèche retour haut gauche → Mes Pronos |
| Sélecteur sessions | Pills horizontales scrollables avec état (✓ soumis / ● actif / ○ vide / 🔒 verrouillé) |
| Sauvegarde | Auto-save continu + statut dans le header (Incomplet / Sauvegardé ✓) |

**Pré-remplissage intelligent** :

| Session | Pré-remplissage si pas encore soumis |
|---|---|
| Qualifications | Classement championnat pilotes (top 10) |
| Course | Résultats qualifications si dispo, sinon classement championnat |
| Sprint Qualifying | Classement championnat (top 5) |
| Sprint Race | Résultats Sprint Qualifying si dispo, sinon classement championnat |

- **Bouton "Repartir de l'ordre des qualifs"** : affiché sur la page Course uniquement si qualifs terminées ET prédiction déjà sauvegardée avant qualifs

**Composant de saisie** — liste unique scrollable :
- Course (22 pilotes) : tous classés, drag & drop, pas de section "Non classés"
- Qualifications (top 10) / Sprint Race (top 8) / Sprint Qualifying (top 5) : section "Mon classement" en haut + section "Non classés" en bas, séparées par un diviseur
- Poignée de drag `⠿` visible à droite de chaque pilote
- Couleur écurie sur badge pilote
- **Interactions** : hold `⠿` → drag & drop (principal) ; tap n'importe où sur la ligne → sélectionne le pilote (surlignage), tap sur une autre ligne → place le pilote (secondaire, sans UI supplémentaire, disponible pour tous)

**Meilleur tour** — intégré en bas de la page Course, **pas une pill séparée dans le sélecteur de sessions** :
- Le sélecteur de sessions affiche uniquement les sessions dédiées : `[Qualif]` `[Course]` (classique) ou `[SQ]` `[SR]` `[Qualif]` `[Course]` (sprint) — jamais de pill `[M.Tour]`
- Section "Meilleur tour 🏆" affichée après la liste des 22 pilotes sur la page Course
- CTA "Choisir un pilote →" → bottom sheet avec barre de recherche + liste scrollable
- La pill `[Course]` passe à ✓ uniquement quand les 22 positions ET le meilleur tour sont soumis

**Longueur des pronostics** :

| Session | Longueur |
|---|---|
| Qualifications | Top 10 uniquement |
| Course | Ordre complet (~22 pilotes) |
| Sprint Qualifying | Top 5 |
| Sprint Race | Top 8 |
| Meilleur tour | 1 pilote |

### Tab Mes Pronos — Pronostics saison WDC/WCC

**Accès** :
- Tab "Mes Pronos" → section "Pronostics saison" en haut (point d'entrée principal)
- Tab "GP Résultats" → standings WDC/WCC → lien contextuel "Voir mon pronostic →" (point d'entrée secondaire)

**Page WDC/WCC** — 3 états selon le moment de la saison :

| État | Comportement |
|---|---|
| Avant verrouillage (avant Q1 premier GP) | Page éditable — utilise le même composant `PredictionRankList` (deux zones : Mon Top 10 / Non classés) — les interactions accessibilité (tap-pour-sélectionner, ↑↓ en mode accessibilité) sont donc couvertes automatiquement |
| Après verrouillage | Lecture seule + colonne officielle actuelle pour comparaison + bouton item si disponible |
| Fin de saison | Comparaison finale + score WDC/WCC révélé |

**Vue comparaison (post-verrouillage)** :
```
Mon prono        Officiel actuel   Écart
P1 Verstappen ✓  Verstappen         0
P2 Leclerc    ~  Norris            ↕1
P3 Norris     ~  Leclerc           ↕1
P4 Russell    ✓  Russell            0
```

**Items saison** :
- Icônes en lecture seule dans la section "Pronostics saison" de Mes Pronos (awareness)
- Bouton d'action "Utiliser 🔧" directement dans la page WDC/WCC (contextuel)
- Deadline non affichée dans l'UI — gérée via notification push quand le dernier GP approche
- Item utilisé → grisé + "Utilisé ✓"

### Home — états de la page d'accueil

La home change de visage selon le moment de la saison.

**État 1 — Entre deux GP** (état de repos)
- Card GP précédent : podium officiel (P1/P2/P3) + score brut de prédiction (`base_score`, **global**, sans items) + lien « voir mon recap » (le score final + items, spécifiques à une ligue, restent dans la ligue)
- Card prochain GP : nom + date + countdown + CTA "Je pronostique →"
- CTAs toujours visibles : "Créer une ligue" / "Rejoindre"

**État 2 — Race weekend, sessions ouvertes**
- Card GP en cours avec liste des sessions + statut par session (✓ verrouillé / ⚠️ ouvert avec deadline / ○ à venir)
- CTA "Modifier mes pronos →"
- Deadline en rouge si < 24h

**État 3 — Session live**
- Indicateur "🔴 LIVE · [Session] en cours"
- "Les pronostics sont fermés — résultats disponibles après la session"
- Sobre — pas de suivi temps réel en v1

**État 4 — Résultats en cours de traitement** (dimanche soir)
- "⏳ Calcul des scores en cours — items en cours de résolution"

**État 5 — Résultats définitifs disponibles**
- Card résultats : podium + score brut + révélation items reçus ("🃏 Wild Card reçue — -8 pts")
- Card prochain GP déjà visible en dessous
- Moment fort : la révélation des items coïncide avec les scores finaux

### Page /gp/[id]/recap — Mon recap GP

Accessible depuis : card Home résultats + historique Mes Pronos.

Structure complète (page scrollable) :

```
Podium officiel (course + sprint si sprint weekend)
Score de prédiction global (par session + total brut)
Détail par session (résumé ✓/~/·/✗ + liste dépliable)
Dans mes ligues (cards : score brut → items → score final → évolution classement)
[Voir les résultats F1 officiels →]  ← en bas
```

**Détail scoring** (code couleur) :
- ✓ vert = position exacte
- ↑↓ orange = écart ±1
- · jaune = écart ±2
- ✗ gris = hors portée (0 pt)
- Résumé en haut (ex: "4 exactes 40pts · 3 à ±1 6pts") + liste dépliable

**Cards "Dans mes ligues"** :
- Score brut → items appliqués (reçus ou joués) → score final
- Évolution de position (↑ ↓ =)
- Plusieurs ligues : dans le flux de page (pas de scroll imbriqué)

**Week-end sprint** : deux podiums (course + sprint) + 5 sections de détail dépliables.

**Lien résultats officiels** : en bas de page (pas en haut — on garde l'utilisateur sur son recap d'abord).

### Desktop

- **< 1024px** (mobile + tablette) → bottom nav
- **≥ 1024px** (desktop) → sidebar gauche fixe (~220px, icônes + labels, avatar + pseudo en bas)
- Design desktop détaillé différé — à affiner une fois la version mobile fonctionnelle
- Drag & drop sur desktop : natif avec la souris, aucune adaptation nécessaire

### Marqueur provisoire / définitif

À afficher sur tous les écrans exposant des scores en cours de week-end :
- Home (état race weekend / résultats) ✅
- `/gp/[id]/recap` → badge sur chaque score de session + sur les cards "Dans mes ligues"
- Détail ligue section "Scores du GP" → badge sur les scores affichés
- Règle : badge "Provisoire" tant que le GP n'est pas finalisé (≥ 12 h après le départ de la course, jamais la nuit, #259), badge "Définitif" après

### Deadline items dans l'UI

La deadline des items GP est la même que celle des pronostics (Q1 ou Sprint Qualifying sur week-end sprint).
- **Bannière sticky tab Ligues** : "⏱️ Deadline pronos & items · sam. 15h00 (Q1)"
- **Flow "Jouer un item" (bottom sheet)** : deadline affichée dès l'étape 1 avec countdown

### Pronos verrouillés des autres membres

Page `/leagues/[id]/gp/[gp-id]/compare` — accessible depuis : détail ligue → Scores du GP → "Voir les pronos →"

**Vue groupe (défaut)** — par session, tous les membres :
- Sélecteur de sessions en haut (pills)
- Pour chaque position : qui a prédit quoi avec indicateur ✓/✗ par membre
- Insights automatiques : "Personne n'a prédit Norris en P1"

**Vue tête-à-tête** — tap sur l'avatar d'un membre :
- Toi vs [membre] côte à côte, position par position
- Navigation `< >` pour switcher entre membres sans revenir en arrière

Règle d'accès : visible uniquement après verrouillage de chaque session.

### Pages manquantes — mappées

#### `/join/[token]` — Page d'invitation

Première page vue par un nouvel utilisateur arrivant via lien ou code d'invitation. Affiche le nom de la ligue, l'admin, le nombre de membres, et une courte accroche sur l'app.

**6 états :**

| État | Comportement |
|---|---|
| Non connecté | CTA "Se connecter" → Google OAuth → retour sur la page → rejoint automatiquement |
| Connecté, pas encore membre | CTA "Rejoindre la ligue" |
| Déjà membre | "Tu fais déjà partie de cette ligue" → redirect vers `/leagues/[id]` |
| Ligue complète | Message "La ligue est complète (12/12)" — pas de CTA |
| Inscriptions fermées | Message "L'admin a fermé les inscriptions" — pas de CTA |
| Token invalide/expiré | "Ce lien n'est plus valide — demande un nouveau à l'admin" |

#### `/leagues/create` — Créer une ligue

Formulaire simple : nom de la ligue + nombre maximum de membres (2-20). Après création → redirect vers `/leagues/[id]` avec lien d'invitation affiché immédiatement pour partage.

#### `/leagues/[id]/admin` — Paramètres admin

Accessible uniquement à l'admin (redirect sinon). Contenu :
- **Code d'invitation** : code court (ex: `ABC123`) + bouton "Copier le code"
- **Lien complet** : URL complète + bouton "Copier le lien" + bouton "Régénérer" (invalide l'ancien)
- **Inscriptions** : toggle ouvert/fermé
- **Liste des membres** : avec badge admin sur soi-même
- **Transférer l'admin** : choisir un membre + confirmation avec avertissement

#### Flow "Rejoindre une ligue"

Depuis le CTA "Rejoindre" (Home ou tab Ligues) → page ou bottom sheet avec deux options :
- Saisir un **code court** (ex: `ABC123`)
- Coller un **lien complet** (`boxbox.app/join/…`)

Les deux mènent à `/join/[token]`.

**Code = lien** : le code est simplement les derniers caractères du token du lien. Aucune logique backend supplémentaire.

### Tab GP Résultats

Segmented control en haut (3 vues) :

```
[ Calendrier ]  [ Pilotes WDC ]  [ Écuries WCC ]
```

**Vue Calendrier** :
- Prochain GP mis en avant (horaires sessions) + CTA "Pronostiquer" tant que les qualifications ne sont pas commencées, **et** un lien "Résultats" vers `/results/[gp-id]` — pour consulter les essais libres du week-end en cours (puis quali/course) et ajuster ses pronostics avant le verrou Q1. Le lien "Résultats" n'apparaît que si le GP a **au moins une session aux résultats confirmés** (`hasResults`, EL comprises) — sinon il mènerait à une page vide. Même lien (gaté pareil) sur la card du prochain GP de la **Home** (countdown + card week-end).
- Liste chronologique : GP passés (vainqueur + lien recap) / GP en cours / GP futurs
- GP futurs cliquables → page de prédiction `/predictions/[gp-id]`

> **Statut "terminé" (lien Résultats officiels)** : un GP est considéré terminé dès que les **résultats officiels de la course sont confirmés** (`sessions.results_confirmed_at` de la session course, dimanche soir) — **pas** quand le scoring de ligue est finalisé (`scoring_finalized_at`, après résolution des items lundi). La page affiche des résultats F1 officiels, indépendants du traitement de ligue : ils doivent être consultables dès leur confirmation.

**Vue Pilotes WDC / Écuries WCC** :
- Classement officiel complet
- Lien "Voir mon pronostic →" vers la page WDC/WCC de Mes Pronos

**Page résultats officiels GP** (`/gp/[id]/results`) :
- Segmented control [Course | Qualifications | Sprint*] selon le type de weekend
- Résultats officiels complets par session

### Notifications

4 catégories, toutes activées par défaut :
- **Deadline pronos & items** — 1h avant chaque session (pronos) + rappel deadline items GP (même verrou Q1)
- **Résultats & scores** — scores provisoires après chaque session + résultats définitifs à la finalisation du GP (≥ 12 h après le départ, jamais la nuit) + classement mis à jour
- **Items reçus** — révélation après la course
- **GP approche** — J-2 avant le week-end
- Notification dédiée : "Tu as un item saison non utilisé — dernier GP dans X jours" (deadline items saison)

### Accessibilité

**Niveau WCAG cible** :
- Mode normal : WCAG AA
- Mode accessibilité : WCAG AAA
- `prefers-reduced-motion` (préférence système) : appliqué automatiquement via CSS (`@media`) — pas de toggle nécessaire
- **Implémentation** (décision 2026-06-23) : le toggle manuel pose une classe `.reduce-motion` sur `<html>` (persistée en `localStorage`, réappliquée avant le 1er paint par un script anti-FOUC dans le layout). L'override est **additif** : il peut activer la réduction quand l'OS ne la demande pas, mais ne peut pas désactiver le `prefers-reduced-motion` système (toujours respecté). Source unique : `lib/hooks/use-prefers-reduced-motion.ts` (`resolveReducedMotion`), partagée par le hook JS, le toggle profil et le script de boot.

**Mode accessibilité** — toggle disponible dans :
- Page Profil → section "Accessibilité"
- Tooltip contextuel au premier lancement de `PredictionRankList` : "Difficultés avec le drag & drop ? [Activer le mode accessibilité]" — pas en onboarding pour ne pas alourdir le flow

**Ce que le mode accessibilité modifie** :

| Élément | Mode normal | Mode accessibilité |
|---|---|---|
| `PredictionRankList` | Drag & drop | Tap-pour-sélectionner + tap-pour-placer + boutons ↑↓ |
| Animations | Activées | Réduites |
| Taille de texte | Standard | +2px sur les éléments clés |
| Contraste | WCAG AA | WCAG AAA |

**Interactions `PredictionRankList`** :

| Mode | Interactions disponibles |
|---|---|
| **Normal** | Drag & drop (hold `⠿`) + tap-pour-sélectionner/placer (secondaire, pas d'UI supplémentaire) |
| **Accessibilité** | Tap-pour-sélectionner/placer (principal) + boutons ↑↓ (secondaire, pour ajustements ±1) |

- Tap-pour-sélectionner : 2 taps pour déplacer n'importe quel pilote n'importe où — efficace même sur 22 pilotes
- ↑↓ uniquement en mode accessibilité — évite de surcharger l'interface en mode normal
- Drag & drop disponible en parallèle même en mode accessibilité

### Fluidité perçue — états de chargement & feedback (décision 2026-09-22, #241–#244)

Audit du 22/09/2026 : le backend est rapide (requêtes Supabase 15–70 ms) mais l'app paraissait « figée » car **rien ne bougeait à l'écran entre le tap et l'arrivée de la page**. Règles retenues :

- **Chaque route dynamique a un `loading.tsx`** (skeleton). Le skeleton reprend la **silhouette exacte** de l'écran qu'il remplace (mêmes gouttières, hauteurs de lignes, ordre des sections) pour qu'aucun saut de mise en page ne survienne au remplacement. Primitives : `app/ui/skeleton.tsx` ; fragments partagés (headers, barres d'onglets, listes, classement, podium) : `app/components/skeletons.tsx`. Le `loading.tsx` racine (Home) sert de fallback aux routes sans skeleton dédié. Effet secondaire voulu : Next préfetche le shell jusqu'au boundary, donc le skeleton apparaît **au tap**, sans attendre le serveur.
- **Bottom nav** : l'onglet visé s'allume dès le tap. Cas courant : le shell est préfetché (grâce au `loading.tsx`), `pathname` change immédiatement et la surbrillance suit. Filet pour le cas non préfetché (réseau lent) : `useLinkStatus` → état pending remonté à la nav (helper pur `isHighlightedTab` dans `lib/nav.ts`), l'icône pulse jusqu'au changement d'URL — Next saute cet état quand le préfetch a abouti. `aria-current` reste porté par le chemin réel.
- **Feedback tactile** : utilitaire CSS unique `pressable` (globals.css) — légère compression (`scale(0.98)`, 150 ms) + transition des couleurs — posé sur les boutons (`buttonVariants`, `iconButtonVariants`), les cards-liens et les lignes cliquables. Remplace `transition-colors` là où il est posé. **Coupé** par `prefers-reduced-motion` et par `.reduce-motion`.
- **Écrans d'erreur dans la charte** : `app/error.tsx` (relance du segment + retour accueil, `digest` Next affiché pour recouper les logs) et `app/not-found.tsx` (404, nav conservée).
- **Réduction d'animations** : skeletons statiques, pas de compression au tap, pas de pulse d'onglet.
- **Mesure** : Vercel Speed Insights (tier gratuit, Real Experience Score par route) pour comparer avant / après. **Biais du splash (décision 2026-09-22, #251)** : les premières données montrent un LCP de 3,7 s sur la Home = durée du Lottie (3,2 s) + fondu (0,5 s), le navigateur ne comptant le contenu comme affiché qu'une fois l'overlay retiré — contre 488 ms sans splash. L'animation est **conservée telle quelle** ; les chargements où le splash a joué sont **exclus de la télémétrie** (`beforeSend`, marqueur global posé par le boot script pour ce chargement, `lib/splash/splash.ts`). Le score mesure donc ce sur quoi on peut agir, pas le premier chargement réel avec splash — à garder en tête en le lisant.
- À suivre : transitions de vue entre écrans et mutations optimistes (#242), cascades `lib/data/` + cache client `staleTimes` + proxy (#243).

### Splash screen animé (décision 2026-06-27)

Animation de lancement **in-app** (le splash système du manifest PWA reste statique — limite du standard).

- **Format** : Lottie JSON (`public/animations/splash.json`, portrait 1080×1920, 3.2 s à 30 fps, sans dépendance de font). Lecture via `lottie-react`, fetché au runtime (hors bundle). Composant `app/ui/splash-screen.tsx`, monté dans le layout.
- **Anti-flash** : l'overlay est rendu en SSR mais masqué par défaut ; un **boot script** dans le layout pose `.splash-play` sur `<html>` **avant le 1er paint** quand le splash doit jouer (même pattern anti-FOUC que le thème / mode réduit). L'écran est couvert **immédiatement**, sans flash de la Home avant l'animation. Constantes partagées dans `lib/splash/splash.ts` (module **non**-`'use client'`, sinon le boot script serveur recevrait `undefined`). Filet de sécurité : le boot script retire la classe après `SPLASH_FAILSAFE_MS` si React ne tourne pas.
- **Splash système (PWA installée)** : l'icône sur fond, rendue par l'OS **avant** notre code, reste incontournable (limite du standard). Atténuée en **fondu** : le `background_color` du manifest et le fond de l'overlay partagent la même couleur (`SPLASH_BACKGROUND_COLOR`), donc icône système → animation in-app s'enchaînent sans cassure de couleur.
- **Fréquence** : joué **une seule fois par session** d'onglet (`sessionStorage`, posé par le boot script) — pas rejoué lors des navigations client. Le boot script pose aussi un marqueur global propre au chargement (`SPLASH_PLAYED_GLOBAL`) : les Web Vitals de ce chargement sont exclus de Speed Insights (cf. « Fluidité perçue », #251).
- **`prefers-reduced-motion`** : splash **skippé** (système ou override manuel) — décidé dans le boot script (mutualise la clé d'override du mode accessibilité).
- **Son** : moteur F1 synthétisé en Web Audio API (Doppler + panning L→R), porté du proto `docs/design/boxbox-splash.html` vers `lib/audio/engine-flyby.ts`. **Activé par défaut, désactivable** depuis le profil (toggle « Son au lancement », opt-out). Contrainte navigateur assumée : au **lancement à froid** l'`AudioContext` est suspendu faute de geste utilisateur → son **muet à ce moment-là** quelle que soit la préférence (dégradation silencieuse) ; il devient effectif une fois l'audio débloqué par un geste (ex. activation du toggle).

---

## 8. Ce qui reste à définir (TBD)

- [x] Nom de l'application : **BoxBox** — nom affiché dans l'UI et le PWA manifest. Le projet Supabase et les noms d'infrastructure utilisent un nom générique (`f1-pronostics`) pour ne pas être couplés au nom de marque.

## 9. Points UX à traiter pendant le développement

Ces sujets ne bloquent pas le démarrage mais doivent être adressés avant le lancement :

- [ ] **Onboarding & états vides** — premier lancement sans ligue, ligue sans pronostics encore soumis, classement avant la première course. La promesse "3 minutes pour rejoindre et pronostiquer" se joue ici.
- [ ] **Transparence du scoring** — largement couvert par le détail scoring de `/gp/[id]/recap` (résumé ✓/~/·/✗ + liste dépliable). À finaliser : s'assurer que le détail est suffisamment lisible et pédagogique pour un nouvel utilisateur.
- [x] **Transparence des items + différenciation visuelle dans les résultats** ([issue #151](https://github.com/premgopi18-droid/f1-pronostics/issues/151), implémenté) — la page GP de ligue (`/leagues/[id]/gp/[gp-id]`, [`app/leagues/[id]/gp/[gpId]/page.tsx`](../app/leagues/[id]/gp/[gpId]/page.tsx)) n'explique pas le rôle des items dans les scores et manque de différenciation visuelle. Maquette de référence : [`docs/mockups/gp-results-items.html`](mockups/gp-results-items.html). Décisions :
  - **Surface 1 — « Faits marquants du GP »** : section listant tous les items joués par les membres (acteur, cible, session, effet bonus/malus/annulé), en respectant l'ordre de résolution §3.5 et en explicitant le **cheminement** (ex. blocage annulé par un bouclier, vol Wild Card chiffré). Révélée seulement après la course / items résolus (`resolved_at`).
  - **Surface 2 — détail par joueur en master-détail** : **un seul panneau** sous le classement, piloté par la ligne sélectionnée (**moi par défaut**), avec **onglets de session** (Qualifs + Course en week-end classique ; + Sprint Q. + Sprint en week-end sprint). Affiche positions, Meilleur tour, et impact chiffré des items joués/subis (`base ± items = final`). **Consultable pour chaque membre** (transparence totale). Chargement du détail au clic (lazy).
  - **Identité joueur** : avatar **casque F1** (composant `AvatarHelmet`) + **sa couleur = couleur du joueur** (option retenue : couleur de l'avatar, pas de couleur de ligue séparée ; collisions tolérées car le **pseudo** reste la clé). « Moi » distingué sur un **canal séparé** de la couleur casque (barre d'accent + fond teinté + `pseudo (moi)`).
  - **Lisibilité du score** : podium rang 1/2/3 en or/argent/bronze ; dans le **classement**, pastilles **`●N` (exactes, vert)** / **`◐N` (approchées, ambre)** — plein/demi-cercle ; dans le **détail**, marqueur par position **`●` exact / `±N` écart (ambre) / `✗` raté**. Le `±N` (écart) ne sert qu'au détail, le `◐` (compte) qu'au classement → pas d'ambiguïté de symbole.
  - **Meilleur tour** : ligne **séparée visuellement** du bloc positions (trait fin `border-t` + libellé « Meilleur tour ») pour qu'elle se lise comme un bonus distinct (+10), course uniquement.
  - **Donnée à persister** : **deux colonnes** sur `items_played` — `points_delta_actor` (effet sur le joueur qui a joué l'item) et `points_delta_target` (effet sur la cible, nullable) — écrites par le moteur de résolution ([`lib/scoring/resolve-items.ts`](../lib/scoring/resolve-items.ts) + `markItemsResolved`). Ex : ×2/bonus = `actor:+N, target:null` ; Wild Card = `actor:+S, target:−S` ; Bloquer = `actor:0, target:−X` ; Bouclier/annulé = `0/0`. Choix de deux colonnes (vs une seule signée) : auto-documenté, pas de règle implicite « à qui s'applique le chiffre », robuste aux futurs items asymétriques. **Couvre les items touchant 0 ou 1 cible** (tous les items actuels). ⚠️ **Évolution** : un futur item **multi-cibles** (« touche tout le monde ») ne tiendra pas dans 2 colonnes → passera par une **table d'effets dédiée** (1 ligne par joueur affecté) ; ajout propre, pas de réécriture des items existants. Migration `supabase/migrations/` → appliquer sur prod **avant merge**.
  - **Contraintes** : i18n approche A (`lib/i18n/fr.ts`), mobile-first, a11y (ne pas reposer sur la couleur seule), tokens de thème plutôt que zinc hardcodé.
  - **Réalisation** : libellés d'items centralisés dans [`lib/items/catalog.ts`](../lib/items/catalog.ts) (source unique réutilisée par « Jouer un item » et les bulles d'items — l'ancien `leagues.items` i18n a été supprimé) ; narratif « Faits marquants » dans [`lib/items/facts.ts`](../lib/items/facts.ts) et détail positions/items dans [`lib/scoring/gp-detail.ts`](../lib/scoring/gp-detail.ts) (fonctions pures) ; règle exact/partial/miss et libellés de session partagés (`lib/scoring/position-mark.ts`, `lib/scoring/session-label.ts`, avec `/compare`) ; ordre des faits dérivé de `ITEM_RESOLUTION_ORDER` (source unique du moteur) ; `t()` accepte désormais l'interpolation `{placeholder}` ; tokens `silver`/`bronze` ajoutés au thème ; canal « moi » = token `accent` du thème.
  - **Écart assumé sur le lazy-load** : le détail n'est pas chargé au clic mais calculé côté serveur pour tous les membres — les pastilles `●N`/`◐N` du classement exigent de toute façon les pronos de **tous** les membres (le compte des approchées n'est pas stocké), donc un fetch par clic serait redondant. Volume identique à `/compare` (≤20 membres × ≤4 sessions).
  - **Cas limites traités** : impact d'un item (Wild Card subi, bonus…) affiché même quand le membre n'a pas pronostiqué la session ; meilleur tour « Non joué » distingué d'un meilleur tour raté ; items résolus avant la migration (deltas null) exclus des faits marquants pour ne pas afficher de faux « 0 ».
  - **Section « Faits marquants » jamais masquée quand il y a des scores** (décision UX, consciente de la révélation) : faits si items résolus ; sinon GP révélé sans item → message fun (« Pas un seul item joué… vous attendiez une invitation ? ») ; GP encore provisoire → teaser (« Les coups fourrés seront révélés après la course »). Avant tout score, la page entière reste masquée. **Important** : ne jamais afficher « aucun item joué » tant que le GP n'est pas révélé — des items peuvent exister sans être encore visibles (`resolved_at` null), donc le message « calme » est réservé à l'état révélé.
  - **Boutons d'action de la page GP** (décision UX) — traitement par cycle de vie, pas de règle uniforme : **« Jouer un item »** reste toujours navigable (la page items reste utile après la deadline pour consulter son item joué) mais **change de libellé** → « Items du week-end » une fois la deadline passée (départ de la 1ʳᵉ séance). **« Pronos comparés »** est **désactivé + hint** (« Dispo après le départ de la 1ʳᵉ séance ») tant qu'aucune séance n'est verrouillée (la page /compare serait vide), puis activé. Principe : désactiver+expliquer pour un « pas encore » tourné vers le futur ; garder+relibeller quand la destination reste utile ; ne masquer que si la destination est définitivement vide.
- [x] **Historique des pronostics des autres** — couvert par la page `/leagues/[id]/gp/[gp-id]/compare` (vue groupe par session + vue tête-à-tête)
- [ ] **Statut "forfait"** — libellé humoristique à définir pour les joueurs qui n'ont pas soumis de pronostic
- [ ] **Légal** — CGU, politique de confidentialité, mention âge minimum (prévoir avant ouverture publique)
- [ ] **Unicité et modération des pseudos** — règles de validation (longueur, caractères autorisés, mots interdits)

## 10. Dette technique & sujets engineering différés

À traiter quand le schéma de données est stabilisé (plus aucune migration en cours), avant les premiers vrais utilisateurs.

- [ ] **Tests d'intégration — étape dédiée, une fois le code stable et le produit plus avancé.** Regrouper l'ensemble des tests d'intégration en un seul lot plutôt que de les ajouter au fil de l'eau (décidé en review PR #14). Périmètre :
  - **Couche data (`lib/data/`)** : monter `supabase start` + fixtures de seed et couvrir les fonctions Supabase (`upsertSessions`, `getPendingSessionScores`, `upsertSessionResults`, etc.). Les mocks Supabase ne valent rien — seule une vraie DB valide les requêtes PostgREST (embeds, filtres, upsert conflicts).
  - **Route handlers (`app/api/**`)** : tester les routes cron de bout en bout (auth `isCronAuthorized`, garde-fous comme le `503` de `/api/scores/season` sur classements vides, idempotence des UPSERT) en mockant la couche data ou contre la DB locale. En attendant, on couvre le **contrat de parsing/scoring** par des tests unitaires (mappers Jolpica mockés, `computeSeasonScore`).
  - Bloquer tant que le schéma bouge encore.
- [ ] **Durcissement sécurité DB (advisor Supabase)** — à traiter **avant ouverture publique**. Warnings remontés sur les fonctions des migrations fondation (PR #7 a déjà corrigé `create_league`) :
  - [x] `search_path` mutable sur `enforce_min_one_admin`, `enforce_max_members`, `handle_new_user` → épinglé sur les trois (vérifié en prod via `pg_proc.proconfig`, 08/07/2026).
  - [x] Fonctions `SECURITY DEFINER` exécutables par `anon`/`authenticated` via `/rest/v1/rpc/...` → `REVOKE EXECUTE` appliqué (migration `20260708130000_lock_security_definer_functions`, PR #186) : `handle_new_user` n'est plus appelable par personne via l'API (fonction trigger), `is_member_of_league`/`shared_league` sont réservées à `authenticated` (requis par les policies RLS). Rester en `SECURITY DEFINER` est volontaire (helpers anti-récursion RLS, trigger qui écrit dans `profiles`).
  - [ ] **Leaked password protection** (vérification HaveIBeenPwned) — **bloquée par le plan** : tentative d'activation le 08/07/2026 refusée par Supabase (« available on Pro Plans and up »), le projet est sur le plan Free. **Risque nul aujourd'hui** : l'app est en Google OAuth uniquement, aucun mot de passe n'est stocké. À activer si (1) passage au plan Pro, ou (2) ouverture d'un signup email/mot de passe — dans ce cas ce point redevient bloquant avant lancement.
  - [ ] Vérifier via `get_advisors(security)` que la liste est vide après coup. État 08/07/2026 : findings `anon` éliminés ; restent 3 WARN **assumés** (`is_member_of_league`/`shared_league` exécutables par `authenticated` — indispensable aux policies RLS — et `delete_own_account` — feature suppression de compte) + le WARN leaked password ci-dessus (plan-gated, sans objet en OAuth-only).
