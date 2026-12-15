use crate::model::data_source::Diff;

use super::AppState;
use actix_web::{delete, get, patch, post, web, HttpResponse, Responder};
use derive_more::Display;
use log::error;

pub fn init(cfg: &mut web::ServiceConfig) {
    cfg.service(get_all);
}

pub fn init_editor(cfg: &mut web::ServiceConfig) {
    cfg.service(update);
    cfg.service(delete);
    cfg.service(restore);
}

#[patch("/data-source")]
async fn update(
    app_state: web::Data<AppState<'_>>,
    data_source: web::Json<Diff>,
) -> impl Responder {
    let result = app_state.database.data_source.update(&data_source).await;

    match result {
        Err(_) => HttpResponse::NotFound().finish(),
        Ok(_) => HttpResponse::Ok().finish(),
    }
}

#[get("/data-source")]
async fn get_all(app_state: web::Data<AppState<'_>>) -> impl Responder {
    let data_sources = app_state.database.data_source.all().await;

    match data_sources {
        Err(_) => HttpResponse::NotFound().finish(),
        Ok(data_sources) => HttpResponse::Ok().json(data_sources),
    }
}

#[delete("/data-source/{id}")]
async fn delete(
    id: web::Path<i32>,
    app_state: web::Data<AppState<'_>>,
) -> Result<HttpResponse, Error> {
    app_state
        .database
        .data_source
        .delete(id.into_inner())
        .await
        .map_err(Error)?;
    Ok(HttpResponse::Ok().finish())
}

#[post("/data-source/{id}/restore")]
async fn restore(id: web::Path<i32>, app_state: web::Data<AppState<'_>>) -> HttpResponse {
    let result = app_state
        .database
        .data_source
        .restore(id.into_inner())
        .await;
    super::restored(result, "data source")
}

#[derive(Debug, Display)]
struct Error(sqlx::Error);

