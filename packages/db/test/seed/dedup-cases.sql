-- Сид із кейсів 1–10 з docs/ln-207/cases.md. Кожен кейс має власну назву посади,
-- щоб групи різних кейсів не перетиналися.
INSERT INTO companies (id, name) VALUES
  (1, 'Пікселька'),
  (2, 'Зерно Tech'),
  (3, 'Хмарка');

INSERT INTO vacancies (id, company_id, title, city, status, source, published_at) VALUES
  -- кейс 1: регістр
  (1101, 1, 'QA Engineer',         'Київ',  'active', 'company_site', '2026-03-02T00:00:00Z'),
  (1102, 1, 'qa ENGINEER',         'Київ',  'active', 'partner_feed', '2026-03-03T00:00:00Z'),
  -- кейс 2: пробіли на початку й у кінці
  (1201, 1, 'Data Analyst',        'Київ',  'active', 'company_site', '2026-03-02T00:00:00Z'),
  (1202, 1, '  Data Analyst ',     'Київ',  'active', 'partner_feed', '2026-03-04T00:00:00Z'),
  -- кейс 3: кілька пробілів усередині
  (1301, 1, 'Product Manager',     'Львів', 'active', 'company_site', '2026-03-02T00:00:00Z'),
  (1302, 1, 'Product   Manager',   'Львів', 'active', 'recruiter',    '2026-03-05T00:00:00Z'),
  -- кейс 4: дефіс не нормалізуємо (Р2)
  (1401, 2, 'Front-end Developer', 'Одеса', 'active', 'company_site', '2026-03-02T00:00:00Z'),
  (1402, 2, 'Frontend Developer',  'Одеса', 'active', 'partner_feed', '2026-03-03T00:00:00Z'),
  -- кейс 5: різні компанії й міста
  (1501, 1, 'Project Manager',     'Київ',  'active', 'company_site', '2026-03-02T00:00:00Z'),
  (1502, 2, 'Project Manager',     'Київ',  'active', 'company_site', '2026-03-02T00:00:00Z'),
  (1503, 1, 'Project Manager',     'Львів', 'active', 'company_site', '2026-03-02T00:00:00Z'),
  -- кейс 6: 14 днів — дублікат
  (1601, 2, 'Backend Developer',   'Київ',  'active', 'company_site', '2026-09-01T00:00:00Z'),
  (1602, 2, 'Backend Developer',   'Київ',  'active', 'partner_feed', '2026-09-15T00:00:00Z'),
  -- кейс 7: 15 днів — не дублікат
  (1701, 3, 'Backend Developer',   'Київ',  'active', 'company_site', '2026-09-01T00:00:00Z'),
  (1702, 3, 'Backend Developer',   'Київ',  'active', 'partner_feed', '2026-09-16T00:00:00Z'),
  -- кейс 8: канонічна — найраніша, новіша вставлена першою
  (1802, 3, 'UX Designer',         'Київ',  'active', 'partner_feed', '2026-09-05T00:00:00Z'),
  (1801, 3, 'UX Designer',         'Київ',  'active', 'company_site', '2026-09-01T00:00:00Z'),
  -- кейс 9: однакова дата, більший id вставлений першим (Р1)
  (7002, 3, 'UX Writer',           'Київ',  'active', 'partner_feed', '2026-09-01T00:00:00Z'),
  (7001, 3, 'UX Writer',           'Київ',  'active', 'company_site', '2026-09-01T00:00:00Z'),
  -- кейс 10: ланцюжок 12 + 12 днів (Р3)
  (5310, 1, 'Frontend Developer',  'Київ',  'active', 'company_site', '2026-08-03T00:00:00Z'),
  (5402, 1, 'Frontend developer ', 'Київ',  'active', 'partner_feed', '2026-08-15T00:00:00Z'),
  (5521, 1, 'Frontend  Developer', 'Київ',  'active', 'recruiter',    '2026-08-27T00:00:00Z');
