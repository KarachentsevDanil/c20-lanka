ALTER TABLE vacancies ADD COLUMN canonical_id bigint REFERENCES vacancies(id);
