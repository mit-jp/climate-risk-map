use super::Table;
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
                -- a deleted default source takes its default dates with it
                CASE WHEN map.default_source IS NULL OR default_source.id IS NOT NULL
                    THEN map.default_start_date END AS default_start_date,
                CASE WHEN map.default_source IS NULL OR default_source.id IS NOT NULL
                    THEN map.default_end_date END AS default_end_date,
                default_source.id as "default_source?",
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
                
                map_visualization_collection.category as "data_tab?",
                COALESCE(map_visualization_collection.order, int2(0)) as "order!"
                FROM map_visualization AS map
                INNER JOIN dataset ON map.dataset = dataset.id
                INNER JOIN color_palette ON map.color_palette = color_palette.id
                INNER JOIN scale_type ON map.scale_type = scale_type.id
                LEFT JOIN data_source AS default_source
                    ON default_source.id = map.default_source AND default_source.deleted_at IS NULL
            "#
            + $join_type
            + " map_visualization_collection ON map.id = map_visualization_collection.map_visualization"
            // a map published only to deleted tabs counts as a draft
            + " AND map_visualization_collection.category IN (SELECT id FROM data_category WHERE deleted_at IS NULL)"
            + " WHERE map.deleted_at IS NULL AND dataset.deleted_at IS NULL"
            $( + " AND dataset.geography_type = $1", $geography_type)?
            $( + " AND map.id = $1", $id)?
            $( + " AND map.dataset = $1", $dataset)?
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
                subcategory = $3,
                name = $4,
                legend_ticks = $5,
                color_palette = $6,
                reverse_scale = $7,
                invert_normalized = $8,
                scale_type = $9,
                show_pdf = $10,
                default_start_date = $11,
                default_end_date = $12,
                default_source = $13,
                formatter_type = $14,
                legend_formatter_type = $15,
                decimals = $16,
                legend_decimals = $17,
                color_domain = $18,
                pdf_domain = $19,
                bubble_color = $20
            WHERE id = $21",
            patch.dataset,
            patch.map_type,
            patch.subcategory,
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

    /// Marks a draft map deleted. A map published to a tab has to be
    /// unpublished first, as before soft deletes.
    pub async fn delete(&self, id: i32) -> Result<(), DeleteError> {
        let result = sqlx::query!(
            "
            UPDATE map_visualization SET deleted_at = now()
            WHERE id = $1
            AND deleted_at IS NULL
            AND NOT EXISTS (
                SELECT 1 FROM map_visualization_collection
                JOIN data_category ON data_category.id = map_visualization_collection.category
                WHERE map_visualization_collection.map_visualization = $1
                AND data_category.deleted_at IS NULL
            )
            ",
            id
        )
        .execute(&*self.pool)
        .await
        .map_err(DeleteError::Database)?;
        if result.rows_affected() == 0 && self.is_published(id).await? {
            return Err(DeleteError::Published(id));
        }
        Ok(())
    }

    async fn is_published(&self, id: i32) -> Result<bool, DeleteError> {
        sqlx::query_scalar!(
            r#"
            SELECT EXISTS (
                SELECT 1 FROM map_visualization_collection
                JOIN data_category ON data_category.id = map_visualization_collection.category
                WHERE map_visualization_collection.map_visualization = $1
                AND data_category.deleted_at IS NULL
            ) AS "published!"
            "#,
            id
        )
        .fetch_one(&*self.pool)
        .await
        .map_err(DeleteError::Database)
    }

    pub async fn restore(&self, id: i32) -> Result<PgQueryResult, sqlx::Error> {
        sqlx::query!(
            "UPDATE map_visualization SET deleted_at = NULL WHERE id = $1 AND deleted_at IS NOT NULL",
            id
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
