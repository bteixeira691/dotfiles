#!/usr/bin/env bash
# omp-sync-setup.sh — set up Git-backed OMP sessions, blobs, and Sharpshooter memory.
#
# Idempotent. Called by post-install.sh after bootstrap, and safe to re-run
# manually on an existing machine.
#
# Environment overrides:
#   OMP_SYNC_DIR        local clone (default: ~/git/omp-sessions)
#   OMP_SYNC_REMOTE     git remote (default: derived from the dotfiles origin)
#   OMP_SYNC_REPO_NAME  repo name when deriving the remote (default: omp-sessions)
#   OMP_SYNC_OWNER      GitHub owner/org override
#   OMP_SYNC_CREATE=0   do not auto-create a missing private GitHub repo via gh
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DOTFILES_DIR="$(dirname "$SCRIPT_DIR")"
source "$SCRIPT_DIR/lib.sh"

: "${XDG_STATE_HOME:=$HOME/.local/state}"
OMP_AGENT_DIR="${PI_CODING_AGENT_DIR:-$HOME/.omp/agent}"
SYNC_DIR="${OMP_SYNC_DIR:-$HOME/git/omp-sessions}"
REPO_NAME="${OMP_SYNC_REPO_NAME:-omp-sessions}"
REMOTE="${OMP_SYNC_REMOTE:-}"
CREATE_REMOTE="${OMP_SYNC_CREATE:-1}"
REMOTE_READY=0

if [[ -d "$SYNC_DIR/.git" && -z $REMOTE ]]; then
  REMOTE="$(git -C "$SYNC_DIR" remote get-url origin 2>/dev/null || true)"
fi

gh_ready() {
  command -v gh >/dev/null 2>&1 && gh auth status >/dev/null 2>&1
}

dotfiles_owner() {
  local url
  url="$(git -C "$DOTFILES_DIR" remote get-url origin 2>/dev/null || true)"
  if [[ $url =~ github\.com[:/]([^/]+)/ ]]; then
    printf '%s\n' "${BASH_REMATCH[1]}"
  fi
}

resolve_owner() {
  local owner
  if [[ -n ${OMP_SYNC_OWNER:-} ]]; then
    printf '%s\n' "$OMP_SYNC_OWNER"
    return
  fi
  owner="$(dotfiles_owner)"
  if [[ -n $owner ]]; then
    printf '%s\n' "$owner"
    return
  fi
  if gh_ready; then
    gh api user --jq .login 2>/dev/null || true
  fi
}

