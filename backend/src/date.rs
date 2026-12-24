use std::convert::TryFrom;
use time::{Date, Month};

/// The date for a calendar year, month (1-12) and day, if there is one.
pub fn from_ymd(year: i32, month: u8, day: u8) -> Option<Date> {
    Date::from_calendar_date(year, Month::try_from(month).ok()?, day).ok()
}

/// The last day of a month (1-12).
pub fn last_of_month(year: i32, month: u8) -> Option<Date> {
    let month = Month::try_from(month).ok()?;
    Date::from_calendar_date(year, month, month.length(year)).ok()
}
