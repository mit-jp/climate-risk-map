#!/usr/bin/env bash
# Compares the files in infra/ with what's live on the dev and prod servers.
# Read-only: it only runs `cat` over ssh. Secrets are redacted the same way
# they were when the files were copied here, so a clean run prints nothing
# but "same" lines.
#
#   infra/check-drift.sh        # dev and prod
#   infra/check-drift.sh prod   # one environment
set -uo pipefail
cd "$(dirname "$0")"

redact() {
  sed -E \
    -e 's/(POSTGRES_PASSWORD=)[^ \\$]+/\1<POSTGRES_PASSWORD>/' \
    -e 's#^(DATABASE_URL=postgres://[^:]+:)[^@]+@#\1<POSTGRES_PASSWORD>@#' \
    -e 's/ -p [0-9a-f]{16,} / -p <POSTGRES_PASSWORD> /'
}

# Which server each environment runs on.
host_for() {
  case $1 in
  dev) echo svante3.mit.edu ;;
  prod) echo svante4.mit.edu ;;
  *) echo >&2 "unknown environment: $1 (expected dev or prod)"; return 1 ;;
  esac
}

home=/opt/crm_home_dir
units=$home/.config/systemd/user

# repo path | server path
files_for() {
  local env=$1
  cat <<EOF
$env/systemd/pod-crm_pod.service|$units/pod-crm_pod.service
$env/systemd/container-crm_db.service|$units/container-crm_db.service
$env/systemd/container-crm_backend.service|$units/container-crm_backend.service
$env/httpd/climate_risk_map.conf|/etc/httpd/conf.d/climate_risk_map.conf
$env/env.example|$home/.env
EOF
  if [[ $env == dev ]]; then
    cat <<EOF
dev/runbooks/HOW_TO_RESET_THE_DATABASE.txt|$home/HOW_TO_RESET_THE_DATABASE.txt
dev/runbooks/notes_on_fixing_editor_via_psql.txt|$home/notes_on_fixing_editor_via_psql
EOF
  fi
  if [[ $env == prod ]]; then
    cat <<EOF
prod/systemd/container-gallant_mahavira.service|$units/container-gallant_mahavira.service
images/builder/crm_build.sh|/opt/climate_risk_map_builder/crm_build.sh
images/builder/make_sqlx.sh|/opt/climate_risk_map_builder/make_sqlx.sh
images/builder/make_crm_backend.sh|/opt/climate_risk_map_builder/make_crm_backend.sh
images/builder/README.md|/opt/climate_risk_map_builder/README.md
images/builder/host_apache_vhost.conf|/opt/climate_risk_map_builder/host_apache_vhost.conf
EOF
  fi
}

envs=("$@")
((${#envs[@]})) || envs=(dev prod)

status=0
for env in "${envs[@]}"; do
  host=$(host_for "$env") || exit 2
  echo "## $env ($host)"
  while IFS='|' read -r local remote; do
    if out=$(diff -u --label "repo: infra/$local" --label "$host: $remote" "$local" \
      <(ssh -n -o BatchMode=yes -o LogLevel=ERROR "crm_website@$host" "cat $remote" | redact)); then
      echo "same     $remote"
    else
      echo "DIFFERS  $remote"
      echo "$out" | sed 's/^/    /'
      status=1
    fi
  done < <(files_for "$env")
done
exit $status
