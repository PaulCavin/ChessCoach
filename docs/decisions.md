# Journal des décisions de conception

Toute décision de conception est écrite ici le jour même : contexte, options,
choix, raison. Une décision non écrite est perdue.

Format : `D-NNN — titre` · date · statut (`figée`, `adoptée`, `à valider`).

---

## D-001 — Taxonomie d'erreurs (2026-09-12, figée)

**Contexte.** Le diagnostic (étape 4 de la boucle) classe chaque écart entre le
plan déclaré et le verdict moteur dans une catégorie fixe. Cette catégorie est
la clé de tout le reste : mémoire d'apprenant, sélection de puzzles, rappel
espacé FSRS, courbe de progression. Elle doit donc être stable dès la phase 0.

**Options.**
1. Taxonomie libre, produite par le LLM au cas par cas — rejetée : non
   comparable dans le temps, et contraire au principe « le LLM formule, il ne
   juge jamais ».
2. Thèmes Lichess tels quels (~60 thèmes) — rejetée : trop fins pour un joueur
   ~900 Elo, et beaucoup ne sont pas des *erreurs* mais des motifs tactiques.
3. Dix tags fixes, alignés sur les thèmes Lichess pour la sélection de puzzles —
   **retenue**.

**Choix.** Dix tags, figés, en anglais (identifiants) :

| Tag | Sens (règle déterministe visée en phase 1) | Thèmes Lichess associés |
|---|---|---|
| `hanging_piece` | pièce laissée en prise ou capture gratuite manquée | hangingPiece |
| `missed_mate` | mat forcé disponible non joué | mate, mateIn1/2/3 |
| `ignored_threat` | menace adverse d'un coup non parée | defensiveMove |
| `unnecessary_exchange` | échange qui dégrade l'éval sans gain | exchange |
| `king_safety` | roi exposé, roque manqué ou affaibli | kingsideAttack, queensideAttack, exposedKing |
| `passive_piece` | pièce non développée ou hors jeu, éval qui glisse | trappedPiece |
| `opening_principle` | erreur dans les 10 premiers coups (centre, développement) | opening |
| `endgame_technique` | erreur en finale (≤ 7 pièces hors pions ou sans dames) | endgame, pawnEndgame, rookEndgame |
| `calculation_error` | chute d'éval tactique non couverte par un autre tag | crushing, advantage |
| `time_pressure` | erreur avec < 60 s à l'horloge (et cadence 10 min) | — (position rejouée) |

Implémentation : `chesscoach/taxonomy/tags.py` (`Tag`, `TAGS`, `LICHESS_THEMES`).
Le test `tests/test_taxonomy.py` échoue si la liste change.

**Raison.** Assez grossier pour être robuste avec Stockfish + règles simples,
assez fin pour piloter des exercices ciblés. **Ajouter ou renommer un tag est
une nouvelle décision** dans ce journal ; les valeurs sont stockées telles
quelles en SQLite et dans la mémoire d'apprenant, donc jamais renommées.

---

## D-002 — Schéma SQLite : brut d'abord, dérivé ensuite (2026-09-12, validée le 2026-09-12, révisée)

**Contexte.** Phase 0 exige 100+ parties requêtables en SQL. Les phases 1-3
ajouteront évals, moments critiques, tags, sessions.

**Options.**
1. Une table `games` avec le PGN brut seulement — trop pauvre pour requêter
   par coup/horloge sans re-parser.
2. Tables `games` + `moves` avec FEN calculée par python-chess à l'ingestion —
   couple l'ingestion à la légalité des coups et à une dépendance lourde.
3. `games` (métadonnées API + PGN brut, source de vérité) + `moves` (ply, SAN,
   horloge) + `archive_months` (idempotence) ; **les FEN et évals sont
   calculées en phase 1 dans des tables séparées** à partir du PGN stocké —
   **retenue**.

**Choix.** Voir `chesscoach/db.py` (`SCHEMA`, `schema_version = 1`).
Points notables :
- ~~`games.id` = URL Chess.com~~ **Révision (validation utilisateur)** : `games.id`
  est une clé interne entière ; l'URL Chess.com est conservée comme information
  (`games.url`, unique) ; **`games.game_number`** numérote les parties dans
  l'ordre chronologique où elles ont été jouées sur Chess.com (1 = première
  partie du compte), recalculé après chaque ingestion. C'est ce numéro qui sert
  à désigner une partie dans les rapports et les sessions (« partie n° 412 »),
  le lien restant cliquable. Schéma v4 ; les bases < 4 sont refusées
  (supprimer le fichier et ré-ingérer : ~1 min + ré-analyse).
- `user_color` / `user_result` dénormalisés pour que le rapport de phase 1
  soit une requête SQL simple.
- `moves.clock_seconds` = temps restant *après* le coup (`[%clk]`), en
  secondes flottantes, NULL si absent.
- `archive_months` mémorise les mois téléchargés ; le mois courant est
  retéléchargé à chaque exécution (parties nouvelles), les autres jamais.

**Raison.** Ré-analyser (nouveau Stockfish, nouvelle profondeur) ne doit jamais
exiger de re-télécharger. Séparer brut et dérivé garde `ingest/` testable sans
moteur ni python-chess.

Validé par l'utilisateur le 2026-09-12 (dénormalisation `user_color` /
`user_result`, horloge « après le coup », dérivé séparé du brut), avec la
révision ci-dessus sur l'identifiant des parties.

---

## D-003 — Parseur PGN maison pour l'ingestion (2026-09-12, adoptée)

**Contexte.** L'ingestion doit extraire en-têtes, coups SAN et horloges des PGN
Chess.com. python-chess sait le faire, mais valide aussi la légalité, ce qui
n'apporte rien au stockage brut et fait échouer l'ingestion sur un PGN exotique
(variantes, parties abandonnées).

**Choix.** `chesscoach/ingest/pgn.py` : tokenizer regex sans dépendance
(en-têtes, commentaires `{[%clk …]}`, variantes ignorées, NAG ignorés, résultat).
Aucune vérification de légalité. python-chess reste la seule référence pour
tout fait sur une position (FEN, coups légaux, pièces pendues) à partir de la
phase 1.

**Raison.** Ingestion robuste et testable hors ligne ; la légalité et les FEN
sont recalculées d'un bloc en phase 1 depuis `games.pgn`. Contrainte
pratique du jour : PyPI inaccessible depuis l'environnement de développement,
donc la phase 0 devait tourner sans dépendance tierce.

---

## D-004 — Client Chess.com : urllib + injection du fetcher (2026-09-12, adoptée)

**Choix.** `chesscoach/ingest/chesscom.py` utilise `urllib.request` (aucune
dépendance), un `User-Agent` explicite (obligatoire, sinon 403), retries avec
backoff sur 429/5xx. Toutes les fonctions acceptent un paramètre `fetch`
(callable `url -> dict`) pour être testées sans réseau à partir du PGN de
`tests/fixtures/sample_chesscom.pgn`.

**Raison.** Chaque module doit être utilisable seul et testable sans LLM ni
réseau ; l'API Chess.com est publique et sans clé, `requests` n'apporte rien.

---

## Question ouverte

- Version de Python : le brief vise 3.12 ; l'environnement de développement du
  jour est en 3.11, `pyproject.toml` déclare donc `>=3.11`. Aucun code ne
  dépend de 3.12.

---

## Phase 0 — critère de sortie atteint (2026-09-12)

Ingestion complète de `Kuga06` : **1285 parties** (2018-12 → 2026-09), 70 881
coups, 11 horloges manquantes seulement, 0 désaccord entre le parseur maison et
python-chess sur les 1285 PGN rejoués. Base locale `data/chesscoach.sqlite`
(hors git).

Faits utiles pour la phase 1 :
- Cadences : rapid 10|0 = 597 parties, rapid 15|10 = 314, blitz 5|0 = 100,
  daily = 51. Le rapport ciblera **rapid 10|0 par défaut** (cadence du brief).
- Elo rapid depuis 2025-08 : 710–902, moyenne 786.
- 602 victoires / 657 défaites / 26 nulles ; mêmes proportions blancs et noirs.
- 268 parties où l'utilisateur descend sous 60 s : `time_pressure` aura de la
  matière.
- Un adversaire récurrent (`croustijon`, ~100 parties) : à surveiller pour ne
  pas biaiser les statistiques d'ouverture.

---

## D-005 — Oracle moteur : éval par position, table `evals`, seuils (2026-09-12, adoptée)

**Contexte.** Phase 1 : chaque fait sur une position doit venir de Stockfish.
Il faut une éval par coup, stockée, réutilisable par le rapport (phase 1), la
sélection des moments critiques (phase 2) et le croisement avec les puzzles
(phase 3).

