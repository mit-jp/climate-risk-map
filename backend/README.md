# MIT Climate Risk Map Web Service

## Configure and setup

Install [rust and cargo](https://doc.rust-lang.org/cargo/getting-started/installation.html), [sqlx-cli](https://github.com/launchbadge/sqlx/tree/HEAD/sqlx-cli).

```
curl https://sh.rustup.rs -sSf | sh
cargo install sqlx-cli
```

Install docker, then run the script to create the database, replacing the placeholder values with your preferred username, password, database name, port, and host.

```
DATABASE_USER=username DATABASE_PASSWORD=password DATABASE_NAME=database DATABASE_PORT=5432 DATABASE_HOST=localhost ./init_db.sh
```

> [!NOTE]
> If you get an error `psql: error: connection to server at "localhost" (::1), port 5432 failed: FATAL:  role "username" does not exist` it means you are likely running postgres already on your local machine (not in docker) and that postgres instance is interrupting your connection to the docker one. Simply shut down your local postgres service via `brew services stop postgresql@17` (replace 17 with the version you are running).

Copy `.env.template` to `.env` and replace values with your own, or set them as environment variables. Use the same database credentials for `DATABASE_URL` that you used for `./init_db.sh`.

Environment variables overwrite anything in the `.env` file. The `.env` file is an optional convenience mostly for dev builds.

`sqlx migrate run` to run a new migration.

Two baseline migrations hold the schema as of December 2026 and the rows that the code refers to by id, such as the map types. [`seed/`](seed), which only `init_db.sh` and the dev server load, has every region and a few example rows for everything else: enough to try each feature of the app, but not production's data. Add datasets and their data through the app, not in a migration.

Don't refer to a dataset, source, tab, map or subcategory by its id in code or a migration. Those ids differ between databases, and people can delete the rows.

CI and the database tests don't load the seed, so migrations have to work on empty tables too. For example, a migration that adds counties has to skip those whose state isn't there. Tests insert the regions and content that they need.

The servers don't have sqlx-cli. The migrations are compiled into the backend binary, and each deploy runs `climate_risk_map migrate` (`climate_risk_map dangerously-reset-database` on dev, which drops and rebuilds the database and only works where `ALLOW_DATABASE_RESET=true`, which only dev's `.env` sets).

If your local database is older than the baseline, `sqlx migrate run` fails because the older migrations are gone. Recreate the database with `init_db.sh`.

## Build and run

`cargo run` to run a dev build

`cargo run --release` to run a release build
