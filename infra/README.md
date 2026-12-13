# Server infrastructure

Copies of the configuration that runs the climate risk map in its two
environments:

| Environment | Folder | Server | URL |
|---|---|---|---|
| dev | `infra/dev/` | svante3.mit.edu | https://svante3.mit.edu |
| prod | `infra/prod/` | svante4.mit.edu | https://est.mit.edu |

These files used to live only on the servers. They're here so changes have
history and can be rolled back.

**The servers don't read these files.** They're copies. Editing one here
changes nothing until someone puts it on the server by hand. Run
`infra/check-drift.sh` (or `infra/check-drift.sh prod`) to see whether a server
still matches; it's read-only. The environment-to-server mapping lives in that
script's `host_for`.

Secrets are replaced with `<POSTGRES_PASSWORD>`. The real values live only on
the servers (see [Secrets](#secrets)). This repo is public, so keep it that way.

## How a server is put together

Both servers run as the `crm_website` user (home `/opt/crm_home_dir`).

- **Apache** (`/etc/httpd/conf.d/climate_risk_map.conf`) terminates TLS, serves
  the frontend from `~/climate-risk-map/frontend`, proxies `/api` to port 8000
  and `/api/editor` to port 8002 behind basic auth (`/etc/httpd/.htpasswd`).
- **`~/climate-risk-map`** is a symlink to `~/builds/<sha>`, the build CI copied
  over. Deploys repoint it (see `backend/deploy.sh` and
  `.github/workflows/build-release.yml`).
- **`pod-crm_pod.service`** (systemd user unit) runs a podman pod publishing
  8000 and 8002→4000, containing:
  - `container-crm_db.service`: postgres 14, data in `~/crm_db`
  - `container-crm_backend.service`: the backend binary from
    `~/climate-risk-map/backend`, in the `climate_risk_map_backend:22.04` image
  - prod only: `container-gallant_mahavira.service`, which runs
    `sqlx migrate run` whenever the pod starts
- **`~/.env`** holds the backend's settings and `DATABASE_URL`.

## Where these files came from

None of the server files is generated from a tracked file. Recreating a server
from git alone wouldn't give you the same thing, which is why they're copied
here as they are.

- **systemd units:** `images/builder/crm_build.sh` created the pod and
  containers by hand in 2022. Those containers were changed by hand over time.
  On 2024-10-10 someone ran
  `podman generate systemd --after=network-online.target --wants=Wants=network.target --new --files --name crm_pod`
  on each server (the date is in each unit's header), which wrote units for
  whatever containers were in the pod at that moment. The units were then
  edited by hand in 2025 (`crm_db` in March; `crm_backend` in May on prod and
  October on dev).
- **`container-gallant_mahavira.service` (prod):** most likely a leftover. The
  prod builder checkout runs `sqlx migrate run` without `--rm` or `--name`, so
  podman gave the container a random name, and it was still in the pod when
  the units were generated. It's now the only thing that migrates prod.
- **Images:** `make_sqlx.sh` builds the sqlx image from unpinned
  `rust:latest` and sqlx-cli, so a rebuild today would differ.
  `make_crm_backend.sh` only produces `:latest`; the `:22.04` image was built by
  hand in May 2025. `images/Containerfile.*` pin what's actually running. The backend image is a full Rust toolchain only by history; it just needs a new enough glibc (see `Containerfile.backend`).
- **Apache:** `images/builder/host_apache_vhost.conf` was a starting point,
  copied and edited by hand on each server.
- **`images/builder/`:** the prod checkout of
  [mjbludwig/climate_risk_map_builder](https://github.com/mjbludwig/climate_risk_map_builder),
  an exact clone plus uncommitted edits (postgres pinned to 14; `migrate run`
  without `--rm`). Dev's checkout has only the postgres change.

## How migrations ran on deploy

- **Feb 2022 – Jan 2025:** the workflow migrated both environments itself. Over
  ssh it stopped `crm_backend`, repointed the symlink, ran
  `sqlx database reset -y` (dev) or `sqlx migrate run` (prod) in a throwaway
  sqlx container, then started `crm_backend`. The database never restarted.
- **Since 2025-01-31:** the workflow restarts the whole pod with `systemctl` and
  runs no migrations. Prod still migrates through
  `container-gallant_mahavira.service` on pod start; dev doesn't migrate at all.
- **`backend/deploy.sh`** goes back to the earlier approach, run under
  `systemctl`: dev resets; prod stops the backend, migrates, then starts the
  new build (or the old one again if a migration fails). Only `crm_backend`
  restarts.

## Files

| In this repo | On the server |
|---|---|
| `dev/systemd/*.service`, `prod/systemd/*.service` | `~/.config/systemd/user/` |
| `dev/httpd/climate_risk_map.conf`, `prod/httpd/…` | `/etc/httpd/conf.d/climate_risk_map.conf` |
| `dev/env.example`, `prod/env.example` | `~/.env` (password redacted) |
| `dev/runbooks/` | `~/HOW_TO_RESET_THE_DATABASE.txt`, `~/notes_on_fixing_editor_via_psql` |
| `images/builder/` | `/opt/climate_risk_map_builder/` on prod |
| `images/Containerfile.backend` | Recipe for `localhost/climate_risk_map_backend:22.04` |
| `images/Containerfile.sqlx` | Recipe for `localhost/sqlx:latest` |

## Not copied here

- **Secrets:** the postgres password (in `~/.env` and inline in
  `container-crm_db.service`), `/etc/httpd/.htpasswd`, the TLS keys
  (`/etc/letsencrypt` on dev, `/root/.acme.sh` on prod) and the GitHub
  environment secrets `REMOTE_HOST`, `REMOTE_USER` and `SSH_PRIVATE_KEY`.
- **Data:** `~/crm_db`, `~/crm_db_backups`, `~/builds`.
- **Leftovers:** prod's `~/pod-crm_pod.service` and `~/container-crm_*.service`
  (October 2024 copies that no longer match the active units), and old Apache
  configs in `/etc/httpd/conf.d` (`*.old`, `*.og`, `off/`).

## Changing a server

1. Edit the file here and get it reviewed like any other change.
2. Copy it to the server, putting the real secret back where the placeholder
   is. Back up the original first.
3. Reload what uses it: `systemctl --user daemon-reload` for units, then restart
   the affected unit; `sudo systemctl reload httpd` for Apache.
4. Run `infra/check-drift.sh` to confirm the server matches.

To roll back, check out the previous version of the file and repeat steps 2–4.

**Never restart the database in prod.** Restarting `pod-crm_pod.service` or
`container-crm_db.service` there takes the production database down.

## Secrets

The postgres password is also committed in the public builder repo
(`crm_build_wrapper.sh`, deliberately not copied here). The database port isn't
published outside the pod, but the password should be rotated, and the
`container-crm_db.service` units changed to read it from an env file instead of
having it inline.
