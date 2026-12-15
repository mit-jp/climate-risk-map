use crate::model::subcategory::Subcategory;

use super::Table;

impl<'c> Table<'c, Subcategory> {
    pub async fn all(&self) -> Result<Vec<Subcategory>, sqlx::Error> {
        sqlx::query_as!(
            Subcategory,
            "SELECT id, name FROM subcategory ORDER BY \"order\" ASC"
        )
        .fetch_all(&*self.pool)
        .await
    }

    /// Case-insensitive, so "Land use" and "Land Use" count as the same subcategory.
    pub async fn by_name(&self, name: &str) -> Result<Option<Subcategory>, sqlx::Error> {
        sqlx::query_as!(
            Subcategory,
            "SELECT id, name FROM subcategory WHERE LOWER(name) = LOWER($1)",
            name
        )
        .fetch_optional(&*self.pool)
        .await
    }

    /// Adds the subcategory after all the others.
    pub async fn create(&self, name: &str) -> Result<Subcategory, sqlx::Error> {
        sqlx::query_as!(
            Subcategory,
            "INSERT INTO subcategory (name, \"order\")
             SELECT $1, COALESCE(MAX(\"order\"), 0) + 1 FROM subcategory
             RETURNING id, name",
            name
        )
        .fetch_one(&*self.pool)
        .await
    }
}
