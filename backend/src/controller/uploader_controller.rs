use crate::model::{
    data,
    data_source::DataSource,
    dataset::{self, Dataset},
    geo_id::{CountyVintageRange, GeoId},
    upload_metadata::{Source, UploadMetadata},
};

use super::AppState;
use crate::date;
use actix_multipart::form::{tempfile::TempFile, text::Text, MultipartForm, MultipartFormConfig};
use actix_web::{
    http::{StatusCode, Uri},
    post, web, HttpResponse, ResponseError,
};
use derive_more::Display;
use serde::Serialize;
use std::{
    collections::{BTreeMap, HashMap, HashSet},
    fs::File,
};
use time::Date;

#[derive(Debug, Display, Serialize)]
#[serde(tag = "name", content = "info")]
pub enum Error {
    InvalidCsv(String),
    #[display(fmt = "Missing column {column} in row {row} with data {record:#?}")]
    MissingColumn {
        column: String,
        row: usize,
        record: HashMap<String, String>,
    },
    #[display(fmt = "GeoId {geo_id} is not numeric in row {row}")]
    GeoIdNotNumeric {
        geo_id: String,
        row: usize,
    },
    #[display(
        fmt = "Invalid date {value} in column {column}, row {row}. Use a year (2021), a month (2021-03), or a date (2021-03-15)."
    )]
    InvalidDate {
        column: String,
        value: String,
        row: usize,
    },
    #[display(fmt = "End date {end_date} is before start date {start_date} in row {row}")]
    EndBeforeStart {
        start_date: Date,
        end_date: Date,
        row: usize,
    },
    #[display(fmt = "Invalid geo ids: {_0:#?}")]
    InvalidGeoIds(Vec<GeoId>),
    #[display(
        fmt = "Counties change over time, and column {dataset} has both an old county, {} ({}), and a newer one, {} ({}), for {start_date} to {end_date}.",
        "earlier.name",
        "earlier.id",
        "later.name",
        "later.id"
    )]
    MixedCountyVintages {
        dataset: String,
        start_date: Date,
        end_date: Date,
        earlier: CountyVintageRange,
        later: CountyVintageRange,
    },
    #[display(
        fmt = "Counties change over time. Dataset {dataset} already has {} ({}) for {start_date} to {end_date}, and no vintage has both it and {} ({}).",
        "stored.name",
        "stored.id",
        "uploaded.name",
        "uploaded.id"
    )]
    CountyVintagesDifferFromStored {
        dataset: String,
        start_date: Date,
        end_date: Date,
        stored: CountyVintageRange,
        uploaded: CountyVintageRange,
    },
    #[display(fmt = "Duplicate data in csv row {}", row)]
    DuplicateDataInCsv {
        row: usize,
        parsed_data: data::Parsed,
    },
    #[display(fmt = "At least one value in the dataset must be numerical.")]
    DataNonNumeric,
    #[display(fmt = "Duplicate datasets: {_0:#?}")]
    DuplicateDatasets(Vec<Dataset>),
    #[display(fmt = "Datasets not found: {_0:?}")]
    DatasetsNotFound(Vec<i32>),
    #[display(fmt = "More than one column adds data to dataset {}", "_0.name")]
    DatasetChosenTwice(Dataset),
    #[display(fmt = "Dataset {} has a different geography type", "_0.name")]
    DatasetGeographyTypeMismatch(Dataset),
    #[display(fmt = "Some of this data already exists: {_0:#?}")]
    DataAlreadyExists(Vec<data::Overlap>),
    DuplicateDataSource(DataSource),
    DataSourceIncomplete,
    DataSourceLinkInvalid(String),
    MissingMetadata,
    InvalidMetadata(String),
    MissingFile,
    FileTooLarge,
    Internal(String),
}

impl std::error::Error for Error {}

impl From<csv::Error> for Error {
    fn from(error: csv::Error) -> Self {
        Error::InvalidCsv(error.to_string())
    }
}

impl From<std::io::Error> for Error {
    fn from(error: std::io::Error) -> Self {
        Error::Internal(error.to_string())
    }
}

impl From<sqlx::Error> for Error {
    fn from(error: sqlx::Error) -> Self {
        Error::Internal(error.to_string())
    }
}

impl actix_web::error::ResponseError for Error {
    fn status_code(&self) -> StatusCode {
        match self {
            Error::Internal(_) => StatusCode::INTERNAL_SERVER_ERROR,
            _ => StatusCode::BAD_REQUEST,
        }
    }

    fn error_response(&self) -> HttpResponse {
        HttpResponse::build(self.status_code()).json(self)
    }
}

pub fn init_editor(cfg: &mut web::ServiceConfig) {
    // Uploads over the default limit of 50 MiB are rejected. Report that the
    // way this controller reports its other errors, so the uploader can show it.
    cfg.app_data(MultipartFormConfig::default().error_handler(|error, _| {
        if error.status_code() == StatusCode::PAYLOAD_TOO_LARGE {
            Error::FileTooLarge.into()
        } else {
            error.into()
        }
    }));
    cfg.service(upload);
}

