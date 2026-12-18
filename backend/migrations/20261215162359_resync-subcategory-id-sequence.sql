-- 20251106112254_add-outlook-subcat.sql inserted subcategories with explicit
-- ids, which doesn't advance the id sequence. Move it past the highest id so
-- new subcategories can be inserted without colliding.
SELECT setval(pg_get_serial_sequence('subcategory', 'id'), (SELECT MAX(id) FROM subcategory));
