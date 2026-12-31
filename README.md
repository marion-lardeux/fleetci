
| Étape | Commandes principales |
|---|---|
| 1 Cadrage | `make doctor`, `docker run --rm hello-world`, `git init` |
| 2 App et image (TP3) | `make test`, `make sizes`, `make latency-native`, `make latency-container` |
| 3 Flotte locale (TP4/TP5) | `make fleet`, `make load` |
| 4 CI | `./scripts/install-tools.sh`, `make ci-local V=v1`, `.github/workflows/ci.yml` |

Fichiers : `app/app.js` (Express, `/health`, `FAULT=none|error|slow|leak|crash`), `app/Dockerfile` (alpine) et `app/Dockerfile.ubuntu` (TP3, comparaison de tailles),
`compose.yaml` (registre + 3 nœuds + injecteur TP5), `injector/` (TP5), `bench/latency.js` (TP3 : moyenne, p95, p99), `scripts/` (CI locale, outils).


# FleetCI — CI/CD pour une flotte Edge (Projet Cloud, sujet 2)

> Projet du cours Cloud (Edge, automatisation et observabilité). Sujet choisi : **FleetCI**.
> Pipeline visé : **commit → tests → build amd64/arm64 → SBOM / scan / signature → canary → déploiement flotte → rollback automatique → réconciliation d'un nœud reconnecté.**

- **Équipe :** _Marion Lardeux, Aurore Le Manac'h, Killian Mevel, Alexandre Panaget_
- **Date limite :** _à compléter_
- **Livrables :** code source et historique Git, script de déploiement automatisé, README de redéploiement, rapport technique, vidéo de présentation, démo live sur les IP fournies.

---

## 1. Où en est-on ?

| # | Étape | TP / outils | Statut |
|---|---|---|---|
| 1 | Cadrage : WSL2 + Docker + dépôt Git | — | Fait |
| 2 | Application et image | TP3 (Express, Dockerfile, percentiles) | Fait |
| 3 | Flotte locale (registre + 3 nœuds) | TP4 (réseaux), TP5 (compose, injecteur) | Fait |
| 4 | CI : tests, multi-arch, SBOM, scan, signature | hors TP (Syft, Trivy, Cosign, buildx) | Fait en local, workflow GitHub non testé |
| 5 | Orchestrateur : canary, budgets, rollback | TP6 (`customOrc`) | A faire |
| 6 | Résilience : mode déconnecté, file locale, déduplication, réconciliation | — | A faire |
| 7 | Sécurité : secrets hors images, identité des nœuds, images vérifiées | — | A faire |
| 8 | Observabilité : métriques, logs, chronologie des incidents | TP5 (affichage console), Prometheus/Grafana (hors TP) | A faire |
| 9 | Mesures : protocole, ≥ 5 répétitions, percentiles, perturbations | TP1 (`wrk2`), TP2/TP3 (répétitions, percentiles) | A faire |
| 10 | Redéploiement automatisé sur machine vierge | script + IaC (Ansible optionnel) | A faire |
| 11 | Démo, vidéo, rapport, bonus énergie | — | A faire |

### Détail des étapes restantes

| # | À réaliser | Critère de fin |
|---|---|---|
| 5 | Un orchestrateur qui décide quelle version tourne sur quel nœud : déploiement **canary** sur 1 nœud, évaluation de budgets (taux d'erreur, p99, mémoire) pendant une fenêtre d'observation, **promotion** à toute la flotte ou **rollback automatique**. Reprend les idées du TP6 : heartbeats, état bon/faible selon un seuil, `--update` avec mesure de durée, `--monitor` (CPU/mémoire). | La démo en 5 étapes de l'énoncé tourne : déployer, introduire une version défaillante (`FAULT=error`), détecter, arrêter le rollout puis rollback, réconcilier |
| 6 | Un nœud coupé du WAN **continue de servir** ; ses rapports sont mis en file locale puis **rejoués sans doublon** à la reconnexion ; le nœud rattrape la version désirée. | Un nœud coupé pendant un rollout converge après reconnexion, sans perte ni doublon |
| 7 | Jetons ou identités par nœud, secrets montés à l'exécution (jamais dans l'image ni dans Git), moindre privilège (déjà : `read_only`, `cap_drop ALL`, `no-new-privileges`), **vérification de la signature Cosign avant de lancer une image**. | Une image non signée est refusée par un nœud |
| 8 | Métriques des nœuds et de l'orchestrateur, journal d'événements (release → violation → rollback → convergence), tableau de bord relié aux budgets. | Une violation est visible dans la chronologie et sur un graphe |
| 9 | Protocole écrit ; scénarios : nominal, version défaillante (`error`, `slow`, `leak`), nœud hors ligne, `tc netem` (100 ms + 1 % de pertes), débit limité. Indicateurs de l'énoncé : commit→déploiement, taux de succès, indisponibilité/nœud, temps de rollback, octets téléchargés, p99 pendant le rollout. | Tableaux avec moyenne ± intervalle de confiance et percentiles, données brutes versionnées |
| 10 | Un script **idempotent** : installe Docker si absent, copie le projet, lance la flotte, depuis une machine vierge, en quelques minutes. Plan B sans internet : `docker save` / `docker load`. | Chronométré sur une VM neuve |
| 11 | Démo live, vidéo (design + démo), rapport (architecture, modèle de menace, protocole, limites), puis bonus énergie si p99, fiabilité et qualité ne se dégradent pas. | Répétition complète de la démo, 3 fois |

