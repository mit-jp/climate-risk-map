use super::geo_id::CountyVintageRange;
use serde::{Deserialize, Serialize};
use sqlx::FromRow;
use std::hash::{Hash, Hasher};
use time::Date;

#[derive(Debug, FromRow, Serialize)]
pub struct Percentile {
    pub dataset: i32,
    pub dataset_name: String,
    pub source: i32,
    pub start_date: Date,
    pub end_date: Date,
    pub percent_rank: Option<f64>,
    pub value: Option<f64>,
    pub units: String,
    pub formatter_type: i32,
    pub decimals: i16,
}

#[derive(FromRow, Deserialize, Serialize)]
pub struct Data {
    pub id: i64,
    pub source: i32,
    pub start_date: Date,
    pub end_date: Date,
    pub value: f64,
}

/// Equality and hashing ignore `value`, so two rows for the same place and
/// dates count as duplicates whatever their values.
#[derive(Debug)]
pub struct Creator {
    pub id: i64,
    pub geography_type: i32,
    pub source: i32,
    pub dataset: i32,
    pub start_date: Date,
    pub end_date: Date,
    pub value: f64,
}

impl Creator {
    fn key(&self) -> (i64, i32, i32, i32, Date, Date) {
        (
            self.id,
            self.geography_type,
            self.source,
            self.dataset,
            self.start_date,
            self.end_date,
        )
    }
}

impl PartialEq for Creator {
    fn eq(&self, other: &Self) -> bool {
        self.key() == other.key()
    }
}

impl Eq for Creator {}

impl Hash for Creator {
    fn hash<H: Hasher>(&self, state: &mut H) {
        self.key().hash(state);
    }
}

impl Creator {
    pub fn new(data: &Parsed, dataset: i32, source: i32, geography_type: i32) -> Creator {
        Creator {
            id: data.id,
            start_date: data.start_date,
            end_date: data.end_date,
            value: data.value,
            dataset,
            source,
            geography_type,
        }
    }
}

/// Equality and hashing ignore `value`, like [`Creator`].
#[derive(Debug, Serialize)]
pub struct Parsed {
    pub dataset: String,
    pub start_date: Date,
    pub end_date: Date,
    pub id: i64,
    pub value: f64,
}

impl Parsed {
    fn key(&self) -> (&str, Date, Date, i64) {
        (&self.dataset, self.start_date, self.end_date, self.id)
    }
}

impl PartialEq for Parsed {
    fn eq(&self, other: &Self) -> bool {
        self.key() == other.key()
    }
}

impl Eq for Parsed {}

impl Hash for Parsed {
    fn hash<H: Hasher>(&self, state: &mut H) {
        self.key().hash(state);
    }
}

/// A county that changed between Census vintages, which a dataset already has data for
/// from one source and dates
#[derive(Debug, FromRow)]
pub struct StoredCounty {
    pub dataset: i32,
    pub start_date: Date,
    pub end_date: Date,
    #[sqlx(flatten)]
    pub county: CountyVintageRange,
}

/// Rows an upload would add that a dataset already has, grouped by dataset and dates
#[derive(Debug, FromRow, Serialize)]
pub struct Overlap {
    pub dataset_name: String,
    pub start_date: Date,
    pub end_date: Date,
    pub rows: i64,
}

#[derive(FromRow, Deserialize, Serialize)]
pub struct Simple {
    pub id: i64,
    pub value: f64,
}

#[derive(Deserialize)]
pub struct DeleteInfo {
    pub dataset: i32,
    pub source: i32,
    pub start_date: Date,
    pub end_date: Date,
}

#[derive(FromRow, Deserialize, Serialize)]
pub struct SourceAndDate {
    pub source: i32,
    pub start_date: Date,
    pub end_date: Date,
}
