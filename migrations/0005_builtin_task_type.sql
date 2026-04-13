-- Fix the task_type for built-in template tasks.
--
-- Earlier versions of the app seeded DEFAULT_TEMPLATES with task_type='custom'
-- alongside user-created tasks, which made it impossible to distinguish the
-- two in the edit UI (built-ins were getting trash and icon-picker buttons).
-- This migration flags any existing row whose label matches one of the known
-- template labels with task_type='builtin'. New template inserts already use
-- the correct value.

UPDATE checklists
SET task_type = 'builtin'
WHERE task_type = 'custom'
  AND label IN (
    'Check Nook''s Cranny',
    'Use Nook Stop',
    'Check Able Sisters',
    'Talk to Sabel',
    'Talk to Katrina',
    'Get coffee',
    'Fossil 1',
    'Fossil 2',
    'Fossil 3',
    'Fossil 4',
    'Hit rocks',
    'Find message bottle',
    'Shake trees',
    'Money tree spot',
    'Water Produce',
    'Collect Scallop and talk to Pascal',
    'Buy turnips',
    'Visit Harv''s island',
    'Attend K.K. concert'
  );
