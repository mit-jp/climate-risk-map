use super::AppState;
use crate::model::subcategory::Creator;
use actix_web::{get, post, web, HttpResponse, Responder};
use log::error;

pub fn init(cfg: &mut web::ServiceConfig) {
    cfg.service(get_all);
}

pub fn init_editor(cfg: &mut web::ServiceConfig) {
    cfg.service(create);
}

#[get("/subcategory")]
async fn get_all(app_state: web::Data<AppState<'_>>) -> impl Responder {
    let subcategories = app_state.database.subcategory.all().await;

    match subcategories {
        Err(_) => HttpResponse::NotFound().finish(),
        Ok(subcategories) => HttpResponse::Ok().json(subcategories),
    }
}

/// Responds with the new subcategory, or with the existing one (and 409
/// Conflict) if a subcategory already has that name.
#[post("/subcategory")]
async fn create(
    app_state: web::Data<AppState<'_>>,
    new_subcategory: web::Json<Creator>,
) -> impl Responder {
    let name = new_subcategory.name.trim();
    if name.is_empty() {
        return HttpResponse::BadRequest().body("Subcategory name can't be empty");
    }

    let subcategory = &app_state.database.subcategory;
    let result = match subcategory.by_name(name).await {
        Ok(Some(existing)) => return HttpResponse::Conflict().json(existing),
        Ok(None) => subcategory.create(name).await,
        Err(e) => Err(e),
    };

    match result {
        Err(e) => {
            error!("Error creating subcategory: {}", e);
            HttpResponse::InternalServerError().finish()
        }
        Ok(subcategory) => HttpResponse::Ok().json(subcategory),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::dao::Database;
    use crate::model::subcategory::Subcategory;
    use crate::AppState;
    use actix_web::http::StatusCode;
    use actix_web::{test, App};
    use serde_json::json;
    use sqlx::PgPool;
    use std::sync::{Arc, Mutex};

    async fn call_create(pool: &PgPool, name: &str) -> (StatusCode, Option<Subcategory>) {
        let app_state = web::Data::new(AppState {
            connections: Mutex::new(0),
            database: Arc::new(Database::from_pool(pool.clone())),
        });
        let app = test::init_service(App::new().app_data(app_state).configure(init_editor)).await;
        let request = test::TestRequest::post()
            .uri("/subcategory")
            .set_json(json!({ "name": name }))
            .to_request();
        let response = test::call_service(&app, request).await;
        let status = response.status();
        let body = test::read_body(response).await;
        (status, serde_json::from_slice(&body).ok())
    }

    async fn order_of(pool: &PgPool, id: i32) -> i32 {
        sqlx::query!(r#"SELECT "order" FROM subcategory WHERE id = $1"#, id)
            .fetch_one(pool)
            .await
            .unwrap()
            .order
    }

    async fn max_order(pool: &PgPool) -> i32 {
        sqlx::query!(r#"SELECT MAX("order") AS "max!" FROM subcategory"#)
            .fetch_one(pool)
            .await
            .unwrap()
            .max
    }

    #[sqlx::test]
    async fn create_adds_subcategory_last(pool: PgPool) {
        let last_order = max_order(&pool).await;

        let (status, created) = call_create(&pool, "  Water Stress  ").await;
        assert_eq!(status, StatusCode::OK);
        let created = created.expect("response should be the new subcategory");
        assert_eq!(created.name, "Water Stress", "name should be trimmed");
        assert_eq!(order_of(&pool, created.id).await, last_order + 1);
    }

    #[sqlx::test]
    async fn create_twice_gives_distinct_ids(pool: PgPool) {
        // Guards against the id sequence falling behind ids inserted by hand.
        let (_, first) = call_create(&pool, "First").await;
        let (status, second) = call_create(&pool, "Second").await;
        assert_eq!(status, StatusCode::OK);
        assert_ne!(first.unwrap().id, second.unwrap().id);
    }

    #[sqlx::test]
    async fn create_rejects_blank_name(pool: PgPool) {
        let before = max_order(&pool).await;
        let (status, _) = call_create(&pool, "   ").await;
        assert_eq!(status, StatusCode::BAD_REQUEST);
        assert_eq!(max_order(&pool).await, before, "nothing should be inserted");
    }

    #[sqlx::test]
    async fn create_returns_existing_subcategory_on_conflict(pool: PgPool) {
        let (_, created) = call_create(&pool, "Water Stress").await;
        let created = created.unwrap();

        let (status, existing) = call_create(&pool, "water stress").await;
        assert_eq!(status, StatusCode::CONFLICT);
        assert_eq!(existing.unwrap().id, created.id);
    }
}
