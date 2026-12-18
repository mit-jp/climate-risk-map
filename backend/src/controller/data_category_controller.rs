use super::AppState;
use crate::{
    controller::map_visualization_controller::MapVisualizationOptions,
    dao::ReorderError,
    model::data_category::{Creator, DataCategory},
};
use actix_web::{delete, get, patch, post, put, web, HttpResponse, Responder};
use log::error;

pub fn init(cfg: &mut web::ServiceConfig) {
    cfg.service(get_all);
}

pub fn init_editor(cfg: &mut web::ServiceConfig) {
    cfg.service(create);
    cfg.service(delete);
    cfg.service(update);
    cfg.service(reorder);
}

#[get("/data-category")]
async fn get_all(
    app_state: web::Data<AppState<'_>>,
    info: web::Query<MapVisualizationOptions>,
) -> impl Responder {
    let data_categories = app_state.database.data_category.all().await;

    match data_categories {
        Err(_) => HttpResponse::NotFound().finish(),
        Ok(mut data_categories) => {
            if info.include_drafts.unwrap_or(false) {
                data_categories.push(DataCategory {
                    id: -1,
                    name: "drafts".to_string(),
                    normalized: false,
                    order: 0,
                });
            }
            HttpResponse::Ok().json(data_categories)
        }
    }
}

#[post("/data-category")]
async fn create(
    app_state: web::Data<AppState<'_>>,
    new_data_category: web::Json<Creator>,
) -> impl Responder {
    let last_order = app_state.database.data_category.last_order().await;

    let data_category = DataCategory {
        order: last_order.unwrap_or(0) + 1,
        id: 0,
        name: new_data_category.name.clone(),
        normalized: new_data_category.normalized,
    };

    let result = app_state
        .database
        .data_category
        .create(&data_category)
        .await;

    match result {
        Err(e) => {
            error!("Error creating data category: {}", e);
            HttpResponse::InternalServerError().finish()
        }
        Ok(result) => HttpResponse::Ok().json(result),
    }
}

#[delete("/data-category/{id}")]
async fn delete(app_state: web::Data<AppState<'_>>, id: web::Path<i32>) -> impl Responder {
    let result = app_state
        .database
        .data_category
        .delete(id.into_inner())
        .await;

    match result {
        Err(e) => {
            error!("Error deleting data category: {}", e);
            HttpResponse::InternalServerError().finish()
        }
        Ok(_) => HttpResponse::Ok().finish(),
    }
}

#[patch("/data-category")]
async fn update(
    app_state: web::Data<AppState<'_>>,
    json: web::Json<DataCategory>,
) -> impl Responder {
    let result = app_state.database.data_category.update(&json).await;

    match result {
        Err(_) => HttpResponse::InternalServerError().finish(),
        Ok(_) => HttpResponse::Ok().finish(),
    }
}

#[put("/data-category/order")]
async fn reorder(app_state: web::Data<AppState<'_>>, ids: web::Json<Vec<i32>>) -> impl Responder {
    reorder_response(app_state.database.data_category.reorder(&ids).await)
}

pub fn reorder_response(result: Result<(), ReorderError>) -> HttpResponse {
    match result {
        Ok(()) => HttpResponse::Ok().finish(),
        Err(e @ ReorderError::Mismatch) => HttpResponse::Conflict().body(e.to_string()),
        Err(e) => {
            error!("Error reordering: {}", e);
            HttpResponse::InternalServerError().finish()
        }
    }
}

#[cfg(test)]
mod tests {
    use crate::controller::{
        data_category_controller, map_visualization_controller, subcategory_controller,
    };
    use crate::{dao::Database, AppState};
    use actix_web::{http::Method, http::StatusCode, test, web, App};
    use serde_json::{json, Value};
    use sqlx::PgPool;
    use std::sync::{Arc, Mutex};

    const TAB_IDS: &str = r#"SELECT id FROM data_category ORDER BY "order""#;
    const SUBCATEGORY_IDS: &str =
        r#"SELECT id FROM subcategory WHERE category = $1 ORDER BY "order""#;
    const MAP_IDS: &str =
        r#"SELECT id FROM map_visualization WHERE subcategory = $1 ORDER BY "order""#;

