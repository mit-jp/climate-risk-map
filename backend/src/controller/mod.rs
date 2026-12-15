use super::AppState;
use actix_web::HttpResponse;
use log::error;
use sqlx::postgres::PgQueryResult;

pub mod color_palette_controller;
pub mod county_controller;
pub mod csv_converter;
pub mod data_category_controller;
pub mod data_controller;
pub mod data_source_controller;
pub mod dataset_controller;
pub mod geo_id_controller;
pub mod geography_type_controller;
pub mod map_visualization_collection_controller;
pub mod map_visualization_controller;
pub mod scale_type_controller;
pub mod state_controller;
pub mod subcategory_controller;
pub mod uploader_controller;

/// PostgreSQL SQLSTATE for `unique_violation`.
const UNIQUE_VIOLATION: &str = "23505";

/// The response to undoing a soft delete: 404 if no deleted row has that
/// id, 409 if a live row has taken the deleted one's name in the meantime.
fn restored(result: Result<PgQueryResult, sqlx::Error>, what: &str) -> HttpResponse {
    match result {
        Ok(result) if result.rows_affected() == 0 => {
            HttpResponse::NotFound().body(format!("There is no deleted {what} with that id."))
        }
        Ok(_) => HttpResponse::Ok().finish(),
        Err(sqlx::Error::Database(e)) if e.code().as_deref() == Some(UNIQUE_VIOLATION) => {
            HttpResponse::Conflict().body(format!(
                "Another {what} has this one's name now. Rename that one, then restore this one."
            ))
        }
        Err(e) => {
            error!("Error restoring {what}: {e}");
            HttpResponse::InternalServerError().finish()
        }
    }
}
