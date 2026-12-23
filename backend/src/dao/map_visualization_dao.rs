use super::{lists_each_once_and_keeps, ReorderError, Table};
use crate::model::map_visualization::{Creator, MapVisualization, Patch};
use derive_more::Display;
use sqlx::postgres::PgQueryResult;

#[derive(Debug, Display)]
pub enum DeleteError {
    #[display(fmt = "Map visualization {_0} is published. Unpublish it before deleting it.")]
    Published(i32),
    Database(sqlx::Error),
}

macro_rules! select {
    () => {
        select!("JOIN",,,)
    };
    (include_drafts) => {
        select!("LEFT JOIN",,,)
    };
    (geography_type=$geography_type:expr) => {
        select!("JOIN", geography_type=$geography_type,,)
    };
    (geography_type=$geography_type:expr, include_drafts) => {
        select!("LEFT JOIN", geography_type=$geography_type,,)
    };
    (dataset=$dataset:expr) => {
        select!("JOIN",,dataset=$dataset,)
    };
    ($id:ident) => {
        select!("LEFT JOIN",,,id=$id)
    };
    ($join_type:expr, $(geography_type=$geography_type:expr)?, $(dataset=$dataset:expr)?, $(id=$id:expr)?) => {
        sqlx::query_as!(
            MapVisualization,
            r#"
            SELECT
                map.id as "id!",
                map.reverse_scale as "reverse_scale!",
                map.invert_normalized as "invert_normalized!",
                map.subcategory,
                map.dataset as "dataset!",
                map.map_type as "map_type!",
                map.legend_ticks,
                map.formatter_type as "formatter_type!",
                map.decimals as "decimals!",
                map.legend_formatter_type,
                map.legend_decimals,
                map.show_pdf as "show_pdf!",
                map.default_start_date,
                map.default_end_date,
                map.default_source,
                map.color_domain as "color_domain!",
                array_sort(map.pdf_domain) as "pdf_domain!",
                map."name",
                dataset.geography_type as "geography_type!",
                map.bubble_color as "bubble_color!",
                
                dataset."name" as "dataset_name!",
                dataset.units as "units!",
                dataset.short_name as "short_name!",
                dataset.description as "description!",
                
                color_palette."name" as "color_palette_name!",
                color_palette.id as "color_palette_id!",

                scale_type.name as "scale_type_name!",
                scale_type.id as "scale_type_id!",
                
                subcategory.category as "data_tab?",
                row_number() OVER (
                    PARTITION BY subcategory.category
                    ORDER BY subcategory."order", map."order", map.id
                )::int2 as "order!"
                FROM map_visualization AS map
                INNER JOIN dataset ON map.dataset = dataset.id
                INNER JOIN color_palette ON map.color_palette = color_palette.id
                INNER JOIN scale_type ON map.scale_type = scale_type.id
            "#
            + $join_type
            + " subcategory ON map.subcategory = subcategory.id"
            $( + " WHERE dataset.geography_type = $1", $geography_type)?
            $( + " WHERE map.id = $1", $id)?
            $( + " WHERE map.dataset = $1", $dataset)?
        )
    };
}

impl<'c> Table<'c, MapVisualization> {
    pub async fn all(
        &self,
        include_drafts: bool,
        geography_type: Option<i32>,
    ) -> Result<Vec<MapVisualization>, sqlx::Error> {
        if geography_type.is_none() && include_drafts {
            select!(include_drafts).fetch_all(&*self.pool).await
        } else if geography_type.is_none() {
            select!().fetch_all(&*self.pool).await
        } else if include_drafts {
            select!(geography_type = geography_type, include_drafts)
                .fetch_all(&*self.pool)
                .await
        } else {
            select!(geography_type = geography_type)
                .fetch_all(&*self.pool)
                .await
        }
    }

    pub async fn get(&self, id: i32) -> Result<MapVisualization, sqlx::Error> {
        select!(id).fetch_one(&*self.pool).await
    }

    pub async fn update(&self, patch: &Patch) -> Result<PgQueryResult, sqlx::Error> {
        sqlx::query!(
            "UPDATE map_visualization
            SET dataset = $1,
                map_type = $2,
                name = $3,
                legend_ticks = $4,
                color_palette = $5,
                reverse_scale = $6,
                invert_normalized = $7,
                scale_type = $8,
                show_pdf = $9,
                default_start_date = $10,
                default_end_date = $11,
                default_source = $12,
                formatter_type = $13,
                legend_formatter_type = $14,
                decimals = $15,
                legend_decimals = $16,
                color_domain = $17,
                pdf_domain = $18,
                bubble_color = $19
            WHERE id = $20",
            patch.dataset,
            patch.map_type,
            patch.name,
            patch.legend_ticks,
            patch.color_palette_id,
            patch.reverse_scale,
            patch.invert_normalized,
            patch.scale_type,
            patch.show_pdf,
            patch.default_start_date,
            patch.default_end_date,
            patch.default_source,
            patch.formatter_type,
            patch.legend_formatter_type,
            patch.decimals,
            patch.legend_decimals,
            &patch.color_domain,
            &patch.pdf_domain,
            patch.bubble_color,
            patch.id,
        )
        .execute(&*self.pool)
        .await
    }

