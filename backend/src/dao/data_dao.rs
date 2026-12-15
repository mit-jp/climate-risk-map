use super::Table;
use crate::controller::data_controller::PercentileInfo;
use crate::model::data::{self, Creator, Data, Overlap, Simple, SourceAndDate, StoredCounty};
use sqlx::{postgres::PgQueryResult, PgConnection};
use std::collections::HashSet;
use time::Date;

impl<'c> Table<'c, Data> {
    pub async fn by_dataset(
        &self,
        dataset: i32,
        source_and_date: &data::SourceAndDate,
    ) -> Result<Vec<Simple>, sqlx::Error> {
        sqlx::query_as!(
            Simple,
            "
            SELECT id, value
            FROM data
            WHERE dataset = $1
            AND source = $2
            AND start_date = $3
            AND end_date = $4
            ",
            dataset,
            source_and_date.source,
            source_and_date.start_date,
            source_and_date.end_date,
        )
        .fetch_all(&*self.pool)
        .await
    }

    pub async fn by_map_visualization(
        &self,
        map_visualization: i32,
        source_and_date: &SourceAndDate,
    ) -> Result<Vec<Simple>, sqlx::Error> {
        sqlx::query_as!(
            Simple,
            "
            SELECT data.id, data.value
            FROM data, map_visualization
            WHERE data.dataset = map_visualization.dataset
            AND map_visualization.id = $1
            AND data.source = $2
            AND data.start_date = $3
            AND data.end_date = $4
            ",
            map_visualization,
            source_and_date.source,
            source_and_date.start_date,
            source_and_date.end_date
        )
        .fetch_all(&*self.pool)
        .await
    }

    /**
     * The percentile for a given geo-id for all datasets in a category
     */
    pub async fn percentile(
        &self,
        info: PercentileInfo,
    ) -> Result<Vec<data::Percentile>, sqlx::Error> {
        sqlx::query_as!(
            data::Percentile,
            r#"
        SELECT
            entry.dataset,
            entry.dataset_name,
            entry.source as "source!",
            entry.start_date as "start_date!",
            entry.end_date as "end_date!",
            entry.units,
            entry.formatter_type,
            entry.decimals,
            (
                SELECT
                    value
                FROM
                    data
                WHERE
                    id = $1
                    AND dataset = entry.dataset
                    AND source = entry.source
                    AND start_date = entry.start_date
                    AND end_date = entry.end_date
            ),
            CASE (
                SELECT
                    value
                FROM
                    data
                WHERE
                    id = $1
                    AND dataset = entry.dataset
                    AND source = entry.source
                    AND start_date = entry.start_date
                    AND end_date = entry.end_date
            ) 
            WHEN NULL THEN NULL 
            WHEN 0 THEN 0
            ELSE (
                SELECT percent_rank FROM
                (SELECT *,
                  percent_rank() OVER (ORDER BY CASE WHEN entry.invert_normalized THEN -value ELSE value END) AS percent_rank
                FROM 
                    (SELECT * FROM data
                        WHERE 
                            dataset = entry.dataset
                            AND source = entry.source
                            AND start_date = entry.start_date
                            AND end_date = entry.end_date
                            AND value != 0
                    UNION
                    SELECT
                      0 AS dataset,
                      0 AS source,
                      '2000-01-01' AS start_date,
                      '2000-01-01' AS end_date,
                      0 AS value,
                      0 AS id,
                      0 AS geography_type)
                            AS state_data) AS percents
                WHERE
                    id = $1
                    AND dataset = entry.dataset
                    AND source = entry.source
                    AND start_date = entry.start_date
                    AND end_date = entry.end_date
            )
        END
        FROM
            data,
            (
                SELECT
                    map_visualization.dataset,
                    dataset.name as dataset_name,
                    COALESCE(default_source, source) AS source,
                    COALESCE(default_start_date, start_date) AS start_date,
                    COALESCE(default_end_date, end_date) AS end_date,
                    invert_normalized,
                    units,
                    formatter_type,
                    decimals
                FROM
                    map_visualization,
                    map_visualization_collection,
                    dataset,
                    (
                        SELECT
                            dataset,
                            MAX(end_date) AS end_date,
                            MAX(start_date) AS start_date,
                            MAX("source") AS source
                        FROM
                            data
                        GROUP BY
                            dataset
                    ) AS cd
                WHERE
                    map_visualization_collection.category = $2
                    AND map_visualization.dataset = dataset.id
                    AND cd.dataset = map_visualization.dataset
                    AND map_visualization_collection.map_visualization = map_visualization.id
                    AND dataset.geography_type = $3
            ) AS entry
        WHERE
            data.dataset = entry.dataset
            AND data.source = entry.source
            AND data.start_date = entry.start_date
            AND data.end_date = entry.end_date
        GROUP BY
            entry.dataset,
            entry.dataset_name,
            entry.source,
            entry.start_date,
            entry.end_date,
            entry.units,
            entry.formatter_type,
            entry.decimals,
            entry.invert_normalized;
        "#,
            info.geo_id,
            info.category,
            info.geography_type
        )
        .fetch_all(&*self.pool)
        .await
    }

