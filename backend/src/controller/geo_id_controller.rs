use super::AppState;
use crate::controller::csv_converter;
use actix_web::{get, web, HttpResponse, Responder};
use serde::Deserialize;

pub fn init(cfg: &mut web::ServiceConfig) {
    cfg.service(get_all);
    cfg.service(get_names);
}

#[get("/geo-id.csv")]
async fn get_all(app_state: web::Data<AppState<'_>>) -> impl Responder {
    let geo_ids = app_state.database.geo_id.all().await;

    match geo_ids {
        Err(_) => HttpResponse::NotFound().finish(),
        Ok(geo_ids) => {
            let csv = csv_converter::convert(geo_ids);
            match csv {
                Err(_) => HttpResponse::NotFound().finish(),
                Ok(csv) => HttpResponse::Ok().content_type("text/csv").body(csv),
            }
        }
    }
}

#[derive(Deserialize)]
struct NamesQuery {
    geography_type: i32,
}

/// The id, name and parent's name of every geography of one type, e.g.
/// `/geo-id?geography_type=1` for counties, each with its state's name.
#[get("/geo-id")]
async fn get_names(
    query: web::Query<NamesQuery>,
    app_state: web::Data<AppState<'_>>,
) -> impl Responder {
    match app_state.database.geo_id.names(query.geography_type).await {
        Err(_) => HttpResponse::InternalServerError().finish(),
        Ok(names) => HttpResponse::Ok().json(names),
    }
}
