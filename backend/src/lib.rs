use crate::dao::Database;
use sqlx::migrate::Migrator;
use std::sync::{Arc, Mutex};

pub mod config;
pub mod controller;
pub mod dao;
pub mod date;
pub mod model;

/// The migrations directory, compiled into the binary.
pub static MIGRATOR: Migrator = sqlx::migrate!();

pub struct AppState<'a> {
    pub connections: Mutex<u32>,
    pub database: Arc<Database<'a>>,
}