    /**
     * The percentile of a given geo-id among the geo-ids that share its parent (e.g. a county
     * among the counties in its state) for all datasets in a category
     */
    pub async fn percentile_within_parent(
        &self,
        info: PercentileInfo,
    ) -> Result<Vec<data::Percentile>, sqlx::Error> {
        sqlx::query_as!(
            data::Percentile,
            r#"
        WITH siblings AS (
            SELECT sibling.id
            FROM geo_id AS self
            JOIN geo_id AS sibling
                ON sibling.geography_type = self.geography_type
                AND sibling.parent_geography_type = self.parent_geography_type
                AND sibling.parent_id = self.parent_id
            WHERE self.geography_type = $3 AND self.id = $1
        )
        SELECT
            entry.dataset,
            entry.dataset_name,
            entry.source as "source!",
            entry.start_date as "start_date!",
            entry.end_date as "end_date!",
            entry.units,
            entry.formatter_type,
            entry.decimals,
            (
                SELECT
                    value
                FROM
                    data
                WHERE
                    geography_type = $3
                    AND id = $1
                    AND dataset = entry.dataset
                    AND source = entry.source
                    AND start_date = entry.start_date
                    AND end_date = entry.end_date
            ),
            CASE (
                SELECT
                    value
                FROM
                    data
                WHERE
                    geography_type = $3
                    AND id = $1
                    AND dataset = entry.dataset
                    AND source = entry.source
                    AND start_date = entry.start_date
                    AND end_date = entry.end_date
            ) 
            WHEN NULL THEN NULL 
            WHEN 0 THEN 0
            ELSE (
                SELECT percent_rank FROM
                (SELECT *,
                  percent_rank() OVER (ORDER BY CASE WHEN entry.invert_normalized THEN -value ELSE value END) AS percent_rank
                FROM 
                    (SELECT * FROM data
                        WHERE
                            geography_type = $3
                            AND id = ANY(ARRAY(SELECT id FROM siblings))
                            AND dataset = entry.dataset
                            AND source = entry.source
                            AND start_date = entry.start_date
                            AND end_date = entry.end_date
                            AND value != 0
                    UNION
                    SELECT
                      0 AS dataset,
                      0 AS source,
                      '2000-01-01' AS start_date,
                      '2000-01-01' AS end_date,
                      0 AS value,
                      0 AS id,
                      0 AS geography_type) 
                            AS state_data) AS percents
                WHERE
                    id = $1
                    AND dataset = entry.dataset
                    AND source = entry.source
                    AND start_date = entry.start_date
                    AND end_date = entry.end_date
            )
        END
        FROM
            (SELECT * FROM data
            WHERE geography_type = $3
                AND id = ANY(ARRAY(SELECT id FROM siblings))) AS state_data,
            (
                SELECT
                    map_visualization.dataset,
                    dataset.name as dataset_name,
                    COALESCE(default_source, source) AS source,
                    COALESCE(default_start_date, start_date) AS start_date,
                    COALESCE(default_end_date, end_date) AS end_date,
                    invert_normalized,
                    units,
                    formatter_type,
                    decimals
                FROM
                    map_visualization,
                    map_visualization_collection,
                    dataset,
                    (
                        SELECT
                            dataset,
                            MAX(end_date) AS end_date,
                            MAX(start_date) AS start_date,
                            MAX("source") AS source
                        FROM
                            data
                        GROUP BY
                            dataset
                    ) AS cd
                WHERE
                    map_visualization_collection.category = $2
                    AND map_visualization.dataset = dataset.id
                    AND cd.dataset = map_visualization.dataset
                    AND map_visualization_collection.map_visualization = map_visualization.id
                    AND dataset.geography_type = $3
            ) AS entry
        WHERE
            state_data.dataset = entry.dataset
            AND state_data.source = entry.source
            AND state_data.start_date = entry.start_date
            AND state_data.end_date = entry.end_date
        GROUP BY
            entry.dataset,
            entry.dataset_name,
            entry.source,
            entry.start_date,
            entry.end_date,
            entry.units,
            entry.formatter_type,
            entry.decimals,
            entry.invert_normalized;
        "#,
            info.geo_id,
            info.category,
            info.geography_type
        )
        .fetch_all(&*self.pool)
        .await
    }