remote_url_for() {
  local owner="$1" origin
  origin="$(git -C "$DOTFILES_DIR" remote get-url origin 2>/dev/null || true)"
  if [[ $origin == https://github.com/* ]]; then
    printf 'https://github.com/%s/%s.git\n' "$owner" "$REPO_NAME"
  else
    printf 'git@github.com:%s/%s.git\n' "$owner" "$REPO_NAME"
  fi
}

ensure_remote() {
  local owner repo_path
  if [[ -z $REMOTE ]]; then
    owner="$(resolve_owner || true)"
    if [[ -n $owner ]]; then
      REMOTE="$(remote_url_for "$owner")"
    else
      warn "No OMP sync remote configured (set OMP_SYNC_REMOTE or create repo $REPO_NAME)"
      return 0
    fi
  fi

  if [[ $REMOTE =~ github\.com[:/]([^/]+)/([^/]+)(\.git)?$ ]]; then
    owner="${BASH_REMATCH[1]}"
    repo_path="${BASH_REMATCH[2]%.git}"
    if gh_ready && ! gh repo view "$owner/$repo_path" >/dev/null 2>&1; then
      if [[ $CREATE_REMOTE == 1 ]]; then
        log "Creating private GitHub repo: $owner/$repo_path"
        gh repo create "$owner/$repo_path" --private \
          --description "Private OMP sessions, blobs, and Sharpshooter memory" >/dev/null 2>&1 \
          || warn "Could not create $owner/$repo_path; create it manually or set OMP_SYNC_REMOTE"
      fi
    fi
  fi
}

probe_remote() {
  local alt=""
  [[ -n $REMOTE ]] || return 1

  if GIT_TERMINAL_PROMPT=0 git ls-remote "$REMOTE" >/dev/null 2>&1; then
    REMOTE_READY=1
    return 0
  fi

  if [[ $REMOTE == https://github.com/* ]]; then
    alt="git@github.com:${REMOTE#https://github.com/}"
  elif [[ $REMOTE == git@github.com:* ]]; then
    alt="https://github.com/${REMOTE#git@github.com:}"
  fi
  if [[ -n $alt ]] && GIT_TERMINAL_PROMPT=0 git ls-remote "$alt" >/dev/null 2>&1; then
    REMOTE="$alt"
    REMOTE_READY=1
    return 0
  fi
  return 1
}

configure_repo() {
  git -C "$SYNC_DIR" config user.name "${OMP_SYNC_GIT_NAME:-OMP Sync}"
  git -C "$SYNC_DIR" config user.email "${OMP_SYNC_GIT_EMAIL:-omp-sync@localhost}"
  if [[ -n $REMOTE ]] && ! git -C "$SYNC_DIR" remote get-url origin >/dev/null 2>&1; then
    git -C "$SYNC_DIR" remote add origin "$REMOTE"
  fi
}

setup_repo() {
  ensure_remote

  if ! probe_remote && [[ -n $REMOTE ]]; then
    warn "OMP sync remote not reachable: $REMOTE"
  fi

  if [[ -d "$SYNC_DIR/.git" ]]; then
    ok "OMP sync repo: $SYNC_DIR"
  elif [[ $REMOTE_READY == 1 ]]; then
    log "Cloning OMP sync repo: $REMOTE"
    mkdir -p "$(dirname "$SYNC_DIR")"
    if ! GIT_TERMINAL_PROMPT=0 git clone "$REMOTE" "$SYNC_DIR" >/dev/null 2>&1; then
      warn "Could not clone $REMOTE; leaving existing OMP data untouched"
      return 1
    fi
    ok "Cloned OMP sync repo"
  else
    log "Initializing local OMP sync repo: $SYNC_DIR"
    mkdir -p "$SYNC_DIR"
    git -C "$SYNC_DIR" init -b main >/dev/null
  fi

  configure_repo
  return 0
}

ensure_repo_layout() {
  mkdir -p "$SYNC_DIR/sessions" "$SYNC_DIR/memories/sharpshooter" "$SYNC_DIR/blobs"
  if [[ ! -f "$SYNC_DIR/.gitignore" ]]; then
    cat > "$SYNC_DIR/.gitignore" <<'GITIGNORE'
# Runtime locks, temp files, and OMP bookkeeping (never sync)
*.lock
*.lock.*
sessions/**/.*
*.tmp
.DS_Store
memories/sharpshooter/*/queue/
memories/sharpshooter/*/state.json
memories/sharpshooter/*/consolidate.lock*
GITIGNORE
  fi
}

canonical_dir() {
  (cd "$1" 2>/dev/null && pwd -P) || true
}

link_dir() {
  local link="$1" target="$2" label="$3"
  local target_real backup current

  mkdir -p "$target"
  target_real="$(canonical_dir "$target")"

  if [[ -L $link ]]; then
    current="$(canonical_dir "$link")"
    if [[ -n $current && $current == "$target_real" ]]; then
      ok "$label already linked: $link -> $target"
      return 0
    fi
    warn "Repointing $label: $link -> $target"
    rm -f "$link"
  elif [[ -d $link ]]; then
    if [[ -n "$(ls -A "$link" 2>/dev/null)" ]]; then
      if ! cp -a "$link/." "$target/"; then
        warn "Could not migrate $label ($link); leaving it untouched"
        return 1
      fi
      backup="${link}.pre-omp-sync.$(date +%Y%m%d%H%M%S)"
      mv "$link" "$backup"
      ok "Migrated $label to $target (backup: $backup)"
    else
      rmdir "$link"
    fi
  elif [[ -e $link ]]; then
    warn "$label path exists but is not a directory: $link"
    return 1
  fi

  ln -s "$target_real" "$link"
  ok "Linked $label: $link -> $target"
}

link_omp_dirs() {
  mkdir -p "$OMP_AGENT_DIR"
  link_dir "$OMP_AGENT_DIR/sessions" "$SYNC_DIR/sessions" "OMP sessions"
  link_dir "$OMP_AGENT_DIR/blobs" "$SYNC_DIR/blobs" "OMP blobs"

  # Creating $XDG_STATE_HOME/omp makes OMP use its XDG memories path, which we
  # symlink to the Git repo. (Otherwise OMP falls back to ~/.omp/agent/memories.)
  mkdir -p "$XDG_STATE_HOME/omp"
  if [[ -d "$OMP_AGENT_DIR/memories" && ! -L "$OMP_AGENT_DIR/memories" ]]; then
    if cp -a "$OMP_AGENT_DIR/memories/." "$SYNC_DIR/memories/"; then
      mv "$OMP_AGENT_DIR/memories" "$OMP_AGENT_DIR/memories.pre-omp-sync.$(date +%Y%m%d%H%M%S)"
    else
      warn "Could not migrate $OMP_AGENT_DIR/memories; leaving it untouched"
      return 1
    fi
  fi
  link_dir "$XDG_STATE_HOME/omp/memories" "$SYNC_DIR/memories" "OMP memories"
}

initial_commit_and_push() {
  local branch host
  git -C "$SYNC_DIR" add -A

  if ! git -C "$SYNC_DIR" rev-parse --verify HEAD >/dev/null 2>&1; then
    if ! git -C "$SYNC_DIR" diff --cached --quiet; then
      git -C "$SYNC_DIR" commit -m "chore: initialize OMP sync state" >/dev/null
    fi
  elif ! git -C "$SYNC_DIR" diff --cached --quiet; then
    host="$(hostname -s 2>/dev/null || hostname 2>/dev/null || echo unknown)"
    git -C "$SYNC_DIR" commit -m "chore: sync OMP state from $host" >/dev/null
  fi

  if [[ $REMOTE_READY == 1 ]] && git -C "$SYNC_DIR" remote get-url origin >/dev/null 2>&1; then
    branch="$(git -C "$SYNC_DIR" branch --show-current 2>/dev/null || echo main)"
    if ! git -C "$SYNC_DIR" rev-parse --abbrev-ref '@{u}' >/dev/null 2>&1 \
      || [[ -n "$(git -C "$SYNC_DIR" log '@{u}..HEAD' --oneline 2>/dev/null || true)" ]]; then
      log "Pushing OMP sync state to origin"
      if ! GIT_TERMINAL_PROMPT=0 git -C "$SYNC_DIR" push -u origin "$branch" >/dev/null 2>&1; then
        warn "Could not push OMP state; run: omp-sync push"
      fi
    fi
  elif [[ $REMOTE_READY == 0 && -n $REMOTE ]]; then
    warn "OMP sync repo is local-only; create/push the remote, then run: omp-sync push"
  fi
}

if ! command -v git >/dev/null 2>&1; then
  warn "git not found; skipping OMP sync setup"
  exit 0
fi

if ! setup_repo; then
  exit 1
fi
ensure_repo_layout
link_omp_dirs
initial_commit_and_push

ok "OMP sync ready: $SYNC_DIR"
if [[ -x "$HOME/.local/bin/omp" && -x "$HOME/.local/bin/omp-sync" ]]; then
  echo "  Automatic sync is active on omp start/stop (via ~/.local/bin/omp)"
else
  warn "~/.local/bin/omp or omp-sync missing; run: chezmoi apply"
  echo "  Manual sync: omp-sync pull | push | sync | status"
fi
