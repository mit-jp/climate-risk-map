use crate::model::subcategory::Subcategory;

use super::{same_ids, ReorderError, Table};

impl<'c> Table<'c, Subcategory> {
    pub async fn all(&self, category: Option<i32>) -> Result<Vec<Subcategory>, sqlx::Error> {
        sqlx::query_as!(
            Subcategory,
            r#"
            SELECT subcategory.id, subcategory.name
            FROM subcategory
            LEFT JOIN category_subcategory
                ON category_subcategory.subcategory = subcategory.id
                AND category_subcategory.category = $1
            ORDER BY category_subcategory."order" NULLS LAST, subcategory."order"
            "#,
            category
        )
        .fetch_all(&*self.pool)
        .await
    }

    pub async fn reorder_in_category(
        &self,
        category: i32,
        ids: &[i32],
    ) -> Result<(), ReorderError> {
        let mut transaction = self.pool.begin().await?;
        let category_exists = sqlx::query_scalar!(
            r#"SELECT EXISTS (SELECT 1 FROM data_category WHERE id = $1) AS "exists!""#,
            category
        )
        .fetch_one(&mut *transaction)
        .await?;
        let existing = sqlx::query_scalar!("SELECT id FROM subcategory WHERE id = ANY($1)", ids)
            .fetch_all(&mut *transaction)
            .await?;
        if !category_exists || !same_ids(existing, ids) {
            return Err(ReorderError::Mismatch);
        }
        sqlx::query!(
            "DELETE FROM category_subcategory WHERE category = $1",
            category
        )
        .execute(&mut *transaction)
        .await?;
        sqlx::query!(
            r#"
            INSERT INTO category_subcategory (category, subcategory, "order")
            SELECT $1, submitted.id, submitted.position
            FROM unnest($2::int[]) WITH ORDINALITY AS submitted (id, position)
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
