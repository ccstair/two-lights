#!/bin/bash
# Publishes this folder to Cloudflare Pages as the project lantern-ship (https://lantern-ship.pages.dev opens the game).
# First run: logs you in to Cloudflare and creates the project (--force keeps it on classic Pages, like the Stair Design site). Later runs: just redeploy. GitHub Pages is untouched.
set -e
cd "$(dirname "$0")"
PROJECT="lantern-ship"
# the version in deploy/package-lock.json, and nothing newer
npm ci --prefix deploy --silent
W="deploy/node_modules/.bin/wrangler"
$W whoami 2>/dev/null | grep -q "associated with" || $W login
$W pages project list 2>/dev/null | grep -q " $PROJECT " || $W pages project create "$PROJECT" --production-branch main --force
OUT=$(mktemp -d)
rsync -a --exclude .git --exclude .wrangler --exclude .gitignore --exclude '*.sh' --exclude screenshot.jpg --exclude .DS_Store \
  --exclude /acceptance --exclude /docs --exclude /.github --exclude /AGENTS.md --exclude /CLAUDE.md --exclude /GEMINI.md --exclude /GLOSSARY.md --exclude /deploy --exclude /examples --exclude node_modules --exclude /vendor/README.md --exclude /vendor/SHA256SUMS ./ "$OUT/"
$W pages deploy "$OUT" --project-name "$PROJECT" --branch main --commit-dirty=true --force
rm -rf "$OUT"
