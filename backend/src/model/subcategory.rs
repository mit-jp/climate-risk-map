use serde::{Deserialize, Serialize};
use sqlx::FromRow;

#[derive(Debug, Serialize, Deserialize, FromRow)]
pub struct Subcategory {
    pub name: String,
    pub id: i32,
}

#[derive(Debug, Deserialize)]
pub struct Creator {
    pub name: String,
}
