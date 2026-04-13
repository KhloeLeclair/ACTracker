-- Migrate items.image_url → items.image and transform existing values.
--
-- Storage format change:
--   Before: "https://nh-cdn.catalogue.ac/MenuIcon/Ins10.png"  (full URL)
--   After:  "Ins10"                                            (bare filename)
--
-- Full URLs are now built at render time by `itemImageUrl()` in
-- `src/shared/item-image.ts`, which prepends the category's default subdir
-- (from CATEGORY_SUBDIR) and the CDN base. Items whose category default
-- matches their historical subdir store a bare filename; overrides are
-- stored as qualified paths like "CookingIcon/CookPasta".

ALTER TABLE items RENAME COLUMN image_url TO image;

-- Strip the base URL and .png extension to get path-only keys.
UPDATE items
SET image = replace(replace(image, 'https://nh-cdn.catalogue.ac/', ''), '.png', '')
WHERE image IS NOT NULL;

-- Strip the default subdir for each category so the DB matches the new
-- import format. Each category has exactly one default subdir — see
-- CATEGORY_SUBDIR in src/shared/item-image.ts.
UPDATE items
SET image = substr(image, length('MenuIcon/') + 1)
WHERE image LIKE 'MenuIcon/%' AND category IN ('bug', 'fish', 'sea_creature');

UPDATE items
SET image = substr(image, length('NpcIcon/') + 1)
WHERE image LIKE 'NpcIcon/%' AND category = 'villager';

UPDATE items
SET image = substr(image, length('ManpuIcon/') + 1)
WHERE image LIKE 'ManpuIcon/%' AND category = 'reaction';

UPDATE items
SET image = substr(image, length('DIYRecipeIcon/') + 1)
WHERE image LIKE 'DIYRecipeIcon/%' AND category = 'recipe';

-- Everything else defaults to FtrIcon — strip it for all remaining categories.
UPDATE items
SET image = substr(image, length('FtrIcon/') + 1)
WHERE image LIKE 'FtrIcon/%'
  AND category IN ('art', 'fossil', 'song', 'gyroid', 'furniture', 'clothing',
                   'wallpaper', 'flooring', 'rug', 'tool', 'photo', 'poster',
                   'flower', 'achievement');
