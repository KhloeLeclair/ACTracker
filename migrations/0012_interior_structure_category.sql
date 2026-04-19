-- Promote Interior Structure furniture rows to their own item category so
-- they can be excluded from tracking independently of the rest of Furniture.
UPDATE items
SET
  category = 'interior_structure',
  data = json_remove(data, '$.subcategory')
WHERE category = 'furniture'
  AND json_extract(data, '$.subcategory') = 'interior-structure';