    pub async fn create(&self, map: &Creator) -> Result<PgQueryResult, sqlx::Error> {
        sqlx::query!(
            "
            INSERT INTO map_visualization
            (dataset, map_type, color_palette, scale_type, formatter_type)
            VALUES ($1, $2, $3, $4, $5)
            ",
            map.dataset,
            map.map_type,
            map.color_palette,
            map.scale_type,
            map.formatter_type,
        )
        .execute(&*self.pool)
        .await
    }

    pub async fn delete(&self, id: i32) -> Result<(), DeleteError> {
        let deleted = sqlx::query!(
            "DELETE FROM map_visualization WHERE id = $1 AND subcategory IS NULL",
            id
        )
        .execute(&*self.pool)
        .await
        .map_err(DeleteError::Database)?;
        let still_exists = sqlx::query_scalar!(
            r#"SELECT EXISTS (SELECT 1 FROM map_visualization WHERE id = $1) AS "exists!""#,
            id
        )
        .fetch_one(&*self.pool)
        .await
        .map_err(DeleteError::Database)?;
        if deleted.rows_affected() == 0 && still_exists {
            return Err(DeleteError::Published(id));
        }
        Ok(())
    }

    /// Makes `ids` the subcategory's maps, in that order. A map listed here
    /// that is a draft or belongs to another subcategory moves into this one.
    pub async fn reorder(&self, subcategory: i32, ids: &[i32]) -> Result<(), ReorderError> {
        let mut transaction = self.pool.begin().await?;
        let subcategory_exists = sqlx::query_scalar!(
            r#"SELECT EXISTS (SELECT 1 FROM subcategory WHERE id = $1) AS "exists!""#,
            subcategory
        )
        .fetch_one(&mut *transaction)
        .await?;
        let current = sqlx::query_scalar!(
            "SELECT id FROM map_visualization WHERE subcategory = $1",
            subcategory
        )
        .fetch_all(&mut *transaction)
        .await?;
        let existing =
            sqlx::query_scalar!("SELECT id FROM map_visualization WHERE id = ANY($1)", ids)
                .fetch_all(&mut *transaction)
                .await?;
        if !subcategory_exists || !lists_each_once_and_keeps(ids, existing, &current) {
            return Err(ReorderError::Mismatch);
        }
        sqlx::query!(
            r#"
            UPDATE map_visualization
            SET subcategory = $1, "order" = submitted.position::int
            FROM unnest($2::int[]) WITH ORDINALITY AS submitted (id, position)
            WHERE map_visualization.id = submitted.id
            "#,
            subcategory,
            ids
        )
        .execute(&mut *transaction)
        .await?;
        transaction.commit().await?;
        Ok(())
    }

    /// Puts the map at the end of the tab's untitled subcategory, creating
    /// that subcategory if the tab doesn't have one.
    pub async fn publish(&self, id: i32, category: i32) -> Result<(), sqlx::Error> {
        let mut transaction = self.pool.begin().await?;
        sqlx::query!(
            r#"
            INSERT INTO subcategory (category, name, "order")
            SELECT $1, NULL, COALESCE(MAX("order"), 0) + 1
            FROM subcategory
            WHERE category = $1
            HAVING NOT EXISTS (
                SELECT 1 FROM subcategory WHERE category = $1 AND name IS NULL
            )
            "#,
            category
        )
        .execute(&mut *transaction)
        .await?;
        sqlx::query!(
            r#"
            UPDATE map_visualization
            SET subcategory = untitled.id,
                "order" = (
                    SELECT COALESCE(MAX("order"), 0) + 1
                    FROM map_visualization
                    WHERE subcategory = untitled.id
                )
            FROM subcategory AS untitled
            WHERE untitled.category = $2
                AND untitled.name IS NULL
                AND map_visualization.id = $1
            "#,
            id,
            category
        )
        .execute(&mut *transaction)
        .await?;
        transaction.commit().await
    }

    pub async fn unpublish(&self, id: i32) -> Result<PgQueryResult, sqlx::Error> {
        sqlx::query!(
            r#"UPDATE map_visualization SET subcategory = NULL, "order" = NULL WHERE id = $1"#,
            id
        )
        .execute(&*self.pool)
        .await
    }

    pub async fn delete_by_dataset(&self, dataset_id: i32) -> Result<PgQueryResult, sqlx::Error> {
        sqlx::query!(
            "DELETE FROM map_visualization WHERE dataset = $1",
            dataset_id
        )
        .execute(&*self.pool)
        .await
    }

    pub async fn get_by_dataset(
        &self,
        dataset_id: i32,
    ) -> Result<Vec<MapVisualization>, sqlx::Error> {
        select!(dataset = dataset_id).fetch_all(&*self.pool).await
    }
}
