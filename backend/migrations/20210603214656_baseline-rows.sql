-- The rows that the code refers to by id. seed/ has example rows for the other tables, for dev and
-- local databases.

INSERT INTO geography_type VALUES
	(1, 'usa-county'),
	(2, 'country'),
	(3, 'usa-state'),
	(4, 'usa-city'),
	(5, 'world-adm1');

INSERT INTO map_type VALUES
	(1, 'choropleth'),
	(2, 'bubble');

INSERT INTO scale_type VALUES
	(1, 'Diverging'),
	(2, 'Sequential'),
	(3, 'DivergingSymLog'),
	(5, 'SequentialSqrt');

INSERT INTO formatter_type VALUES
	(1, 'money'),
	(2, 'nearest si unit'),
	(3, 'default'),
	(4, 'percent');

INSERT INTO color_palette VALUES
	(1, 'Blues'),
	(2, 'Greens'),
	(3, 'Greys'),
	(4, 'Oranges'),
	(5, 'Purples'),
	(6, 'Reds'),
	(7, 'BrBG'),
	(8, 'PRGn'),
	(9, 'PiYG'),
	(10, 'PuOr'),
	(11, 'RdBu'),
	(12, 'RdGy'),
	(13, 'RdYlBu'),
	(14, 'RdYlGn'),
	(15, 'Spectral'),
	(26, 'Turbo'),
	(27, 'Viridis'),
	(28, 'Inferno'),
	(29, 'Magma'),
	(30, 'Plasma'),
	(31, 'Cividis'),
	(32, 'Warm'),
	(33, 'Cool'),
	(34, 'CubehelixDefault'),
	(35, 'BuGn'),
	(36, 'BuPu'),
	(37, 'GnBu'),
	(38, 'OrRd'),
	(39, 'PuBuGn'),
	(40, 'PuBu'),
	(41, 'PuRd'),
	(42, 'RdPu'),
	(43, 'YlGnBu'),
	(44, 'YlGn'),
	(45, 'YlOrBr'),
	(46, 'YlOrRd'),
	(47, 'Rainbow'),
	(48, 'Sinebow');

SELECT setval('geography_type_id_seq', 5, true);
SELECT setval('map_type_id_seq', 2, true);
SELECT setval('scale_type_id_seq', 5, true);
SELECT setval('formatter_type_id_seq', 4, true);
SELECT setval('color_palette_id_seq', 48, true);
