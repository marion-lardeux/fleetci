#!/usr/bin/env bash
# Vérifie l'environnement avant de lancer le projet (utile sous WSL2 + Docker Desktop).
cd "$(dirname "$0")/.."
ok(){ printf "  [ok] %s\n" "$1"; }; ko(){ printf "  [!!] %s\n" "$1"; bad=1; }
bad=0
echo "Environnement :"
case "$PWD" in /mnt/*) ko "dossier sous /mnt/... (système Windows) : copie le projet dans ~/ (plus rapide, droits corrects)";; *) ok "dossier Linux ($PWD)";; esac
command -v node >/dev/null && [ "$(node -p 'process.versions.node.split(".")[0]')" -ge 18 ] && ok "node $(node -v)" || ko "node >= 18 requis"
command -v python3 >/dev/null && ok "$(python3 --version)" || ko "python3 manquant"
command -v make >/dev/null && ok "make" || ko "make manquant (sudo apt install make)"
if command -v docker >/dev/null; then
  if docker version --format '{{.Server.Version}}' >/dev/null 2>&1; then ok "docker (serveur $(docker version --format '{{.Server.Version}}'))"
  else ko "docker installé mais le moteur ne répond pas : lancer Docker Desktop et activer l'intégration WSL"; fi
  docker compose version >/dev/null 2>&1 && ok "docker compose" || ko "docker compose manquant"
else ko "docker absent : seuls make test et la mesure de latence native sont possibles"; fi
grep -rIl $'\r' Makefile scripts chaos 2>/dev/null | head -3 | while read -r f; do ko "fins de ligne Windows (CRLF) dans $f : dos2unix $f"; done
[ -d app/node_modules ] && ok "dépendances de l'app installées" || echo "  [..] dépendances non installées : make deps"
exit $bad
