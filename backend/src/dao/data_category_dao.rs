use super::Table;
use crate::model::data_category::DataCategory;
use sqlx::postgres::PgQueryResult;

impl<'c> Table<'c, DataCategory> {
    pub async fn all(&self) -> Result<Vec<DataCategory>, sqlx::Error> {
        sqlx::query_as!(
            DataCategory,
            "SELECT id, name, normalized, \"order\" FROM data_category WHERE deleted_at IS NULL ORDER BY \"order\""
        )
        .fetch_all(&*self.pool)
        .await
    }

    pub async fn create(&self, data_category: &DataCategory) -> Result<DataCategory, sqlx::Error> {
        sqlx::query_as!(
            DataCategory,
            "INSERT INTO data_category (name, normalized, \"order\") VALUES ($1, $2, $3) RETURNING id, name, normalized, \"order\"",
            data_category.name,
            data_category.normalized,
            data_category.order
        )
        .fetch_one(&*self.pool)
        .await
    }

    pub async fn update(&self, data_category: &DataCategory) -> Result<PgQueryResult, sqlx::Error> {
        sqlx::query!(
            "UPDATE data_category SET name = $1, normalized = $2, \"order\" = $3 WHERE id = $4",
            data_category.name,
            data_category.normalized,
            data_category.order,
            data_category.id
        )
        .execute(&*self.pool)
        .await
    }

    /// Marks the tab deleted. Its maps stay published to it, so restoring
    /// the tab brings them back; until then they count as drafts.
    pub async fn delete(&self, id: i32) -> Result<PgQueryResult, sqlx::Error> {
        sqlx::query!(
            "UPDATE data_category SET deleted_at = now() WHERE id = $1 AND deleted_at IS NULL",
            id
        )
        .execute(&*self.pool)
        .await
    }

    /// Undoes a delete. If another tab took its place in the order
    /// meanwhile, the restored tab goes last.
    pub async fn restore(&self, id: i32) -> Result<PgQueryResult, sqlx::Error> {
        sqlx::query!(
            r#"
            UPDATE data_category
            SET deleted_at = NULL,
                "order" = CASE
                    WHEN EXISTS (
                        SELECT 1 FROM data_category AS live
                        WHERE live."order" = data_category."order" AND live.deleted_at IS NULL
                    )
                    THEN (
                        SELECT COALESCE(MAX("order"), 0) + 1
                        FROM data_category AS live
                        WHERE live.deleted_at IS NULL
                    )
                    ELSE "order"
                END
            WHERE id = $1 AND deleted_at IS NOT NULL
            "#,
            id
        )
        .execute(&*self.pool)
        .await
    }

    pub async fn last_order(&self) -> Result<i16, sqlx::Error> {
        sqlx::query!(
            "SELECT \"order\" FROM data_category WHERE deleted_at IS NULL ORDER BY \"order\" DESC LIMIT 1"
        )
        .fetch_one(&*self.pool)
        .await
        .map(|r| r.order)
    }
}
