#!/usr/bin/env bash
# Installe Syft (SBOM), Trivy (scan) et Cosign (signature) dans ~/.local/bin, sans sudo.
set -euo pipefail
BIN="$HOME/.local/bin"; mkdir -p "$BIN"; export PATH="$BIN:$PATH"
case "$(uname -m)" in x86_64) ARCH=amd64;; aarch64|arm64) ARCH=arm64;; *) echo "architecture inconnue"; exit 1;; esac
command -v syft  >/dev/null || curl -sSfL https://raw.githubusercontent.com/anchore/syft/main/install.sh | sh -s -- -b "$BIN"
command -v trivy >/dev/null || curl -sfL https://raw.githubusercontent.com/aquasecurity/trivy/main/contrib/install.sh | sh -s -- -b "$BIN"
command -v cosign >/dev/null || { curl -sSfL -o "$BIN/cosign" "https://github.com/sigstore/cosign/releases/latest/download/cosign-linux-$ARCH" && chmod +x "$BIN/cosign"; }
echo "installés dans $BIN (ajoute-le au PATH : echo 'export PATH=\$HOME/.local/bin:\$PATH' >> ~/.bashrc)"
syft version | head -2; trivy --version | head -1; cosign version 2>/dev/null | grep -i gitversion