**Options.**
1. Analyser à la volée en session — rejetée : 70 coups × 0,2 s à chaque
   ouverture de partie, et impossible d'agréger sur 600 parties.
2. Stocker seulement les moments critiques — rejetée : un changement de seuil
   obligerait à tout recalculer.
3. **Une ligne par position dans `evals`** (schéma v2, additif), les pertes et
   moments critiques recalculés en pur Python (`engine/analysis.py`) — retenue.

**Choix.**
- Stockfish 17.1, binaire dans `bin/` (hors git) ou `$CHESSCOACH_STOCKFISH`,
  1 thread / 64 Mo par processus, N processus = N parties en parallèle.
- **Profondeur fixe 14** (≈ 0,1–0,4 s/position). Reproductible, contrairement
  à une limite en temps.
- `evals(game_id, ply)` = position *avant* le coup `ply` ; `ply_count + 1`
  lignes par partie. Score du point de vue des blancs : `score_cp` ou
  `mate_in` (signé), `mate_in = 0` pour une position finale matée.
- Mats bornés à **±1000 cp** pour les calculs de perte (convention Lichess).
- Perte d'un coup = éval avant − éval après, du point de vue du joueur,
  bornée à 0. Seuils : inexactitude 50, erreur 100, gaffe 300 (Lichess) ;
  **moment critique = perte ≥ 150 cp**, au plus 4 par partie, triés par perte.
  Le seuil 150 est une hypothèse à calibrer sur l'échantillon (voir ci-dessous).
- `analysed_games` trace moteur + profondeur : relancer n'analyse que les
  parties manquantes ; changer de profondeur = vider cette table.
- Migration de schéma : additive uniquement (`CREATE IF NOT EXISTS`), la
  version en base est relevée automatiquement. Une migration destructive
  sera une décision explicite.

**Raison.** Séparer stockage brut (positions évaluées) et interprétation
(seuils, moments) permet de recalibrer sans relancer le moteur ; la
profondeur fixe rend l'oracle déterministe, condition du jeu d'évaluation.

**Calibration du seuil (échantillon : 50 parties rapid 10|0 les plus récentes,
profondeur 14).** Perte moyenne par coup de l'utilisateur : 77 cp (médiane 19).
Coups de l'utilisateur ≥ seuil, par partie :

| seuil | coups/partie | parties sans aucun | parties avec ≥ 4 |
|---|---|---|---|
| 100 cp | 5,9 | 2 / 50 | 33 |
| **150 cp** | **4,0** | **4 / 50** | **22** |
| 200 cp | 2,8 | 7 / 50 | 15 |
| 300 cp | 1,8 | 15 / 50 | 6 |

**Décision utilisateur (2026-09-12) : seuil abaissé à 100 cp.** Le plafond de
4 moments par partie (les 4 plus grosses pertes) fait que le seuil n'ajoute
des moments que dans les parties calmes ; sous 100 cp on entrerait dans la
marge d'incertitude du moteur à profondeur 14 et dans des nuances que
l'explication ne pourrait pas justifier sans inventer. Résultat sur 599
parties rapid 10|0 : 2055 moments (3,4 par partie).

---

## D-006 — Règles de classification déterministes et table `critical_moments` (2026-09-12, validée)

**Contexte.** Le diagnostic doit ranger chaque moment critique dans la
taxonomie D-001 sans LLM. Il faut des règles vérifiables, ordonnées, et une
table requêtable pour le rapport et les phases 2-3.

**Choix.** `chesscoach/taxonomy/classify.py` : une fonction par tag, entrée =
position avant le coup, coup joué, éval avant/après, meilleure réponse adverse
(tirée de `evals`), horloge. **La première règle qui s'applique gagne**, dans
cet ordre :

| # | Tag | Règle (python-chess + évals) |
|---|---|---|
| 1 | `missed_mate` | mat forcé pour l'utilisateur avant le coup, plus après |
| 2 | `hanging_piece` | la meilleure réponse adverse capture une pièce (hors pion) non défendue ou par une pièce de moindre valeur, et cette capture **n'existait pas** avant le coup (coup nul) ; exclu si le coup joué était une capture sur la même case (échange) |
| 3 | `ignored_threat` | même capture gagnante, mais elle **existait déjà** avant le coup |
| 4 | `unnecessary_exchange` | coup = capture, reprise adverse sur la même case, pièce prise de valeur ≤ pièce donnée |
| 5 | `king_safety` | la meilleure réponse est un échec **sans capture**, ou le coup avance un pion du bouclier (colonne du roi ± 1) alors que le roque n'est plus possible |
| 6 | `endgame_technique` | matériel hors pions ≤ 13 points pour les deux camps (toute erreur en finale non tactique) |
| 7 | `opening_principle` | ply < 20, le meilleur coup développe (pièce depuis sa rangée initiale ou roque) et pas le coup joué |
| 8 | `passive_piece` | aucune capture ni échec dans le coup joué, le meilleur coup ou la réponse ; le meilleur coup avance une pièce, le coup joué est un pion ou un recul |
| 9 | `calculation_error` | tout le reste |
| + | `time_pressure` | **tag secondaire**, ajouté quand l'horloge < 60 s après le coup |

Points validés par l'utilisateur le 2026-09-12 :
- **Un tag principal + `time_pressure` en secondaire** plutôt qu'un tag unique :
  la zeitnot est orthogonale au type d'erreur. Stocké `tags = "primaire,time_pressure"`.
- `calculation_error` en finale est impossible par construction (règle 6 prime)
  : « technique de finale » = « erreur en finale sans motif tactique clair ».
- Phase de la partie : ouverture si ply < 20, finale selon la règle 6, milieu sinon.

Premier passage sur 437 parties rapid 10|0 : calculation_error 40 %,
king_safety 17 %, ignored_threat 13 %, hanging_piece 8 %, unnecessary_exchange
7 %, endgame_technique 6 %, missed_mate 4 %, opening_principle 2 %,
passive_piece 2 %. La règle `king_safety` initiale (tout échec, tout pion
devant un roi non roqué) sortait 28 % : resserrée après lecture de 10 cas.

**Raison.** Des règles lisibles et falsifiables : chaque tag peut être
contesté position par position, et un désaccord devient un cas du jeu
d'évaluation. `passive_piece` et `calculation_error` restent les plus faibles ;
à revoir avec les cas réels de phase 2.

Table `critical_moments` (schéma v3) : dérivée, effacée et recalculée à chaque
`python -m chesscoach.taxonomy.classify_games`.

---

## D-007 — Module `report/` (2026-09-12, adoptée)

Ajout au squelette cible : `chesscoach/report/` (agrégation pure + rendu
Markdown). Le rapport de phase 1 n'a pas sa place dans `cli/` (point d'entrée
de session, phase 2) ni dans `taxonomy/`. Sortie : `reports/<username>.md`
(hors git). Sections : phase, type d'erreur (avec les 3 pires positions par
type, FEN + lien), horloge, ouvertures, évolution mensuelle. Aucune phrase
d'interprétation : des chiffres et des positions.

---

## D-008 — Premier cas du jeu d'évaluation et format des cas (2026-09-14, adoptée)

**Contexte.** Test manuel du protocole sur la partie n° 1287 (28.Rac1??,
+236 → mat en 3) avec un LLM niveau Sonnet 5 : le brouillon d'explication
contenait 3 affirmations tactiques fausses sur 6 (« la dame f5 défend e2 »,
« Dd5 est échec », « les noirs peuvent jouer Dxd5 ») et un jugement de style
invérifiable (« passif »). Toutes détectées par des vérifications python-chess
simples (`attacks`, `gives_check`, `legal_moves`) et par comparaison aux
champs `evals`.

**Choix.**
- Un cas = un JSON dans `chesscoach/eval/cases/` : position, coup joué, faits
  moteur, brouillon d'explication, liste d'affirmations avec la vérification
  attendue (`accept`/`reject`) et l'explication validée.
- `tests/test_eval_cases.py` rejoue chaque vérification sans LLM : le jeu
  d'évaluation est un test de non-régression du **critique**, pas du modèle.
- Conséquence pour la phase 2 : `critic.py` vérifie les faits par **code
  déterministe** (python-chess + `evals`), jamais en demandant au LLM s'il a
  raison ; les jugements de style sont filtrés par formulation (mots interdits :
  passif, élégant, naturel, évident…) et non envoyés à un second modèle.

**Raison.** Le principe « le LLM formule, il ne juge jamais » est tenable avec
ce niveau de modèle uniquement si la vérification est mécanique ; l'expérience
montre qu'un ton assuré ne prédit pas la véracité.


