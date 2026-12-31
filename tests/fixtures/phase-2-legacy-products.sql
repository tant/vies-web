INSERT INTO brands (id, slug)
VALUES (11, 'fag'), (12, 'skf'), (13, 'ntn');

INSERT INTO brands_locales (_parent_id, _locale, name)
VALUES (11, 'vi', 'FAG'), (12, 'vi', 'SKF'), (13, 'vi', 'NTN');

INSERT INTO categories (id, slug) VALUES (21, 'bearings');
INSERT INTO media (id, filename) VALUES (31, 'historical-bearing.jpg');

INSERT INTO products (id, slug, sku, brand_id, _status)
VALUES
  (101, '6205-chinh', '6205', 11, 'published'),
  (102, '6205-skf', ' 6205 ', 12, 'published'),
  (103, '6205-fag-cu', E'\t6205\n', 11, 'published'),
  (104, 'khong-hang', '  ', NULL, 'published');

INSERT INTO products_locales (_parent_id, _locale, name)
VALUES
  (101, 'vi', 'Vòng bi FAG'), (101, 'en', 'FAG bearing'),
  (102, 'vi', 'Vòng bi SKF'), (102, 'en', 'SKF bearing');

INSERT INTO products_rels (parent_id, "order", path, categories_id)
VALUES (102, 1, 'categories', 21);

INSERT INTO products_images (id, _parent_id, _order, image_id)
VALUES ('retired-bearing', 102, 1, 31);

INSERT INTO forms (id, title) VALUES (41, 'Quote');
INSERT INTO form_submissions (id, form_id) VALUES (42, 41);
INSERT INTO form_submissions_submission_data (id, _parent_id, _order, field, value)
VALUES
  ('quote-product-name', 42, 1, 'productName', 'Vòng bi SKF'),
  ('quote-product-sku', 42, 2, 'productSku', ' 6205 ');

INSERT INTO _products_v
  (id, parent_id, version_slug, version_sku, version_brand_id, version__status, created_at, updated_at)
VALUES
  (201, 102, '6205-skf', ' 6205 ', 13, 'published', '2026-05-01T00:00:00Z', '2026-05-01T00:00:00Z'),
  (202, 102, '6205-skf', ' 6205 ', NULL, 'draft', '2026-05-02T00:00:00Z', '2026-05-02T00:00:00Z');

INSERT INTO _products_v_locales (_parent_id, _locale, version_name)
VALUES (201, 'vi', 'Vòng bi NTN'), (201, 'en', 'NTN bearing'), (202, 'vi', 'Bản nháp');

INSERT INTO _products_v_rels (parent_id, "order", path, categories_id)
VALUES (201, 1, 'categories', 21);

INSERT INTO _products_v_version_images (_parent_id, _order, image_id)
VALUES (201, 1, 31);
