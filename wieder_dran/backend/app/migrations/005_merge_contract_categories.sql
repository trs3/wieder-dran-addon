INSERT INTO categories(name) VALUES ('Finanzen und Verträge') ON CONFLICT(name) DO NOTHING;
UPDATE tasks SET category_id=(SELECT id FROM categories WHERE name='Finanzen und Verträge'), version=version+1
WHERE category_id IN (SELECT id FROM categories WHERE name='Verträge');
DELETE FROM categories WHERE name='Verträge';