    async fn ids(pool: &PgPool, query: &'static str, parent: Option<i32>) -> Vec<i32> {
        let query = sqlx::query_scalar(query);
        match parent {
            Some(parent) => query.bind(parent),
            None => query,
        }
        .fetch_all(pool)
        .await
        .unwrap()
    }

    async fn new_tab(pool: &PgPool) -> i32 {
        sqlx::query_scalar(
            r#"INSERT INTO data_category (name, normalized, "order")
            SELECT 'test tab', false, MAX("order") + 1 FROM data_category RETURNING id"#,
        )
        .fetch_one(pool)
        .await
        .unwrap()
    }

    async fn new_subcategory(pool: &PgPool, tab: i32, name: &str) -> i32 {
        sqlx::query_scalar(
            r#"INSERT INTO subcategory (category, name, "order")
            SELECT $1, $2, COALESCE(MAX("order"), 0) + 1 FROM subcategory WHERE category = $1
            RETURNING id"#,
        )
        .bind(tab)
        .bind(name)
        .fetch_one(pool)
        .await
        .unwrap()
    }

    async fn new_draft(pool: &PgPool) -> i32 {
        sqlx::query_scalar(
            "INSERT INTO map_visualization
                (dataset, map_type, color_palette, scale_type, formatter_type)
            SELECT MIN(id), 1, 1, 2, 3 FROM dataset RETURNING id",
        )
        .fetch_one(pool)
        .await
        .unwrap()
    }

    async fn new_maps(pool: &PgPool, subcategory: i32, count: usize) -> Vec<i32> {
        let mut maps = Vec::new();
        for _ in 0..count {
            maps.push(new_draft(pool).await);
        }
        let uri = format!("/subcategory/{subcategory}/map-visualization-order");
        assert_eq!(put(pool, &uri, json!(maps)).await, StatusCode::OK);
        maps
    }

    async fn send(pool: &PgPool, method: Method, uri: &str, body: Value) -> (StatusCode, Value) {
        let app_state = web::Data::new(AppState {
            connections: Mutex::new(0),
            database: Arc::new(Database::from_pool(pool.clone())),
        });
        let app = test::init_service(
            App::new()
                .app_data(app_state)
                .configure(subcategory_controller::init)
                .configure(map_visualization_controller::init)
                .configure(data_category_controller::init_editor)
                .configure(map_visualization_controller::init_editor)
                .configure(subcategory_controller::init_editor),
        )
        .await;
        let request = test::TestRequest::default()
            .method(method)
            .uri(uri)
            .set_json(body)
            .to_request();
        let response = test::call_service(&app, request).await;
        let status = response.status();
        let body = test::read_body(response).await;
        (status, serde_json::from_slice(&body).unwrap_or(Value::Null))
    }

    async fn put(pool: &PgPool, uri: &str, body: Value) -> StatusCode {
        send(pool, Method::PUT, uri, body).await.0
    }

