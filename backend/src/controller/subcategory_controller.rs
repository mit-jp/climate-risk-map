use super::AppState;
use crate::controller::data_category_controller::reorder_response;
use actix_web::{get, put, web, HttpResponse, Responder};
use serde::Deserialize;

pub fn init(cfg: &mut web::ServiceConfig) {
    cfg.service(get_all);
}

pub fn init_editor(cfg: &mut web::ServiceConfig) {
    cfg.service(reorder_in_category);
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

#[put("/data-category/{category}/subcategory-order")]
async fn reorder_in_category(
    app_state: web::Data<AppState<'_>>,
    category: web::Path<i32>,
    ids: web::Json<Vec<i32>>,
) -> impl Responder {
    reorder_response(
        app_state
            .database
            .subcategory
            .reorder_in_category(category.into_inner(), &ids)
            .await,
    )
}