### Points à décider ou à faire (hors code)

- [ ] Choisir le **langage de l'orchestrateur** (proposition : Node.js, comme l'app du TP3 et l'injecteur du TP5)
- [] Avancer le projet par rapport à la date limite de rendu
- [ ] Écrire au prof : OS et architecture des machines, Docker déjà installé ?, accès internet, `sudo`, accès ssh, ports ouverts, date d'essai
- [ ] Faire passer `docker run --rm hello-world` pour chaque membre

---

## 2. Structure du dépôt

```
.
├── app/                    Application témoin (Express, port 3000)
│   ├── app.js              GET /, /health, /metrics ; FAULT=none|error|slow|leak|crash
│   ├── Dockerfile          Image de déploiement (node:alpine, 2 étapes, non-root)
│   ├── Dockerfile.ubuntu   Version du TP3 (ubuntu + apt), uniquement pour comparer les tailles
│   └── test/app.test.js    Tests unitaires + test de temps (p99 < 50 ms)
├── injector/               Injecteur de charge du TP5 (1000 requêtes / 5 s, moyenne, p95, p99)
├── bench/latency.js        Latence sur N requêtes (TP3) : moyenne, p95, p99 + CSV
├── compose.yaml            Registre + 3 nœuds + injecteur (réseaux wan / edge)
├── scripts/
│   ├── doctor.sh           Vérifie l'environnement
│   ├── sizes.sh            Taille d'image ubuntu vs alpine
│   ├── install-tools.sh    Installe Syft, Trivy, Cosign dans ~/.local/bin
│   └── ci-local.sh         CI locale en 7 sections
├── results/                Données brutes (CSV, SBOM, rapport Trivy)
└── Makefile                Toutes les commandes (make help)
```

---

## 3. Commandes réalisées, étape par étape

Toutes les commandes se tapent dans le terminal **Ubuntu (WSL2)**, dans `~/fleetci`, sauf mention «PowerShell» si utilisation de Docker sur WSL. Les commandes sont à adapter sur une distribution Linux.

### Étape 1 — Cadrage

**Installer les outils et récupérer le projet :**
```bash
sudo apt update && sudo apt install -y nodejs npm python3 make git unzip curl
cd ~
cp "/mnt/c/Users/<utilisateur>/Downloads/fleetci.zip" ~/
unzip fleetci.zip
mv fleetci2 fleetci
cd fleetci && ls
```
Le dernier `ls` doit afficher : `Makefile  README.md  app  bench  compose.yaml  injector  results  scripts`.

**Vérifications de l'application :**
```bash
make doctor
docker run --rm hello-world
```

### Étape 2 — Application et image (TP3)

```bash
make test                                   # 6 tests, dont le test de temps
```

**Application en natif, puis mesure de latence (deux terminaux) :**
```bash
cd ~/fleetci/app && node app.js             # terminal 1
curl 127.0.0.1:3000 ; curl 127.0.0.1:3000/health      # terminal 2
make latency-native                         # 1000 requêtes -> results/latency-native.csv
```

**Application dans un conteneur, puis mesure :**
```bash
make build V=v1
docker run --rm -p 3000:3000 localhost:5000/fleetapp:v1     # terminal 1
make latency-container                                       # terminal 2
```

**Version défaillante :**
```bash
IMG=localhost:5000/fleetapp:v1
docker run --rm -p 3000:3000 -e FAULT=error $IMG            # terminal 1
for i in 1 2 3 4 5 6 7 8; do curl -s -o /dev/null -w "%{http_code} " 127.0.0.1:3000; done; echo     # terminal 2
# autres fautes : -e FAULT=slow  (+400 ms), -e FAULT=leak (mémoire), -e FAULT=crash (arrêt après 2 s)
```

**Tailles d'image :**
```bash
make sizes
docker history localhost:5000/fleetapp:v1
```

### Étape 3 — Flotte locale (TP4, TP5)

```bash
make fleet                                  # registre, build + push de v1, puis 3 nœuds
curl localhost:3001 ; curl localhost:3002 ; curl localhost:3003
make load                                   # injecteur du TP5, Ctrl-C pour arrêter
make down
```

### Étape 4 — CI

```bash
./scripts/install-tools.sh                  # Syft, Trivy, Cosign dans ~/.local/bin
echo 'export PATH=$HOME/.local/bin:$PATH' >> ~/.bashrc && source ~/.bashrc
docker run --privileged --rm tonistiigi/binfmt --install all     # QEMU pour construire l'arm64
make registry
make ci-local V=v1
cosign verify --key secrets/cosign.pub --allow-insecure-registry localhost:5000/fleetapp:v1 >/dev/null && echo "signature valide"
```
`make ci-local` enchaîne : (1) tests → (2) build → (3) build amd64 + arm64 (archive OCI) → (4) SBOM (SPDX) → (5) scan Trivy (**bloque** sur HIGH/CRITICAL corrigeables) → (6) push → (7) signature Cosign puis vérification.

