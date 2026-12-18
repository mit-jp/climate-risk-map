-- Soft deletes: the editor's delete endpoints set deleted_at instead of
-- removing rows, so a delete can be undone. Only the rows the editor deletes
-- get the flag. Their data, maps and collection rows stay as they are, and
-- the queries that read them skip anything under a deleted parent.
ALTER TABLE data_source ADD COLUMN deleted_at TIMESTAMPTZ;
ALTER TABLE dataset ADD COLUMN deleted_at TIMESTAMPTZ;
ALTER TABLE map_visualization ADD COLUMN deleted_at TIMESTAMPTZ;
ALTER TABLE data_category ADD COLUMN deleted_at TIMESTAMPTZ;

-- A deleted row shouldn't block reusing its name or position
ALTER TABLE data_source DROP CONSTRAINT data_source_name_key;
CREATE UNIQUE INDEX data_source_name_key ON data_source (name) WHERE deleted_at IS NULL;

ALTER TABLE dataset DROP CONSTRAINT dataset_name_key;
CREATE UNIQUE INDEX dataset_name_key ON dataset (name) WHERE deleted_at IS NULL;

ALTER TABLE dataset DROP CONSTRAINT dataset_short_name_key;
CREATE UNIQUE INDEX dataset_short_name_key ON dataset (short_name) WHERE deleted_at IS NULL;

ALTER TABLE data_category DROP CONSTRAINT data_category_order_key;
CREATE UNIQUE INDEX data_category_order_key ON data_category ("order") WHERE deleted_at IS NULL;
