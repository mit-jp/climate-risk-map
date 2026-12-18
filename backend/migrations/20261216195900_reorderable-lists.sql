-- The reorder endpoints renumber a whole list in one UPDATE. A constraint that
-- isn't deferrable checks uniqueness row by row, so that UPDATE would fail on
-- the temporary duplicates.
ALTER TABLE data_category
    DROP CONSTRAINT data_category_order_key,
    ADD CONSTRAINT data_category_order_key UNIQUE ("order") DEFERRABLE INITIALLY IMMEDIATE;

-- Earlier migrations inserted rows with explicit ids, which left these
-- sequences behind the ids in use.
SELECT setval('subcategory_id_seq', (SELECT MAX(id) FROM subcategory));
SELECT setval('map_visualization_id_seq', (SELECT MAX(id) FROM map_visualization));

-- One row per place a map is published today. The public site only shows a
-- subcategory heading in normalized tabs and for country maps (geography type
-- 2), so every other map goes to its tab's untitled subcategory. A map
-- published in several tabs keeps its id in one of them and gets a copy in
-- each of the others.
CREATE TEMP TABLE placement ON COMMIT DROP AS
SELECT
    category,
    map,
    old_order,
    old_subcategory,
    CASE WHEN keeps_id THEN map ELSE nextval('map_visualization_id_seq') END AS new_map
FROM (
    SELECT
        collection.category,
        collection.map_visualization AS map,
        collection."order" AS old_order,
        CASE
            WHEN data_category.normalized OR dataset.geography_type = 2
            THEN map_visualization.subcategory
        END AS old_subcategory,
        row_number() OVER (
            PARTITION BY collection.map_visualization
            ORDER BY data_category.normalized, collection.category
        ) = 1 AS keeps_id
    FROM map_visualization_collection AS collection
    JOIN data_category ON data_category.id = collection.category
    JOIN map_visualization ON map_visualization.id = collection.map_visualization
    JOIN dataset ON dataset.id = map_visualization.dataset
) AS published;

ALTER TABLE subcategory
    DROP CONSTRAINT subcategory_order_key,
    ALTER COLUMN name DROP NOT NULL,
    ADD COLUMN category INT REFERENCES data_category (id),
    ADD COLUMN migrated_from INT;

INSERT INTO subcategory (category, name, "order", migrated_from)
SELECT
    used.category,
    global.name,
    row_number() OVER (PARTITION BY used.category ORDER BY global."order" NULLS LAST),
    global.id
FROM (SELECT DISTINCT category, old_subcategory FROM placement) AS used
LEFT JOIN subcategory AS global ON global.id = used.old_subcategory;

INSERT INTO map_visualization (
    id, dataset, map_type, legend_ticks, color_palette, reverse_scale, invert_normalized,
    scale_type, formatter_type, decimals, legend_formatter_type, legend_decimals, show_pdf,
    default_start_date, default_end_date, default_source, name, color_domain, pdf_domain,
    bubble_color
)
SELECT
    placement.new_map, dataset, map_type, legend_ticks, color_palette, reverse_scale,
    invert_normalized, scale_type, formatter_type, decimals, legend_formatter_type,
    legend_decimals, show_pdf, default_start_date, default_end_date, default_source, name,
    color_domain, pdf_domain, bubble_color
FROM placement
JOIN map_visualization ON map_visualization.id = placement.map
WHERE placement.new_map <> placement.map;

ALTER TABLE map_visualization ADD COLUMN "order" INT;

UPDATE map_visualization SET subcategory = NULL;

UPDATE map_visualization
SET subcategory = placed.subcategory, "order" = placed.position
FROM (
    SELECT
        placement.new_map,
        subcategory.id AS subcategory,
        row_number() OVER (
            PARTITION BY subcategory.id
            ORDER BY placement.old_order, placement.map
        ) AS position
    FROM placement
    JOIN subcategory
        ON subcategory.category = placement.category
        AND subcategory.migrated_from IS NOT DISTINCT FROM placement.old_subcategory
) AS placed
WHERE map_visualization.id = placed.new_map;

DELETE FROM subcategory WHERE category IS NULL;

ALTER TABLE subcategory
    DROP COLUMN migrated_from,
    ALTER COLUMN category SET NOT NULL,
    ADD CONSTRAINT subcategory_category_order_key
        UNIQUE (category, "order") DEFERRABLE INITIALLY IMMEDIATE;

CREATE UNIQUE INDEX subcategory_one_untitled_per_category ON subcategory (category)
WHERE name IS NULL;

ALTER TABLE map_visualization
    ADD CONSTRAINT map_visualization_subcategory_order_key
        UNIQUE (subcategory, "order") DEFERRABLE INITIALLY IMMEDIATE,
    ADD CONSTRAINT map_visualization_order_iff_published
        CHECK ((subcategory IS NULL) = ("order" IS NULL));

DROP TABLE map_visualization_collection;
