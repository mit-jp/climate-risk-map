-- Each geography can have a parent geography that contains it: a county's state, a city's
-- county, a state's country. Names are stored without their parent's name ("Essex", not
-- "Essex, Massachusetts"), and regions with the same parent are compared with each other,
-- e.g. for state-level percentiles.
ALTER TABLE geo_id
    ADD COLUMN parent_geography_type integer,
    ADD COLUMN parent_id bigint,
    ADD CONSTRAINT geo_id_parent_fkey FOREIGN KEY (parent_geography_type, parent_id)
        REFERENCES geo_id (geography_type, id),
    ADD CONSTRAINT geo_id_parent_complete
        CHECK ((parent_geography_type IS NULL) = (parent_id IS NULL));

CREATE INDEX geo_id_parent_idx ON geo_id (parent_geography_type, parent_id);

-- A county's FIPS code is its state's FIPS code followed by three digits.
UPDATE geo_id AS county
SET parent_geography_type = state.geography_type, parent_id = state.id
FROM geo_id AS state
WHERE county.geography_type = (SELECT id FROM geography_type WHERE name = 'usa-county')
    AND state.geography_type = (SELECT id FROM geography_type WHERE name = 'usa-state')
    AND state.id = county.id / 1000;

-- A city's GEOID is its county's FIPS code followed by five digits.
UPDATE geo_id AS city
SET parent_geography_type = county.geography_type, parent_id = county.id
FROM geo_id AS county
WHERE city.geography_type = (SELECT id FROM geography_type WHERE name = 'usa-city')
    AND county.geography_type = (SELECT id FROM geography_type WHERE name = 'usa-county')
    AND county.id = city.id / 100000;

-- States, D.C. and territories belong to the United States (ISO 3166 numeric code 840).
UPDATE geo_id AS state
SET parent_geography_type = country.geography_type, parent_id = country.id
FROM geo_id AS country
WHERE state.geography_type = (SELECT id FROM geography_type WHERE name = 'usa-state')
    AND country.geography_type = (SELECT id FROM geography_type WHERE name = 'country')
    AND country.id = 840;