    #[sqlx::test]
    async fn reorders_tabs_and_numbers_them_from_one(pool: PgPool) {
        let mut tabs = ids(&pool, TAB_IDS, None).await;
        tabs.reverse();

        let status = put(&pool, "/data-category/order", json!(tabs)).await;

        assert_eq!(status, StatusCode::OK);
        assert_eq!(ids(&pool, TAB_IDS, None).await, tabs);
        let orders: Vec<i16> =
            sqlx::query_scalar(r#"SELECT "order" FROM data_category ORDER BY 1"#)
                .fetch_all(&pool)
                .await
                .unwrap();
        assert_eq!(orders, (1..=tabs.len() as i16).collect::<Vec<_>>());
    }

    #[sqlx::test]
    async fn rejects_tab_orders_that_do_not_list_every_tab_exactly_once(pool: PgPool) {
        let tabs = ids(&pool, TAB_IDS, None).await;
        let missing_one = &tabs[1..];
        let with_unknown = [tabs.as_slice(), &[i32::MAX]].concat();
        let with_duplicate = [tabs.as_slice(), &tabs[..1]].concat();

        for submitted in [missing_one, &with_unknown, &with_duplicate] {
            let status = put(&pool, "/data-category/order", json!(submitted)).await;

            assert_eq!(status, StatusCode::CONFLICT);
            assert_eq!(ids(&pool, TAB_IDS, None).await, tabs);
        }
    }

    #[sqlx::test]
    async fn reorders_maps_within_a_subcategory(pool: PgPool) {
        let tab = new_tab(&pool).await;
        let subcategory = new_subcategory(&pool, tab, "a").await;
        let neighbour = new_subcategory(&pool, tab, "b").await;
        let mut maps = new_maps(&pool, subcategory, 3).await;
        let neighbour_maps = new_maps(&pool, neighbour, 2).await;
        maps.reverse();

        let uri = format!("/subcategory/{subcategory}/map-visualization-order");
        let status = put(&pool, &uri, json!(maps)).await;

        assert_eq!(status, StatusCode::OK);
        assert_eq!(ids(&pool, MAP_IDS, Some(subcategory)).await, maps);
        assert_eq!(ids(&pool, MAP_IDS, Some(neighbour)).await, neighbour_maps);
    }

    #[sqlx::test]
    async fn a_map_order_moves_in_drafts_and_maps_from_other_subcategories(pool: PgPool) {
        let tab = new_tab(&pool).await;
        let other_tab = new_tab(&pool).await;
        let subcategory = new_subcategory(&pool, tab, "a").await;
        let elsewhere = new_subcategory(&pool, other_tab, "b").await;
        let maps = new_maps(&pool, subcategory, 2).await;
        let maps_elsewhere = new_maps(&pool, elsewhere, 2).await;
        let draft = new_draft(&pool).await;
        let submitted = [maps[0], maps_elsewhere[0], draft, maps[1]];

        let uri = format!("/subcategory/{subcategory}/map-visualization-order");
        let status = put(&pool, &uri, json!(submitted)).await;

        assert_eq!(status, StatusCode::OK);
        assert_eq!(ids(&pool, MAP_IDS, Some(subcategory)).await, submitted);
        assert_eq!(
            ids(&pool, MAP_IDS, Some(elsewhere)).await,
            [maps_elsewhere[1]]
        );
    }

    #[sqlx::test]
    async fn rejects_map_orders_that_drop_repeat_or_invent_maps(pool: PgPool) {
        let tab = new_tab(&pool).await;
        let subcategory = new_subcategory(&pool, tab, "a").await;
        let maps = new_maps(&pool, subcategory, 3).await;
        let missing_one = &maps[1..];
        let with_unknown = [maps.as_slice(), &[i32::MAX]].concat();
        let with_duplicate = [maps.as_slice(), &maps[..1]].concat();

        let uri = format!("/subcategory/{subcategory}/map-visualization-order");
        for submitted in [missing_one, &with_unknown, &with_duplicate] {
            let status = put(&pool, &uri, json!(submitted)).await;

            assert_eq!(status, StatusCode::CONFLICT);
            assert_eq!(ids(&pool, MAP_IDS, Some(subcategory)).await, maps);
        }
        let unknown_subcategory = format!("/subcategory/{}/map-visualization-order", i32::MAX);
        assert_eq!(
            put(&pool, &unknown_subcategory, json!(maps)).await,
            StatusCode::CONFLICT
        );
    }

    #[sqlx::test]
    async fn reorders_a_tabs_subcategories(pool: PgPool) {
        let tab = new_tab(&pool).await;
        let mut subcategories = vec![
            new_subcategory(&pool, tab, "a").await,
            new_subcategory(&pool, tab, "b").await,
            new_subcategory(&pool, tab, "c").await,
        ];
        subcategories.reverse();

        let uri = format!("/data-category/{tab}/subcategory-order");
        let status = put(&pool, &uri, json!(subcategories)).await;

        assert_eq!(status, StatusCode::OK);
        let (_, served) = send(
            &pool,
            Method::GET,
            &format!("/subcategory?category={tab}"),
            Value::Null,
        )
        .await;
        let served: Vec<i64> = served
            .as_array()
            .unwrap()
            .iter()
            .map(|subcategory| subcategory["id"].as_i64().unwrap())
            .collect();
        assert_eq!(
            served,
            subcategories
                .iter()
                .map(|id| i64::from(*id))
                .collect::<Vec<_>>()
        );
    }

    #[sqlx::test]
    async fn a_subcategory_moved_to_another_tab_takes_its_maps(pool: PgPool) {
        let tab = new_tab(&pool).await;
        let other_tab = new_tab(&pool).await;
        let staying = new_subcategory(&pool, tab, "a").await;
        let moving = new_subcategory(&pool, other_tab, "b").await;
        let maps = new_maps(&pool, moving, 2).await;

        let uri = format!("/data-category/{tab}/subcategory-order");
        let status = put(&pool, &uri, json!([moving, staying])).await;

        assert_eq!(status, StatusCode::OK);
        assert_eq!(
            ids(&pool, SUBCATEGORY_IDS, Some(tab)).await,
            [moving, staying]
        );
        assert!(ids(&pool, SUBCATEGORY_IDS, Some(other_tab))
            .await
            .is_empty());
        let (_, served) = send(
            &pool,
            Method::GET,
            "/map-visualization?include_drafts=false",
            Value::Null,
        )
        .await;
        for map in maps {
            assert!(served[tab.to_string()][map.to_string()].is_object());
        }
    }

    #[sqlx::test]
    async fn rejects_subcategory_orders_that_drop_repeat_or_invent_subcategories(pool: PgPool) {
        let tab = new_tab(&pool).await;
        let subcategories = [
            new_subcategory(&pool, tab, "a").await,
            new_subcategory(&pool, tab, "b").await,
        ];

        let uri = format!("/data-category/{tab}/subcategory-order");
        for submitted in [
            vec![subcategories[0]],
            vec![subcategories[0], subcategories[1], i32::MAX],
            vec![subcategories[0], subcategories[1], subcategories[0]],
        ] {
            let status = put(&pool, &uri, json!(submitted)).await;

            assert_eq!(status, StatusCode::CONFLICT);
            assert_eq!(ids(&pool, SUBCATEGORY_IDS, Some(tab)).await, subcategories);
        }
        let unknown_tab = format!("/data-category/{}/subcategory-order", i32::MAX);
        assert_eq!(
            put(&pool, &unknown_tab, json!(subcategories)).await,
            StatusCode::CONFLICT
        );
    }

    #[sqlx::test]
    async fn serves_a_tabs_maps_ordered_by_subcategory_then_position(pool: PgPool) {
        let tab = new_tab(&pool).await;
        let first = new_subcategory(&pool, tab, "a").await;
        let second = new_subcategory(&pool, tab, "b").await;
        let second_maps = new_maps(&pool, second, 2).await;
        let first_maps = new_maps(&pool, first, 2).await;

        let (status, served) = send(
            &pool,
            Method::GET,
            "/map-visualization?include_drafts=false",
            Value::Null,
        )
        .await;

        assert_eq!(status, StatusCode::OK);
        let expected = [first_maps, second_maps].concat();
        for (position, map) in expected.iter().enumerate() {
            let served = &served[tab.to_string()][map.to_string()];
            assert_eq!(served["order"], json!(position + 1));
        }
    }

    #[sqlx::test]
    async fn publishing_appends_to_the_tabs_untitled_subcategory(pool: PgPool) {
        let tab = new_tab(&pool).await;
        new_subcategory(&pool, tab, "named").await;
        let (first, second) = (new_draft(&pool).await, new_draft(&pool).await);

        for map in [first, second] {
            let uri = format!("/map-visualization/{map}/publish");
            assert_eq!(
                put(&pool, &uri, json!({ "category": tab })).await,
                StatusCode::OK
            );
        }

        let untitled: Vec<i32> =
            sqlx::query_scalar("SELECT id FROM subcategory WHERE category = $1 AND name IS NULL")
                .bind(tab)
                .fetch_all(&pool)
                .await
                .unwrap();
        assert_eq!(untitled.len(), 1);
        assert_eq!(ids(&pool, SUBCATEGORY_IDS, Some(tab)).await[1], untitled[0]);
        assert_eq!(
            ids(&pool, MAP_IDS, Some(untitled[0])).await,
            [first, second]
        );
    }

    #[sqlx::test]
    async fn unpublishing_turns_a_map_back_into_a_draft(pool: PgPool) {
        let tab = new_tab(&pool).await;
        let subcategory = new_subcategory(&pool, tab, "a").await;
        let maps = new_maps(&pool, subcategory, 2).await;

        let uri = format!("/map-visualization/{}/unpublish", maps[0]);
        let status = put(&pool, &uri, Value::Null).await;

        assert_eq!(status, StatusCode::OK);
        assert_eq!(ids(&pool, MAP_IDS, Some(subcategory)).await, [maps[1]]);
        let (_, served) = send(
            &pool,
            Method::GET,
            "/map-visualization?include_drafts=true",
            Value::Null,
        )
        .await;
        assert!(served["-1"][maps[0].to_string()].is_object());
    }

    #[sqlx::test]
    async fn creates_renames_and_deletes_subcategories(pool: PgPool) {
        let tab = new_tab(&pool).await;
        let existing = new_subcategory(&pool, tab, "a").await;

        let (status, created) = send(
            &pool,
            Method::POST,
            "/subcategory",
            json!({ "category": tab, "name": "b" }),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        let created = created["id"].as_i64().unwrap() as i32;
        assert_eq!(
            ids(&pool, SUBCATEGORY_IDS, Some(tab)).await,
            [existing, created]
        );

        let uri = format!("/subcategory/{created}");
        let (status, _) = send(&pool, Method::PATCH, &uri, json!({ "name": "c" })).await;
        assert_eq!(status, StatusCode::OK);
        let name: Option<String> = sqlx::query_scalar("SELECT name FROM subcategory WHERE id = $1")
            .bind(created)
            .fetch_one(&pool)
            .await
            .unwrap();
        assert_eq!(name.as_deref(), Some("c"));

        let (status, _) = send(&pool, Method::DELETE, &uri, Value::Null).await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(ids(&pool, SUBCATEGORY_IDS, Some(tab)).await, [existing]);
    }

    #[sqlx::test]
    async fn rejects_a_second_untitled_subcategory_in_a_tab(pool: PgPool) {
        let tab = new_tab(&pool).await;
        let named = new_subcategory(&pool, tab, "a").await;
        let untitled = json!({ "category": tab, "name": null });
        assert_eq!(
            send(&pool, Method::POST, "/subcategory", untitled.clone())
                .await
                .0,
            StatusCode::OK
        );

        let (created_status, _) = send(&pool, Method::POST, "/subcategory", untitled).await;
        let uri = format!("/subcategory/{named}");
        let (renamed_status, _) = send(&pool, Method::PATCH, &uri, json!({ "name": null })).await;

        assert_eq!(created_status, StatusCode::CONFLICT);
        assert_eq!(renamed_status, StatusCode::CONFLICT);
    }

    #[sqlx::test]
    async fn rejects_deleting_a_subcategory_that_has_maps(pool: PgPool) {
        let tab = new_tab(&pool).await;
        let subcategory = new_subcategory(&pool, tab, "a").await;
        let maps = new_maps(&pool, subcategory, 1).await;

        let uri = format!("/subcategory/{subcategory}");
        let (status, _) = send(&pool, Method::DELETE, &uri, Value::Null).await;

        assert_eq!(status, StatusCode::CONFLICT);
        assert_eq!(ids(&pool, MAP_IDS, Some(subcategory)).await, maps);
    }

    #[sqlx::test]
    async fn deletes_a_tab_whose_subcategories_are_empty(pool: PgPool) {
        let tab = new_tab(&pool).await;
        new_subcategory(&pool, tab, "a").await;

        let uri = format!("/data-category/{tab}");
        let (status, _) = send(&pool, Method::DELETE, &uri, Value::Null).await;

        assert_eq!(status, StatusCode::OK);
        assert!(!ids(&pool, TAB_IDS, None).await.contains(&tab));
    }
}
