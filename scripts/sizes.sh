#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
docker build -q -f app/Dockerfile.ubuntu -t myapp-ubuntu app >/dev/null
docker build -q -f app/Dockerfile        -t myapp-alpine app >/dev/null
docker images --format 'table {{.Repository}}\t{{.Tag}}\t{{.Size}}' | grep -E 'REPOSITORY|myapp-(ubuntu|alpine)'
