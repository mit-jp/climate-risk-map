use crate::model::subcategory::Subcategory;
use derive_more::Display;

use super::Table;

/// PostgreSQL SQLSTATE for `foreign_key_violation`.
const FOREIGN_KEY_VIOLATION: &str = "23503";

#[derive(Debug, Display)]
pub enum DeleteError {
    #[display(fmt = "Subcategory {_0} doesn't exist.")]
    NotFound(i32),
    #[display(fmt = "Subcategory {_0} still has maps in it. Move them out before deleting it.")]
    InUse(i32),
    Database(sqlx::Error),
}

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

    /// None if there's no subcategory with that id.
    pub async fn rename(&self, id: i32, name: &str) -> Result<Option<Subcategory>, sqlx::Error> {
        sqlx::query_as!(
            Subcategory,
            "UPDATE subcategory SET name = $1 WHERE id = $2 RETURNING id, name",
            name,
            id
        )
        .fetch_optional(&*self.pool)
        .await
    }

    /// Refuses to delete a subcategory that maps are in, rather than moving
    /// them out of it.
    pub async fn delete(&self, id: i32) -> Result<(), DeleteError> {
        let result = sqlx::query!("DELETE FROM subcategory WHERE id = $1", id)
            .execute(&*self.pool)
            .await
            .map_err(|e| match e {
                // map_visualization.subcategory is the only foreign key to subcategory
                sqlx::Error::Database(db)
                    if db.code().as_deref() == Some(FOREIGN_KEY_VIOLATION) =>
                {
                    DeleteError::InUse(id)
                }
                _ => DeleteError::Database(e),
            })?;
        if result.rows_affected() == 0 {
            return Err(DeleteError::NotFound(id));
        }
        Ok(())
    }
}
