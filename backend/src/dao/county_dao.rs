use super::Table;
use crate::model::geo_id::County;

impl<'c> Table<'c, County> {
    pub async fn all(&self) -> Result<Vec<County>, sqlx::Error> {
        sqlx::query_as!(
            County,
            "
            SELECT id, name
            FROM geo_id
            WHERE geography_type = 1
            ORDER BY id
            "
        )
        .fetch_all(&*self.pool)
        .await
    }
}

#[cfg(test)]
mod tests {
    use serde_json::Value;
    use sqlx::PgPool;
    use std::collections::BTreeSet;

    const USA_MAP: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../frontend/public/usa.json");

    /// The counties with a shape in a TopoJSON map. A county is any shape with a 5-digit id,
    /// whichever of the map's objects it's in: the map keeps counties in several objects, one
    /// per version of the counties that changed.
    fn counties_with_a_shape(map: &Value) -> BTreeSet<i64> {
        map["objects"]
            .as_object()
            .expect("the map has no objects")
            .values()
            .filter_map(|object| object["geometries"].as_array())
            .flatten()
            .filter_map(|geometry| geometry["id"].as_str())
            .filter(|id| id.len() == 5 && id.bytes().all(|byte| byte.is_ascii_digit()))
            .map(|id| id.parse().unwrap())
            .collect()
    }

    #[sqlx::test]
    async fn every_county_has_a_shape_in_the_usa_map(pool: PgPool) {
        let counties: Vec<i64> = sqlx::query_scalar(
            "SELECT id FROM geo_id
            WHERE geography_type = (SELECT id FROM geography_type WHERE name = 'usa-county')
            ORDER BY id",
        )
        .fetch_all(&pool)
        .await
        .unwrap();
        assert!(!counties.is_empty(), "the database has no counties");

        let map = std::fs::read_to_string(USA_MAP).unwrap();
        let shapes = counties_with_a_shape(&serde_json::from_str(&map).unwrap());
        let missing: Vec<String> = counties
            .iter()
            .filter(|id| !shapes.contains(id))
            .map(|id| format!("{id:05}"))
            .collect();

        assert!(
            missing.is_empty(),
            "{} of the database's {} counties have no shape in frontend/public/usa.json, so \
            their data can't be drawn: {}. Add them to the map in mit-jp/map-data-cleaning \
            (usa counties/convert.fish).",
            missing.len(),
            counties.len(),
            missing.join(", ")
        );
    }
}