#[derive(Clone, Copy)]
enum Bound {
    Start,
    End,
}

fn all_digits(s: &str, len: usize) -> bool {
    s.len() == len && s.chars().all(|c| c.is_ascii_digit())
}

/// Parses a year ("2021"), a month ("2021-03") or a date ("2021-03-15"). A
/// year or month means its first day as a start date and its last day as an
/// end date. Timestamps are rejected: the data table stores dates, so we'd
/// silently lose time resolution when saving a timestamp to the database.
fn parse_date(value: &str, bound: Bound) -> Option<Date> {
    let parts: Vec<&str> = value.trim().split('-').collect();
    let year = parts
        .first()
        .filter(|year| all_digits(year, 4))?
        .parse()
        .ok()?;
    match parts[1..] {
        [] => match bound {
            Bound::Start => date::from_ymd(year, 1, 1),
            Bound::End => date::from_ymd(year, 12, 31),
        },
        [month] if all_digits(month, 2) => match bound {
            Bound::Start => date::from_ymd(year, month.parse().ok()?, 1),
            Bound::End => date::last_of_month(year, month.parse().ok()?),
        },
        [month, day]
            if [month, day]
                .iter()
                .all(|s| all_digits(s, 1) || all_digits(s, 2)) =>
        {
            date::from_ymd(year, month.parse().ok()?, day.parse().ok()?)
        }
        _ => None,
    }
}

fn parse_date_column(
    record: &HashMap<String, String>,
    column: &str,
    bound: Bound,
    row: usize,
) -> Result<Date, Error> {
    let value = record.get(column).ok_or_else(|| Error::MissingColumn {
        record: record.clone(),
        column: column.to_string(),
        row,
    })?;
    parse_date(value, bound).ok_or_else(|| Error::InvalidDate {
        column: column.to_string(),
        value: value.to_string(),
        row,
    })
}

fn parse_csv(file: &File, metadata: &UploadMetadata) -> Result<HashSet<data::Parsed>, Error> {
    let mut new_data: HashSet<data::Parsed> = HashSet::new();
    let mut reader = csv::Reader::from_reader(file);
    for (i, result) in reader.deserialize().enumerate() {
        let record: HashMap<String, String> = result?;
        let id_str = match record.get(&metadata.id_column) {
            None => {
                return Err(Error::MissingColumn {
                    record,
                    column: metadata.id_column.clone(),
                    row: i,
                })
            }
            Some(id_str) => id_str,
        };
        let id = id_str.parse::<i64>().map_err(|_| Error::GeoIdNotNumeric {
            geo_id: id_str.to_string(),
            row: i,
        })?;

        // Without an end date column, the start value's precision sets the
        // period a row covers: a year, a month, or a single day.
        let end_date_column = metadata
            .end_date_column
            .as_deref()
            .filter(|c| !c.is_empty())
            .unwrap_or(&metadata.start_date_column);
        let start_date = parse_date_column(&record, &metadata.start_date_column, Bound::Start, i)?;
        let end_date = parse_date_column(&record, end_date_column, Bound::End, i)?;
        if end_date < start_date {
            return Err(Error::EndBeforeStart {
                start_date,
                end_date,
                row: i,
            });
        }

        for column in metadata.data_columns() {
            let value = match record.get(column) {
                None => {
                    return Err(Error::MissingColumn {
                        record,
                        column: column.clone(),
                        row: i,
                    })
                }
                Some(value) => value,
            };
            let value = value.parse::<f64>();
            if let Ok(value) = value {
                // ignore empty values or values that can't parse to float
                // assume those are intentionally empty in the csv (no measured value)
                let parsed_data = data::Parsed {
                    start_date,
                    end_date,
                    dataset: column.clone(),
                    id,
                    value,
                };
                let inserted = new_data.insert(parsed_data);

                if !inserted {
                    return Err(Error::DuplicateDataInCsv {
                        parsed_data: data::Parsed {
                            start_date,
                            end_date,
                            dataset: column.clone(),
                            id,
                            value,
                        },
                        row: i,
                    });
                }
            }
        }
    }
    if new_data.is_empty() {
        return Err(Error::DataNonNumeric);
    }
    Ok(new_data)
}

/// Both fields are optional so a request without one gets this controller's
/// own error, not the extractor's.
#[derive(MultipartForm)]
struct UploadForm {
    metadata: Option<Text<String>>,
    file: Option<TempFile>,
}

