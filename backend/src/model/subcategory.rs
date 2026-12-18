use serde::{Deserialize, Serialize};
use sqlx::FromRow;

#[derive(Debug, Serialize, Deserialize, FromRow)]
pub struct Subcategory {
    pub name: String,
    pub id: i32,
}

/// The body for creating or renaming a subcategory.
#[derive(Debug, Deserialize)]
pub struct Name {
    pub name: String,
}
