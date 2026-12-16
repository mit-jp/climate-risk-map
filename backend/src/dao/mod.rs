mod color_palette_dao;
mod county_dao;
mod data_category_dao;
mod data_dao;
mod data_source_dao;
pub mod database;
mod dataset_dao;
mod geo_id_dao;
mod geography_type_dao;
mod map_visualization_collection_dao;
mod map_visualization_dao;
mod scale_type_dao;
mod source_and_date_dao;
mod state_dao;
mod subcategory_dao;

use derive_more::Display;

pub use map_visualization_dao::DeleteError;

#[derive(Debug, Display)]
pub enum ReorderError {
    #[display(
        fmt = "The submitted ids don't match the ids in the database. Reload and try again."
    )]
    Mismatch,
    Database(sqlx::Error),
}

impl From<sqlx::Error> for ReorderError {
    fn from(error: sqlx::Error) -> Self {
        ReorderError::Database(error)
    }
}

fn same_ids(mut current: Vec<i32>, submitted: &[i32]) -> bool {
    let mut submitted = submitted.to_vec();
    current.sort_unstable();
    submitted.sort_unstable();
    current == submitted
}

pub type Database<'c> = database::Database<'c>;
pub type Table<'c, T> = database::Table<'c, T>;
