use derive_more::Display;
use serde::{Deserialize, Serialize};
use sqlx::FromRow;

#[derive(Serialize)]
pub struct Named {
    pub id: i64,
    pub name: String,
    pub geography_type: String,
}

/// The name of a single geography, such as a county or a nation, and of its parent
/// geography (a county's state), if it has one.
#[derive(FromRow, Serialize, Debug, PartialEq)]
pub struct GeoName {
    pub id: i64,
    pub name: String,
    pub parent_name: Option<String>,
}

#[derive(FromRow, PartialEq, Eq, Hash, Debug, Display, Serialize)]
#[display(fmt = "GeoId(id: {id}, geography_type: {geography_type})")]
pub struct GeoId {
    pub id: i64,
    pub geography_type: i32,
}

#[derive(FromRow, Deserialize, Serialize)]
pub struct State {
    pub id: i64,
    pub name: String,
}

#[derive(FromRow, Deserialize, Serialize, PartialEq, Debug)]
pub struct County {
    pub id: i64,
    pub name: String,
}

/// A county that isn't in every Census vintage, and the first and last vintages that have it.
/// `None` means it has been there since before, or is still there after, the vintages our data
/// comes from.
#[derive(FromRow, Serialize, Debug, PartialEq, Eq, Clone)]
pub struct Vintages {
    pub id: i64,
    pub name: String,
    pub first_vintage: Option<i16>,
    pub last_vintage: Option<i16>,
}
