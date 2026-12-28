#!/usr/bin/env bash
# Publish Shelf Dost to the public GitHub repo sushant7631/shelf-dost.
#
#   bash scripts/publish_github.sh             # dry run (default): show what would happen; changes nothing
#   bash scripts/publish_github.sh --execute --confirm-push   # create the public repo (if needed) and push main, only after Sushant approves
#
# Needs: git, GitHub CLI (gh) logged in as sushant7631 (run: gh auth login).
# The script refuses to continue if a secret-looking file is tracked or staged.
set -euo pipefail

REPO="sushant7631/shelf-dost"
OWNER="sushant7631"
DRYFLAG=0; EXEC=0; CONFIRM=0
for a in "$@"; do
  case "$a" in
    --dry-run) DRYFLAG=1 ;;
    --execute) EXEC=1 ;;
    --confirm-push) CONFIRM=1 ;;
    -h|--help) sed -n '2,9p' "$0"; exit 0 ;;
    *) echo "Unknown option: $a" >&2; exit 2 ;;
  esac
done
if [ "$EXEC" = 1 ] || [ "$CONFIRM" = 1 ]; then
  if [ "$DRYFLAG" = 1 ] || [ "$EXEC" != 1 ] || [ "$CONFIRM" != 1 ]; then
    echo "Refusing to publish: use exactly --execute --confirm-push after Sushant approves." >&2
    exit 2
  fi
  DRY_RUN=0
else
  DRY_RUN=1
fi

cd "$(dirname "$0")/.."

say() { printf '%s\n' "$*"; }
run() {
  if [ "$DRY_RUN" = 1 ]; then say "  [dry-run] would run: $*"; else say "  running: $*"; "$@"; fi
}

say "Shelf Dost -> GitHub publish ($REPO)"
[ "$DRY_RUN" = 1 ] && say "Mode: DRY RUN (nothing will be created or pushed)"

# 1. Local repo on branch main
if [ ! -d .git ]; then
  say "No local git repo yet."
  run git init -b main
else
  branch="$(git symbolic-ref --short HEAD 2>/dev/null || echo main)"
  if [ "$branch" != "main" ]; then say "ERROR: current branch is '$branch', expected 'main'."; exit 1; fi
  if git rev-parse --verify -q HEAD >/dev/null; then say "Local git repo found on branch $branch ($(git rev-parse --short HEAD))."; else say "Local git repo found on branch $branch (no commits yet)."; fi
fi

# 2. Secret safety check
bad=""
if [ -d .git ]; then
  bad="$(git ls-files | grep -E '(^|/)\.env($|\.)|\.key$|\.pem$' | grep -v '^\.env\.example$' || true)"
  staged_bad="$(git diff --cached --name-only | grep -E '(^|/)\.env($|\.)|\.key$|\.pem$' | grep -v '^\.env\.example$' || true)"
  bad="$bad$staged_bad"
fi
if [ -n "$bad" ]; then say "ERROR: secret-looking files are tracked or staged:"; say "$bad"; exit 1; fi
say "Secret check: no .env / *.key / *.pem files tracked (OK)."
if [ -f .env ]; then
  if git check-ignore -q .env; then say "Local .env exists and is gitignored (OK)."; else say "ERROR: local .env exists but is NOT gitignored."; exit 1; fi
fi

# 3. Working tree clean
if [ -d .git ] && [ -n "$(git status --porcelain)" ]; then
  say "Note: there are uncommitted changes. Commit them before publishing:"
  git status --short | sed 's/^/    /'
  [ "$DRY_RUN" = 1 ] || { say "ERROR: commit or discard changes first."; exit 1; }
fi

# 4. GitHub CLI login
if ! command -v gh >/dev/null 2>&1; then say "ERROR: GitHub CLI (gh) is not installed."; exit 1; fi
if gh auth status >/dev/null 2>&1; then
  login="$(gh api user --jq .login 2>/dev/null || echo unknown)"
  say "GitHub CLI: logged in as $login."
  if [ "$login" != "$OWNER" ] && [ "$login" != "unknown" ]; then say "WARNING: logged in as $login, expected $OWNER."; fi
  LOGGED_IN=1
else
  LOGGED_IN=0
  say "GitHub CLI: NOT logged in. Run 'gh auth login' (choose GitHub.com, HTTPS, login with a browser) as $OWNER."
  if [ "$DRY_RUN" = 0 ]; then say "Stopping: cannot publish without gh login."; exit 1; fi
fi

# 5. Create repo if missing, then push main
exists=0
if [ "$LOGGED_IN" = 1 ] && gh repo view "$REPO" >/dev/null 2>&1; then exists=1; fi

if [ "$exists" = 1 ]; then
  say "Remote repo $REPO already exists."
  if git remote get-url origin >/dev/null 2>&1; then
    run git remote set-url origin "https://github.com/$REPO.git"
  else
    run git remote add origin "https://github.com/$REPO.git"
  fi
  run git push -u origin main
else
  say "Remote repo $REPO does not exist yet (or login is missing, so it cannot be checked)."
  run gh repo create "$REPO" --public --source=. --remote=origin --push --description "Shelf Dost: bilingual shelf-compliance copilot powered by NVIDIA Nemotron 3.5 Super VL on Nebius Token Factory"
fi

say ""
say "Repository URL: https://github.com/$REPO"
if [ "$DRY_RUN" = 1 ]; then
  say "Dry run finished. Nothing was created or pushed."
  [ "$LOGGED_IN" = 0 ] && say "Next: run 'gh auth login', then 'bash scripts/publish_github.sh --execute --confirm-push' after approval."
fi
exit 0
