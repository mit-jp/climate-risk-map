use crate::model::data::SourceAndDate;

use super::Table;

impl<'c> Table<'c, SourceAndDate> {
    pub async fn by_dataset(&self, dataset: i32) -> Result<Vec<SourceAndDate>, sqlx::Error> {
        sqlx::query_as!(
            SourceAndDate,
            "
            SELECT DISTINCT source, start_date, end_date
            FROM data
            WHERE dataset = $1
            -- twice as fast as joining data_source
            AND source NOT IN (SELECT id FROM data_source WHERE deleted_at IS NOT NULL)
            ",
            dataset
        )
        .fetch_all(&*self.pool)
        .await
    }
}
