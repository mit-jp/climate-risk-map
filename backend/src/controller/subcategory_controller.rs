use super::AppState;
use crate::dao::SubcategoryDeleteError as DeleteError;
use crate::model::subcategory::Name;
use actix_web::{delete, get, patch, post, web, HttpResponse, Responder};
use log::error;

pub fn init(cfg: &mut web::ServiceConfig) {
    cfg.service(get_all);
}

pub fn init_editor(cfg: &mut web::ServiceConfig) {
    cfg.service(create);
    cfg.service(rename);
    cfg.service(delete);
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
    new_subcategory: web::Json<Name>,
) -> impl Responder {
    let name = new_subcategory.name.trim();
    if name.is_empty() {
        return HttpResponse::BadRequest().body(EMPTY_NAME);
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

/// Responds with the renamed subcategory, or with the other subcategory (and
/// 409 Conflict) if one already has that name.
#[patch("/subcategory/{id}")]
async fn rename(
    app_state: web::Data<AppState<'_>>,
    id: web::Path<i32>,
    new_name: web::Json<Name>,
) -> impl Responder {
    let id = id.into_inner();
    let name = new_name.name.trim();
    if name.is_empty() {
        return HttpResponse::BadRequest().body(EMPTY_NAME);
    }

    let subcategory = &app_state.database.subcategory;
    let result = match subcategory.by_name(name).await {
        // Renaming to itself is fine, so a change of case can go through
        Ok(Some(existing)) if existing.id != id => return HttpResponse::Conflict().json(existing),
        Ok(_) => subcategory.rename(id, name).await,
        Err(e) => Err(e),
    };

    match result {
        Err(e) => {
            error!("Error renaming subcategory {id}: {e}");
            HttpResponse::InternalServerError().finish()
        }
        Ok(None) => HttpResponse::NotFound().finish(),
        Ok(Some(subcategory)) => HttpResponse::Ok().json(subcategory),
    }
}

#[delete("/subcategory/{id}")]
async fn delete(app_state: web::Data<AppState<'_>>, id: web::Path<i32>) -> impl Responder {
    match app_state.database.subcategory.delete(id.into_inner()).await {
        Ok(()) => HttpResponse::Ok().finish(),
        Err(e @ DeleteError::NotFound(_)) => HttpResponse::NotFound().body(e.to_string()),
        Err(e @ DeleteError::InUse(_)) => HttpResponse::Conflict().body(e.to_string()),
        Err(DeleteError::Database(e)) => {
            error!("Error deleting subcategory: {e}");
            HttpResponse::InternalServerError().finish()
        }
    }
}

const EMPTY_NAME: &str = "Subcategory name can't be empty";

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

    async fn call(pool: &PgPool, request: test::TestRequest) -> (StatusCode, Option<Subcategory>) {
        let app_state = web::Data::new(AppState {
            connections: Mutex::new(0),
            database: Arc::new(Database::from_pool(pool.clone())),
        });
        let app = test::init_service(App::new().app_data(app_state).configure(init_editor)).await;
        let response = test::call_service(&app, request.to_request()).await;
        let status = response.status();
        let body = test::read_body(response).await;
        (status, serde_json::from_slice(&body).ok())
    }

    async fn call_create(pool: &PgPool, name: &str) -> (StatusCode, Option<Subcategory>) {
        let request = test::TestRequest::post()
            .uri("/subcategory")
            .set_json(json!({ "name": name }));
        call(pool, request).await
    }

    async fn call_rename(pool: &PgPool, id: i32, name: &str) -> (StatusCode, Option<Subcategory>) {
        let request = test::TestRequest::patch()
            .uri(&format!("/subcategory/{id}"))
            .set_json(json!({ "name": name }));
        call(pool, request).await
    }

    async fn call_delete(pool: &PgPool, id: i32) -> StatusCode {
        let request = test::TestRequest::delete().uri(&format!("/subcategory/{id}"));
        call(pool, request).await.0
    }

    async fn create(pool: &PgPool, name: &str) -> Subcategory {
        call_create(pool, name).await.1.unwrap()
    }

    async fn name_of(pool: &PgPool, id: i32) -> Option<String> {
        sqlx::query!("SELECT name FROM subcategory WHERE id = $1", id)
            .fetch_optional(pool)
            .await
            .unwrap()
            .map(|row| row.name)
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

    async fn put_a_map_in(pool: &PgPool, subcategory: i32) {
        let dataset_id = sqlx::query!(
            "INSERT INTO dataset (short_name, name, description, units, geography_type)
             VALUES ('subcategory_test', 'Subcategory Test', 't', 't', 1)
             RETURNING id"
        )
        .fetch_one(pool)
        .await
        .unwrap()
        .id;
        sqlx::query!(
            "INSERT INTO map_visualization
                 (dataset, map_type, color_palette, scale_type, formatter_type, subcategory)
             VALUES ($1, 1, 1, 2, 3, $2)",
            dataset_id,
            subcategory
        )
        .execute(pool)
        .await
        .unwrap();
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
        let created = create(&pool, "Water Stress").await;

        let (status, existing) = call_create(&pool, "water stress").await;
        assert_eq!(status, StatusCode::CONFLICT);
        assert_eq!(existing.unwrap().id, created.id);
    }

    #[sqlx::test]
    async fn rename_changes_only_the_name(pool: PgPool) {
        let created = create(&pool, "Watr Stress").await;
        let order = order_of(&pool, created.id).await;

        let (status, renamed) = call_rename(&pool, created.id, " Water Stress ").await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(renamed.unwrap().name, "Water Stress");
        assert_eq!(name_of(&pool, created.id).await.unwrap(), "Water Stress");
        assert_eq!(order_of(&pool, created.id).await, order);
    }

    #[sqlx::test]
    async fn rename_can_change_case(pool: PgPool) {
        let created = create(&pool, "water stress").await;

        let (status, _) = call_rename(&pool, created.id, "Water Stress").await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(name_of(&pool, created.id).await.unwrap(), "Water Stress");
    }

    #[sqlx::test]
    async fn rename_refuses_another_subcategorys_name(pool: PgPool) {
        let drought = create(&pool, "Drought").await;
        let floods = create(&pool, "Floods").await;

        let (status, existing) = call_rename(&pool, floods.id, "drought").await;
        assert_eq!(status, StatusCode::CONFLICT);
        assert_eq!(existing.unwrap().id, drought.id);
        assert_eq!(name_of(&pool, floods.id).await.unwrap(), "Floods");
    }

    #[sqlx::test]
    async fn rename_rejects_blank_name(pool: PgPool) {
        let created = create(&pool, "Drought").await;
        let (status, _) = call_rename(&pool, created.id, " ").await;
        assert_eq!(status, StatusCode::BAD_REQUEST);
        assert_eq!(name_of(&pool, created.id).await.unwrap(), "Drought");
    }

    #[sqlx::test]
    async fn rename_missing_subcategory_is_not_found(pool: PgPool) {
        let (status, _) = call_rename(&pool, 999_999, "Drought").await;
        assert_eq!(status, StatusCode::NOT_FOUND);
    }

    #[sqlx::test]
    async fn delete_removes_an_empty_subcategory(pool: PgPool) {
        let created = create(&pool, "Drought").await;

        assert_eq!(call_delete(&pool, created.id).await, StatusCode::OK);
        assert_eq!(name_of(&pool, created.id).await, None);
    }

    #[sqlx::test]
    async fn delete_refuses_a_subcategory_with_maps(pool: PgPool) {
        let created = create(&pool, "Drought").await;
        put_a_map_in(&pool, created.id).await;

        assert_eq!(call_delete(&pool, created.id).await, StatusCode::CONFLICT);
        assert!(name_of(&pool, created.id).await.is_some());
    }

    #[sqlx::test]
    async fn delete_missing_subcategory_is_not_found(pool: PgPool) {
        assert_eq!(call_delete(&pool, 999_999).await, StatusCode::NOT_FOUND);
    }
}
