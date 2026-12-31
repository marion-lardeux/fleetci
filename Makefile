# Commandes des étapes 1 à 4.  V = version, FAULT = none|error|slow|leak|crash
V ?= v1
FAULT ?= none
REG ?= localhost:5000
.PHONY: help doctor deps test sizes latency-native latency-container build registry push fleet load ci-local down clean
help:
	@awk -F':.*## ' '/^[a-z-]+:.*##/ {printf "%-18s %s\n", $$1, $$2}' Makefile
doctor:                 ## vérifie l'environnement (WSL, Docker, Node, fins de ligne)
	./scripts/doctor.sh
deps:
	cd app && npm ci
test: deps              ## étape 2/4 : tests unitaires + test de temps
	cd app && npm test
sizes:                  ## étape 2 : taille d'image ubuntu vs alpine (TP3)
	./scripts/sizes.sh
latency-native:         ## étape 2 : latence de l'app lancée à la main (node app/app.js)
	node bench/latency.js http://127.0.0.1:3000/ 1000 --csv results/latency-native.csv
latency-container:      ## étape 2 : latence de l'app dans un conteneur (docker run -p 3000:3000 ...)
	node bench/latency.js http://127.0.0.1:3000/ 1000 --csv results/latency-container.csv
build:                  ## construit l'image  (make build V=v2-bad FAULT=error)
	docker build -t $(REG)/fleetapp:$(V) --build-arg APP_VERSION=$(V) --build-arg FAULT=$(FAULT) app
registry:               ## étape 3 : démarre le registre local
	docker compose up -d registry
push: build             ## étape 3 : pousse l'image dans le registre
	docker push $(REG)/fleetapp:$(V)
fleet:                  ## étape 3 : registre + image v1 + 3 nœuds
	$(MAKE) registry
	$(MAKE) push V=$(V)
	VERSION=$(V) docker compose up -d node-1 node-2 node-3
	@docker compose ps
load:                   ## étape 3 : injecteur du TP5 (Ctrl-C pour arrêter)
	docker compose --profile load up --build injector
ci-local:               ## étape 4 : tests, build, multi-arch, SBOM, scan, push, signature
	V=$(V) FAULT=$(FAULT) ./scripts/ci-local.sh
down:
	docker compose down
clean:
	docker compose down -v