    pub async fn insert(
        &self,
        connection: &mut PgConnection,
        data: &HashSet<Creator>,
    ) -> Result<PgQueryResult, sqlx::Error> {
        let mut ids: Vec<i64> = Vec::with_capacity(data.len());
        let mut sources: Vec<i32> = Vec::with_capacity(data.len());
        let mut datasets: Vec<i32> = Vec::with_capacity(data.len());
        let mut start_dates: Vec<Date> = Vec::with_capacity(data.len());
        let mut end_dates: Vec<Date> = Vec::with_capacity(data.len());
        let mut values: Vec<f64> = Vec::with_capacity(data.len());
        let mut geography_types: Vec<i32> = Vec::with_capacity(data.len());

        data.iter().for_each(|row| {
            ids.push(row.id);
            sources.push(row.source);
            datasets.push(row.dataset);
            start_dates.push(row.start_date);
            end_dates.push(row.end_date);
            values.push(row.value);
            geography_types.push(row.geography_type);
        });

        // https://github.com/launchbadge/sqlx/issues/294#issuecomment-886080306
        sqlx::query!(
            "
            INSERT INTO
            data (
                id,
                source,
                dataset,
                start_date,
                end_date,
                value,
                geography_type
            )
            SELECT *
            FROM
            UNNEST ($1::bigint[], $2::int[], $3::int[], $4::date[], $5::date[], $6::float[], $7::int[])
            ",
            &ids,
            &sources,
            &datasets,
            &start_dates,
            &end_dates,
            &values,
            &geography_types
        )
        .execute(connection)
        .await
    }

    /// Finds the rows of `data` that already exist, by dataset, source, dates and geo id
    pub async fn overlapping(&self, data: &HashSet<Creator>) -> Result<Vec<Overlap>, sqlx::Error> {
        let mut ids: Vec<i64> = Vec::with_capacity(data.len());
        let mut sources: Vec<i32> = Vec::with_capacity(data.len());
        let mut datasets: Vec<i32> = Vec::with_capacity(data.len());
        let mut start_dates: Vec<Date> = Vec::with_capacity(data.len());
        let mut end_dates: Vec<Date> = Vec::with_capacity(data.len());

        data.iter().for_each(|row| {
            ids.push(row.id);
            sources.push(row.source);
            datasets.push(row.dataset);
            start_dates.push(row.start_date);
            end_dates.push(row.end_date);
        });

        sqlx::query_as!(
            Overlap,
            r#"
            SELECT dataset.name AS dataset_name, data.start_date, data.end_date, count(*) AS "rows!"
            FROM data
            JOIN UNNEST ($1::bigint[], $2::int[], $3::int[], $4::date[], $5::date[])
                AS new (id, source, dataset, start_date, end_date)
                USING (id, source, dataset, start_date, end_date)
            JOIN dataset ON dataset.id = data.dataset
            GROUP BY dataset.name, data.start_date, data.end_date
            ORDER BY dataset.name, data.start_date, data.end_date
            "#,
            &ids,
            &sources,
            &datasets,
            &start_dates,
            &end_dates,
        )
        .fetch_all(&*self.pool)
        .await
    }