---

## 4. Résultats obtenus (machine de développement, Docker Desktop + WSL2)

| Mesure | Résultat |
|---|---|
| Tests | 6/6 (dont p99 < 50 ms) |
| Latence en natif (1000 requêtes en série) | moyenne 0,99 ms, p95 1,41 ms, p99 2,69 ms, max 6,32 ms |
| Latence dans un conteneur (idem) | moyenne 1,27 ms, p95 1,75 ms, p99 2,38 ms, max 6,73 ms |
| `FAULT=error` (8 requêtes) | `200 500 200 200 500 200 500 500` → environ 50 % d'erreurs |
| Taille d'image `ubuntu` / `alpine` | 665 Mo / 199 Mo avant durcissement, 211 Mo après |
| Injecteur TP5 sur les 3 nœuds (1000 req. / 5 s, 50 en parallèle) | moyenne 40–45 ms, p95 93–114 ms, p99 120–173 ms, 0 erreur |
| Scan Trivy, 1ʳᵉ version de l'image | 20 HIGH (paquets Alpine) + 38 (36 HIGH, 2 CRITICAL) dans npm embarqué → CI bloquée |
| Scan Trivy, après correctif | aucun HIGH/CRITICAL corrigeable → CI complète, image signée et vérifiée |

Ces mesures sont des **mesures uniques**, utiles comme ordre de grandeur. Les mesures du rapport devront être répétées au moins 5 fois, avec intervalle de confiance.

---

## 5. Décisions techniques et enseignements

- **Express + `app.js` + Dockerfile node** : même squelette que le TP3. L'image de déploiement est en `node:alpine` (3,2 fois plus petite que la version ubuntu).
- **Versions défaillantes dans l'image** : `FAULT` est figé à la construction (`--build-arg`), donc une version défaillante est une vraie image distincte, publiable et signable. `/health` répond toujours `ok` : une version qui renvoie des 500 passe la sonde de vivacité, et seul un contrôle des budgets en canary la détecte.
- **Arrêt propre** : `node` est PID 1 dans le conteneur et le noyau ignore les signaux sans gestionnaire. L'app et l'injecteur écoutent `SIGTERM` et `SIGINT`, sinon `Ctrl-C` ne les arrête pas et le port reste occupé.
- **Durcissement de l'image** : le scan a trouvé 20 vulnérabilités Alpine (corrigées par `apk upgrade`) et 38 vulnérabilités qui venaient **de npm lui-même**, embarqué dans l'image de base et inutile à l'exécution. Elles sont masquées par `rm -rf` dans le Dockerfile. Limite : une couche Docker n'est jamais « vidée », donc l'image n'est pas plus petite (`docker history` : la couche `apk upgrade && rm` ajoute 8,61 Mo, la couche de base de 130 Mo garde npm). Un vrai gain de taille demandera de changer la construction de l'image (piste pour l'indicateur « octets téléchargés »).
- **Budgets** : les latences sous charge (p99 de 120 à 173 ms) sont bien supérieures à celles de la mesure en série (p99 ≈ 2 ms). Les seuils de p99 de l'orchestrateur devront être calibrés sur une mesure de référence **faite sous la charge de l'injecteur**.
- **Nœuds limités** : 0,5 CPU et 256 Mo par nœud, système de fichiers en lecture seule, toutes les capacités Linux retirées.

---

## 6. Commandes de référence (`make help`)

| Commande | Effet |
|---|---|
| `make doctor` | Vérifie WSL, Docker, Node, fins de ligne |
| `make test` | Tests unitaires et test de temps |
| `make sizes` | Tailles d'image ubuntu / alpine |
| `make latency-native` / `make latency-container` | Latence sur 1000 requêtes + CSV |
| `make build V=v2-bad FAULT=error` | Construit une version (éventuellement défaillante) |
| `make registry` / `make push V=…` | Démarre le registre / pousse une image |
| `make fleet` | Registre + image + 3 nœuds |
| `make load` | Injecteur de charge du TP5 |
| `make ci-local V=…` | Pipeline CI complet en local |
| `make down` / `make clean` | Arrête la flotte / supprime aussi les volumes |

Variables : `V` (version), `FAULT` (`none`, `error`, `slow`, `leak`, `crash`), `REG` (registre, `localhost:5000` par défaut).

---

## 7. Limites

- Les nœuds sont des conteneurs sur une seule machine ; le WAN sera simulé par des réseaux Docker coupés ou dégradés. Le comportement sur plusieurs machines (IP du prof) reste à valider.
- Le nœud arm64 n'est construit qu'en archive OCI (émulation QEMU) ; il n'est pas encore exécuté.
- Les nœuds de `compose.yaml` sont **statiques** : c'est l'orchestrateur de l'étape 5 qui décidera des versions.