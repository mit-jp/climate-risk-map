use crate::model::{
    data,
    data_source::DataSource,
    dataset::{self, Dataset},
    geo_id::GeoId,
    upload_metadata::{Source, UploadMetadata},
};

use super::AppState;
use actix_web::{
    http::{StatusCode, Uri},
    post, web, HttpResponse,
};
use chrono::{DateTime, FixedOffset, Months, NaiveDate, NaiveDateTime};
use derive_more::Display;
use serde::Serialize;
use std::{
    collections::{HashMap, HashSet},
    fs::File,
};

#[derive(Debug, Display, Serialize)]
#[serde(tag = "name", content = "info")]
enum Error {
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
    #[display(fmt = "Invalid date {value} in column {column}, row {row}")]
    InvalidDate {
        column: String,
        value: String,
        row: usize,
    },
    #[display(fmt = "End date {end_date} is before start date {start_date} in row {row}")]
    EndBeforeStart {
        start_date: NaiveDate,
        end_date: NaiveDate,
        row: usize,
    },
    #[display(fmt = "Invalid geo ids: {_0:#?}")]
    InvalidGeoIds(Vec<GeoId>),
    #[display(fmt = "Duplicate data in csv row {}", row)]
    DuplicateDataInCsv {
        row: usize,
        parsed_data: data::Parsed,
    },
    #[display(fmt = "At least one value in the dataset must be numerical.")]
    DataNonNumeric,
    #[display(fmt = "Duplicate datasets: {_0:#?}")]
    DuplicateDatasets(Vec<Dataset>),
    DuplicateDataSource(DataSource),
    DataSourceIncomplete,
    DataSourceLinkInvalid(String),
    MissingMetadata,
    InvalidMetadata(String),
    MissingFile,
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

/// Parses a year ("2021"), a month ("2021-03"), an ISO 8601 date
/// ("2021-03-15") or an ISO 8601 date-time ("2021-03-15T12:00:00", optionally
/// with an offset like "Z" or "-05:00"). A year or month means its first day
/// as a start date and its last day as an end date. A date-time keeps only
/// its date, as written, since the data table stores dates.
fn parse_date(value: &str, bound: Bound) -> Option<NaiveDate> {
    let value = value.trim();
    if all_digits(value, 4) {
        let year = value.parse().ok()?;
        return match bound {
            Bound::Start => NaiveDate::from_ymd_opt(year, 1, 1),
            Bound::End => NaiveDate::from_ymd_opt(year, 12, 31),
        };
    }
    if let Some((year, month)) = value.split_once('-') {
        if all_digits(year, 4) && all_digits(month, 2) {
            let first_day = NaiveDate::from_ymd_opt(year.parse().ok()?, month.parse().ok()?, 1)?;
            return match bound {
                Bound::Start => Some(first_day),
                Bound::End => first_day.checked_add_months(Months::new(1))?.pred_opt(),
            };
        }
    }
    value
        .parse::<NaiveDate>()
        .ok()
        .or_else(|| {
            value
                .parse::<DateTime<FixedOffset>>()
                .ok()
                .map(|d| d.date_naive())
        })
        .or_else(|| value.parse::<NaiveDateTime>().ok().map(|d| d.date()))
}

fn get_column<'a>(
    record: &'a HashMap<String, String>,
    column: &str,
    row: usize,
) -> Result<&'a String, Error> {
    record.get(column).ok_or_else(|| Error::MissingColumn {
        record: record.clone(),
        column: column.to_string(),
        row,
    })
}

