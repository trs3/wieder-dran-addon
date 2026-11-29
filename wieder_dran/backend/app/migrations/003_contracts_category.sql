INSERT INTO categories(name) VALUES ('Verträge') ON CONFLICT(name) DO NOTHING;
