use serde::{Deserialize, Serialize};
use sqlx::FromRow;

#[derive(Debug, Serialize, Deserialize, FromRow)]
pub struct Subcategory {
    pub id: i32,
    pub category: i32,
    pub name: Option<String>,
    pub order: i32,
}

#[derive(Deserialize)]
pub struct Creator {
    pub category: i32,
    pub name: Option<String>,
}

#[derive(Deserialize)]
pub struct Rename {
    pub name: Option<String>,
}