---

## D-009 — LLM DeepSeek en API, client multi-fournisseur, et UX visuelle avancée (2026-09-15, adoptée)

**Contexte.** L'utilisateur veut tester DeepSeek (v4.1 flash) en API comme
LLM de formulation, et une UX visuelle « au moins égale au bilan de partie de
Chess.com » (échiquier, flèches, courbe d'éval, badges gaffe/erreur) sans
attendre la phase 4.

**Choix.**
- `agents/llm.py` : client sans dépendance, fournisseur par variable
  d'environnement (`CHESSCOACH_LLM_PROVIDER` = deepseek | ollama | anthropic,
  `CHESSCOACH_LLM_MODEL`), API compatible OpenAI pour DeepSeek et Ollama,
  API Messages pour Anthropic. Clés uniquement dans l'environnement.
- `agents/facts.py` : la **seule** entrée du LLM est une liste de faits
  identifiés (`[eval_before]`, `[best_line]`, `[reply_captures]`…) calculés
  par python-chess et `evals`. Le prompt `prompts/explainer_v1.md` impose une
  réponse JSON où chaque phrase pointe vers l'id d'un fait.
- `agents/critic.py` : vérification par code (fait inconnu, phrase sans fait,
  coup absent des faits, mot de jugement interdit) → sinon **abstention**
  (texte composé uniquement de faits + ligne moteur). Cette abstention est
  aussi le texte affiché quand aucun LLM n'est configuré.
- UX visuelle : `report/html.py` génère un bilan HTML autonome par partie
  (SVG python-chess, flèche rouge = joué, verte = meilleur, courbe d'éval,
  badges, faits vérifiés dépliables). Aucun serveur, aucun JS : lisible sur
  téléphone. Écart assumé avec le brief (front en phase 4) : c'est du HTML
  statique généré par la CLI, pas encore l'appli ; la session interactive
  (raisonnement d'abord) reste à construire.

**Raison.** Le test manuel (D-008) a montré que la valeur est dans la
vérification, pas dans le modèle : un client interchangeable permet de
comparer DeepSeek / Ollama / Anthropic sur le même jeu d'évaluation.


---

## D-010 — Machine cible et valeurs par défaut (2026-09-15, adoptée)

**Contexte.** Machine de l'utilisateur : Ubuntu, 16 Go de RAM, pas de GPU ;
LLM en API (DeepSeek), pas de modèle local.

**Mesures sur le corpus réel** : base SQLite 14 Mo pour 1287 parties dont 599
analysées (≈ 20 ko/partie analysée), Stockfish 76 Mo, ≈ 130 ko par page HTML.

**Choix.**
- Fournisseur LLM par défaut : **deepseek** (écart avec le brief qui prévoyait
  Ollama par défaut ; Ollama reste disponible via `CHESSCOACH_LLM_PROVIDER`).
  Seule la liste de faits (FEN, évals, coups) est envoyée à l'API, jamais le
  PGN complet ni des données personnelles.
- Stockfish : 128 Mo de hash par processus ; analyse de masse sur
  `nproc − 1` processus par défaut (≈ 0,5 Go de RAM au total sur 4 cœurs).
- Empreinte visée en phase 2 : < 300 Mo de disque, < 1 Go de RAM tout compris,
  serveur local inclus. Phase 3 : + 250 Mo à 900 Mo pour la base de puzzles
  Lichess selon filtrage par thèmes.

---

## D-011 — Mémoire d'apprenant : SQLite source de vérité, Markdown généré, Notes réservées (2026-09-15, validée)

**Contexte.** Le brief demande une mémoire « Markdown lisible et éditable ». Un
Markdown purement généré écrase les modifications de l'utilisateur ; un
Markdown purement manuel n'est pas requêtable. Knap (Steph Ango, MIT,
TypeScript) confirme le modèle Obsidian : données structurées → notes
Markdown à frontmatter YAML.

**Choix (validé par l'utilisateur).**
- `learner_events` (schéma v5, additif) : une ligne par réponse — coup essayé,
  plan déclaré, confiance 0-100, verdict (`best` / `played` / `other`), tag,
  perte — **enregistrée avant toute révélation** (raisonnement d'abord).
- `memory/learner/` généré par `memory/learner.py` : `profile.md`,
  `tags/<tag>.md` (frontmatter : occurrences, taux de réussite, confiance
  moyenne, dernière vue ; tableau des occurrences avec `[[wikilinks]]` vers
  les sessions), `sessions/<date>_g<n>.md`. Compatible Obsidian / Dataview.
- Chaque note se termine par `## Notes` : tout ce qui suit **appartient à
  l'utilisateur** et est recopié tel quel à chaque régénération.
- Génération en Python pur (pas de dépendance Node/Knap) ; Knap reste une
  option si l'utilisateur veut un jour personnaliser ses gabarits.
- Serveur local `chesscoach/cli/serve.py` (stdlib, 127.0.0.1 uniquement) :
  sert les bilans et reçoit `POST /api/answer`. Les pages restent utilisables
  hors serveur (les réponses ne sont alors pas enregistrées, et la page le dit).
- Les champs FSRS (stabilité, prochaine révision) seront ajoutés au
  frontmatter en phase 3 sans changer la structure.

---

## D-012 — Exercice immédiat : la position rejouée deux coups avant (2026-09-15, validée)

**Contexte.** Étape 5 de la boucle : après le verdict, un exercice tout de
suite. Les puzzles Lichess (base de 900 Mo) sont reportés en phase 3.

**Choix (validé par l'utilisateur).** Bouton « Exercice : rejouer depuis 2 coups
avant » après le verdict d'un moment critique (serveur local uniquement).
L'échiquier revient 4 demi-coups en arrière ; les coups adverses sont rejoués
automatiquement ; sur ses propres coups l'utilisateur rejoue la partie (un
autre coup est accepté mais signalé « non évalué », puis la ligne de la partie
reprend) ; au moment critique, verdict habituel, enregistré avec
`kind = 'exercise'` (colonne ajoutée, schéma v6, migration `ALTER TABLE`
idempotente). Les notes `tags/<tag>.md` distinguent réponses et exercices
(`exercises`, `exercise_success_rate` dans le frontmatter).

**Raison.** Zéro dépendance nouvelle, cohérent avec l'oracle (seuls le coup
joué et le meilleur coup sont évalués), et fournit dès maintenant la mesure
« taux de réussite en exercice » dont FSRS aura besoin en phase 3.

---

## D-013 — FSRS appliqué aux tags, et règle de sortie d'un tag (2026-09-16, adoptée)

**Contexte.** Étape 6 de la boucle : rappel espacé sur les tags, sortie du tag
quand « le taux de réussite monte ET que le motif recule dans les parties
réelles ».

**Choix.**
- `memory/fsrs.py` : FSRS-5, paramètres par défaut publiés, implémentation pure
  (aucune dépendance). L'« item » révisé n'est **pas** une carte mais un **tag**
  de la taxonomie : un tag = une courbe de mémorisation.
- Traduction déterministe verdict → note FSRS : `best` + confiance ≥ 80 → Easy ;
  `best` → Good ; `other` (coup légal non évalué) → Hard ; `played` (l'erreur de
  la partie rejouée) → Again. Les puzzles alimentent la même file (réussi du
  premier coup → Good, réussi avec erreur → Hard, échoué → Again).
- `tag_schedule` (schéma v7) est **dérivé** : `rebuild_schedule()` rejoue tout
  l'historique dans l'ordre et redonne le même état (testé). Aucune donnée
  n'est perdue si la table est supprimée.
- **Sortie d'un tag** (`apply_retirements`) : au moins 5 révisions, réussite
  ≥ 80 %, **et** occurrences par partie en baisse sur les 20 dernières parties
  analysées par rapport aux précédentes. Les deux conditions sont mesurées sur
  l'oracle, jamais estimées.
- L'état FSRS et la tendance sont écrits dans le frontmatter des notes
  `tags/<tag>.md` (`fsrs_state`, `fsrs_stability_days`, `due`,
  `recent_per_game`, `baseline_per_game`, `declining`).

**Raison.** Un tag est ce que l'apprenant doit retenir ; planifier des tags
plutôt que des positions évite d'entraîner la mémoire d'une position précise.

---

## D-014 — Import Lichess filtré et tags sans puzzle (2026-09-16, adoptée)

**Choix.** `puzzles/lichess.py` lit la base CC0 depuis un fichier, un `.zst` ou
directement l'URL officielle **en flux**, ne garde que les lignes dont un thème
correspond à un tag et dont la cote est dans la plage de l'apprenant, et
s'arrête dès les quotas atteints. Mesure réelle (2026-09-16, cotes 600-1400,
quota 400/tag) : **2523 puzzles, 36 s, 1,2 Mo en base** — bien moins que les
~900 Mo redoutés.

