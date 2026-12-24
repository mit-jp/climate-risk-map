-- The schema as of December 2026. This and baseline-rows replace the 102 migrations before them.
-- Production has already run those, so it never runs this file. Change the schema in a new migration.

CREATE FUNCTION array_sort(anyarray) RETURNS anyarray
    LANGUAGE sql
    AS $_$
SELECT ARRAY(SELECT unnest($1) ORDER BY 1)
$_$;

CREATE TABLE geography_type (
    id SERIAL PRIMARY KEY,
    name VARCHAR(100) NOT NULL
);

CREATE TABLE geo_id (
    geography_type INT NOT NULL REFERENCES geography_type (id),
    id BIGINT NOT NULL,
    name TEXT NOT NULL,
    parent_geography_type INT,
    parent_id BIGINT,
    since SMALLINT,
    until SMALLINT,
    PRIMARY KEY (geography_type, id),
    CONSTRAINT geo_id_parent_fkey
        FOREIGN KEY (parent_geography_type, parent_id) REFERENCES geo_id (geography_type, id),
    CONSTRAINT geo_id_parent_complete
        CHECK ((parent_geography_type IS NULL) = (parent_id IS NULL)),
    CONSTRAINT geo_id_since_before_until CHECK (since <= until)
);

CREATE INDEX geo_id_parent_idx ON geo_id (parent_geography_type, parent_id);

COMMENT ON COLUMN geo_id.since IS 'The first Census vintage (a year) that has this county, inclusive: since 2022 means the 2022 vintage has it and the 2021 vintage does not. NULL means it was already there in the earliest vintage our data uses.';
COMMENT ON COLUMN geo_id.until IS 'The last Census vintage (a year) that has this county, inclusive: until 2021 means the 2021 vintage has it and the 2022 vintage does not. NULL means the newest vintage still has it.';

CREATE TABLE map_type (
    id SERIAL PRIMARY KEY,
    name VARCHAR(30) NOT NULL UNIQUE
);

CREATE TABLE scale_type (
    id SERIAL PRIMARY KEY,
    name VARCHAR(30) NOT NULL UNIQUE
);

CREATE TABLE formatter_type (
    id SERIAL PRIMARY KEY,
    name VARCHAR(30) NOT NULL UNIQUE
);

CREATE TABLE color_palette (
    id SERIAL PRIMARY KEY,
    name VARCHAR(30) NOT NULL
);

CREATE TABLE data_source (
    id SERIAL PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    description TEXT NOT NULL,
    link TEXT NOT NULL
);

CREATE TABLE dataset (
    id SERIAL PRIMARY KEY,
    short_name TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL UNIQUE,
    description TEXT NOT NULL,
    units TEXT NOT NULL,
    geography_type INT NOT NULL REFERENCES geography_type (id)
);

CREATE TABLE data (
    dataset INT NOT NULL CONSTRAINT county_data_dataset_fkey REFERENCES dataset (id),
    source INT NOT NULL CONSTRAINT county_data_source_fkey REFERENCES data_source (id),
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    value DOUBLE PRECISION NOT NULL,
    id BIGINT NOT NULL,
    geography_type INT NOT NULL,
    PRIMARY KEY (dataset, source, start_date, end_date, id),
    CONSTRAINT data_geo_ids_fkey
        FOREIGN KEY (geography_type, id) REFERENCES geo_id (geography_type, id)
);

CREATE TABLE data_category (
    id SERIAL PRIMARY KEY,
    "order" SMALLINT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    normalized BOOLEAN NOT NULL DEFAULT false
);

CREATE TABLE subcategory (
    id SERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    "order" INT NOT NULL UNIQUE
);

CREATE TABLE map_visualization (
    id SERIAL PRIMARY KEY,
    dataset INT NOT NULL REFERENCES dataset (id),
    map_type INT NOT NULL REFERENCES map_type (id),
    legend_ticks SMALLINT,
    color_palette INT NOT NULL REFERENCES color_palette (id),
    reverse_scale BOOLEAN NOT NULL DEFAULT false,
    invert_normalized BOOLEAN NOT NULL DEFAULT false,
    scale_type INT NOT NULL CONSTRAINT fk_scale_type REFERENCES scale_type (id),
    formatter_type INT NOT NULL REFERENCES formatter_type (id),
    decimals SMALLINT NOT NULL DEFAULT 0,
    legend_formatter_type INT CONSTRAINT fk_legend_formatter_type REFERENCES formatter_type (id),
    legend_decimals SMALLINT,
    show_pdf BOOLEAN NOT NULL DEFAULT true,
    default_start_date DATE,
    default_end_date DATE,
    default_source INT CONSTRAINT fk_default_source REFERENCES data_source (id),
    name VARCHAR(100),
    subcategory INT REFERENCES subcategory (id),
    color_domain DOUBLE PRECISION[] NOT NULL DEFAULT '{}',
    pdf_domain DOUBLE PRECISION[] NOT NULL DEFAULT '{}',
    bubble_color TEXT NOT NULL DEFAULT '#000000'
);

CREATE TABLE map_visualization_collection (
    map_visualization INT NOT NULL REFERENCES map_visualization (id),
    category INT NOT NULL REFERENCES data_category (id),
    "order" SMALLINT NOT NULL,
    PRIMARY KEY (category, map_visualization)
);

CREATE INDEX map_visualization_collection_order_idx ON map_visualization_collection ("order");
