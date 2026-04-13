-- Restore task_type='custom' for user-added tasks that got mislabeled.
--
-- The POST /checklists/:villageId handler was inserting new user tasks with
-- task_type='builtin' by mistake, which made the edit UI treat them as
-- non-deletable templates (no trash button, no icon picker). The handler is
-- fixed going forward; this migration repairs existing rows by flipping any
-- 'builtin' row whose label is NOT one of the known template labels back to
-- 'custom'. Leaves real templates (and the 'villager_talk' type) untouched.

UPDATE checklists
SET task_type = 'custom'
WHERE task_type = 'builtin'
  AND label NOT IN (
    'Check Nook''s Cranny',
    'Use Nook Stop',
    'Check Able Sisters',
    'Talk to Sabel',
    'Collect Scallop and talk to Pascal',
    'Talk to Katrina',
    'Get coffee',
    'Boat tour with Kapp''n',
    'Fossil 1',
    'Fossil 2',
    'Fossil 3',
    'Fossil 4',
    'Hit rocks',
    'Find message bottle',
    'Shake trees',
    'Money tree spot',
    'Water Produce',
    'Buy turnips',
    'Visit Harv''s island',
    'Attend K.K. concert'
  );
