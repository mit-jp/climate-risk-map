use sqlx::postgres::PgQueryResult;

use crate::model::subcategory::{Creator, Subcategory};

use super::{lists_each_once_and_keeps, ReorderError, Table};

impl<'c> Table<'c, Subcategory> {
    pub async fn all(&self, category: Option<i32>) -> Result<Vec<Subcategory>, sqlx::Error> {
        sqlx::query_as!(
            Subcategory,
            r#"
            SELECT id, category, name, "order"
            FROM subcategory
            WHERE $1::int IS NULL OR category = $1
            ORDER BY category, "order"
            "#,
            category
        )
        .fetch_all(&*self.pool)
        .await
    }

    pub async fn create(&self, subcategory: &Creator) -> Result<Subcategory, sqlx::Error> {
        sqlx::query_as!(
            Subcategory,
            r#"
            INSERT INTO subcategory (category, name, "order")
            SELECT $1, $2, COALESCE(MAX("order"), 0) + 1
            FROM subcategory
            WHERE category = $1
            RETURNING id, category, name, "order"
            "#,
            subcategory.category,
            subcategory.name
        )
        .fetch_one(&*self.pool)
        .await
    }

    pub async fn rename(&self, id: i32, name: Option<&str>) -> Result<PgQueryResult, sqlx::Error> {
        sqlx::query!("UPDATE subcategory SET name = $1 WHERE id = $2", name, id)
            .execute(&*self.pool)
            .await
    }

    pub async fn delete(&self, id: i32) -> Result<PgQueryResult, sqlx::Error> {
        sqlx::query!("DELETE FROM subcategory WHERE id = $1", id)
            .execute(&*self.pool)
            .await
    }

    /// Makes `ids` the tab's subcategories, in that order. A subcategory listed
    /// here that belongs to another tab moves into this one with its maps.
    pub async fn reorder(&self, category: i32, ids: &[i32]) -> Result<(), ReorderError> {
        let mut transaction = self.pool.begin().await?;
        let category_exists = sqlx::query_scalar!(
            r#"SELECT EXISTS (SELECT 1 FROM data_category WHERE id = $1) AS "exists!""#,
            category
        )
        .fetch_one(&mut *transaction)
        .await?;
        let current =
            sqlx::query_scalar!("SELECT id FROM subcategory WHERE category = $1", category)
                .fetch_all(&mut *transaction)
                .await?;
        let existing = sqlx::query_scalar!("SELECT id FROM subcategory WHERE id = ANY($1)", ids)
            .fetch_all(&mut *transaction)
            .await?;
        if !category_exists || !lists_each_once_and_keeps(ids, existing, &current) {
            return Err(ReorderError::Mismatch);
        }
        sqlx::query!(
            r#"
            UPDATE subcategory
            SET category = $1, "order" = submitted.position::int
            FROM unnest($2::int[]) WITH ORDINALITY AS submitted (id, position)
            WHERE subcategory.id = submitted.id
            "#,
            category,
            ids
        )
        .execute(&mut *transaction)
        .await?;
        transaction.commit().await?;
        Ok(())
    }
}
