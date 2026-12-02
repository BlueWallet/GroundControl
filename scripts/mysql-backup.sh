#!/usr/bin/env bash
# Dump the MariaDB database from JAWSDB_MARIA_URL.
# The environment variable wins. Otherwise the script reads .env with dotenv.
set -euo pipefail
umask 077

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
env_file="${root}/.env"

if [[ -z "${JAWSDB_MARIA_URL:-}" ]]; then
  if [[ ! -f "${env_file}" ]]; then
    echo "JAWSDB_MARIA_URL is not set and ${env_file} is missing" >&2
    exit 1
  fi
  if ! command -v node >/dev/null 2>&1 || [[ ! -f "${root}/node_modules/dotenv/package.json" ]]; then
    echo "JAWSDB_MARIA_URL is not set. Export it, or install node modules so .env can be read." >&2
    exit 1
  fi
  JAWSDB_MARIA_URL="$(
    cd "${root}" && node -e 'require("dotenv").config(); process.stdout.write(process.env.JAWSDB_MARIA_URL || "")'
  )"
fi

raw="${JAWSDB_MARIA_URL}"
if [[ -z "${raw}" ]]; then
  echo "JAWSDB_MARIA_URL is missing" >&2
  exit 1
fi

if [[ "${raw}" != mysql://*@*/* ]]; then
  echo "JAWSDB_MARIA_URL must look like mysql://user:password@host:port/database" >&2
  exit 1
fi

# Decode %HH only. In this URL, "+" is a literal plus.
urldecode() {
  local rest="$1" out="" hex char
  while [[ "${rest}" =~ ^([^%]*)%([0-9A-Fa-f]{2})(.*)$ ]]; do
    out+="${BASH_REMATCH[1]}"
    hex="${BASH_REMATCH[2]}"
    printf -v char '%b' "\\x${hex}"
    out+="${char}"
    rest="${BASH_REMATCH[3]}"
  done
  printf '%s%s' "${out}" "${rest}"
}

# Option files treat \ and quotes as escapes. Keep the password literal.
cnf_escape() {
  local value="$1"
  value="${value//\\/\\\\}"
  value="${value//\"/\\\"}"
  value="${value//$'\n'/\\n}"
  value="${value//$'\r'/\\r}"
  value="${value//$'\t'/\\t}"
  printf '%s' "${value}"
}

rest="${raw#mysql://}"
rest="${rest%%\?*}"
userinfo="${rest%@*}"
after_at="${rest##*@}"

if [[ "${userinfo}" != *:* ]]; then
  echo "JAWSDB_MARIA_URL has no password" >&2
  exit 1
fi

user="$(urldecode "${userinfo%%:*}")"
password="$(urldecode "${userinfo#*:}")"
hostport="${after_at%%/*}"
database="$(urldecode "${after_at#*/}")"
if [[ "${hostport}" == \[*\]* ]]; then
  host="${hostport#\[}"
  host="${host%%\]*}"
  if [[ "${hostport}" == *\]:* ]]; then
    port="${hostport##*\]:}"
  else
    port="3306"
  fi
elif [[ "${hostport}" == *:* ]]; then
  host="${hostport%%:*}"
  port="${hostport##*:}"
else
  host="${hostport}"
  port="3306"
fi
host="$(urldecode "${host}")"
host="${host,,}"

if [[ -z "${user}" || -z "${host}" || -z "${database}" || -z "${port}" ]]; then
  echo "JAWSDB_MARIA_URL must look like mysql://user:password@host:port/database" >&2
  exit 1
fi

if command -v mariadb-dump >/dev/null 2>&1; then
  dump_bin="$(command -v mariadb-dump)"
elif command -v mysqldump >/dev/null 2>&1; then
  dump_bin="$(command -v mysqldump)"
else
  echo "Install mariadb-dump or mysqldump" >&2
  exit 1
fi

mkdir -p "${root}/backups"
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
safe_db="${database//[^A-Za-z0-9._-]/_}"
outfile="${root}/backups/${safe_db}-${stamp}.sql.gz"
part="$(mktemp "${root}/backups/.mysql-backup.XXXXXX")"
cleanup() {
  rm -f "${cnf:-}" "${part}"
}
trap cleanup EXIT
cnf="$(mktemp)"
chmod 600 "${cnf}" "${part}"

{
  printf '%s\n' '[client]'
  printf 'user="%s"\n' "$(cnf_escape "${user}")"
  printf 'password="%s"\n' "$(cnf_escape "${password}")"
  printf 'host="%s"\n' "$(cnf_escape "${host}")"
  printf 'port=%s\n' "${port}"
} >"${cnf}"

helptext="$("${dump_bin}" --help 2>&1 || true)"
dump_args=(
  --defaults-file="${cnf}"
  --single-transaction
  --quick
  --no-tablespaces
  --triggers
  --verbose
)
if [[ "${helptext}" == *"--disable-ssl"* ]]; then
  dump_args+=(--disable-ssl)
elif [[ "${helptext}" == *"--skip-ssl"* ]]; then
  dump_args+=(--skip-ssl)
fi
if [[ "${helptext}" == *"column-statistics"* ]]; then
  dump_args+=(--column-statistics=0)
fi

# --defaults-file is first so ~/.my.cnf cannot replace this host or password.
"${dump_bin}" "${dump_args[@]}" -- "${database}" | gzip -c >"${part}"

mv "${part}" "${outfile}"
echo "Wrote ${outfile}"