    /// The counties that changed between Census vintages which `source` already has data for,
    /// in each of these datasets and dates
    pub async fn stored_counties_with_vintages(
        &self,
        source: i32,
        dates: &HashSet<(i32, Date, Date)>,
    ) -> Result<Vec<StoredCounty>, sqlx::Error> {
        let (datasets, (start_dates, end_dates)): (Vec<i32>, (Vec<Date>, Vec<Date>)) = dates
            .iter()
            .map(|&(dataset, start_date, end_date)| (dataset, (start_date, end_date)))
            .unzip();
        sqlx::query_as(
            "
            SELECT DISTINCT data.dataset, data.start_date, data.end_date,
                geo_id.id, geo_id.name, geo_id.since, geo_id.until
            FROM data
            JOIN UNNEST($1::int[], $2::date[], $3::date[]) AS upload (dataset, start_date, end_date)
                USING (dataset, start_date, end_date)
            JOIN geo_id ON geo_id.id = data.id AND geo_id.geography_type = data.geography_type
            WHERE data.source = $4
            AND (geo_id.since IS NOT NULL OR geo_id.until IS NOT NULL)
            ",
        )
        .bind(datasets)
        .bind(start_dates)
        .bind(end_dates)
        .bind(source)
        .fetch_all(&*self.pool)
        .await
    }

    pub async fn delete_by_dataset(&self, dataset: i32) -> Result<PgQueryResult, sqlx::Error> {
        sqlx::query!("DELETE FROM data WHERE dataset = $1", dataset)
            .execute(&*self.pool)
            .await
    }
}

#[cfg(test)]
mod tests {
    use crate::{dao::Database, date::from_ymd};
    use sqlx::PgPool;
    use std::collections::HashSet;

    #[sqlx::test]
    async fn it_finds_the_stored_counties_that_changed(pool: PgPool) {
        let source = sqlx::query_scalar!(
            "INSERT INTO data_source (name, description, link)
             VALUES ('vintage test', 'test source', 'https://example.com')
             RETURNING id"
        )
        .fetch_one(&pool)
        .await
        .unwrap();
        let dataset = sqlx::query_scalar!(
            "INSERT INTO dataset (short_name, name, description, units, geography_type)
             VALUES ('vintage_test', 'Vintage Test', 't', 't', 1)
             RETURNING id"
        )
        .fetch_one(&pool)
        .await
        .unwrap();
        // Fairfield (a county until 2021) and Essex, Massachusetts (unchanged) in 2020 and 2022
        for year in ["2020", "2022"] {
            sqlx::query(
                "INSERT INTO data (dataset, source, start_date, end_date, value, geography_type, id)
                 SELECT $1, $2, ($3 || '-01-01')::date, ($3 || '-12-31')::date, 1.0, 1, id
                 FROM unnest(ARRAY[9001, 25009]::bigint[]) AS id",
            )
            .bind(dataset)
            .bind(source)
            .bind(year)
            .execute(&pool)
            .await
            .unwrap();
        }

        let year = |year| {
            (
                dataset,
                from_ymd(year, 1, 1).unwrap(),
                from_ymd(year, 12, 31).unwrap(),
            )
        };
        let stored = Database::from_pool(pool)
            .data
            .stored_counties_with_vintages(source, &HashSet::from([year(2022)]))
            .await
            .unwrap();
        let stored: Vec<_> = stored
            .iter()
            .map(|row| (row.start_date, row.county.id, row.county.until))
            .collect();
        assert_eq!(stored, vec![(year(2022).1, 9001, Some(2021))]);
    }
}