**Constat vérifié** : le thème Lichess `exchange` **n'existe pas** (0 occurrence
sur la base complète). `unnecessary_exchange` rejoint donc `time_pressure`
parmi les tags **sans puzzle**, servis par la position rejouée (D-012).
`ignored_threat` gagne `capturingDefender` en plus de `defensiveMove`.
Un test échoue si un autre tag se retrouve sans thème.

Répartition obtenue : calculation_error 1552, endgame_technique 1019,
missed_mate 964, king_safety 485, opening_principle 480, hanging_piece 419,
ignored_threat 413, passive_piece 400.

---

## D-015 — Puzzles jouables dans l'interface, échiquier partagé (2026-09-16, adoptée)

**Choix.**
- `report/board.py` : l'échiquier SVG interactif (rendu, application d'un coup,
  glisser-déposer) est **factorisé** et servi aux deux pages. Le JS ne connaît
  toujours aucune règle d'échecs : positions, coups légaux et solution sont
  précalculés par python-chess.
- `report/puzzle.py` : `/puzzle` (tag le plus en retard selon FSRS, sinon le
  tag le plus fréquent non retiré) et `/puzzle/<tag>`. Le coup d'amorce adverse
  et les réponses sont joués automatiquement ; un coup faux est refusé avec le
  SAN du coup tenté et l'essai continue ; « Montrer la solution » compte comme
  une erreur.
- Fin de puzzle -> `POST /api/puzzle` : `puzzle_attempts` (résolu, réussi du
  premier coup) puis `rebuild_schedule` immédiat, et la page affiche la
  prochaine échéance FSRS.

**Raison.** L'exercice de l'étape 5 se fait sans quitter le coach, et alimente
directement la courbe par tag (critère de sortie de la phase 3). Vérifié de
bout en bout dans un navigateur : coup faux refusé, solution acceptée, réponses
adverses automatiques, tentative enregistrée (`solved=1, first_try=0`) et
échéance recalculée.


---

## D-016 — Hébergement sur téléphone : Termux d'abord, appli JavaScript ensuite (2026-10-21, validée)

**Contexte.** L'utilisateur veut une version exploitable sur mobile, hébergée
sur le téléphone. Deux lectures : faire tourner le code existant sur Android
(Termux), ou l'appli « tout côté client » de la phase 4 (Stockfish WASM,
règles en JS, IndexedDB). Zéro session réelle à ce jour.

**Choix (validé par l'utilisateur).** Les deux, dans cet ordre :
1. **Termux maintenant** — aucune réécriture : `scripts/install_termux.sh`
   (`pkg install stockfish`, venv, `.env`), `scripts/install_stockfish.sh`
   (binaire officiel selon l'architecture : x86-64 avx2 / android-armv8 /
   armv7), commande unique `chesscoach.cli.update` (ingestion → analyse des
   parties manquantes → classification → bilans, tolérante au réseau absent),
   et manifeste PWA servi par `serve.py` pour l'icône plein écran. Limites
   assumées : Android seulement, Termux ouvert pendant la session.
2. **Appli JavaScript ensuite**, après usage réel, avec les évolutions
   décidées d'ici là. Contraintes déjà connues : deux implémentations de
   l'oracle (python-chess + Stockfish natif / chess.js + Stockfish WASM) à
   garder identiques via le jeu d'évaluation ; Stockfish WASM 3 à 5 fois plus
   lent (analyser seulement les nouvelles parties, à la demande) ; mémoire
   Markdown exportée plutôt qu'écrite sur disque ; sous-ensemble de puzzles
   embarqué (quelques Mo) ; clé d'API stockée sur l'appareil.

**Raison.** Obtenir les trois mois d'usage réel exigés par le brief avant la
phase 4 avec le code testé, plutôt que réécrire 3 000 lignes pour une boucle
jamais utilisée. Mesure incidente (2026-10-01) : la reconstruction complète du
corpus depuis un conteneur vierge tient en deux commandes.


**Note (2026-10-21, reconstruction complète).** À profondeur fixe, Stockfish
n'est pas strictement reproductible d'une machine à l'autre (ordonnancement
des threads, table de hachage) : la reconstruction du corpus a donné 2090
moments critiques contre 2105 auparavant, soit ~0,7 % de coups à la frontière
des 100 cp qui changent de côté. Sans effet sur l'usage ; à garder en tête
pour le jeu d'évaluation (comparer des verdicts, pas des centipions exacts) et
pour la future appli JavaScript (Stockfish WASM donnera des écarts du même ordre).


---

## D-017 — Analyse parallèle : des fils plutôt que des processus Python (2026-12-24, adoptée)

**Contexte.** Avec `multiprocessing.Pool`, un Stockfish qui ne se lance pas faisait
relancer les processus sans fin, et un processus tué en route (mémoire, Android)
bloquait la commande pour toujours.

**Choix.** Un fil par moteur (`ThreadPoolExecutor`) dans le processus principal. Les
moteurs sont lancés avant toute analyse ; un échec, au lancement ou en route, devient
`EngineUnavailable` : message court, remède, code de sortie 1. Les parties déjà
analysées restent en base.

**Raison.** Le calcul est dans les processus Stockfish, Python ne fait qu'attendre :
24 parties à profondeur 14 avec 3 moteurs prennent 16,7 s contre 16,8 s avant. Un
`ProcessPoolExecutor` a été essayé et rejeté : le fil interne de python-chess empêchait
les processus de se terminer (constaté sous Python 3.13).

---

## D-018 — Parcours d'apprentissage par étapes (2026-12-24, adoptée)

**Contexte.** Demande de l'utilisateur : s'inspirer des vidéos YouTube de coaching et de parties pédagogiques pour
faire une vraie application d'apprentissage, du débutant au joueur confirmé. Jusqu'ici, le coach ne partait que des
parties Chess.com déjà jouées : rien à faire pour quelqu'un qui débute.

**Sources.** Les vidéos n'ont pas été visionnées : l'étude s'appuie sur les titres, descriptions et notes publiées par
des spectateurs. Ce qui en est retenu :
- *Building Habits* (chessbrah, Aman Hambleton) : peu de règles par tranche d'Elo, et des interdits au début ;
- *Chess Fundamentals* (John Bartholomew) : pièces non défendues, coordination, erreurs typiques, échanges ;
- parties commentées de Daniel Naroditsky : passer en revue échecs, prises et menaces, « et si je le jouais quand même ? » ;
- ChessDojo : rejouer contre un adversaire à partir d'une position donnée.

**Choix.**
- `learn/curriculum.py` : 5 étapes, 25 leçons. Une leçon = une idée, une question à se poser en partie, des exercices
  ou une partie modèle où l'on devine les coups, parfois une position à jouer contre le coach.
- Textes et positions propres au projet, aucune transcription : les vidéos sont protégées, on renvoie vers elles.
  La plupart des positions tactiques viennent des parties du tournoi de calibration (D-019). Les quatre parties
  modèles sont historiques ; leurs commentaires sont écrits pour le projet.
- L'oracle reste Stockfish : `python -m chesscoach.learn.check` vérifie chaque solution. Aucun LLM.
- Une leçon est acquise à 80 % de réussite du premier coup (seuil de D-013) et revient selon FSRS, une carte par leçon.
- Données dans `data/learning.sqlite`, **fichier séparé** : ni le schéma de la base principale, ni la taxonomie, ni le
  format de la mémoire ne changent. Le parcours marche sans compte Chess.com.
- Notation française des coups (R, D, T, F, C) dans ces pages.

**Raison.** Rester dans l'architecture de D-016 (Termux) rend le parcours utilisable tout de suite. Le contenu est
déclaratif : il se reprendra tel quel dans une future appli.

---

## D-019 — Elo estimé par le jeu, adversaires calibrés (2026-12-24, adoptée)

**Contexte.** Demande de l'utilisateur : juger l'Elo du joueur par le jeu.

**Options.**
1. Déduire l'Elo de la qualité des coups d'une partie — rejetée comme source du chiffre : même un réseau entraîné sur
   des parties Lichess se trompe de 182 points en moyenne (arXiv 2409.11506), et le projet n'a pas de données pour
   calibrer une telle formule.
2. Des résultats contre des adversaires de force connue — **retenue**.

**Choix.**
- `play/bots.py` : 14 adversaires de 600 à 2400. À partir de 1400, bridage officiel de Stockfish (`UCI_Elo`). En
  dessous, coup tiré au sort parmi les coups notés à profondeur 3, avec une « température » d'autant plus haute que
  l'adversaire est faible.
