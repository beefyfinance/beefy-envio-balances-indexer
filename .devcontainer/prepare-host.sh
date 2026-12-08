#!/usr/bin/env bash
# Host-side preparation before the dev container is created: the host folders and files docker-compose.yml mounts
set -euo pipefail

log() {
  echo "prepare-host: $*" >&2
}

# HOME, else USERPROFILE: the same precedence as the host mounts in docker-compose.yml (${HOME:-${USERPROFILE}})
HOME_DIR="${HOME:-${USERPROFILE:-}}"
if [[ -z "${HOME_DIR}" ]]; then
  log "could not determine home directory"
  exit 1
fi

WORKSPACE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

# The Compose project's name, as the devcontainer CLI picks it: COMPOSE_PROJECT_NAME, from the environment, else from
# the workspace's .env; else docker-compose.yml's top-level `name`; else `<workspace folder>_devcontainer`. Lowercased,
# with what Compose doesn't allow dropped
project_name() {
  local name="${COMPOSE_PROJECT_NAME:-}"
  if [[ -z "${name}" && -f "${WORKSPACE_DIR}/.env" ]]; then
    name="$(sed -nE 's/^COMPOSE_PROJECT_NAME=(.+)$/\1/p' "${WORKSPACE_DIR}/.env" | head -1)"
  fi
  if [[ -z "${name}" ]]; then
    name="$(sed -nE 's/^name:[[:space:]]*["'\'']?([^"'\''[:space:]#]+).*/\1/p' "${WORKSPACE_DIR}/.devcontainer/docker-compose.yml" | head -1)"
  fi
  if [[ -z "${name}" ]]; then
    name="$(basename "${WORKSPACE_DIR}")_devcontainer"
  fi
  printf '%s' "${name}" | tr '[:upper:]' '[:lower:]' | tr -cd 'a-z0-9_-'
}

ensure_host_dir() {
  local path="$1"
  if [[ -d "${path}" ]]; then
    return 0
  fi
  mkdir -p "${path}"
  log "created ${path}"
}


# the home directory's bind mount (docker-compose.yml): created here, the user's, not by Docker, as root's on Linux
ensure_host_dir "${HOME_DIR}/.devcontainer/$(project_name)"