fn parse_date_column(
    record: &HashMap<String, String>,
    column: &str,
    bound: Bound,
    row: usize,
) -> Result<NaiveDate, Error> {
    let value = get_column(record, column, row)?;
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

        for dataset in &metadata.datasets {
            let value = match record.get(&dataset.column) {
                None => {
                    return Err(Error::MissingColumn {
                        record,
                        column: dataset.column.clone(),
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
                    dataset: dataset.column.clone(),
                    id,
                    value,
                };
                let inserted = new_data.insert(parsed_data);

                if !inserted {
                    return Err(Error::DuplicateDataInCsv {
                        parsed_data: data::Parsed {
                            start_date,
                            end_date,
                            dataset: dataset.column.clone(),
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

#[post("/upload")]
async fn upload(
    mut parts: awmp::Parts,
    app_state: web::Data<AppState<'_>>,
) -> Result<String, Error> {
    let metadata: UploadMetadata = parts
        .texts
        .as_hash_map()
        .get("metadata")
        .ok_or(Error::MissingMetadata)
        .map(|s| serde_json::from_str(s))?
        .map_err(|e| Error::InvalidMetadata(e.to_string()))?;

    let file = parts
        .files
        .take("file")
        .pop()
        .ok_or(Error::MissingFile)?
        .into_inner()
        .reopen()?;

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

    let geo_ids = data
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

    let mut column_to_dataset: HashMap<String, Dataset> = HashMap::new();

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
    use crate::model::data_source;
    use assert_matches::assert_matches;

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

    fn date(year: i32, month: u32, day: u32) -> NaiveDate {
        NaiveDate::from_ymd_opt(year, month, day).unwrap()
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
    fn it_parses_iso_dates_and_date_times() {
        for bound in [Bound::Start, Bound::End] {
            assert_eq!(parse_date("2021-03-15", bound), Some(date(2021, 3, 15)));
            assert_eq!(
                parse_date("2021-03-15T12:30:00", bound),
                Some(date(2021, 3, 15))
            );
            assert_eq!(
                parse_date("2021-03-15T12:30:00.5Z", bound),
                Some(date(2021, 3, 15))
            );
            // the date as written, not converted to UTC
            assert_eq!(
                parse_date("2021-03-15T23:00:00-05:00", bound),
                Some(date(2021, 3, 15))
            );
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
    fn test_valid_csv() {
        let metadata = metadata();
        let file = File::open("src/controller/test_data/valid_data.csv").unwrap();
        let received = parse_csv(&file, &metadata).unwrap();
        let expected = HashSet::from([
            data::Parsed {
                dataset: "value1".to_string(),
                start_date: NaiveDate::from_ymd_opt(2020, 1, 1).unwrap(),
                end_date: NaiveDate::from_ymd_opt(2020, 12, 31).unwrap(),
                id: 1,
                value: 11.0,
            },
            data::Parsed {
                dataset: "value1".to_string(),
                start_date: NaiveDate::from_ymd_opt(2020, 1, 1).unwrap(),
                end_date: NaiveDate::from_ymd_opt(2020, 12, 31).unwrap(),
                id: 3,
                value: 13.0,
            },
            data::Parsed {
                dataset: "value2".to_string(),
                start_date: NaiveDate::from_ymd_opt(2020, 1, 1).unwrap(),
                end_date: NaiveDate::from_ymd_opt(2020, 12, 31).unwrap(),
                id: 1,
                value: 21.0,
            },
            data::Parsed {
                dataset: "value2".to_string(),
                start_date: NaiveDate::from_ymd_opt(2020, 1, 1).unwrap(),
                end_date: NaiveDate::from_ymd_opt(2020, 12, 31).unwrap(),
                id: 3,
                value: 23.0,
            },
            data::Parsed {
                dataset: "value2".to_string(),
                start_date: NaiveDate::from_ymd_opt(2022, 1, 1).unwrap(),
                end_date: NaiveDate::from_ymd_opt(2022, 12, 31).unwrap(),
                id: 5,
                value: 25.0,
            },
            data::Parsed {
                dataset: "value1".to_string(),
                start_date: NaiveDate::from_ymd_opt(2022, 1, 1).unwrap(),
                end_date: NaiveDate::from_ymd_opt(2022, 12, 31).unwrap(),
                id: 7,
                value: 17.7,
            },
        ]);
        assert_eq!(
            expected, received,
            "\nexpected: {expected:#?}\nreceived: {received:#?}\n",
        );
    }
}
