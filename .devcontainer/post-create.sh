#!/usr/bin/env bash
# Runs once when the devcontainer is created.
set -euo pipefail

dotnet restore BloomWorkoutTracker.slnx
dotnet tool install --global dotnet-ef || true

# gitleaks for the pre-commit secret scan (pinned release from GitHub).
GITLEAKS_VERSION=8.28.0
curl -sSfL "https://github.com/gitleaks/gitleaks/releases/download/v${GITLEAKS_VERSION}/gitleaks_${GITLEAKS_VERSION}_linux_x64.tar.gz" \
  | sudo tar -xz -C /usr/local/bin gitleaks

# Frontend dependencies; installing lefthook here also installs the git hooks.
cd frontend/bloom
npm ci
npx playwright install --with-deps chromium
