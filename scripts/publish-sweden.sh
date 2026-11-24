#!/usr/bin/env bash
set -euo pipefail

cd "$(git rev-parse --show-toplevel)"
revision=$(git rev-parse --verify 'refs/heads/codex/atrani-paper-release^{commit}')
node scripts/check-release-sync.mjs "$revision"
git push sweden:/srv/atraniru "$revision:refs/heads/codex/atrani-release-candidate"

ssh sweden bash -s -- "$revision" <<'REMOTE'
set -euo pipefail
export PATH="/opt/node24/bin:$PATH"
cd /srv/atraniru
revision="$1"
git show "$revision:deploy.sh" | bash -s -- --from-commit "$revision"
test "$(git rev-parse HEAD)" = "$revision"
short=$(git rev-parse --short HEAD)
active=$(readlink -f current)
[[ "$(basename "$active")" == release-*-"$short"-* ]]
printf 'Active release %s (%s)\n' "$revision" "$active"
REMOTE
