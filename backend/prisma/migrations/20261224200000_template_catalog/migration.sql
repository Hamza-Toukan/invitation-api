INSERT INTO "templates" ("id", "slug", "name", "category", "preview_image_url", "default_config")
VALUES
  ('7bd741c3-ecbe-4915-8914-ccbc226dbde0', 'classic-royal-wedding',
   'القالب الملكي الكلاسيكي (Classic Royal Wedding)', 'WEDDING',
   '/api/v1/templates/assets/classic-royal-wedding.jpg',
   '{"primaryColor":"#D4AF37","accentColor":"#1F2937","fontFamily":"Amiri, Playfair Display, serif","backgroundEffect":"golden-glitter","coverLayout":"split-monogram","countdownStyle":"minimal-boxes"}'),
  ('7bd741c3-ecbe-4915-8914-ccbc226dbde1', 'modern-floral-engagement',
   'قالب الزهور العصرية (Modern Floral Engagement)', 'ENGAGEMENT',
   '/api/v1/templates/assets/modern-floral-engagement.jpg',
   '{"primaryColor":"#E0A96D","accentColor":"#4A5568","fontFamily":"Cairo, sans-serif","backgroundEffect":"floating-petals","coverLayout":"curved-arch","countdownStyle":"circular-rings"}'),
  ('7bd741c3-ecbe-4915-8914-ccbc226dbde2', 'golden-excellence-graduation',
   'قالب التميز الذهبي (Golden Excellence Graduation)', 'GRADUATION',
   '/api/v1/templates/assets/golden-excellence-graduation.jpg',
   '{"primaryColor":"#2563EB","accentColor":"#F59E0B","fontFamily":"Tajawal, sans-serif","backgroundEffect":"confetti-burst","coverLayout":"grad-cap-banner","countdownStyle":"digital-card"}')
ON CONFLICT ("slug") DO UPDATE SET "preview_image_url" = EXCLUDED."preview_image_url"
WHERE "templates"."preview_image_url" IS NULL OR
  "templates"."preview_image_url" IN (
    'https://cdn.aura-invite.com/templates/classic-royal.webp',
    'https://cdn.aura-invite.com/templates/modern-floral.webp',
    'https://cdn.aura-invite.com/templates/golden-graduation.webp'
  );
