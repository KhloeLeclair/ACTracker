-- Move the "Collect Scallop and talk to Pascal" task up into the NPC
-- interaction group (just after "Talk to Sabel") to match its updated
-- sortOrder in DEFAULT_TEMPLATES.
--
-- Only rows still at the pre-change default sort_order are touched — users
-- who already reordered the task via edit mode keep their customization.

UPDATE checklists
SET sort_order = 32
WHERE label = 'Collect Scallop and talk to Pascal'
  AND sort_order = 96;