/// Check that no dataset has, for one date, counties with contradictory vintages.
///
/// Counties change from one Census vintage to the next, so the data of one dataset and date
/// can't have two counties with contradictory vintages, like one of Connecticut's counties
/// (until 2021) and one of its planning regions (since 2022). A file may have both for
/// different dates.
///
/// # Examples
///
/// ```
/// # use climate_risk_map::controller::uploader_controller::check_county_vintages;
/// # use climate_risk_map::{date::from_ymd, model::{data::Parsed, geo_id::CountyVintageRange}};
/// # use std::collections::HashSet;
/// # let county = |id, name: &str, since, until| CountyVintageRange { id, name: name.to_string(), since, until };
/// # let row = |id, year| Parsed {
/// #     dataset: "value".to_string(),
/// #     start_date: from_ymd(year, 1, 1).unwrap(),
/// #     end_date: from_ymd(year, 12, 31).unwrap(),
/// #     id,
/// #     value: 1.0,
/// # };
/// let vintages = [
///     county(9001, "Fairfield", None, Some(2021)), // a Connecticut county until 2021
///     county(9110, "Capitol", Some(2022), None),   // a Connecticut planning region since 2022
///     county(2063, "Chugach", Some(2019), None),   // an Alaska county since 2019
/// ];
///
/// // rejected: no vintage has both Fairfield and Capitol
/// let data = HashSet::from([row(9001, 2022), row(9110, 2022)]);
/// assert!(check_county_vintages(&data, &vintages).is_err());
///
/// // accepted: each date has the counties of one vintage
/// let data = HashSet::from([row(9001, 2021), row(9110, 2022)]);
/// assert!(check_county_vintages(&data, &vintages).is_ok());
///
/// // accepted: the 2019 to 2021 vintages have both Fairfield and Chugach
/// let data = HashSet::from([row(9001, 2020), row(2063, 2020)]);
/// assert!(check_county_vintages(&data, &vintages).is_ok());
/// ```
pub fn check_county_vintages(
    data: &HashSet<data::Parsed>,
    vintages: &[CountyVintageRange],
) -> Result<(), Error> {
    let vintages: HashMap<i64, &CountyVintageRange> = vintages.iter().map(|v| (v.id, v)).collect();

    for ((dataset, start_date, end_date), counties) in counties_by_dataset_and_date(data, &vintages)
    {
        if let Some((earlier, later)) = contradiction(&counties, &counties) {
            return Err(Error::MixedCountyVintages {
                dataset: dataset.to_string(),
                start_date,
                end_date,
                earlier: earlier.clone(),
                later: later.clone(),
            });
        }
    }
    Ok(())
}

/// Check that the data an upload adds to existing datasets doesn't contradict the counties those
/// datasets already have from the same source and dates, like a Connecticut planning region added
/// to a year that already has Connecticut's counties.
pub fn check_county_vintages_against_stored(
    data: &HashSet<data::Parsed>,
    vintages: &[CountyVintageRange],
    existing_datasets: &HashMap<String, Dataset>,
    stored: &[data::StoredCounty],
) -> Result<(), Error> {
    let vintages: HashMap<i64, &CountyVintageRange> = vintages.iter().map(|v| (v.id, v)).collect();
    let mut stored_by_dataset_and_date: HashMap<(i32, Date, Date), Vec<&CountyVintageRange>> =
        HashMap::new();
    for row in stored {
        stored_by_dataset_and_date
            .entry((row.dataset, row.start_date, row.end_date))
            .or_default()
            .push(&row.county);
    }

    for ((column, start_date, end_date), uploaded) in counties_by_dataset_and_date(data, &vintages)
    {
        let Some(dataset) = existing_datasets.get(column) else {
            continue;
        };
        let Some(stored) = stored_by_dataset_and_date.get(&(dataset.id, start_date, end_date))
        else {
            continue;
        };
        let found = contradiction(stored, &uploaded).or_else(|| {
            contradiction(&uploaded, stored).map(|(uploaded, stored)| (stored, uploaded))
        });
        if let Some((stored, uploaded)) = found {
            return Err(Error::CountyVintagesDifferFromStored {
                dataset: dataset.name.clone(),
                start_date,
                end_date,
                stored: stored.clone(),
                uploaded: uploaded.clone(),
            });
        }
    }
    Ok(())
}

