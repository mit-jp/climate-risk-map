-- Counties change from one Census vintage to the next: the Census Bureau publishes the list of
-- counties once a year, and that year is the list's vintage.
ALTER TABLE geo_id
    ADD COLUMN since smallint,
    ADD COLUMN until smallint,
    ADD CONSTRAINT geo_id_since_before_until CHECK (since <= until);

COMMENT ON COLUMN geo_id.since IS
    'The first Census vintage (a year) that has this county, inclusive: since 2022 means the 2022 vintage has it and the 2021 vintage does not. NULL means it was already there in the earliest vintage our data uses.';
COMMENT ON COLUMN geo_id.until IS
    'The last Census vintage (a year) that has this county, inclusive: until 2021 means the 2021 vintage has it and the 2022 vintage does not. NULL means the newest vintage still has it.';

-- Alaska split Valdez-Cordova into Chugach and Copper River in the 2019 vintage
UPDATE geo_id SET until = 2018 WHERE geography_type = 1 AND id = 2261;
UPDATE geo_id SET since = 2019 WHERE geography_type = 1 AND id IN (2063, 2066);

-- Connecticut replaced its counties with planning regions in the 2022 vintage
UPDATE geo_id SET until = 2021 WHERE geography_type = 1 AND id BETWEEN 9001 AND 9015;
UPDATE geo_id SET since = 2022 WHERE geography_type = 1 AND id BETWEEN 9110 AND 9190;
