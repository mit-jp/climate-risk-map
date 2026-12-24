use serde::{Deserialize, Serialize};
use std::fmt;

use super::{data_source, dataset};

#[derive(Deserialize, Serialize, Debug, PartialEq)]
pub enum Source {
    ExistingId(i32),
    New(data_source::Creator),
}

#[derive(Deserialize, Serialize, Debug, PartialEq, Clone)]
pub struct Column {
    pub name: String,
}

/// The dataset a csv column's values go into
#[derive(Deserialize, Serialize, Debug, PartialEq, Clone)]
pub enum DatasetChoice {
    ExistingId(i32),
    New(dataset::Json),
}

#[derive(Deserialize, Serialize, Debug, PartialEq, Clone)]
pub struct DataColumn {
    pub column: String,
    pub dataset: DatasetChoice,
}

#[derive(Deserialize, Serialize, Debug, PartialEq)]
pub struct UploadMetadata {
    pub id_column: String,
    pub start_date_column: String,
    /// When absent, start_date_column's precision determines the length
    /// of time the date covers.
    /// YYYY covers a year
    /// YYYY-MM covers a month
    /// YYYY-MM-DD covers a day
    #[serde(default)]
    pub end_date_column: Option<String>,
    pub geography_type: i32,
    pub source: Source,
    pub datasets: Vec<DataColumn>,
}

impl fmt::Display for UploadMetadata {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        write!(f, "{}", serde_json::to_string_pretty(self).unwrap())
    }
}

#[test]
fn test_parse_metadata() {
    let metadata_string = r#"{
        "id_column": "id",
        "start_date_column": "start_date",
        "end_date_column": "end_date",
        "geography_type": 1,
        "source": {
            "New": {
                "name": "US Census Bureau",
                "description": "Population estimates by the US Census Bureau",
                "link": "https://www.census.gov"
            }
        },
        "datasets": [
            {
                "column": "POPESTIMATE",
                "dataset": {
                    "New": {
                        "name": "Population",
                        "units": "people",
                        "description": "this is the description"
                    }
                }
            },
            { "column": "POP2", "dataset": { "ExistingId": 3 } }
        ]
    }"#;
    let metadata: UploadMetadata = match serde_json::from_str(metadata_string) {
        Ok(m) => m,
        Err(e) => panic!("{}", e),
    };
    assert_eq!(
        metadata,
        UploadMetadata {
            id_column: "id".to_string(),
            start_date_column: "start_date".to_string(),
            end_date_column: Some("end_date".to_string()),
            geography_type: 1,
            source: Source::New(data_source::Creator {
                name: "US Census Bureau".to_string(),
                description: "Population estimates by the US Census Bureau".to_string(),
                link: "https://www.census.gov".to_string(),
            }),
            datasets: vec![
                DataColumn {
                    column: "POPESTIMATE".to_string(),
                    dataset: DatasetChoice::New(dataset::Json {
                        name: "Population".to_string(),
                        units: "people".to_string(),
                        description: "this is the description".to_string(),
                    }),
                },
                DataColumn {
                    column: "POP2".to_string(),
                    dataset: DatasetChoice::ExistingId(3),
                },
            ],
        }
    )
}
