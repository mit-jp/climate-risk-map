use actix_web::{middleware::Logger, web, App, HttpServer};
use climate_risk_map::config::Config;
use climate_risk_map::dao::Database;
use climate_risk_map::{controller, AppState};
use env_logger::Env;
use futures::future;
use sqlx::migrate::{MigrateDatabase, Migrator};
use sqlx::{PgPool, Postgres};
use std::error::Error;
use std::process::ExitCode;
use std::sync::{Arc, Mutex};

/// The migrations directory, compiled into the binary.
static MIGRATOR: Migrator = sqlx::migrate!();

/// Only the dev server's .env sets this, so `dangerously-reset-database` can't wipe any other database.
const ALLOW_RESET_VAR: &str = "ALLOW_DATABASE_RESET";

const USAGE: &str = "usage: climate_risk_map [migrate|dangerously-reset-database]

  (no command)
      run the server
  migrate
      apply pending migrations, then exit
  dangerously-reset-database
      drop the database, recreate it and migrate, then exit";

#[actix_web::main]
async fn main() -> ExitCode {
    let command = std::env::args().nth(1);
    let result = match command.as_deref() {
        None => serve().await.map_err(Into::into),
        Some("migrate") => migrate().await,
        Some("dangerously-reset-database") => reset().await,
        Some(_) => {
            eprintln!("{USAGE}");
            return ExitCode::from(2);
        }
    };
    match result {
        Ok(()) => ExitCode::SUCCESS,
        Err(error) => {
            eprintln!("Error: {error}");
            ExitCode::FAILURE
        }
    }
}

async fn migrate() -> Result<(), Box<dyn Error>> {
    let pool = PgPool::connect(&Config::from_env().database_url()).await?;
    MIGRATOR.run(&pool).await?;
    let applied: i64 = sqlx::query_scalar("SELECT count(*) FROM _sqlx_migrations")
        .fetch_one(&pool)
        .await?;
    println!("Database is up to date ({applied} migrations applied).");
    Ok(())
}

async fn reset() -> Result<(), Box<dyn Error>> {
    if std::env::var(ALLOW_RESET_VAR).as_deref() != Ok("true") {
        return Err(
            format!("refusing to reset the database: {ALLOW_RESET_VAR} is not \"true\"").into(),
        );
    }
    let url = Config::from_env().database_url();
    if Postgres::database_exists(&url).await? {
        Postgres::drop_database(&url).await?;
    }
    Postgres::create_database(&url).await?;
    println!("Database dropped and recreated.");
    migrate().await
}

async fn serve() -> std::io::Result<()> {
    let config = Config::from_env();
    let database = Database::new(&config.database_url()).await;
    let editor_database = Database::new(&config.database_url()).await;
    let app_state = web::Data::new(AppState {
        connections: Mutex::new(0),
        database: Arc::new(database),
    });
    let editor_state = web::Data::new(AppState {
        connections: Mutex::new(0),
        database: Arc::new(editor_database),
    });
    env_logger::Builder::from_env(Env::default().default_filter_or("info,sqlx=error")).init();
    let read_only_app = HttpServer::new(move || {
        App::new()
            .app_data(app_state.clone())
            .configure(controller::state_controller::init)
            .configure(controller::county_controller::init)
            .configure(controller::data_controller::init)
            .configure(controller::dataset_controller::init)
            .configure(controller::map_visualization_controller::init)
            .configure(controller::data_category_controller::init)
            .configure(controller::color_palette_controller::init)
            .configure(controller::scale_type_controller::init)
            .configure(controller::subcategory_controller::init)
            .configure(controller::data_source_controller::init)
            .configure(controller::geography_type_controller::init)
            .configure(controller::geo_id_controller::init)
            .wrap(Logger::default())
    })
    .bind(config.app_url())?;
    let editor_app = HttpServer::new(move || {
        App::new()
            .app_data(editor_state.clone())
            .configure(controller::map_visualization_controller::init_editor)
            .configure(controller::map_visualization_collection_controller::init_editor)
            .configure(controller::data_category_controller::init_editor)
            .configure(controller::dataset_controller::init_editor)
            .configure(controller::data_source_controller::init_editor)
            .configure(controller::subcategory_controller::init_editor)
            .configure(controller::uploader_controller::init_editor)
            .configure(controller::data_controller::init_editor)
            .wrap(Logger::default())
    })
    .bind(config.editor_url())?;
    future::try_join(read_only_app.run(), editor_app.run()).await?;
    Ok(())
}
