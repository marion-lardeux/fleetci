#!/usr/bin/env bash
# Vérifie que chaque action GitHub citée dans .github/workflows/*.yml existe (tag ou branche), SANS lancer la CI.
set -u
cd "$(dirname "$0")/.."
bad=0
refs=$(grep -hoE 'uses: *[A-Za-z0-9_.-]+/[A-Za-z0-9_./-]+@[^ ]+' .github/workflows/*.yml | sed -E 's/uses: *//' | sort -u)
[ -z "$refs" ] && { echo "aucune action trouvée"; exit 1; }
for r in $refs; do
  repo=$(echo "${r%@*}" | cut -d/ -f1,2); ref="${r#*@}"
  if git ls-remote --exit-code "https://github.com/$repo" "refs/tags/$ref" "refs/heads/$ref" >/dev/null 2>&1; then
    printf '  [ok] %s\n' "$r"
  else
    printf '  [!!] %s : référence introuvable\n' "$r"; bad=1
  fi
done
exit $bad