- Calibration (`play/calibrate.py`) : 2 360 parties utiles entre températures et ancres `UCI_Elo` 1320 et 1500.

| Température | 900 | 500 | 320 | 220 | 150 | 100 | 60 |
|---|---|---|---|---|---|---|---|
| Elo mesuré | 604 | 658 | 713 | 795 | 888 | 1000 | 1252 |
| Écart-type | 43 | 34 | 29 | 26 | 28 | 24 | 19 |

- `play/rating.py` : estimation bayésienne sur grille, écart-type initial de 350 autour du niveau déclaré, poids
  réduit de 5 % par partie plus récente. Fourchette à 90 % toujours affichée, « provisoire » avant 5 parties.
  Sur joueurs simulés partis de 1000, après 20 parties : biais inférieur à 25 points de 400 à 2000, erreur typique de
  75 à 100 points. Après 5 parties, un joueur à 2000 est encore sous-estimé de près de 280 points.
- Après la partie, bilan à profondeur 12 avec les règles de D-006, et renvoi vers la leçon qui travaille l'erreur.

**Limite connue.** L'échelle est celle de Stockfish, mesurée entre programmes. Seul repère humain disponible : le
corpus de D-005 (joueur à ~790 en rapid Chess.com) perd 77 cp par coup, notre adversaire à 1000 en perd 82
(profondeur 12). L'échelle semble donc plus haute que Chess.com d'environ 200 points à ce niveau. C'est un seul
joueur : l'écart est annoncé à l'écran, pas corrigé. Les seuils des étapes (800, 1100, 1400, 1800) en tiennent compte.
À revoir dès que l'utilisateur aura joué une dizaine de parties contre le coach, en comparant avec sa cote.

---

## D-020 — Appli Android autonome, sans Termux (2026-12-24, choix de l'utilisateur)

**Contexte.** D-016 prévoyait Termux d'abord, puis une appli JavaScript « après usage réel ». L'utilisateur a choisi
de lancer l'appli autonome tout de suite : cette décision remplace l'ordre de D-016. La version Termux reste.

**Options.**
1. APK natif — écarté pour l'instant : signature, distribution hors Play Store et réglage « sources inconnues ».
2. **Appli web installable (PWA)** — retenue : Chrome l'installe comme une appli, elle se met à jour seule et marche
   hors connexion. Les mêmes fichiers pourront être emballés dans un APK plus tard.

**Choix.**
- `app/` : fichiers statiques, modules JavaScript sans framework ni étape de compilation. Publication sur GitHub Pages
  par `.github/workflows/app.yml`, après les tests. Le service worker copie tous les fichiers à l'installation ; une
  mise à jour attend l'ouverture suivante (corrigé le 2026-12-28, voir le complément).
- **Oracle inchangé** : Stockfish 19 « lite » en WebAssembly (GPL v3, fichiers et licence dans `app/vendor/`) et
  chess.js pour les règles. Aucun LLM dans l'appli.
- **Une seule source** : `python -m chesscoach.app.build` exporte leçons, adversaires et échiquier depuis le code
  Python. Le reste (Elo, FSRS, pertes, classification D-006) est porté à la main et comparé à la version Python sur des
  cas tirés au sort : `tests/app/vectors.json`, 24 parties, chaque coup classé.
- **Données** dans IndexedDB, sur le téléphone seulement, avec sauvegarde et restauration par fichier. Rien n'est
  envoyé, sauf la demande des parties à l'API publique de Chess.com. Ni la base SQLite, ni la taxonomie, ni la mémoire
  d'apprenant ne changent ; les deux versions ne partagent pas leurs données.
- **Rejouer mes erreurs** : une carte FSRS par type d'erreur, comme en D-013. Différence : le moteur étant là, un autre
  coup que le meilleur est évalué (moins de 50 centipions perdus : bon ; moins de 100 : moyen ; sinon : à revoir).
- **Tactique hors connexion** : positions tirées des parties du tournoi de calibration (`chesscoach/app/puzzles.py`),
  gardées si un seul coup convient (200 centipions devant le deuxième, profondeur 18) : 815 positions en neuf thèmes. La base Lichess (D-014) reste
  dans la version Python.
- Différence assumée avec python-chess : la triple répétition est constatée sur l'échiquier, pas réclamée un coup plus tôt.

**Force des adversaires.** Les niveaux de D-019 ont été mesurés avec Stockfish 17.1 natif. Contrôle : le même
adversaire joué par le moteur de l'appli contre sa version native, 120 parties par niveau sauf mention.

| Niveau | 600 | 800 | 1000 | 1250 | 1400 | 1550 | 1700 | 1850 | 2000 |
|---|---|---|---|---|---|---|---|---|---|
| Écart de l'appli (Elo) | +17 | +58 | +26 | +44 | −12 | −29 | +130 | +17 | −17 |
| Marge à 95 % | ±26 | ±35 | ±42 | ±43 | ±59 | ±85 | ±61 | ±81 | ±57 |

