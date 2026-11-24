#!/usr/bin/env bash
set -Eeuo pipefail

# Linux VPS only. Never replaces the server-wide Caddyfile.
# ./deploy.sh                 fetch main, build/verify, activate, restart webhook
# ./deploy.sh --from-commit SHA   deploy the candidate sent directly to sweden
# ./deploy.sh --rebuild-only  build committed HEAD, activate; no service restart
# ./deploy.sh --rollback      swap current and previous static releases
APP_DIR="${ATRANI_APP_DIR:-/srv/atraniru}"
BACKUP_ROOT="${ATRANI_BACKUP_DIR:-/srv/atraniru-backups}"
LOCK_FILE="${ATRANI_DEPLOY_LOCK:-/tmp/atraniru-deploy.lock}"
MODE="${1:-deploy}"
BUILD_DIR=""
PENDING_LINK=""
PREVIOUS_DIST=""
DIST_ACTIVATED=0

log() { printf '[deploy] %s %s\n' "$(date -u '+%Y-%m-%dT%H:%M:%SZ')" "$*"; }
die() { log "ERROR: $*"; exit 1; }

atomic_link() {
  local target="$1" name="$2"
  PENDING_LINK="$APP_DIR/.current-next.$$"
  ln -s "$target" "$PENDING_LINK" || return 1
  mv -Tf -- "$PENDING_LINK" "$APP_DIR/$name" || return 1
  PENDING_LINK=""
}

on_exit() {
  local exit_code=$?
  trap - EXIT
  if [[ -n "$PENDING_LINK" && "$PENDING_LINK" == "$APP_DIR/.current-next."* && -L "$PENDING_LINK" ]]; then
    rm -- "$PENDING_LINK"
    PENDING_LINK=""
  fi
  if [[ "$exit_code" -ne 0 && "$DIST_ACTIVATED" -eq 1 ]]; then
    log "Activation failed; restoring previous static release"
    if [[ -n "$PREVIOUS_DIST" && -d "$PREVIOUS_DIST" ]]; then
      atomic_link "$PREVIOUS_DIST" current || log "ERROR: restore current pointer manually"
    elif [[ -L "$APP_DIR/current" ]]; then
      rm -- "$APP_DIR/current"
    fi
  fi
  if [[ -n "$PENDING_LINK" && "$PENDING_LINK" == "$APP_DIR/.current-next."* && -L "$PENDING_LINK" ]]; then
    rm -- "$PENDING_LINK"
  fi
  if [[ -n "$BUILD_DIR" && "$BUILD_DIR" == "$APP_DIR/.deploy-build."* && -d "$BUILD_DIR" ]]; then
    rm -rf -- "$BUILD_DIR"
  fi
  exit "$exit_code"
}
trap on_exit EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

wait_for_webhook() {
  local attempt
  for attempt in {1..15}; do
    if curl --fail --silent --max-time 2 http://127.0.0.1:13103/webhook/health >/dev/null; then
      log "Webhook service is ready"
      return 0
    fi
    sleep 1
  done
  die "webhook service did not become ready within 15 attempts"
}

case "$MODE" in
  deploy) full_release=1 ;;
  --from-commit)
    [[ "$#" -eq 2 && "$2" =~ ^[a-f0-9]{40}$ ]] || die "--from-commit requires a full Git commit SHA"
    full_release=1 ;;
  --rebuild-only|--rollback) full_release=0 ;;
  *) die "Usage: $0 [--from-commit SHA|--rebuild-only|--rollback]" ;;
esac
command -v flock >/dev/null 2>&1 || die "flock is required (Linux VPS)"
exec 9>"$LOCK_FILE"
flock -n 9 || die "another deploy or rebuild is already running"
[[ -d "$APP_DIR/.git" ]] || die "repository not found at $APP_DIR"
cd "$APP_DIR"
[[ ! -e current || -L current ]] || die "current must be a symlink"
[[ ! -e previous || -L previous ]] || die "previous must be a symlink"

# Bootstrap without moving the old dist. Existing Caddy requests remain valid.
if [[ ! -L current && -s dist/index.html ]]; then
  atomic_link "$APP_DIR/dist" current
fi
if [[ -L current ]]; then
  PREVIOUS_DIST="$(readlink -f current)"
  [[ -s "$PREVIOUS_DIST/index.html" ]] || die "current release is unreadable"
fi

