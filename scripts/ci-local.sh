#!/usr/bin/env bash
# Pipeline de CI exécuté en local :
#   tests -> build -> build multi-arch -> SBOM -> scan -> push -> signature
# usage : V=v1 [FAULT=error] ./scripts/ci-local.sh
set -euo pipefail
cd "$(dirname "$0")/.."
V="${V:-v1}"; FAULT="${FAULT:-none}"; REG="${REG:-localhost:5000}"; IMG="$REG/fleetapp:$V"
mkdir -p results
have(){ command -v "$1" >/dev/null 2>&1; }

echo "== 1/7 tests unitaires + test de temps"; (cd app && npm ci --silent && npm test --silent)
echo "== 2/7 build ($IMG, FAULT=$FAULT)"
docker build -q -t "$IMG" --build-arg APP_VERSION="$V" --build-arg FAULT="$FAULT" app
echo "== 3/7 build multi-architecture (amd64 + arm64, exporté en archive OCI)"
if docker buildx version >/dev/null 2>&1; then
  docker buildx inspect fleet >/dev/null 2>&1 || docker buildx create --name fleet --driver docker-container >/dev/null
  docker buildx build --builder fleet --platform linux/amd64,linux/arm64 --build-arg APP_VERSION="$V" --build-arg FAULT="$FAULT" \
    --output "type=oci,dest=results/fleetapp-$V.oci.tar" app 2>&1 | tail -3 \
    || echo "  (échec : activer QEMU avec  docker run --privileged --rm tonistiigi/binfmt --install all)"
else echo "  buildx absent : ignoré"; fi
echo "== 4/7 SBOM (SPDX)"
have syft && syft "docker:$IMG" -o "spdx-json=results/sbom-$V.spdx.json" -q && echo "  -> results/sbom-$V.spdx.json" || echo "  syft absent (./scripts/install-tools.sh)"
echo "== 5/7 scan de vulnérabilités (bloque sur HIGH/CRITICAL corrigeables)"
if have trivy; then
  if trivy image --quiet --severity HIGH,CRITICAL --ignore-unfixed --exit-code 1 "$IMG" > "results/trivy-$V.txt" 2>&1; then
    echo "  aucun HIGH/CRITICAL corrigeable"
  else
    echo "  ECHEC DU SCAN : $(grep -h '^Total:' "results/trivy-$V.txt" | tr '\n' ' ')"
    echo "  rapport complet : results/trivy-$V.txt"
    exit 1
  fi
else echo "  trivy absent (./scripts/install-tools.sh)"; fi
echo "== 6/7 push vers le registre ($REG)"
docker push -q "$IMG" >/dev/null && echo "  poussé"
echo "== 7/7 signature (cosign, clé locale dans secrets/)"
if have cosign; then
  mkdir -p secrets
  [ -f secrets/cosign.key ] || (cd secrets && COSIGN_PASSWORD="" cosign generate-key-pair >/dev/null && echo "  clés générées dans secrets/")
  COSIGN_PASSWORD="" cosign sign --yes --key secrets/cosign.key --allow-insecure-registry "$IMG" 2>&1 | tail -2 \
    && COSIGN_PASSWORD="" cosign verify --key secrets/cosign.pub --allow-insecure-registry "$IMG" >/dev/null 2>&1 && echo "  signature vérifiée" \
    || echo "  (options cosign variables selon la version : voir 'cosign sign --help')"
else echo "  cosign absent (./scripts/install-tools.sh)"; fi
echo "CI locale terminée pour $IMG"