(60 parties seulement à 1550 et 1850 ; à 1700, l'écart a été retrouvé sur 60 autres parties.)

L'écart à 1700 vient de la version native, pas de l'appli : dans l'appli, les niveaux voisins se suivent dans le bon
ordre, à 211 (1400 → 1550), 130, 86 puis 64 points (1850 → 2000) pour 150 annoncés, 120 parties par paire, marge de ±55
à ±70. Aucun niveau n'est donc corrigé. Les niveaux au-dessus de 1700 sont plus serrés que leur étiquette, et la
version Termux surestime son adversaire à 1700. Les niveaux 2200 et 2400 n'ont pas été contrôlés.

**Reste à vérifier.** Un vrai téléphone, et l'import direct depuis Chess.com. L'API autorise les autres sites
(`access-control-allow-origin: *`, contrôlé par la CI), mais elle refuse un navigateur automatisé lancé depuis un
serveur : l'essai complet n'a donc pas pu être fait. Des développeurs signalent aussi des refus intermittents. D'où les
nouveaux essais automatiques et, en secours, l'import d'un PGN.

### Complément : mises à jour (2026-12-28, retour de l'utilisateur)

Une version en ligne n'arrivait pas sur le téléphone : elle attendait que toutes les fenêtres de l'appli soient fermées, ce
qu'un onglet oublié ou l'appli gardée en mémoire par Android empêche. Règles (`app/js/update.js`) :
- Prête au lancement : affichée tout de suite, avec un rechargement. Seul le choix de la version servie change (`app/sw.js`) :
  remplacer le service worker page ouverte figeait parfois Chrome.
- Arrivée pendant l'utilisation : un bouton « Mettre à jour », pour ne pas couper une partie.
- Recherche à chaque retour dans l'appli, et à la demande dans Réglages, qui affiche la version installée.
- Une version d'avant ces règles est remplacée d'office, sans recharger la page ouverte.

---

## D-021 — Ouvertures, gambits et adversaires au répertoire inhabituel (2026-12-25, demande de l'utilisateur)

**Demande.** Des adversaires entre 800 et 1500 qui sortent des ouvertures classiques, une partie « ouvertures » qui fait
comprendre ce que chacune apporte une fois en milieu de partie, et une partie « gambits ».

**Choix.**
- **Peu de lignes, beaucoup de milieu de partie.** 12 ouvertures et 11 gambits (`learn/openings.py`), une seule ligne
  principale chacun. Elle s'arrête quand c'est à l'élève de jouer : c'est de là que partent les plans, montrés sur
  l'échiquier, et la partie « Jouer la suite contre le coach », qui ne compte pas pour l'Elo.
- **Un gambit a trois lignes** : le gambit lui-même, un piège ou une erreur typique de l'adversaire, et la bonne défense
  à jouer quand on le subit. Le mot « piège » est réservé aux lignes où Stockfish voit un vrai gain.
- **Les textes sont écrits à la main, les coups sont contrôlés par Stockfish** :
  `python -m chesscoach.learn.openings_facts --check` refuse un coup conseillé qui perd plus de 60 centipions
  (140 dans un gambit) et un « piège » où l'adversaire n'a rien raté.
- **Des chiffres calculés, pas recopiés** (`openings_facts.json`) : éval en sortie d'ouverture (profondeur 20), et 100
  parties simulées entre deux adversaires du coach à 1000. Ce ne sont **pas** des statistiques de joueurs humains : la
  base de Lichess n'est pas accessible depuis l'environnement de développement. La marge est d'environ ±10 points de
  pourcentage : les petits écarts entre ouvertures ne veulent rien dire. Une partie arrêtée au 120e coup compte nulle.
- **Exercices** tirés de ces mêmes parties, dans les 12 coups qui suivent l'ouverture, avec une seule bonne réponse.
- **Révisions** : chaque ligne et chaque série d'exercices a sa carte FSRS, avec la règle des leçons (D-018). Elles sont
  gardées dans le même magasin `runs` de l'appli, sous des identifiants `op:…`. Aucun format existant ne change.
- **Appli autonome seulement.** La version Termux garde ses adversaires classiques ; le contenu et les calculs, eux,
  sont en Python et servent aux deux.

**Adversaires originaux** (`play/styles.py`). Un répertoire inhabituel, puis une mise en place favorite tant qu'elle ne
coûte pas plus de 40 centipions, puis exactement le jeu d'un adversaire classique (D-019). Leur ouverture change donc un
peu leur force : elle est mesurée contre l'adversaire classique de même réglage, 200 parties chacun.

| Adversaire | Répertoire | Réglage | Écart mesuré (95 %) | Elo affiché |
|---|---|---|---|---|
| L'Hippopotame | fianchettos, rien au-delà de la 3e rangée | 800 | +37 ± 31 | 840 |
| L'Orang-outan | 1. b4 ; 1... b6 | 900 | −16 ± 31 | 900 |
| Le Renard | 1. b3 ; 1... Cc6 | 1000 | +17 ± 37 | 1000 |
| Le Faucon | cavaliers rapides vers c7 ; centre ouvert avec les noirs | 1100 | +54 ± 38 | 1150 |
| Le Flibustier | danois, viennois ; Budapest, Stafford | 1150 | +14 ± 36 | 1150 |
| L'Albatros | 1. f4 ; Alekhine | 1250 | −9 ± 40 | 1250 |
| Le Mousquetaire | gambit du roi, Evans ; Benko, Albin | 1400 | +9 ± 47 | 1400 |
| Le Chat noir | 2. Fg5 ; centre laissé à l'adversaire | 1500 | −33 ± 47 | 1500 |

L'Elo affiché n'est corrigé que si l'écart dépasse la marge.

---

## D-022 — Cours de notation et livres libres de droits (2026-12-25, demande de l'utilisateur)

**Demande.** Un cours pour débutant, vers 800-1000, pour apprendre à lire et jouer les coups écrits (Fa7, Cbd6…), et
s'appuyer sur des livres d'échecs dont les droits sont éteints, par exemple Tartakover.

**Lecture retenue.** « L'apprentissage des coups » est compris comme la notation. Onze leçons, de la case au livre
(`learn/notation.py`) : cases, pièces, prises, échecs et roque, précision (Cbd6, T1d2), promotion, suivre une ligne, lire
sans bouger les pièces, vieux livres anglais, puis une partie de Capablanca à rejouer des deux côtés. Trois
entraînements sans fin : jouer le coup annoncé, nommer le coup montré, trouver la case sans coordonnées, avec le temps
moyen. Un tirage sur trois environ vise les coups du type Cbd6.

- Rien n'est jugé : la bonne réponse et l'explication découlent des règles. Les tests exigent que chaque coup soit écrit
  exactement (précision, « + », « # »).
- Appli autonome seulement, comme D-021. Les passages vont dans `runs`, sous `no:…`, avec les révisions de D-018.

**Droits d'auteur.** Le dépôt est public : un livre n'y entre que s'il est libre **en France** (70 ans après la mort de
l'auteur, à partir du 1er janvier suivant) **et aux États-Unis**, où il est hébergé (publié avant 1931 au 1er janvier 2026,
avant 1932 au 1er janvier 2027). Une traduction a ses propres droits. Les coups d'une partie sont des faits : ils ne sont
pas protégés ; les commentaires le sont.

| Auteur | Mort | France | États-Unis | Usage |
|---|---|---|---|---|
| Philidor, *Analyse du jeu des échecs* (en français) | 1795 | libre | libre | possible |
| Capablanca, *Chess Fundamentals* (1921) | 1942 | libre | libre | **utilisé** : exemple 54 |
| Tartakover, *Die hypermoderne Schachpartie* (1924) | 4 février 1956 | **libre le 1er janvier 2027** | libre | à partir de 2027, original allemand |
| Tartakover, *Bréviaire des échecs* (Stock, 1934) | 4 février 1956 | **libre le 1er janvier 2027** | pas avant 2030 (95 ans après parution) | citer ou résumer, ne pas recopier dans le dépôt |
| Tartakover et du Mont, *500 Master Games of Chess* (1952) | du Mont est coauteur | non vérifié | protégé si le droit y a été maintenu | non |

Ce tableau est une lecture des règles, pas un avis juridique. Les prorogations de guerre françaises ne s'ajoutent en
principe pas aux 70 ans (Cour de cassation, 27 février 2007), sauf pour les auteurs « morts pour la France ».
Les commentaires du cours sont écrits pour ChessCoach ; seuls les coups viennent du livre.

---

## D-023 — Cours de stratégie d'après Capablanca (2026-12-26, demande de l'utilisateur)

**Demande.** Un cours de stratégie tiré de *Chess Fundamentals* (1921), dont les droits sont vérifiés en D-022.

**Choix.**
- **Une idée par leçon, une partie pour la montrer** (`learn/strategy.py`) : pièce forte, pièce enfermée, attaque avec
  toutes les pièces, initiative, menace, matériel rendu, pion passé, finale. Huit leçons, cinq parties.
- **Le livre donne les idées et les parties, pas les phrases.** Les textes sont écrits pour ChessCoach. Les exemples 52 à
  54 sont complets dans le livre ; pour les exemples 50 (Molina, 1911) et 51 (Bernstein, 1914), il n'imprime que la fin,
  et le début vient de la partie complète, recoupée avec une autre source.
- **Capablanca n'est pas l'oracle, Stockfish l'est.** `python -m chesscoach.learn.strategy` refuse un coup à deviner qui
  perd plus de 45 centipions et un exercice dont le deuxième coup est à moins de 50. Le cours dit quand Stockfish n'est
  pas d'accord : le sacrifice en h7 contre Molina est jugé équilibré, et 19. exf5 y est remplacé par 19. Tad1.
- **Un autre bon coup n'est pas une faute.** À un moment de partie, un coup à moins de 35 centipions du meilleur est
  annoncé « aussi bon » et ne compte pas comme une erreur (`strategy_facts.json`).
- **Les deux coups côte à côte** (2026-12-27, demande de l'utilisateur) : après chaque coup trouvé, et quand le
  défilement passe sur un coup de Capablanca qui perd plus de 45 centipions, la leçon montre le coup de Capablanca et le
  meilleur selon Stockfish, avec leurs évals. S'ils diffèrent, une flèche bleue et une verte les montrent sur la position
  d'avant.
- Écartés : l'exemple 55, où le livre critique des coups que Stockfish trouve à peine moins bons, et les
  positions où plusieurs réponses se valent.
- Appli autonome seulement ; passages dans `runs` sous `st:…`. Sur l'accueil, le cours de notation passe devant sous
  1000 Elo estimé, celui de stratégie au-dessus.

---

## D-024 — Parties réelles reconstituées à partir de photos (2026-12-26, demande de l'utilisateur)

**Demande.** Envoyer des photos d'une partie jouée sur un vrai échiquier : l'appli reconstitue la partie, pose des
questions quand elle doute, explique les erreurs, et accepte la suite plus tard. Lecture retenue : des photos de
l'échiquier à différents moments, pas une photo de la feuille de partie.

**Options.**
1. Envoyer les photos à un modèle de vision en ligne — écarté par défaut : clé d'API, coût, réseau, et les photos
   quitteraient le téléphone (contraire à D-020). Reste possible, si l'utilisateur le demande.
2. Un modèle entraîné à reconnaître les pièces, dans l'appli — écarté : sur les vraies photos de ChessReD, le meilleur
   modèle publié par ses auteurs ne lit que 15 % des échiquiers sans faute (arXiv 2310.04086).
3. **Comparer les positions possibles à la photo** — retenue. Les règles du jeu connaissent déjà les pièces ; la photo
   n'a qu'à départager quelques positions.

**Choix.**
- `app/js/vision.js` : le joueur pose quatre points sur les coins du damier, l'appli les recale sur les lignes. Ils
  donnent la place de l'appareil, donc ce que chaque pièce cache. Les couleurs du jeu (cases, pièces blanches et noires)
  sont apprises **sur chaque photo**, d'après la dernière position connue. Aucun modèle, aucun fichier à télécharger.
- `app/js/reconstruct.js` : recherche en faisceau parmi les coups légaux, 16 demi-coups au plus. À ressemblance égale, la
  suite la plus courte. `app/js/moves.js` génère les coups assez vite pour cela ; les tests le comparent à chess.js.
- **Rien n'est ajouté sans l'accord du joueur** : il confirme la position lue à côté de sa photo, choisit entre les
  positions possibles ou corrige une case. Si plusieurs ordres de coups mènent à cette position, l'appli demande lequel a
  été joué. « Je ne sais plus » garde l'ordre que Stockfish trouve le plus logique ; ces coups sont signalés au bilan.
- **La suite plus tard** : la partie est enregistrée après chaque photo, les photos ne le sont jamais. Quand des coups
  s'ajoutent, l'ancien bilan et ses exercices sont refaits.
- **Partie déjà avancée** : la première photo donne une position de départ, dont le joueur corrige le type des pièces.
- Le bilan de toutes les parties montre aussi la meilleure réponse au coup raté et la question à se poser (`habit` de la
  leçon liée). Toujours aucun LLM : ce sont des calculs et des textes du cours.
- Ces parties vont dans `imported`, sous `photo:…`, avec un champ `photo`. Aucun format existant ne change.

**Mesure, sur images de synthèse** (`tests/app/photos/`, 12 parties entre programmes, 4 jeux, 96 photos espacées de 2 à
6 demi-coups, vues de 40 à 83 degrés, coins posés à 12 pixels près) : bonne position en premier 92 fois, proposée 96 fois.
Une seule position était proposée 69 fois, toujours la bonne. Les coups joués étaient parmi les suites trouvées 93 fois ;
sinon, il faut jouer un coup à la main. Environ 3 secondes par photo sur un ordinateur, sans doute davantage sur un téléphone.

**Quatre vraies photos** (partie de l'utilisateur, prises de côté, à la lumière du soir ; non versées au dépôt, qui est
public). Coins posés à la main, puis chaque case comparée à une lecture à l'œil : 255 cases justes sur 256 pour vide,
blanc ou noir. L'erreur vient d'un roi qui dépasse sur la case de derrière. Ce qui en a été tiré :
- les pièces de ce jeu sont plus hautes que prévu : l'appli essaie maintenant trois hauteurs et garde la meilleure ;
- les photos étaient espacées de 8 à 31 minutes. Entre les deux dernières, six demi-coups ont pu être proposés, avec
  cinq positions à départager ; entre les autres, aucune suite n'a été trouvée. D'où **« Repartir de cette photo »**, qui
  garde les coups déjà trouvés et ouvre une nouvelle partie, et **« Le meilleur coup ici »**, l'avis de Stockfish sur la
  position ;
- le type des pièces reste à vérifier par le joueur : la hauteur ne sépare que les pions du reste.

**Limite.** Un seul jeu réel, quatre photos. À craindre encore : pièces blanches sur cases claires de même teinte,
reflets, vues rasantes, photos recadrées.

## D-025 — Reprendre un exercice interrompu (2026-12-27, demande de l'utilisateur)

**Demande.** Quitter un exercice obligeait à le refaire depuis le début.

**Choix.**
- `app/js/resume.js` note l'avancée à chaque coup, sans bouton : exercice, coup, fautes déjà faites, commentaire affiché.
  Le score final reste donc juste. Rien n'est noté avant la première réponse.
- L'accueil propose « Continuer » ; la leçon propose « Reprendre » ou « Recommencer du début ». L'ancienne avancée n'est
  remplacée qu'à la première réponse du nouveau passage, et effacée à la fin.
- Vaut pour les leçons, la notation, la stratégie, les ouvertures et les gambits. Un tirage au hasard est gardé avec ses
  questions. « Voir la ligne commentée », sans question, n'est pas noté.
- Les parties d'entraînement étaient déjà enregistrées, mais leur bouton en créait une nouvelle : il rouvre maintenant la
  partie non terminée.
- Stockage dans `kv`, sous `resume:` suivi de la clé du passage. Ni la structure de la base ni les formats existants ne
  changent, et la sauvegarde l'emporte. Une empreinte du contenu écarte une avancée dont la leçon a changé depuis.

### Complément : parcourir une partie avec des flèches (2026-12-28, demande de l'utilisateur)

**Demande.** Dans la partie modèle de Réti, les coups passent trop vite, et il manque des flèches pour reculer et avancer.

**Choix.**
- Sous l'échiquier : `<`, le dernier coup joué, lecture ou pause, `>`. Même commande partout où une ligne défile
  (`runItems`) : parties modèles, cours de stratégie, lignes d'ouverture, séance du jour.
- **1,5 seconde par coup** au lieu de 0,45 (0,9 pour les lignes commentées). La réponse à un coup du joueur part après
  0,9 seconde, car la position est déjà connue.
- Toucher une flèche pendant le défilement met en pause : c'est alors le joueur qui avance. Un commentaire déjà lu
  réapparaît quand on repasse sur son coup.
- `>` s'arrête devant un coup à trouver, sinon elle donnerait la réponse. Revoir des coups ne change ni le résultat ni
  l'avancée enregistrée.
- Appli autonome seulement ; la version Termux garde son défilement.

## D-026 — Un gambit entier retrouvé d'après une seule photo (2026-12-27, demande de l'utilisateur)

**Constat.** L'utilisateur a photographié un gambit Tennison après 8. Dxd8 : 15 demi-coups, 7 prises. Les 64 cases étaient
bien lues (vide, blanc, noir), mais aucune suite n'était trouvée, et l'appli lui demandait de rejouer toute la partie. Le tri
de D-024 garde les positions qui ressemblent déjà à la photo ; dans un gambit, le chemin commence par s'en éloigner.

**Choix.**
- `app/js/known.js` : les lignes du cours et une vingtaine de gambits et pièges courants sont comparés à la photo en
  premier. Une suite reconnue est nommée et proposée d'un coup. Le joueur confirme toujours.
- `app/js/solve.js` : sinon, recherche vers une position précise. Elle compte les coups encore nécessaires au minimum à
  chaque camp, écarte ce qui n'arriverait pas à temps, et préfère les coups vraisemblables.
- **Des questions décisives au lieu de tout rejouer.** D'abord le type des pièces déplacées, que la photo ne dit pas, puis
  une vérification de la position. Ensuite « sur quelle case as-tu perdu ton fou ? », en choisissant à chaque fois la prise
  qui départage le mieux les suites trouvées. L'ordre des coups vient en dernier, et la suite la plus logique est proposée
  avant toute question sur l'ordre. « Je ne sais plus » reste possible partout.
- Jouer les coups à la main ne sert plus que si rien n'est trouvé ou si le joueur le demande.

**Mesure.** Position précise donnée, sans aucune suite connue : une solution pour les 34 essais (ce Tennison et 33 lignes de
gambit du cours, coupées à 16 demi-coups), en 2 secondes environ par recherche sur un ordinateur, sans doute nettement plus
sur un téléphone. Les bonnes prises sont parmi les suites trouvées 32 fois sur 34. L'ordre exact, lui, est rarement
retrouvé sans aide : beaucoup d'ordres mènent à la même position.

Photos rapprochées (les 96 images de D-024) : bonne position en premier 93 fois, proposée 96 fois, jamais une seule
position fausse ; les coups joués sont parmi les suites 92 fois (93 avant).

**Limite.** Au-delà de 16 demi-coups entre deux photos, seules les suites connues sont retrouvées.

---

## D-027 — Séance du jour (2026-12-27, demande de l'utilisateur)

**Demande.** Environ 15 minutes composées selon les points faibles du joueur, avec ses erreurs qui reviennent au bon
moment jusqu'à ce qu'elles soient acquises.

**Choix.**
- **Un seul bouton sur l'accueil, un seul écran** (`app/js/daily.js`, `views/daily.js`). Dans l'ordre : jusqu'à 4 erreurs
  de parties, jusqu'à 2 problèmes ratés, une leçon (une deuxième si elle est due et qu'il reste du temps), puis des
  problèmes neufs jusqu'à 15 minutes. Les durées par étape sont des estimations, pas des mesures.
- **Points faibles** (`weaknesses` dans `training.js`, seul classement de l'appli) : les erreurs des bilans, par type de la
  taxonomie, chacune comptant moitié moins après 45 jours. Les erreurs acquises ne comptent plus. Aucun type ajouté.
- Le point faible choisit les erreurs neuves, la leçon neuve (à une étape au plus de celle du joueur) et un problème neuf
  sur deux, si des problèmes de ce thème existent à sa portée. Une leçon commencée ou due passe avant.
- **Suivi position par position.** D-013 planifie des types d'erreur, pour ne pas entraîner la mémoire d'une position.
  La séance suit en plus chaque position, avec le même calcul FSRS sur les réponses déjà enregistrées : c'est ce que
  demande « jusqu'à ce qu'elles soient acquises ». « Rejouer mes erreurs » garde la règle de D-013.
- **Acquise** : 3 réussites de suite, à des jours différents. Une réponse moyenne ne compte ni pour ni contre ; un échec
  remet à zéro. Même règle pour les problèmes ratés.
- **Encore une fois** : une position ratée est reposée en fin de séance (4 au plus), sans être enregistrée ni comptée,
  car la solution vient d'être montrée.
- **Reprise** (D-025) : la séance est notée à chaque étape, et la leçon utilise le même marque-page que son propre écran.
  Le lendemain, une nouvelle séance est composée ; ce qui n'a pas été vu y revient.
- Stockage dans `kv`, sous `daily`. Ni la base, ni la taxonomie, ni les formats existants ne changent.

**Limite.** Sans partie analysée, la séance se règle seulement sur le niveau.

---

## D-028 — Bilan de progression dans l'appli (2026-12-27, demande de l'utilisateur)

**Demande.** Voir son Elo estimé dans le temps, et ses erreurs par thème et par phase de jeu.

**Choix.**
- `app/js/progress.js` compte, `app/js/views/progress.js` affiche. Tout est recalculé depuis les parties et les bilans déjà
  enregistrés : rien de nouveau n'est stocké, et l'historique existant apparaît dès la première ouverture.
- **Elo** : l'estimation de D-019 refaite après chaque partie, avec sa fourchette à 90 %. L'axe compte les parties, pas les
  jours : plusieurs parties le même soir se superposeraient.
- **Par type** : moments critiques par partie, taxonomie D-001. Les 20 dernières parties analysées au plus (fenêtre de
  D-013), comparées au même nombre juste avant, à partir de 10 parties. « En baisse » ou « en hausse » n'est écrit que si
  l'écart dépasse le hasard (90 %, comptes de Poisson) ; sinon « pas de changement net ».
- **Par phase** : erreurs pour 100 coups joués dans la phase, car une finale est plus rare qu'une ouverture. Phases selon
  les seuils de D-006 : finale à 13 points de pièces ou moins par camp, sinon ouverture jusqu'au 10e coup, sinon milieu.
  En dessous de 20 coups dans une phase, aucun taux.
- Les parties contre le coach et les parties importées comptent ensemble ; les positions d'entraînement, non.
- C'est un historique. Le classement de ce qu'il faut travailler maintenant reste dans `training.js` (D-027).

**Limite.** Un bilan garde les 4 erreurs les plus graves d'une partie : au-delà, les comptes par type et par phase sont
sous-estimés. Le nombre de gaffes par partie, lui, est complet.

---

## D-029 — Finales à jouer contre Stockfish (2026-12-27, demande de l'utilisateur)

**Demande.** Gagner ou tenir des positions clés contre l'ordinateur : mats de base, pions, tours.

**Choix.**
- 23 finales (`learn/endgames.py`), de « Mater avec deux tours » au mat fou et cavalier. Chacune a une méthode en trois
  points et deux à quatre positions. L'essai suivant change de position, puis passe au miroir gauche-droite : on apprend
  l'idée, pas une suite de coups.
- **La faute est annoncée tout de suite.** Après chaque coup, Stockfish dit si le gain ou la nulle tient encore
  (`app/js/endgames.js`). Sinon, le joueur reprend son coup, voit le bon ou s'arrête. Deux recherches, la seconde plus
  longue, doivent être d'accord avant d'annoncer une faute. Un pat ou une triple répétition se reprend de la même façon.
- **L'adversaire tend des pièges quand il faut tenir.** Dans une position nulle, tous les coups se valent pour Stockfish, et
  il répétait la position : la nulle tombait toute seule. Il évite maintenant les positions déjà vues et choisit, parmi cinq
  coups équivalents, celui où le plus de réponses perdent.
- **Fin anticipée** : une finale de pions ou de tours s'arrête dès qu'il ne reste qu'un mat de base, qui a sa propre finale.
- Acquise si elle est réussie sans reprise, révisions selon la règle de D-018. Avec reprise, elle compte pour moitié.
- Tout se déduit des parties enregistrées dans `games` : aucun nouveau magasin. Les huit positions déjà proposées dans les
  leçons suivent ces règles, et comptent dans les deux endroits. Appli autonome seulement, hors Elo.

**Mesure.** Le moteur de l'appli a jugé 1 473 positions tirées de parties simulées, avec des fautes au hasard. Sur les 970
de quatre pièces au plus, comparées aux tables de finales Syzygy (vérité exacte), et sur les 503 autres, comparées à
Stockfish 17.1 plus profond : aucun désaccord. Contrôle du contenu : `python -m chesscoach.learn.endgames`.

**Limite.** Les temps de réponse n'ont été mesurés que sur un ordinateur : environ 0,4 seconde par réponse quand il faut
tenir, 20 millisecondes pour juger un coup. Les recherches sont plafonnées, mais un téléphone sera plus lent.

---

## D-030 — Cours d'après le Bréviaire de Tartakover (2026-12-27, demande de l'utilisateur)

**Demande.** Ajouter le contenu du *Bréviaire des échecs* (Stock, 1934) dans l'appli.

**Contrainte.** Le livre reste protégé aux États-Unis jusqu'à fin 2029, même une fois libre en France (D-022), et le dépôt
est public. Son texte n'est donc pas recopié. Il n'a pas été lu non plus : seuls quelques passages ont pu être vérifiés,
avec leur page, dans les *Chess Notes* d'Edward Winter.

**Choix.**
- **Sept leçons, huit parties** (`learn/tartakover.py`) : roquer, f7, gambit, menacer, ne pas tout prendre, plan, finale. Le
  choix des thèmes est celui de ChessCoach, pas le plan du livre.
- **Chaque leçon dit ce qui vient du livre** (`book`) : une citation courte avec sa page, une partie qui s'y trouve, ou
  « aucun passage vérifié ». Un test l'exige.

| Leçon | Vérifié dans le livre |
|---|---|
| Roquer | maxime latine, p. 83 de l'édition anglaise (1937) ; p. 108 en français, d'après Winter |
| f7 | von Holzhausen – Tarrasch, p. 108-109, avec une fin que Winter montre fausse (C.N. 6382) |
| Gambit | Kesten – Tritch, p. 95-96 de l'édition anglaise seulement (C.N. 9196) |
| Menacer | la menace plus forte que l'exécution, p. 229 de l'édition anglaise (C.N. 4328) |
| Plan | « mieux vaut un plan douteux que pas de plan du tout », p. 65 (C.N. 9179) |
| Ne pas tout prendre, finale | rien : parties de Tartakover |

- **Même règle que D-023** : Stockfish contrôle chaque coup demandé et s'affiche à côté du coup joué. `strategy.Course`
  porte les deux cours ; `python -m chesscoach.learn.tartakover` refait les faits en 30 secondes.
- **Parties** : Maróczy recoupée entre deux sources, qui ne diffèrent qu'au 32e coup, hors de la leçon. Von Holzhausen et
  Kesten viennent de Winter. Les cinq autres viennent d'une seule source (Exeter Chess Club ou Wikipédia en français).
- Appli autonome seulement ; passages dans `runs` sous `ta:…`.

**À reprendre** si l'utilisateur fournit des pages du livre : suivre son plan et ses exemples, toujours sans copier ses
phrases.

---

## D-031 — « Mon livre » : les pages du joueur, sur son téléphone (2026-12-28, demande de l'utilisateur)

**Demande.** L'utilisateur possède le *Bréviaire* et veut son contenu dans l'appli. D-030 explique pourquoi il ne peut pas
être publié ici ; ses propres pages, gardées sur son téléphone, ne sont pas publiées.

**Choix.**
- `app/js/book.js`, `views/book.js` : des photos de pages, réduites à 2000 pixels, numérotées toutes seules à partir de la
  première. N'importe quel livre convient. Aucune page n'est envoyée.
- **Un échiquier libre sous la page** : les deux camps jouent, on revient en arrière, on recopie un diagramme, et
  Stockfish donne son avis sur la position. Chaque page garde ses coups.
- **Base IndexedDB à part** (`chesscoach-book`) : ni la structure de la base existante ni la sauvegarde ne changent. Les
  pages n'entrent pas dans la sauvegarde, qui deviendrait énorme et peut être partagée ; l'appli le dit.
- Écartés pour l'instant : lire le texte ou les diagrammes automatiquement (fiabilité non mesurée sur un vieux livre), et
  les fichiers PDF, qui demandent d'embarquer un lecteur.

**Limite.** Testé avec des pages fabriquées, sur un téléphone simulé, pas avec de vraies photos du livre.
