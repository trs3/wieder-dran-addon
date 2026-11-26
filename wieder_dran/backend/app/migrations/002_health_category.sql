INSERT INTO categories(name) VALUES ('Gesundheit') ON CONFLICT(name) DO NOTHING;
