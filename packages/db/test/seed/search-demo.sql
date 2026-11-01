-- Дані для локального запуску API: ті самі вакансії, що у фікстурі search.test.ts.
INSERT INTO companies (id, name) VALUES
  (1, 'Пікселька'),
  (2, 'Зерно Tech'),
  (3, 'Хмарка');

INSERT INTO vacancies (id, company_id, title, city, status, source, published_at) VALUES
  (5310, 1, 'Frontend Developer',  'Київ',  'active', 'company_site', '2026-08-03T00:00:00Z'),
  (5402, 1, 'Frontend developer ', 'Київ',  'active', 'partner_feed', '2026-08-15T00:00:00Z'),
  (5521, 1, 'Frontend  Developer', 'Київ',  'active', 'recruiter',    '2026-08-27T00:00:00Z'),
  (5604, 2, 'Frontend Developer',  'Київ',  'active', 'company_site', '2026-09-02T00:00:00Z'),
  (5611, 2, 'Frontend Developer',  'Львів', 'active', 'company_site', '2026-09-03T00:00:00Z'),
  (5620, 1, 'Backend Developer',   'Київ',  'active', 'company_site', '2026-09-04T00:00:00Z'),
  (5633, 3, 'Frontend Developer',  'Київ',  'closed', 'partner_feed', '2026-09-05T00:00:00Z');