/// The counties with vintages in each dataset (csv column) and date of the data
fn counties_by_dataset_and_date<'a>(
    data: &'a HashSet<data::Parsed>,
    vintages: &HashMap<i64, &'a CountyVintageRange>,
) -> BTreeMap<(&'a str, Date, Date), Vec<&'a CountyVintageRange>> {
    let mut counties: BTreeMap<(&str, Date, Date), Vec<&CountyVintageRange>> = BTreeMap::new();
    for row in data {
        if let Some(&county) = vintages.get(&row.id) {
            counties
                .entry((&row.dataset, row.start_date, row.end_date))
                .or_default()
                .push(county);
        }
    }
    counties
}

/// A county in `ended` that ended before a county in `began` began, if there is one. No vintage
/// has both, so they can't share a dataset and date.
fn contradiction<'a>(
    ended: &[&'a CountyVintageRange],
    began: &[&'a CountyVintageRange],
) -> Option<(&'a CountyVintageRange, &'a CountyVintageRange)> {
    let earlier = ended
        .iter()
        .filter(|county| county.until.is_some())
        .min_by_key(|county| (county.until, county.id))?;
    let later = began
        .iter()
        .filter(|county| county.since.is_some())
        .max_by_key(|county| (county.since, county.id))?;
    (earlier.until < later.since).then_some((*earlier, *later))
}

#[post("/upload")]
async fn upload(
    MultipartForm(form): MultipartForm<UploadForm>,
    app_state: web::Data<AppState<'_>>,
) -> Result<String, Error> {
    let metadata: UploadMetadata = form
        .metadata
        .ok_or(Error::MissingMetadata)
        .map(|text| serde_json::from_str(&text))?
        .map_err(|e| Error::InvalidMetadata(e.to_string()))?;

    let file = form.file.ok_or(Error::MissingFile)?.file.reopen()?;

    let data = parse_csv(&file, &metadata)?;
    let datasets: Vec<dataset::Creator> = metadata
        .datasets
        .iter()
        .map(|d| dataset::Creator::from(d.clone(), metadata.geography_type))
        .collect();

    let duplicate_datasets: Vec<Dataset> = app_state
        .database
        .dataset
        .find_duplicates(&datasets)
        .await?;

    if !duplicate_datasets.is_empty() {
        return Err(Error::DuplicateDatasets(duplicate_datasets));
    }

    let chosen_ids: Vec<i32> = metadata.existing_datasets.iter().map(|d| d.id).collect();
    let chosen_datasets: HashMap<i32, Dataset> = if chosen_ids.is_empty() {
        HashMap::new()
    } else {
        app_state
            .database
            .dataset
            .by_ids(&chosen_ids)
            .await?
            .into_iter()
            .map(|d| (d.id, d))
            .collect()
    };

    let missing: Vec<i32> = chosen_ids
        .iter()
        .filter(|id| !chosen_datasets.contains_key(id))
        .copied()
        .collect();
    if !missing.is_empty() {
        return Err(Error::DatasetsNotFound(missing));
    }

    let mut existing_datasets: HashMap<String, Dataset> = HashMap::new();
    let mut seen = HashSet::new();
    for chosen in &metadata.existing_datasets {
        let dataset = &chosen_datasets[&chosen.id];
        if !seen.insert(chosen.id) {
            return Err(Error::DatasetChosenTwice(dataset.clone()));
        }
        if dataset.geography_type != metadata.geography_type {
            return Err(Error::DatasetGeographyTypeMismatch(dataset.clone()));
        }
        existing_datasets.insert(chosen.column.clone(), dataset.clone());
    }

    let geo_ids: HashSet<GeoId> = data
        .iter()
        .map(|row| GeoId {
            id: row.id,
            geography_type: metadata.geography_type,
        })
        .collect();

    let invalid_ids = app_state.database.geo_id.get_invalid_ids(&geo_ids).await?;

    if !invalid_ids.is_empty() {
        return Err(Error::InvalidGeoIds(invalid_ids));
    }

    let ids: Vec<i64> = geo_ids.iter().map(|geo_id| geo_id.id).collect();
    let vintages = app_state
        .database
        .geo_id
        .counties_with_vintages(metadata.geography_type, &ids)
        .await?;
    check_county_vintages(&data, &vintages)?;

    if let Source::ExistingId(source_id) = metadata.source {
        // A new source can't have data yet, so only an existing one can overlap.
        let rows = data
            .iter()
            .filter_map(|row| {
                existing_datasets.get(&row.dataset).map(|dataset| {
                    data::Creator::new(row, dataset.id, source_id, dataset.geography_type)
                })
            })
            .collect();
        let overlaps = app_state.database.data.overlapping(&rows).await?;
        if !overlaps.is_empty() {
            return Err(Error::DataAlreadyExists(overlaps));
        }

        let dates: HashSet<(i32, Date, Date)> = rows
            .iter()
            .map(|row| (row.dataset, row.start_date, row.end_date))
            .collect();
        if !dates.is_empty() {
            let stored = app_state
                .database
                .data
                .stored_counties_with_vintages(source_id, &dates)
                .await?;
            check_county_vintages_against_stored(&data, &vintages, &existing_datasets, &stored)?;
        }
    }

    let source_id = match metadata.source {
        Source::ExistingId(id) => id,
        Source::New(ref new_data_source) => {
            new_data_source
                .link
                .parse::<Uri>()
                .map_err(|_| Error::DataSourceLinkInvalid(new_data_source.link.clone()))?;

            if new_data_source.name.is_empty() || new_data_source.description.is_empty() {
                return Err(Error::DataSourceIncomplete);
            }

            if let Some(data_source) = app_state
                .database
                .data_source
                .by_name(&new_data_source.name)
                .await?
            {
                return Err(Error::DuplicateDataSource(data_source));
            }

            app_state
                .database
                .data_source
                .create(new_data_source)
                .await?
        }
    };

    let mut column_to_dataset = existing_datasets;

    for draft_dataset in &datasets {
        let created_dataset = app_state.database.dataset.create(draft_dataset).await?;
        column_to_dataset.insert(draft_dataset.column.clone(), created_dataset.clone());
    }

    let data = data
        .into_iter()
        .map(|data| {
            column_to_dataset.get(&data.dataset).map(|dataset| {
                data::Creator::new(&data, dataset.id, source_id, dataset.geography_type)
            })
        })
        .collect::<Option<HashSet<_>>>()
        .ok_or_else(|| Error::Internal("Could not match datasets to data".to_string()))?;

    let result = app_state.database.data.insert(&data).await?;

    Ok(format!("inserted {} rows of data", result.rows_affected()))
}

#[cfg(test)]
mod tests {

    use super::*;
    use crate::dao::Database;
    use crate::model::{data_source, upload_metadata::ExistingDataset};
    use actix_web::{test as actix_test, App};
    use assert_matches::assert_matches;
    use sqlx::PgPool;
    use std::sync::{Arc, Mutex};

    fn metadata() -> UploadMetadata {
        UploadMetadata {
            source: Source::New(data_source::Creator {
                name: "name".to_string(),
                link: "https://example.com".to_string(),
                description: "description".to_string(),
            }),
            datasets: vec![
                dataset::Json {
                    column: "value1".to_string(),
                    description: "dataset description".to_string(),
                    name: "dataset name".to_string(),
                    units: "units".to_string(),
                },
                dataset::Json {
                    column: "value2".to_string(),
                    description: "dataset 2 description".to_string(),
                    name: "dataset 2 name".to_string(),
                    units: "units 2".to_string(),
                },
            ],
            id_column: "id".to_string(),
            start_date_column: "date".to_string(),
            end_date_column: None,
            geography_type: 1,
            existing_datasets: vec![],
        }
    }

    #[test]
    fn it_reports_missing_data_column() {
        let metadata = metadata();
        let file = File::open("src/controller/test_data/missing_data_column.csv").unwrap();
        let result = parse_csv(&file, &metadata);
        assert_matches!(
            result,
            Err(Error::MissingColumn { column, row, record })
            if column == "value2"
            && row == 0
            && record == HashMap::from([
                ("id".to_string(), "1".to_string()),
                ("date".to_string(), "2020".to_string()),
                ("value1".to_string(), "11".to_string())
            ])
        );
    }

    #[test]
    fn it_reports_missing_id_column() {
        let metadata = metadata();
        let file = File::open("src/controller/test_data/missing_id_column.csv").unwrap();
        let result = parse_csv(&file, &metadata);
        assert_matches!(
            result,
            Err(Error::MissingColumn { column, row, record })
            if column == "id"
            && row == 0
            && record == HashMap::from([
                ("date".to_string(), "2020".to_string()),
                ("value1".to_string(), "11".to_string()),
                ("value2".to_string(), "21".to_string())
            ])
        );
    }

    #[test]
    fn it_reports_missing_date_column() {
        let metadata = metadata();
        let file = File::open("src/controller/test_data/missing_date_column.csv").unwrap();
        let result = parse_csv(&file, &metadata);
        assert_matches!(
            result,
            Err(Error::MissingColumn { column, row, record })
            if column == "date"
            && row == 0
            && record == HashMap::from([
                ("id".to_string(), "1".to_string()),
                ("value1".to_string(), "11".to_string()),
                ("value2".to_string(), "21".to_string())
            ])
        );
    }

    #[test]
    fn error_on_wrong_row_length() {
        let metadata = metadata();
        let file = File::open("src/controller/test_data/wrong_row_length.csv").unwrap();
        let result = parse_csv(&file, &metadata);
        assert_matches!(result, Err(Error::InvalidCsv(_)));
    }

    fn county(id: i64, since: Option<i16>, until: Option<i16>) -> CountyVintageRange {
        CountyVintageRange {
            id,
            name: format!("county {id}"),
            since,
            until,
        }
    }

    fn row(id: i64, year: i32) -> data::Parsed {
        data::Parsed {
            dataset: "value1".to_string(),
            start_date: date(year, 1, 1),
            end_date: date(year, 12, 31),
            id,
            value: 1.0,
        }
    }

    /// Connecticut's counties (through 2021) and planning regions (from 2022), and Alaska's
    /// Chugach (from 2019)
    fn changed_counties() -> Vec<CountyVintageRange> {
        vec![
            county(9001, None, Some(2021)),
            county(9110, Some(2022), None),
            county(2063, Some(2019), None),
        ]
    }

    #[test]
    fn it_rejects_counties_of_different_vintages_for_the_same_date() {
        let data = HashSet::from([row(9001, 2022), row(9110, 2022), row(25009, 2022)]);
        assert_matches!(
            check_county_vintages(&data, &changed_counties()),
            Err(Error::MixedCountyVintages { dataset, start_date, earlier, later, .. })
            if dataset == "value1"
            && start_date == date(2022, 1, 1)
            && earlier.id == 9001
            && later.id == 9110
        );
    }

    fn stored(dataset: i32, year: i32, county: CountyVintageRange) -> data::StoredCounty {
        data::StoredCounty {
            dataset,
            start_date: date(year, 1, 1),
            end_date: date(year, 12, 31),
            county,
        }
    }

    /// Column value1 adds data to the existing dataset 7, "Heat"
    fn heat() -> HashMap<String, Dataset> {
        HashMap::from([(
            "value1".to_string(),
            Dataset {
                id: 7,
                short_name: "heat".to_string(),
                name: "Heat".to_string(),
                description: String::new(),
                geography_type: 1,
                units: String::new(),
            },
        )])
    }

    #[test]
    fn it_rejects_counties_that_contradict_the_ones_a_dataset_has() {
        let vintages = changed_counties();
        let fairfield_2022 = [stored(7, 2022, county(9001, None, Some(2021)))];

        // a planning region where Heat already has a county of the same year
        let data = HashSet::from([row(9110, 2022)]);
        assert_matches!(
            check_county_vintages_against_stored(&data, &vintages, &heat(), &fairfield_2022),
            Err(Error::CountyVintagesDifferFromStored { dataset, start_date, stored, uploaded, .. })
            if dataset == "Heat"
            && start_date == date(2022, 1, 1)
            && stored.id == 9001
            && uploaded.id == 9110
        );

        // and the other way around: a county where Heat already has a planning region
        let capitol_2022 = [stored(7, 2022, county(9110, Some(2022), None))];
        let data = HashSet::from([row(9001, 2022)]);
        assert_matches!(
            check_county_vintages_against_stored(&data, &vintages, &heat(), &capitol_2022),
            Err(Error::CountyVintagesDifferFromStored { stored, uploaded, .. })
            if stored.id == 9110 && uploaded.id == 9001
        );
    }

    #[test]
    fn it_accepts_counties_that_fit_the_ones_a_dataset_has() {
        let vintages = changed_counties();
        let fairfield_2022 = [stored(7, 2022, county(9001, None, Some(2021)))];

        // another year
        let data = HashSet::from([row(9110, 2023)]);
        assert!(
            check_county_vintages_against_stored(&data, &vintages, &heat(), &fairfield_2022)
                .is_ok()
        );

        // a vintage that has both: Fairfield and Chugach were both counties from 2019 to 2021
        let fairfield_2020 = [stored(7, 2020, county(9001, None, Some(2021)))];
        let data = HashSet::from([row(2063, 2020)]);
        assert!(
            check_county_vintages_against_stored(&data, &vintages, &heat(), &fairfield_2020)
                .is_ok()
        );

        // a column that makes a new dataset has nothing stored to contradict
        let data = HashSet::from([row(9110, 2022)]);
        assert!(check_county_vintages_against_stored(
            &data,
            &vintages,
            &HashMap::new(),
            &fairfield_2022
        )
        .is_ok());
    }

    fn date(year: i32, month: u8, day: u8) -> Date {
        date::from_ymd(year, month, day).unwrap()
    }

    #[test]
    fn it_parses_a_year_as_its_first_or_last_day() {
        assert_eq!(parse_date("2020", Bound::Start), Some(date(2020, 1, 1)));
        assert_eq!(parse_date(" 2020 ", Bound::End), Some(date(2020, 12, 31)));
    }

    #[test]
    fn it_parses_a_month_as_its_first_or_last_day() {
        assert_eq!(parse_date("2021-03", Bound::Start), Some(date(2021, 3, 1)));
        assert_eq!(parse_date("2021-03", Bound::End), Some(date(2021, 3, 31)));
        assert_eq!(parse_date("2024-02", Bound::End), Some(date(2024, 2, 29)));
        assert_eq!(parse_date("2021-12", Bound::End), Some(date(2021, 12, 31)));
    }

    #[test]
    fn it_parses_a_date_as_that_day() {
        assert_eq!(
            parse_date("2021-03-15", Bound::Start),
            Some(date(2021, 3, 15))
        );
        assert_eq!(
            parse_date("2021-03-15", Bound::End),
            Some(date(2021, 3, 15))
        );
    }

    #[test]
    fn it_rejects_timestamps() {
        for value in [
            "2021-03-15T12:30:00",
            "2021-03-15 12:30:00",
            "2021-03-15T12:30:00.5Z",
            "2021-03-15T23:00:00-05:00",
            "2021-03-15T00:00:00Z",
        ] {
            assert_eq!(parse_date(value, Bound::Start), None, "{value}");
            assert_eq!(parse_date(value, Bound::End), None, "{value}");
        }
    }

    #[test]
    fn it_rejects_invalid_dates() {
        for value in [
            "",
            "twenty",
            "21",
            "2020.5",
            "20210315",
            "2021-2023",
            "2021-13-01",
            "2021-13",
            "2021-3",
            "2021-02-30",
            "03/15/2021",
        ] {
            assert_eq!(parse_date(value, Bound::Start), None, "{value}");
        }
    }

    #[test]
    fn it_reports_invalid_date() {
        let metadata = metadata();
        let file = File::open("src/controller/test_data/invalid_date.csv").unwrap();
        let result = parse_csv(&file, &metadata);
        assert_matches!(
            result,
            Err(Error::InvalidDate { column, value, row })
            if column == "date" && value == "twenty" && row == 1
        );
    }

    fn date_range_metadata() -> UploadMetadata {
        UploadMetadata {
            start_date_column: "start_date".to_string(),
            end_date_column: Some("end_date".to_string()),
            ..metadata()
        }
    }

    #[test]
    fn it_reports_end_before_start() {
        let file = File::open("src/controller/test_data/end_before_start.csv").unwrap();
        let result = parse_csv(&file, &date_range_metadata());
        assert_matches!(
            result,
            Err(Error::EndBeforeStart { start_date, end_date, row })
            if start_date == date(2023, 1, 1) && end_date == date(2021, 12, 31) && row == 1
        );
    }

    #[test]
    fn it_parses_start_and_end_date_columns() {
        let file = File::open("src/controller/test_data/date_range.csv").unwrap();
        let received = parse_csv(&file, &date_range_metadata()).unwrap();
        let parsed = |dataset: &str, id, value, start_date, end_date| data::Parsed {
            dataset: dataset.to_string(),
            start_date,
            end_date,
            id,
            value,
        };
        let expected = HashSet::from([
            parsed("value1", 1, 11.0, date(2021, 1, 1), date(2023, 12, 31)),
            parsed("value2", 1, 21.0, date(2021, 1, 1), date(2023, 12, 31)),
            parsed("value1", 3, 13.0, date(2020, 6, 1), date(2020, 8, 31)),
            parsed("value2", 3, 23.0, date(2020, 6, 1), date(2020, 8, 31)),
        ]);
        assert_eq!(expected, received);
    }

    #[test]
    fn it_reads_columns_for_existing_datasets() {
        let mut metadata = metadata();
        let value2 = metadata.datasets.pop().unwrap();
        metadata.existing_datasets = vec![ExistingDataset {
            column: value2.column,
            id: 7,
        }];
        let file = File::open("src/controller/test_data/valid_data.csv").unwrap();
        let received = parse_csv(&file, &metadata).unwrap();
        assert_eq!(received.len(), 6);
        assert_eq!(received.iter().filter(|d| d.dataset == "value2").count(), 3);
    }

    #[test]
    fn test_valid_csv() {
        let metadata = metadata();
        let file = File::open("src/controller/test_data/valid_data.csv").unwrap();
        let received = parse_csv(&file, &metadata).unwrap();
        let expected = HashSet::from([
            data::Parsed {
                dataset: "value1".to_string(),
                start_date: date::from_ymd(2020, 1, 1).unwrap(),
                end_date: date::from_ymd(2020, 12, 31).unwrap(),
                id: 1,
                value: 11.0,
            },
            data::Parsed {
                dataset: "value1".to_string(),
                start_date: date::from_ymd(2020, 1, 1).unwrap(),
                end_date: date::from_ymd(2020, 12, 31).unwrap(),
                id: 3,
                value: 13.0,
            },
            data::Parsed {
                dataset: "value2".to_string(),
                start_date: date::from_ymd(2020, 1, 1).unwrap(),
                end_date: date::from_ymd(2020, 12, 31).unwrap(),
                id: 1,
                value: 21.0,
            },
            data::Parsed {
                dataset: "value2".to_string(),
                start_date: date::from_ymd(2020, 1, 1).unwrap(),
                end_date: date::from_ymd(2020, 12, 31).unwrap(),
                id: 3,
                value: 23.0,
            },
            data::Parsed {
                dataset: "value2".to_string(),
                start_date: date::from_ymd(2022, 1, 1).unwrap(),
                end_date: date::from_ymd(2022, 12, 31).unwrap(),
                id: 5,
                value: 25.0,
            },
            data::Parsed {
                dataset: "value1".to_string(),
                start_date: date::from_ymd(2022, 1, 1).unwrap(),
                end_date: date::from_ymd(2022, 12, 31).unwrap(),
                id: 7,
                value: 17.7,
            },
        ]);
        assert_eq!(
            expected, received,
            "\nexpected: {expected:#?}\nreceived: {received:#?}\n",
        );
    }

    /// A source and a county dataset named Heat for uploads to add to
    async fn seed(pool: &PgPool) -> (i32, i32) {
        let source = sqlx::query_scalar!(
            "INSERT INTO data_source (name, description, link)
             VALUES ('NOAA', 'test', 'https://example.com') RETURNING id"
        )
        .fetch_one(pool)
        .await
        .unwrap();
        let dataset = sqlx::query_scalar!(
            "INSERT INTO dataset (short_name, name, description, units, geography_type)
             VALUES ('heat', 'Heat', 'test', 'days', 1) RETURNING id"
        )
        .fetch_one(pool)
        .await
        .unwrap();
        (source, dataset)
    }

    /// Uploads a csv through the handler and returns the status and the json or text it answers
    async fn call_upload(
        pool: &PgPool,
        metadata: serde_json::Value,
        csv: &str,
    ) -> (StatusCode, String) {
        let app_state = web::Data::new(AppState {
            connections: Mutex::new(0),
            database: Arc::new(Database::from_pool(pool.clone())),
        });
        let app =
            actix_test::init_service(App::new().app_data(app_state).configure(init_editor)).await;
        let body = format!(
            "--boundary\r\n\
             Content-Disposition: form-data; name=\"metadata\"\r\n\r\n\
             {metadata}\r\n\
             --boundary\r\n\
             Content-Disposition: form-data; name=\"file\"; filename=\"data.csv\"\r\n\
             Content-Type: text/csv\r\n\r\n\
             {csv}\r\n\
             --boundary--\r\n"
        );
        let request = actix_test::TestRequest::post()
            .uri("/upload")
            .insert_header(("content-type", "multipart/form-data; boundary=boundary"))
            .set_payload(body)
            .to_request();
        let response = actix_test::call_service(&app, request).await;
        let status = response.status();
        let body = String::from_utf8(actix_test::read_body(response).await.to_vec()).unwrap();
        (status, body)
    }

    fn county_upload(source: i32, existing_datasets: serde_json::Value) -> serde_json::Value {
        serde_json::json!({
            "id_column": "county",
            "start_date_column": "year",
            "geography_type": 1,
            "source": { "ExistingId": source },
            "datasets": [],
            "existing_datasets": existing_datasets,
        })
    }

    async fn heat_rows(pool: &PgPool, dataset: i32) -> i64 {
        sqlx::query_scalar!(
            r#"SELECT COUNT(*) AS "count!" FROM data WHERE dataset = $1"#,
            dataset
        )
        .fetch_one(pool)
        .await
        .unwrap()
    }

    #[sqlx::test]
    async fn it_adds_data_to_an_existing_dataset(pool: PgPool) {
        let (source, dataset) = seed(&pool).await;
        let metadata = county_upload(
            source,
            serde_json::json!([{ "column": "heat", "id": dataset }]),
        );

        let (status, body) = call_upload(&pool, metadata, "county,year,heat\n25009,2020,4\n").await;

        assert_eq!(
            (status, body.as_str()),
            (StatusCode::OK, "inserted 1 rows of data")
        );
        assert_eq!(heat_rows(&pool, dataset).await, 1);
    }

    #[sqlx::test]
    async fn it_rejects_a_dataset_that_does_not_exist(pool: PgPool) {
        let (source, dataset) = seed(&pool).await;
        let missing = dataset + 1;
        let metadata = county_upload(
            source,
            serde_json::json!([{ "column": "heat", "id": missing }]),
        );

        let (status, body) = call_upload(&pool, metadata, "county,year,heat\n25009,2020,4\n").await;

        assert_eq!(status, StatusCode::BAD_REQUEST);
        assert_eq!(
            serde_json::from_str::<serde_json::Value>(&body).unwrap(),
            serde_json::json!({ "name": "DatasetsNotFound", "info": [missing] })
        );
    }

    #[sqlx::test]
    async fn it_rejects_a_dataset_chosen_for_two_columns(pool: PgPool) {
        let (source, dataset) = seed(&pool).await;
        let metadata = county_upload(
            source,
            serde_json::json!([{ "column": "heat", "id": dataset }, { "column": "heat2", "id": dataset }]),
        );

        let (status, body) =
            call_upload(&pool, metadata, "county,year,heat,heat2\n25009,2020,4,5\n").await;

        assert_eq!(status, StatusCode::BAD_REQUEST);
        let error: serde_json::Value = serde_json::from_str(&body).unwrap();
        assert_eq!(error["name"], "DatasetChosenTwice");
        assert_eq!(error["info"]["id"], dataset);
        assert_eq!(heat_rows(&pool, dataset).await, 0);
    }

    #[sqlx::test]
    async fn it_rejects_a_dataset_of_another_geography_type(pool: PgPool) {
        let (source, dataset) = seed(&pool).await;
        let mut metadata = county_upload(
            source,
            serde_json::json!([{ "column": "heat", "id": dataset }]),
        );
        metadata["id_column"] = "state".into();
        metadata["geography_type"] = 3.into();

        let (status, body) = call_upload(&pool, metadata, "state,year,heat\n25,2020,4\n").await;

        assert_eq!(status, StatusCode::BAD_REQUEST);
        let error: serde_json::Value = serde_json::from_str(&body).unwrap();
        assert_eq!(error["name"], "DatasetGeographyTypeMismatch");
        assert_eq!(error["info"]["id"], dataset);
        assert_eq!(heat_rows(&pool, dataset).await, 0);
    }
}
