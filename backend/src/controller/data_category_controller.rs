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
        data_category_controller, map_visualization_collection_controller, subcategory_controller,
    };
    use crate::{dao::Database, AppState};
    use actix_web::{http::StatusCode, test, web, App};
    use sqlx::PgPool;
    use std::sync::{Arc, Mutex};

    const TAB_IDS: &str = r#"SELECT id FROM data_category ORDER BY "order""#;
    const MAP_IDS: &str = r#"SELECT map_visualization FROM map_visualization_collection
        WHERE category = $1 ORDER BY "order""#;
    const TAB_SUBCATEGORY_IDS: &str = r#"SELECT subcategory FROM category_subcategory
        WHERE category = $1 ORDER BY "order""#;

    async fn ids(pool: &PgPool, query: &'static str, tab: Option<i32>) -> Vec<i32> {
        let query = sqlx::query_scalar(query);
        match tab {
            Some(tab) => query.bind(tab),
            None => query,
        }
        .fetch_all(pool)
        .await
        .unwrap()
    }

    async fn tab_with_several_maps(pool: &PgPool) -> i32 {
        sqlx::query_scalar(
            "SELECT category FROM map_visualization_collection
            GROUP BY category HAVING count(*) > 2 ORDER BY category LIMIT 1",
        )
        .fetch_one(pool)
        .await
        .unwrap()
    }

    async fn put(pool: &PgPool, uri: &str, ids: &[i32]) -> StatusCode {
        let app_state = web::Data::new(AppState {
            connections: Mutex::new(0),
            database: Arc::new(Database::from_pool(pool.clone())),
        });
        let app = test::init_service(
            App::new()
                .app_data(app_state)
                .configure(data_category_controller::init_editor)
                .configure(map_visualization_collection_controller::init_editor)
                .configure(subcategory_controller::init_editor),
        )
        .await;
        let request = test::TestRequest::put().uri(uri).set_json(ids).to_request();
        test::call_service(&app, request).await.status()
    }

    async fn served_subcategory_ids(pool: &PgPool, uri: &str) -> Vec<i32> {
        let app_state = web::Data::new(AppState {
            connections: Mutex::new(0),
            database: Arc::new(Database::from_pool(pool.clone())),
        });
        let app = test::init_service(
            App::new()
                .app_data(app_state)
                .configure(subcategory_controller::init),
        )
        .await;
        let request = test::TestRequest::get().uri(uri).to_request();
        let subcategories: Vec<serde_json::Value> =
            test::call_and_read_body_json(&app, request).await;
        subcategories
            .iter()
            .map(|subcategory| subcategory["id"].as_i64().unwrap() as i32)
            .collect()
    }

    #[sqlx::test]
    async fn reorders_tabs_and_numbers_them_from_one(pool: PgPool) {
        let mut tabs = ids(&pool, TAB_IDS, None).await;
        tabs.reverse();

        let status = put(&pool, "/data-category/order", &tabs).await;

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
            let status = put(&pool, "/data-category/order", submitted).await;

            assert_eq!(status, StatusCode::CONFLICT);
            assert_eq!(ids(&pool, TAB_IDS, None).await, tabs);
        }
    }

    #[sqlx::test]
    async fn reorders_maps_in_one_tab_only(pool: PgPool) {
        let tab = tab_with_several_maps(&pool).await;
        let other_tab: i32 = sqlx::query_scalar(
            "SELECT category FROM map_visualization_collection WHERE category != $1 LIMIT 1",
        )
        .bind(tab)
        .fetch_one(&pool)
        .await
        .unwrap();
        let other_maps = ids(&pool, MAP_IDS, Some(other_tab)).await;
        let mut maps = ids(&pool, MAP_IDS, Some(tab)).await;
        maps.reverse();

        let uri = format!("/data-category/{tab}/map-visualization-order");
        let status = put(&pool, &uri, &maps).await;

        assert_eq!(status, StatusCode::OK);
        assert_eq!(ids(&pool, MAP_IDS, Some(tab)).await, maps);
        assert_eq!(ids(&pool, MAP_IDS, Some(other_tab)).await, other_maps);
    }

    #[sqlx::test]
    async fn rejects_map_orders_that_do_not_match_the_tab(pool: PgPool) {
        let tab = tab_with_several_maps(&pool).await;
        let maps = ids(&pool, MAP_IDS, Some(tab)).await;
        let map_from_elsewhere: i32 = sqlx::query_scalar(
            "SELECT id FROM map_visualization WHERE id NOT IN
            (SELECT map_visualization FROM map_visualization_collection WHERE category = $1)
            LIMIT 1",
        )
        .bind(tab)
        .fetch_one(&pool)
        .await
        .unwrap();
        let missing_one = &maps[1..];
        let with_foreign = [maps.as_slice(), &[map_from_elsewhere]].concat();

        let uri = format!("/data-category/{tab}/map-visualization-order");
        for submitted in [missing_one, &with_foreign] {
            let status = put(&pool, &uri, submitted).await;

            assert_eq!(status, StatusCode::CONFLICT);
            assert_eq!(ids(&pool, MAP_IDS, Some(tab)).await, maps);
        }
    }

    #[sqlx::test]
    async fn serves_a_tabs_ordered_subcategories_first_then_the_rest_by_name(pool: PgPool) {
        let by_name = served_subcategory_ids(&pool, "/subcategory").await;
        let tabs = ids(&pool, TAB_IDS, None).await;
        let (tab, other_tab) = (tabs[0], tabs[1]);
        let other_tab_uri = format!("/subcategory?category={other_tab}");
        let other_tab_before = served_subcategory_ids(&pool, &other_tab_uri).await;
        let chosen = [by_name[2], by_name[0]];

        let uri = format!("/data-category/{tab}/subcategory-order");
        let status = put(&pool, &uri, &chosen).await;

        assert_eq!(status, StatusCode::OK);
        let rest: Vec<i32> = by_name
            .iter()
            .copied()
            .filter(|id| !chosen.contains(id))
            .collect();
        assert_eq!(
            served_subcategory_ids(&pool, &format!("/subcategory?category={tab}")).await,
            [chosen.as_slice(), &rest].concat()
        );
        assert_eq!(
            served_subcategory_ids(&pool, &other_tab_uri).await,
            other_tab_before
        );
        assert_eq!(served_subcategory_ids(&pool, "/subcategory").await, by_name);
    }

    #[sqlx::test]
    async fn a_new_subcategory_order_replaces_the_tabs_previous_one(pool: PgPool) {
        let subcategories = served_subcategory_ids(&pool, "/subcategory").await;
        let tab = ids(&pool, TAB_IDS, None).await[0];
        let uri = format!("/data-category/{tab}/subcategory-order");
        put(&pool, &uri, &subcategories[..3]).await;

        let status = put(&pool, &uri, &[subcategories[1], subcategories[0]]).await;

        assert_eq!(status, StatusCode::OK);
        assert_eq!(
            ids(&pool, TAB_SUBCATEGORY_IDS, Some(tab)).await,
            [subcategories[1], subcategories[0]]
        );
    }

    #[sqlx::test]
    async fn rejects_subcategory_orders_with_unknown_or_repeated_ids(pool: PgPool) {
        let subcategories = served_subcategory_ids(&pool, "/subcategory").await;
        let tab = ids(&pool, TAB_IDS, None).await[0];
        let uri = format!("/data-category/{tab}/subcategory-order");
        put(&pool, &uri, &subcategories[..2]).await;

        for submitted in [
            [subcategories[0], i32::MAX],
            [subcategories[0], subcategories[0]],
        ] {
            let status = put(&pool, &uri, &submitted).await;

            assert_eq!(status, StatusCode::CONFLICT);
            assert_eq!(
                ids(&pool, TAB_SUBCATEGORY_IDS, Some(tab)).await,
                subcategories[..2]
            );
        }
        let unknown_tab = format!("/data-category/{}/subcategory-order", i32::MAX);
        assert_eq!(
            put(&pool, &unknown_tab, &subcategories[..2]).await,
            StatusCode::CONFLICT
        );
    }

    #[sqlx::test]
    async fn deletes_a_tab_that_has_its_own_subcategory_order(pool: PgPool) {
        let subcategories = served_subcategory_ids(&pool, "/subcategory").await;
        let tab: i32 = sqlx::query_scalar(
            r#"INSERT INTO data_category (name, normalized, "order")
            VALUES ('reorder test', false, 32000) RETURNING id"#,
        )
        .fetch_one(&pool)
        .await
        .unwrap();
        let uri = format!("/data-category/{tab}/subcategory-order");
        put(&pool, &uri, &subcategories[..2]).await;

        let app_state = web::Data::new(AppState {
            connections: Mutex::new(0),
            database: Arc::new(Database::from_pool(pool.clone())),
        });
        let app = test::init_service(
            App::new()
                .app_data(app_state)
                .configure(data_category_controller::init_editor),
        )
        .await;
        let request = test::TestRequest::delete()
            .uri(&format!("/data-category/{tab}"))
            .to_request();
        let status = test::call_service(&app, request).await.status();

        assert_eq!(status, StatusCode::OK);
        assert!(!ids(&pool, TAB_IDS, None).await.contains(&tab));
    }
}
