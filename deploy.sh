#!/bin/sh
# Publish this folder to GitHub Pages as a public repo named two-lights (needs the gh CLI, logged in).
set -e
cd "$(dirname "$0")"
REPO="two-lights"
if [ ! -d .git ]; then
  git init -q -b main
fi
git add -A
git -c user.name="${GIT_AUTHOR_NAME:-$(git config user.name || echo two-lights)}" commit -q -m "Two Lights" || true
if ! gh repo view "$REPO" >/dev/null 2>&1; then
  gh repo create "$REPO" --public --source=. --remote=origin --push --description "Two Lights: a tiny co-op game for two phones"
else
  git remote get-url origin >/dev/null 2>&1 || git remote add origin "$(gh repo view "$REPO" --json url -q .url).git"
  git push -u origin main
fi
OWNER=$(gh api user -q .login)
gh api -X POST "repos/$OWNER/$REPO/pages" -f 'source[branch]=main' -f 'source[path]=/' >/dev/null 2>&1 || true
echo "Published. It takes a minute to go live at: https://$OWNER.github.io/$REPO/"
