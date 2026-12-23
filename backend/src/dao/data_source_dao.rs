use super::Table;
use crate::model::data_source::{self, DataSource};
use sqlx::postgres::PgQueryResult;

impl<'c> Table<'c, DataSource> {
    pub async fn all(&self) -> Result<Vec<DataSource>, sqlx::Error> {
        sqlx::query_as!(
            DataSource,
            "
            SELECT id, name, description, link
            FROM data_source
            WHERE deleted_at IS NULL
            ORDER BY id
            "
        )
        .fetch_all(&*self.pool)
        .await
    }

    pub async fn by_name(&self, name: &str) -> Result<Option<DataSource>, sqlx::Error> {
        sqlx::query_as!(
            DataSource,
            "
            SELECT id, name, description, link
            FROM data_source
            WHERE name = $1 AND deleted_at IS NULL
            ",
            name
        )
        .fetch_optional(&*self.pool)
        .await
    }

    pub async fn by_dataset(&self, id: i32) -> Result<Vec<DataSource>, sqlx::Error> {
        sqlx::query_as!(
            DataSource,
            "
            SELECT DISTINCT source as id, name, description, link
            FROM data, data_source
            WHERE dataset = $1
            AND data_source.id = data.source
            AND data_source.deleted_at IS NULL
            ",
            id
        )
        .fetch_all(&*self.pool)
        .await
    }

    pub async fn create(&self, data_source: &data_source::Creator) -> Result<i32, sqlx::Error> {
        sqlx::query!(
            "
            INSERT INTO data_source (name, description, link)
            VALUES ($1, $2, $3)
            RETURNING id
            ",
            data_source.name,
            data_source.description,
            data_source.link,
        )
        .fetch_one(&*self.pool)
        .await
        .map(|row| row.id)
    }

    pub async fn update(
        &self,
        data_source: &data_source::Diff,
    ) -> Result<PgQueryResult, sqlx::Error> {
        return sqlx::query!(
            "
            UPDATE data_source
            SET name = COALESCE($1, name),
                description = COALESCE($2, description),
                link = COALESCE($3, link)
            WHERE id = $4
            ",
            data_source.name,
            data_source.description,
            data_source.link,
            data_source.id
        )
        .execute(&*self.pool)
        .await;
    }

    /// Marks the source deleted. Its data and the maps that default to it
    /// keep pointing at it, so restoring it brings everything back.
    pub async fn delete(&self, id: i32) -> Result<PgQueryResult, sqlx::Error> {
        sqlx::query!(
            "UPDATE data_source SET deleted_at = now() WHERE id = $1 AND deleted_at IS NULL",
            id
        )
        .execute(&*self.pool)
        .await
    }

    pub async fn restore(&self, id: i32) -> Result<PgQueryResult, sqlx::Error> {
        sqlx::query!(
            "UPDATE data_source SET deleted_at = NULL WHERE id = $1 AND deleted_at IS NOT NULL",
            id
        )
        .execute(&*self.pool)
        .await
    }
}
