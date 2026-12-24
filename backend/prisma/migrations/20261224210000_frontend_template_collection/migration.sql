INSERT INTO "templates" ("id", "slug", "name", "category", "preview_image_url", "default_config")
VALUES
  ('c1268387-0001-4901-8acb-fa9c195e9200', 'amalfi-rose', 'ورد أمالفي', 'WEDDING',
   '/api/v1/templates/assets/amalfi-rose.jpg',
   '{"catalog":{"nameAr":"ورد أمالفي","nameEn":"Amalfi Rose","subtitleAr":"شرفة الورد","subtitleEn":"Rose Terrace"},"primaryColor":"#934C60","backgroundColor":"#FFF5F2","textColor":"#3C2630","font":"AMIRI","welcomeMessage":"بين الورد والفرح، يسعدنا أن تشاركونا أجمل لحظاتنا.","closingText":"تكتمل فرحتنا بحضوركم."}'),
  ('c1268387-0002-4901-8acb-fa9c195e9200', 'golden-sunset', 'الغروب الذهبي', 'WEDDING',
   '/api/v1/templates/assets/golden-sunset.jpg',
   '{"catalog":{"nameAr":"الغروب الذهبي","nameEn":"Golden Sunset","subtitleAr":"توهّج الغروب","subtitleEn":"Sunset Glow"},"primaryColor":"#A55E20","backgroundColor":"#FFF6DD","textColor":"#422B18","font":"TAJAWAL","welcomeMessage":"ندعوكم لنحتفل معاً في أمسية بلون الغروب.","closingText":"بانتظاركم مع أول ضوء للفرح."}'),
  ('c1268387-0003-4901-8acb-fa9c195e9200', 'soft-blush', 'الوردي الناعم', 'WEDDING',
   '/api/v1/templates/assets/soft-blush.jpg',
   '{"catalog":{"nameAr":"الوردي الناعم","nameEn":"Soft Blush","subtitleAr":"زهور ناعمة","subtitleEn":"Soft Floral"},"primaryColor":"#9E526C","backgroundColor":"#FFF8F8","textColor":"#432D37","font":"CAIRO","welcomeMessage":"بكل محبة ندعوكم لمشاركتنا فرحة زفافنا.","closingText":"حضوركم أجمل هدية."}'),
  ('c1268387-0004-4901-8acb-fa9c195e9200', 'pink-floral', 'الوردي المزهر', 'WEDDING',
   '/api/v1/templates/assets/pink-floral.jpg',
   '{"catalog":{"nameAr":"الوردي المزهر","nameEn":"Pink Floral","subtitleAr":"طابع زهري","subtitleEn":"Floral Daylight"},"primaryColor":"#A13D6A","backgroundColor":"#FFF0F6","textColor":"#461C34","font":"TAJAWAL","welcomeMessage":"تزهر فرحتنا بين الأحبة. شاركونا الاحتفال بزفافنا.","closingText":"يسعدنا أن نراكم."}'),
  ('c1268387-0005-4901-8acb-fa9c195e9200', 'blue-and-gold', 'الأزرق والذهبي', 'WEDDING',
   '/api/v1/templates/assets/blue-and-gold.jpg',
   '{"catalog":{"nameAr":"الأزرق والذهبي","nameEn":"Blue & Gold","subtitleAr":"أناقة ساحلية","subtitleEn":"Coastal Elegance"},"primaryColor":"#286785","backgroundColor":"#EEF7FB","textColor":"#1D3448","font":"CAIRO","welcomeMessage":"يسعدنا حضوركم في أمسية نحتفل فيها ببداية حكايتنا.","closingText":"نلتقي على المحبة والفرح."}'),
  ('c1268387-0006-4901-8acb-fa9c195e9200', 'burgundy-classic', 'العنابي الكلاسيكي', 'WEDDING',
   '/api/v1/templates/assets/burgundy-classic.jpg',
   '{"catalog":{"nameAr":"العنابي الكلاسيكي","nameEn":"Burgundy Classic","subtitleAr":"رومانسية كلاسيكية","subtitleEn":"Classic Romance"},"primaryColor":"#792B43","backgroundColor":"#F9F0EB","textColor":"#3F1825","font":"AMIRI","welcomeMessage":"نتشرّف بدعوتكم لحضور حفل زفافنا ومشاركتنا فرحتنا.","closingText":"دامت أفراحكم بكل خير."}'),
  ('c1268387-0007-4901-8acb-fa9c195e9200', 'midnight-purple', 'البنفسجي الليلي', 'WEDDING',
   '/api/v1/templates/assets/midnight-purple.jpg',
   '{"catalog":{"nameAr":"البنفسجي الليلي","nameEn":"Midnight Purple","subtitleAr":"حديقة ليلية","subtitleEn":"Moonlit Garden"},"primaryColor":"#D1B3F0","backgroundColor":"#211638","textColor":"#FCF4FF","font":"TAJAWAL","welcomeMessage":"ندعوكم لليلة تجمعنا فيها الأضواء والمحبة لنحتفل بزفافنا.","closingText":"بحضوركم تضيء ليلتنا."}')
ON CONFLICT ("slug") DO NOTHING;
