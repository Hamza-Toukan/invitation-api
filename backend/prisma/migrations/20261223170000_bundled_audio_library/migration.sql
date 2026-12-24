INSERT INTO "audio_libraries" ("id", "title", "category", "file_url", "duration_seconds")
VALUES
  ('6cc72342-6413-4fd4-88da-2ffd84aae320', 'وعود ذهبية', 'wedding', '/api/v1/audio-library/preview/6cc72342-6413-4fd4-88da-2ffd84aae320', 26),
  ('6cc72342-6413-4fd4-88da-2ffd84aae321', 'أضواء وردية', 'engagement', '/api/v1/audio-library/preview/6cc72342-6413-4fd4-88da-2ffd84aae321', 29),
  ('6cc72342-6413-4fd4-88da-2ffd84aae322', 'خطوة إلى الأمام', 'graduation', '/api/v1/audio-library/preview/6cc72342-6413-4fd4-88da-2ffd84aae322', 33)
ON CONFLICT ("id") DO NOTHING;
