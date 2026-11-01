ALTER TABLE vacancies ADD COLUMN canonical_id bigint REFERENCES vacancies(id);
CREATE INDEX vacancies_canonical_id_idx ON vacancies (canonical_id);

-- нормалізація як у normalizeTitle; групи як у assignCanonical (Р1, Р3)
WITH keyed AS (
  SELECT id, company_id, city, published_at,
         btrim(regexp_replace(lower(title), '\s+', ' ', 'g')) AS norm_title
  FROM vacancies
),
marked AS (
  SELECT *,
         CASE WHEN published_at - lag(published_at) OVER w > interval '14 days'
              THEN 1 ELSE 0 END AS new_group
  FROM keyed
  WINDOW w AS (PARTITION BY company_id, norm_title, city ORDER BY published_at, id)
),
islands AS (
  SELECT *,
         sum(new_group) OVER (PARTITION BY company_id, norm_title, city
                              ORDER BY published_at, id) AS grp
  FROM marked
),
ranked AS (
  SELECT id,
         first_value(id) OVER (PARTITION BY company_id, norm_title, city, grp
                               ORDER BY published_at, id) AS first_id
  FROM islands
)
UPDATE vacancies v
SET canonical_id = r.first_id
FROM ranked r
WHERE v.id = r.id AND r.first_id <> v.id;