impl actix_web::error::ResponseError for Error {
    fn error_response(&self) -> HttpResponse {
        error!("{self}");
        HttpResponse::build(self.status_code()).finish()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::dao::Database;
    use crate::AppState;
    use actix_web::http::StatusCode;
    use actix_web::{test, App};
    use sqlx::PgPool;
    use std::sync::{Arc, Mutex};

    struct Seed {
        source_id: i32,
        map_visualization_id: i32,
    }

    async fn seed(pool: &PgPool) -> Seed {
        let source_id = sqlx::query!(
            "INSERT INTO data_source (name, description, link)
             VALUES ('src cascade test', 'test source', 'https://example.com')
             RETURNING id"
        )
        .fetch_one(pool)
        .await
        .unwrap()
        .id;

        let dataset_id = sqlx::query!(
            "INSERT INTO dataset (short_name, name, description, units, geography_type)
             VALUES ('src_cascade_test', 'Src Cascade Test', 't', 't', 1)
             RETURNING id"
        )
        .fetch_one(pool)
        .await
        .unwrap()
        .id;

        let map_visualization_id = sqlx::query!(
            "INSERT INTO map_visualization
                 (dataset, map_type, color_palette, scale_type, formatter_type, default_source)
             VALUES ($1, 1, 1, 2, 3, $2)
             RETURNING id",
            dataset_id,
            source_id
        )
        .fetch_one(pool)
        .await
        .unwrap()
        .id;

        sqlx::query!(
            "INSERT INTO data (dataset, source, start_date, end_date, value, geography_type, id)
             SELECT $1, $2, '2020-01-01', '2020-12-31', 1.0, geography_type, id
             FROM geo_id LIMIT 1",
            dataset_id,
            source_id
        )
        .execute(pool)
        .await
        .unwrap();

        Seed {
            source_id,
            map_visualization_id,
        }
    }

    async fn call_delete(pool: &PgPool, source_id: i32) -> StatusCode {
        let app_state = web::Data::new(AppState {
            connections: Mutex::new(0),
            database: Arc::new(Database::from_pool(pool.clone())),
        });
        let app = test::init_service(App::new().app_data(app_state).configure(init_editor)).await;
        let request = test::TestRequest::delete()
            .uri(&format!("/data-source/{source_id}"))
            .to_request();
        test::call_service(&app, request).await.status()
    }

    async fn call(pool: &PgPool, request: test::TestRequest) -> StatusCode {
        let app_state = web::Data::new(AppState {
            connections: Mutex::new(0),
            database: Arc::new(Database::from_pool(pool.clone())),
        });
        let app = test::init_service(
            App::new()
                .app_data(app_state)
                .configure(init)
                .configure(init_editor),
        )
        .await;
        test::call_service(&app, request.to_request())
            .await
            .status()
    }

    async fn is_deleted(pool: &PgPool, source_id: i32) -> bool {
        sqlx::query!(
            "SELECT deleted_at FROM data_source WHERE id = $1",
            source_id
        )
        .fetch_one(pool)
        .await
        .unwrap()
        .deleted_at
        .is_some()
    }

    async fn data_count(pool: &PgPool, source_id: i32) -> i64 {
        sqlx::query!(
            r#"SELECT COUNT(*) AS "count!" FROM data WHERE source = $1"#,
            source_id
        )
        .fetch_one(pool)
        .await
        .unwrap()
        .count
    }

    async fn default_source(pool: &PgPool, map_visualization_id: i32) -> Option<i32> {
        sqlx::query!(
            "SELECT default_source FROM map_visualization WHERE id = $1",
            map_visualization_id
        )
        .fetch_one(pool)
        .await
        .unwrap()
        .default_source
    }

    async fn listed(pool: &PgPool, source_id: i32) -> bool {
        Database::from_pool(pool.clone())
            .data_source
            .all()
            .await
            .unwrap()
            .iter()
            .any(|source| source.id == source_id)
    }

    #[sqlx::test]
    async fn delete_hides_the_source_and_keeps_its_rows(pool: PgPool) {
        let seed = seed(&pool).await;

        let status = call_delete(&pool, seed.source_id).await;
        assert!(status.is_success(), "expected success, got {}", status);

        assert!(is_deleted(&pool, seed.source_id).await);
        assert!(!listed(&pool, seed.source_id).await);
        assert_eq!(data_count(&pool, seed.source_id).await, 1);
        assert_eq!(
            default_source(&pool, seed.map_visualization_id).await,
            Some(seed.source_id),
            "the map should keep pointing at the source so a restore brings it back"
        );
    }

    #[sqlx::test]
    async fn restore_brings_the_source_back(pool: PgPool) {
        let seed = seed(&pool).await;
        call_delete(&pool, seed.source_id).await;

        let request =
            test::TestRequest::post().uri(&format!("/data-source/{}/restore", seed.source_id));
        let status = call(&pool, request).await;

        assert!(status.is_success(), "expected success, got {}", status);
        assert!(!is_deleted(&pool, seed.source_id).await);
        assert!(listed(&pool, seed.source_id).await);
    }

    #[sqlx::test]
    async fn a_deleted_source_frees_its_name_but_cannot_be_restored_over_it(pool: PgPool) {
        let seed = seed(&pool).await;
        call_delete(&pool, seed.source_id).await;
        sqlx::query!(
            "INSERT INTO data_source (name, description, link)
             VALUES ('src cascade test', 'same name', 'https://example.com')"
        )
        .execute(&pool)
        .await
        .expect("a deleted source's name should be free");

        let request =
            test::TestRequest::post().uri(&format!("/data-source/{}/restore", seed.source_id));
        let status = call(&pool, request).await;

        assert_eq!(status, StatusCode::CONFLICT);
        assert!(is_deleted(&pool, seed.source_id).await);
    }

    #[sqlx::test]
    async fn restoring_a_live_source_is_not_found(pool: PgPool) {
        let seed = seed(&pool).await;
        let request =
            test::TestRequest::post().uri(&format!("/data-source/{}/restore", seed.source_id));
        assert_eq!(call(&pool, request).await, StatusCode::NOT_FOUND);
    }
}
