-- Counties change from one Census vintage to the next. These are the first and last vintages
-- that have a county, or NULL if it has been there since before, or is still there after, the
-- vintages that our data comes from. An upload can't have two counties that no vintage has both of.
ALTER TABLE geo_id
    ADD COLUMN first_vintage smallint,
    ADD COLUMN last_vintage smallint,
    ADD CONSTRAINT geo_id_vintages_in_order CHECK (first_vintage <= last_vintage);

-- Alaska split Valdez-Cordova into Chugach and Copper River in the 2019 vintage
UPDATE geo_id SET last_vintage = 2018 WHERE geography_type = 1 AND id = 2261;
UPDATE geo_id SET first_vintage = 2019 WHERE geography_type = 1 AND id IN (2063, 2066);

-- Connecticut replaced its counties with planning regions in the 2022 vintage
UPDATE geo_id SET last_vintage = 2021 WHERE geography_type = 1 AND id BETWEEN 9001 AND 9015;
UPDATE geo_id SET first_vintage = 2022 WHERE geography_type = 1 AND id BETWEEN 9110 AND 9190;