if [[ "$MODE" == "--rollback" ]]; then
  [[ -L previous ]] || die "no previous release available"
  rollback_target="$(readlink -f previous)"
  [[ -s "$rollback_target/index.html" && -s "$rollback_target/sitemap-index.xml" ]] || die "previous release is incomplete"
  [[ "$rollback_target" == "$BACKUP_ROOT/release-"* || "$rollback_target" == "$APP_DIR/dist" ]] || die "unexpected rollback target"
  DIST_ACTIVATED=1
  atomic_link "$rollback_target" current
  if [[ -n "$PREVIOUS_DIST" ]]; then atomic_link "$PREVIOUS_DIST" previous; fi
  DIST_ACTIVATED=0
  log "Static rollback complete; backend and Git revision were not changed"
  exit 0
fi

[[ -f .env ]] || die ".env is missing"
if [[ "$full_release" -eq 1 ]]; then
  [[ -z "$(git status --porcelain --untracked-files=all)" ]] || die "working tree is not clean; preserve or commit server changes first"
  [[ "$(git branch --show-current)" == "main" ]] || die "full deployment must run from main"
  if [[ "$MODE" == "--from-commit" ]]; then
    [[ "$(git rev-parse --verify refs/heads/codex/atrani-release-candidate)" == "$2" ]] || die "candidate changed, rerun the local publication"
    git merge-base --is-ancestor HEAD "$2" || die "candidate does not include server main"
    git merge --ff-only "$2"
  else
    log "Fetching origin/main"
    git fetch origin main
    git merge --ff-only origin/main
  fi
  log "Installing locked dependencies"
  npm ci
  log "Validating shared Caddy configuration"
  caddy_flags=(--config /etc/caddy/Caddyfile --adapter caddyfile)
  caddy_env_file="${ATRANI_CADDY_ENV_FILE:-/etc/caddy/cloudflare.env}"
  if [[ -f "$caddy_env_file" ]]; then caddy_flags+=(--envfile "$caddy_env_file"); fi
  sudo caddy validate "${caddy_flags[@]}"
else
  [[ -d node_modules ]] || die "node_modules is missing; run a full deploy first"
fi

# Provision this directory once before installing the service. Webhook rebuilds
# need no sudo and work with systemd NoNewPrivileges=true.
mkdir -p "$BACKUP_ROOT"
[[ -w "$BACKUP_ROOT" ]] || die "release directory is not writable"
BUILD_DIR="$(mktemp -d "$APP_DIR/.deploy-build.XXXXXX")"
revision="$(git rev-parse --short HEAD)"
log "Preparing isolated committed release $revision"
git archive HEAD | tar -x -C "$BUILD_DIR"
install -m 600 .env "$BUILD_DIR/.env"
ln -s "$APP_DIR/node_modules" "$BUILD_DIR/node_modules"
log "Building and checking production release"
(cd "$BUILD_DIR" && npm run build:release)
# A full site update must preserve the URLs of the live edition. A normal
# Ghost-only rebuild may deliberately remove an article that was unpublished.
if [[ "$full_release" -eq 1 && -n "$PREVIOUS_DIST" ]]; then
  (cd "$BUILD_DIR" && node scripts/verify-route-migration.mjs "$PREVIOUS_DIST/sitemap-0.xml" dist)
fi
for required_file in dist/index.html dist/sitemap-index.xml dist/llms.txt; do
  [[ -s "$BUILD_DIR/$required_file" ]] || die "release is missing $required_file"
done

release_dir="$BACKUP_ROOT/release-$(date -u '+%Y%m%dT%H%M%S')-$revision-$$"
[[ ! -e "$release_dir" ]] || die "release directory already exists"
mv -- "$BUILD_DIR/dist" "$release_dir"
# Caddy traverses these paths as its own user; no secrets enter the static dist.
chmod -R a+rX "$release_dir"
log "Activating checked release atomically"
DIST_ACTIVATED=1
atomic_link "$release_dir" current
[[ -s current/index.html ]] || die "activated release is not readable"

if [[ "$full_release" -eq 1 ]]; then
  log "Installing and restarting webhook service"
  sudo install -m 0644 "$APP_DIR/atraniru-webhook.service" /etc/systemd/system/atraniru-webhook.service
  sudo systemctl daemon-reload
  sudo systemctl enable atraniru-webhook
  sudo systemctl restart atraniru-webhook
  wait_for_webhook
  # /etc/caddy/Caddyfile also serves other sites: never overwrite it here.
  sudo systemctl reload caddy
fi
if [[ -n "$PREVIOUS_DIST" ]]; then atomic_link "$PREVIOUS_DIST" previous; fi
DIST_ACTIVATED=0
log "Deployment complete; current points to $release_dir"
