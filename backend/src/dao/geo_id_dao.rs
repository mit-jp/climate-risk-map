use crate::model::geo_id::{self, GeoId};

use super::Table;
use std::collections::HashSet;

impl<'c> Table<'c, GeoId> {
    pub async fn all(&self) -> Result<Vec<geo_id::Named>, sqlx::Error> {
        sqlx::query_as!(
            geo_id::Named,
            "
            SELECT
                geo_id.name,
                geo_id.id,
                geography_type.name as geography_type
            FROM geo_id, geography_type
            WHERE geo_id.geography_type = geography_type.id
            ORDER BY geography_type, geo_id.name
            "
        )
        .fetch_all(&*self.pool)
        .await
    }

    pub async fn names(&self, geography_type: i32) -> Result<Vec<geo_id::GeoName>, sqlx::Error> {
        sqlx::query_as!(
            geo_id::GeoName,
            // "parent_name?" forces the column to be nullable. sqlx infers it as NOT NULL, missing the
            // LEFT JOIN, and that compiles fine: names of geographies without a parent (nations)
            // would then fail at runtime. https://github.com/transact-rs/sqlx/issues/367
            r#"
            SELECT geo_id.id, geo_id.name, parent.name AS "parent_name?"
            FROM geo_id
            LEFT JOIN geo_id AS parent
                ON parent.geography_type = geo_id.parent_geography_type
                AND parent.id = geo_id.parent_id
            WHERE geo_id.geography_type = $1
            ORDER BY geo_id.id
            "#,
            geography_type
        )
        .fetch_all(&*self.pool)
        .await
    }

    pub async fn get_invalid_ids(
        &self,
        geo_ids: &HashSet<GeoId>,
    ) -> Result<Vec<GeoId>, sqlx::Error> {
        let mut ids: Vec<i64> = Vec::new();
        let mut geography_types: Vec<i32> = Vec::new();

        for geo_id in geo_ids {
            ids.push(geo_id.id);
            geography_types.push(geo_id.geography_type);
        }

        sqlx::query_as(
            "
            SELECT missing.id, missing.geography_type
            FROM UNNEST($1, $2) AS missing(id, geography_type)
            LEFT JOIN geo_id
                ON geo_id.geography_type = missing.geography_type
                AND geo_id.id = missing.id
            WHERE geo_id.geography_type IS NULL
            ",
        )
        .bind(ids)
        .bind(geography_types)
        .fetch_all(&*self.pool)
        .await
    }

    /// Find which of these counties have a `since` or an `until`
    pub async fn counties_with_vintages(
        &self,
        geography_type: i32,
        ids: &[i64],
    ) -> Result<Vec<geo_id::CountyVintageRange>, sqlx::Error> {
        sqlx::query_as(
            "
            SELECT id, name, since, until
            FROM geo_id
            WHERE geography_type = $1
            AND id = ANY($2)
            AND (since IS NOT NULL OR until IS NOT NULL)
            ORDER BY id
            ",
        )
        .bind(geography_type)
        .bind(ids)
        .fetch_all(&*self.pool)
        .await
    }
}

#[cfg(test)]
mod tests {
    use crate::dao::Database;
    use serde_json::Value;
    use sqlx::PgPool;
    use std::collections::BTreeMap;

    const USA_MAP: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../frontend/public/usa.json");

    #[sqlx::test(migrator = "crate::MIGRATOR")]
    async fn it_finds_the_vintages_of_the_counties_that_changed(pool: PgPool) {
        let geo_ids = Database::from_pool(pool).geo_id;
        // Fairfield (Connecticut's counties ended in 2021), Capitol (its planning regions began
        // in 2022), and Essex, Massachusetts, which hasn't changed
        let vintages = geo_ids
            .counties_with_vintages(1, &[9001, 9110, 25009])
            .await
            .unwrap();
        let vintages: Vec<_> = vintages
            .iter()
            .map(|county| (county.id, county.since, county.until))
            .collect();
        assert_eq!(
            vintages,
            vec![(9001, None, Some(2021)), (9110, Some(2022), None)]
        );
    }

    /// The map says which vintages have each county too, so that it can draw without asking
    /// the server. This keeps the two from disagreeing.
    #[sqlx::test(migrator = "crate::MIGRATOR")]
    async fn the_usa_map_and_the_database_agree_on_county_vintages(pool: PgPool) {
        type Vintages = BTreeMap<i64, (Option<i64>, Option<i64>)>;

        let in_database: Vintages = sqlx::query_as::<_, (i64, Option<i16>, Option<i16>)>(
            "SELECT id, since, until FROM geo_id
            WHERE geography_type = (SELECT id FROM geography_type WHERE name = 'usa-county')
            AND (since IS NOT NULL OR until IS NOT NULL)",
        )
        .fetch_all(&pool)
        .await
        .unwrap()
        .into_iter()
        .map(|(id, since, until)| (id, (since.map(i64::from), until.map(i64::from))))
        .collect();

        let map = std::fs::read_to_string(USA_MAP).unwrap();
        let map: Value = serde_json::from_str(&map).unwrap();
        let in_map: Vintages = map["objects"]["counties"]["geometries"]
            .as_array()
            .expect("the map has no counties")
            .iter()
            .map(|county| {
                let id = county["id"].as_str().unwrap().parse().unwrap();
                let properties = &county["properties"];
                (
                    id,
                    (properties["since"].as_i64(), properties["until"].as_i64()),
                )
            })
            .filter(|(_, vintages)| *vintages != (None, None))
            .collect();

        assert!(
            !in_database.is_empty(),
            "the database has no county vintages"
        );
        assert_eq!(
            in_map, in_database,
            "frontend/public/usa.json (left) and geo_id (right) disagree on the since and until \
            of these counties. Change the map in mit-jp/map-data-cleaning (usa counties/convert.fish) \
            or geo_id in a migration, so that they match."
        );
    }
}
