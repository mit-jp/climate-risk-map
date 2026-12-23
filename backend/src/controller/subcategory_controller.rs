use super::AppState;
use crate::{
    controller::data_category_controller::reorder_response,
    model::subcategory::{Creator, Rename},
};
use actix_web::{delete, get, patch, post, put, web, HttpResponse, Responder};
use log::error;
use serde::Deserialize;

/// PostgreSQL SQLSTATE for `foreign_key_violation`.
const FOREIGN_KEY_VIOLATION: &str = "23503";
/// PostgreSQL SQLSTATE for `unique_violation`.
const UNIQUE_VIOLATION: &str = "23505";

pub fn init(cfg: &mut web::ServiceConfig) {
    cfg.service(get_all);
}

pub fn init_editor(cfg: &mut web::ServiceConfig) {
    cfg.service(create);
    cfg.service(rename);
    cfg.service(delete);
    cfg.service(reorder);
    cfg.service(reorder_maps);
}

#[derive(Deserialize)]
struct Options {
    category: Option<i32>,
}

#[get("/subcategory")]
async fn get_all(
    app_state: web::Data<AppState<'_>>,
    options: web::Query<Options>,
) -> impl Responder {
    let subcategories = app_state.database.subcategory.all(options.category).await;

    match subcategories {
        Err(_) => HttpResponse::NotFound().finish(),
        Ok(subcategories) => HttpResponse::Ok().json(subcategories),
    }
}

fn conflict_or_error(error: sqlx::Error, code: &str, message: &'static str) -> HttpResponse {
    match &error {
        sqlx::Error::Database(database) if database.code().as_deref() == Some(code) => {
            HttpResponse::Conflict().body(message)
        }
        _ => {
            error!("{error}");
            HttpResponse::InternalServerError().finish()
        }
    }
}

const ONE_UNTITLED: &str = "This tab already has a subcategory without a name.";

#[post("/subcategory")]
async fn create(
    app_state: web::Data<AppState<'_>>,
    subcategory: web::Json<Creator>,
) -> impl Responder {
    match app_state.database.subcategory.create(&subcategory).await {
        Err(e) => conflict_or_error(e, UNIQUE_VIOLATION, ONE_UNTITLED),
        Ok(subcategory) => HttpResponse::Ok().json(subcategory),
    }
}

#[patch("/subcategory/{id}")]
async fn rename(
    app_state: web::Data<AppState<'_>>,
    id: web::Path<i32>,
    rename: web::Json<Rename>,
) -> impl Responder {
    let result = app_state
        .database
        .subcategory
        .rename(id.into_inner(), rename.name.as_deref())
        .await;
    match result {
        Err(e) => conflict_or_error(e, UNIQUE_VIOLATION, ONE_UNTITLED),
        Ok(_) => HttpResponse::Ok().finish(),
    }
}

#[delete("/subcategory/{id}")]
async fn delete(app_state: web::Data<AppState<'_>>, id: web::Path<i32>) -> impl Responder {
    match app_state.database.subcategory.delete(id.into_inner()).await {
        Err(e) => conflict_or_error(
            e,
            FOREIGN_KEY_VIOLATION,
            "This subcategory has maps in it. Move or unpublish them before deleting it.",
        ),
        Ok(_) => HttpResponse::Ok().finish(),
    }
}

#[put("/data-category/{category}/subcategory-order")]
async fn reorder(
    app_state: web::Data<AppState<'_>>,
    category: web::Path<i32>,
    ids: web::Json<Vec<i32>>,
) -> impl Responder {
    reorder_response(
        app_state
            .database
            .subcategory
            .reorder(category.into_inner(), &ids)
            .await,
    )
}

#[put("/subcategory/{id}/map-visualization-order")]
async fn reorder_maps(
    app_state: web::Data<AppState<'_>>,
    id: web::Path<i32>,
    ids: web::Json<Vec<i32>>,
) -> impl Responder {
    reorder_response(
        app_state
            .database
            .map_visualization
            .reorder(id.into_inner(), &ids)
            .await,
    )
}
