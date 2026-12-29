#!/bin/bash
# Publishes this folder to Cloudflare Pages as the project two-lights (https://two-lights.pages.dev, the game at /ship/).
# First run: logs you in to Cloudflare and creates the project. Later runs: just redeploy. GitHub Pages is untouched.
set -e
cd "$(dirname "$0")"
PROJECT="two-lights"
W="npx -y wrangler@4"
$W whoami 2>/dev/null | grep -q "associated with" || $W login
$W pages project list 2>/dev/null | grep -q " $PROJECT " || $W pages project create "$PROJECT" --production-branch main
OUT=$(mktemp -d)
rsync -a --exclude .git --exclude '*.sh' --exclude screenshot.jpg --exclude .DS_Store ./ "$OUT/"
$W pages deploy "$OUT" --project-name "$PROJECT" --branch main --commit-dirty=true
rm -rf "$OUT"
