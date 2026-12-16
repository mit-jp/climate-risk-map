-- The reorder endpoints renumber a whole list in one UPDATE. A constraint that
-- isn't deferrable checks uniqueness row by row, so that UPDATE would fail on
-- the temporary duplicates.
ALTER TABLE data_category
    DROP CONSTRAINT data_category_order_key,
    ADD CONSTRAINT data_category_order_key UNIQUE ("order") DEFERRABLE INITIALLY IMMEDIATE;

UPDATE map_visualization_collection AS collection
SET "order" = renumbered.position
FROM (
    SELECT
        category,
        map_visualization,
        row_number() OVER (
            PARTITION BY category
            ORDER BY "order", map_visualization
        ) AS position
    FROM map_visualization_collection
) AS renumbered
WHERE collection.category = renumbered.category
    AND collection.map_visualization = renumbered.map_visualization;

DROP INDEX map_visualization_collection_order_idx;

ALTER TABLE map_visualization_collection
    ADD CONSTRAINT map_visualization_collection_category_order_key
    UNIQUE (category, "order") DEFERRABLE INITIALLY IMMEDIATE;

CREATE TABLE category_subcategory (
    category INT NOT NULL REFERENCES data_category (id),
    subcategory INT NOT NULL REFERENCES subcategory (id),
    "order" INT NOT NULL,
    PRIMARY KEY (category, subcategory),
    UNIQUE (category, "order")
);

INSERT INTO category_subcategory (category, subcategory, "order")
SELECT
    category,
    subcategory,
    row_number() OVER (PARTITION BY category ORDER BY global_order)
FROM (
    SELECT DISTINCT
        collection.category,
        subcategory.id AS subcategory,
        subcategory."order" AS global_order
    FROM map_visualization_collection AS collection
    JOIN map_visualization ON map_visualization.id = collection.map_visualization
    JOIN subcategory ON subcategory.id = map_visualization.subcategory
) AS used;

ALTER TABLE subcategory DROP COLUMN "order";
