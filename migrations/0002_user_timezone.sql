-- Add timezone column to user_profiles for local-time game date rollover
ALTER TABLE user_profiles ADD COLUMN timezone TEXT;
