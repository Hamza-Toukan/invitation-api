# تسليم الباك إند لفريق الفرونت

هذا ملف تراكمي. مع كل رفعة تغيّر عقد الـAPI أو سلوكًا ظاهرًا للمستخدم، أضف أحدث بند تحت «بانتظار الرفع» بنفس التغيير. اذكر ما تغيّر، والمسارات، والطلب والاستجابة والأخطاء التي ستعرضها الواجهة، والصلاحيات، وأي ترحيل أو إعداد مطلوب. عند رفع التغيير انقل البند إلى «الرفعات السابقة» مع رقم الـcommit أو رابط الـPR. شارك هذا الملف مع الفريق، وخلّي البنود السابقة للرجوع إليها.

## أساسيات الربط

- عنوان الـAPI المحلي `http://localhost:3000/api/v1`. كل المسارات أدناه تبدأ بـ`/api/v1`. عقد الطلبات والاستجابات موجود في [Swagger المحلي](http://localhost:3000/api/docs) و[ملف OpenAPI](backend/swagger.json).
- المسارات المحمية تستخدم `Authorization: Bearer <accessToken>`. معظم استجابات JSON الناجحة ترجع الحمولة داخل `data`. استجابات `204` بلا محتوى، وملفات Excel وPDF تُستقبل كـ`Blob` مع اسم التنزيل من `Content-Disposition` عند توفره.
- اقرأ أخطاء الـAPI من `statusCode` و`message`، واستخدم `details` عندما يحدّد Swagger رمز خطأ للميزة. تفاصيل التشغيل والإعدادات والأمثلة الإضافية في [README](README.md).

لتشغيل هالنسخة محليًا، جهّز `backend/.env` من [ملف الإعداد العام](backend/.env.example) واضبط اتصال PostgreSQL. من مجلد المشروع شغّل الأوامر التالية بالترتيب.

```powershell
npm --prefix backend ci
cd backend
npx prisma migrate deploy
npx prisma generate
cd ..
npm run backend:dev
```

للتجربة على نفس الجهاز، حط `NODE_ENV=development` و`LOCAL_TEMPLATE_MEDIA=true`. إذا ما في مزوّد OTP محلي، حط `OTP_DEV_LOG_CODE=true` وخذ الرمز من سجل الباك إند. للفرونت المحلي استخدم `VITE_API_URL=http://localhost:3000/api/v1`.

## الرفعات السابقة

### موعد الدعوة والقوالب ومتابعة المضيف وصلاحيات الأدمن

تغييرات الباك إند في [الرفعة `fd87210`](https://github.com/Hamza-Toukan/invitation-api/commit/fd87210b7a55984d036a697d6c32e7a5074b19d3).

#### موعد الدعوة حسب توقيت المناسبة

- عند الإنشاء أو تعديل الموعد عبر `POST /events` و`PATCH /events/{id}`، أرسل وقتًا صريحًا مثل `{"eventDate":"2027-01-02T00:30:00+03:00","timeZone":"Asia/Amman"}`. يقبل `eventDate` توقيتًا بإزاحة أو `Z` ويرفض التاريخ وحده أو التاريخ والساعة بلا إزاحة. `timeZone` اسم منطقة المناسبة، مثل `Asia/Amman` أو `Europe/London`. موعد موجود يُحتفظ به عند تغيير منطقة العرض وحدها.
- الداشبورد يقرأ الزوج `event_date` و`time_zone`. رابط المعاينة ورابط الضيف يرجّعوا `data.event.date` و`data.event.timeZone`. احسب العدّ التنازلي على اللحظة المخزّنة، واعرض اليوم والساعة بمنطقة المناسبة. لما تفتح حقل تعديل الموعد، حوّل الوقت من UTC لتوقيت المناسبة قبل تعبئة `datetime-local`. عند الحفظ حوّل اختيارات المضيف إلى لحظة فعلية بمنطقته، وتجنب استخدام إعداد ساعة جهاز الزائر أو قص نص UTC.
- `GET /templates/{slugOrId}/preview` يرجع `event.date=null` و`event.locationName=null` إلى أن يختار المستخدم القيم. يمكن إرسال `eventTitle` و`eventDate` و`timeZone` و`locationName` كـquery للمعاينة قبل الحفظ. عند غياب العنوان تظهر تسمية القالب من الكتالوج. أخفِ الموعد والعدّ التنازلي والمكان إذا لم تتوفر بياناتها، واعرض حالة مناسبة عند `404` للرابط الحقيقي.
- الترحيل `20261225150000_event_time_zone` يضيف منطقة التوقيت مع افتراضي `Asia/Amman` للمناسبات الموجودة، ويحافظ على لحظات المواعيد المخزّنة كما هي. يمكن للمضيف تعديل منطقة المناسبة من نفس مسار التعديل. الترحيل مطبّق محليًا، واختُبر عرض موعد يعبر منتصف الليل بين UTC وتوقيت المناسبة.

#### صلاحية تعديل أدوار الأدمن

`PATCH /admin/users/{id}/role` يقبل `{"role":"HOST"}` أو `ADMIN` أو `SUPER_ADMIN` بحساب `SUPER_ADMIN` فقط. اعرض زر تعديل الدور حسب `data.role` من `GET /auth/me`. إذا تغيّر الدور خلال الجلسة، استعمل نتيجة الباك إند وحدّث بيانات المستخدم. حساب `ADMIN` يقدر يقرأ قائمة المستخدمين وتفاصيلهم.

- `403` إذا الحساب الحالي ما عنده صلاحية التعديل. `409` مع `details=LAST_SUPER_ADMIN_REQUIRED` يعني لازم يبقى حساب واحد على الأقل بهذا الدور. `409` مع `details=USER_ROLE_UPDATE_CONFLICT` يعني حدّث القائمة قبل إعادة المحاولة.
- أول حساب `SUPER_ADMIN` يتم تهيئته من السيرفر. إذا ما في أي حساب بهذا الدور، ضع رقم حساب موجود بصيغة دولية في `SUPER_ADMIN_BOOTSTRAP_PHONE` وأعد تشغيل الباك إند. بعد التحقق من الدور احذف الإعداد. تسجيل الدخول بيرجع الدور المخزّن، و`ADMIN_PHONE_NUMBERS` يهيّئ حساب إدارة مفقود عند التشغيل فقط. لا يحتاج التغيير ترحيلًا.

#### عرض القوالب ومعايناتها

القوالب العشرة صارت تعطي معاينة بنفس إعدادات التصميم والغلاف. استخدم `GET /templates/{slugOrId}/preview` للعرض قبل الاختيار، و`GET /events/{eventId}/design/full-preview` لمسودة المضيف، و`GET /invitations/{token}` للدعوة المنشورة. مرّر `data.event` لنفس عارض الدعوة في الحالات الثلاث.

القيمة `event.design.presentation` تحدد طريقة عرض الغلاف. في خيارات التصميم تظهر داخل `data.defaults.presentation`. استخدم صورة `event.coverImageUrl ?? event.template.previewImageUrl` وألوان التصميم وخطه ونصوصه وترتيب `event.design.sections`.

| الحقل | التطبيق بالواجهة |
| --- | --- |
| `coverLayout: FULL_BLEED` | الصورة تغطي الغلاف والنص يظهر فوقها. استخدم `DARK` مع نص فاتح أو `LIGHT` مع نص داكن. |
| `coverLayout: EDITORIAL_SPLIT` | الصورة والنص بمساحتين منفصلتين، وتتكدسان على الموبايل حسب اتجاه الصفحة. |
| `coverLayout: FRAMED` أو `ARCH` | صورة داخل إطار أو قصّة قوس، مع النص على خلفية القالب خارج الصورة. |
| `imageFocus` | طبّق `TOP` أو `CENTER` أو `BOTTOM` على موضع الصورة عند القص. |
| `ornament` | اختَر الزخرفة الموافقة `BOTANICAL` أو `CLASSIC` أو `GEOMETRIC` أو `NONE`. |

إعدادات الغلاف تأتي مع التصميم المحفوظ وتظل نفسها بعد النشر. لو رابط قديم رجع تصميمًا بدون `presentation` استخدم العرض الافتراضي للواجهة. الأدمن يقدر يضبط إعدادات القوالب الجديدة في `defaultConfig.presentation` من مسار تعديل القالب. القيم غير المدعومة ترجع لإعداد القالب أو الفئة. ما في ترحيل جديد.

معيار تجربة أول دعوة من الواجهة هو أن الحساب الجديد يبدأ من شاشة إنشاء مناسبة فعلية، يختار قالبًا بمعرّف الكتالوج، ويشوف مسودته بنفس عارض رابط الضيف على الموبايل. بعد اعتماد الدفع استخدم رمز الدعوة الشخصي من سجل الضيف لبناء `/invite/{token}`. رابط المعاينة يستخدم رمز المعاينة ومساره الخاص. اختُبرت الرحلة عبر الـAPI من التسجيل حتى رد الضيف باستخدام إيصال تجريبي محليًا. رفع إيصال حقيقي ما زال يعتمد على إعداد R2 لمسار الرفع الموقّع.

#### قائمة متابعة المضيف

`GET /events/{eventId}/guests/follow-up` مسار قراءة لصاحب المناسبة والأدمن مع Bearer JWT. `data.counts` يعطي الأعداد الكاملة للمناسبة، و`data.groups` يعطي القوائم بعد البحث والفلترة. ممكن يظهر الضيف بأكثر من مجموعة. استخدم مفاتيح المجموعات التالية.

| `category` | المحتوى |
| --- | --- |
| `INVITATION_FOLLOW_UP` | ضيوف بانتظار الرد وما دخلوا قائمة إرسال واتساب، أو ضيوف لم يعتذروا وإرسالهم `FAILED` أو `UNKNOWN` أو `SKIPPED`. استخدم `invitationReasons` لتوضيح السبب، بما فيه غياب رقم صالح. |
| `AWAITING_RSVP` | كل الضيوف بحالة `PENDING`، مع حالة إرسال واتساب إذا في سجل إرسال. |
| `UNASSIGNED_TABLE` | الضيوف المؤكدون بلا طاولة عندما تكون للمناسبة طاولة واحدة على الأقل. `seatsNeeded` هو الضيف ومرافقوه المؤكدون. إذا لا يوجد طاولات، `tableSeatingInUse=false` والقائمة فارغة. |

اعرض أعداد البطاقات من `counts.invitationFollowUp` و`counts.awaitingRsvp` و`counts.unassignedTables`. لفتح بطاقة أرسل `category`، وللبحث والفلترة استخدم `search` بالاسم أو الرقم، و`rsvpStatus` أو `dispatchStatus` مثل `FAILED` أو `NOT_QUEUED`. إذا حذفت `category`، يرجع المسار صفحة من كل مجموعة. `page` افتراضيًا 1 و`limit` افتراضيًا 20 وحده الأقصى 100. `groups[].total` يعدّ النتائج المُفلترة و`hasMore` يدل على وجود صفحة ثانية.

لإعادة المحاولة استخدم مسار واتساب الحالي مع `dispatch.id` و`dispatch.attemptId` فقط إذا `dispatch.retryable=true`. حالة `SENT` تعني قبول البوابة، و`UNKNOWN` تتطلب مراجعة قبل أي إرسال. استخدم `whatsappSendingAvailable` لمعرفة إن الإرسال مهيّأ ومتاح للمناسبة والباقـة. تعديل رقم الضيف وتخصيص الطاولة يستعملان المسارات الحالية. `400` لقيم البحث أو الفلترة غير المقبولة، و`401` للدخول، و`403` للصلاحية، و`404` إذا المناسبة غير موجودة. لا يحتاج ترحيل.

### تخزين وسائط الدعوة محليًا

الإصلاح في [الرفعة `7198abc`](https://github.com/Hamza-Toukan/invitation-api/commit/7198abc3fdece925eaf48b75d8b600bf92e2a672).

على نفس الجهاز، حط `NODE_ENV=development` و`LOCAL_TEMPLATE_MEDIA=true` في `backend/.env` وأعد تشغيل الباك إند. هذا يفعّل رفع غلاف وصور معرض وموسيقى الدعوة محليًا بالإضافة إلى مكتبة وسائط الأدمن. استخدم `PUT /events/{eventId}/design/cover` و`PUT /events/{eventId}/design/music/upload` مع `expectedRevision` من حالة المسودة. استعمل `draftUrl` للمعاينة على `localhost`. الإصلاح لا يحتاج ترحيل قاعدة بيانات.

### كتالوج القوالب والوسائط والدخول بالـOTP

تغييرات الباك إند في [الرفعة `8a753de`](https://github.com/Hamza-Toukan/invitation-api/commit/8a753de3ba6c34b18f77d68a54272a41df91e325).

#### مكتبة وسائط الأدمن وربطها بالقوالب

لتجربة الرفع مجانًا على جهاز المطوّر، اضبط `LOCAL_TEMPLATE_MEDIA=true` مع `NODE_ENV=development`. نفس مسار الرفع يحفظ وسائط مكتبة الأدمن محليًا ويعيد رابط معاينة على `localhost`. مطوّر الفرونت يستخدم نفس العقد في الحالتين. روابط التخزين المحلي تخص الجهاز اللي عليه الباك إند.

كل المسارات التالية تحتاج Bearer JWT بدور `ADMIN` أو `SUPER_ADMIN`. أصول المكتبة منصّية وقابلة للاستخدام بأكثر من قالب.

| خطوة الداشبورد | المسار | العقد |
| --- | --- | --- |
| تصفّح المكتبة | `GET /admin/media?kind=COVER_IMAGE&page=1&limit=30` | يعيد `data.items` مع `id` و`kind` و`label` و`mimeType` و`sizeBytes` و`url`، بالإضافة إلى `total` و`hasMore`. احذف فلتر `kind` لعرض كل الأنواع. |
| رفع ملف | `POST /admin/media?kind=TEMPLATE_IMAGE&label=Royal%20card` | أرسل الملف نفسه في جسم الطلب مع `Content-Type` المطابق. نجاح الرفع `201` ويعيد أصل الوسائط في `data`. اعرض الصورة أو شغّل المقطع باستخدام `data.url` قبل تأكيد الربط. |
| قراءة ربط القالب | `GET /admin/templates/{id}/media` | يعيد `previewAsset` و`coverAsset` و`musicAsset`، وكل خانة غير مربوطة ترجع `null`. |
| حفظ الربط | `PATCH /admin/templates/{id}/media` | مثال `{"previewAssetId":"<uuid>","coverAssetId":"<uuid>","musicAssetId":"<uuid>"}`. إرسال `null` يفكّ الربط، وإغفال الحقل يبقيه كما هو. |

- ارفع `TEMPLATE_IMAGE` لصورة البطاقة و`COVER_IMAGE` للغلاف، بصيغة JPEG أو PNG أو WebP حتى 5 MiB. ارفع `MUSIC` كملف MP3 خام حتى 8 MiB. استخدم الملف نفسه كـbody بدل `FormData`. إظهار زر تشغيل لمقطع الموسيقى يعتمد على الرابط الراجع من المكتبة.
- `400` لملف غير صالح أو نوع أصل غير مناسب للخانة (`TEMPLATE_MEDIA_KIND_MISMATCH`)، و`404` لمعرّف غير موجود، و`413` لتجاوز الحد، و`415` لصيغة غير مدعومة، و`503` إذا R2 غير مهيّأ أو الرفع تعذّر. اضبط إعدادات R2 المعتمدة في الباك إند و`R2_PUBLIC_DOMAIN` حتى تعمل الروابط في الداشبورد والدعوة.
- بعد الربط حدّث بطاقة القالب من `GET /templates/{slugOrId}` واعرض `previewImageUrl` و`defaultCoverUrl` و`defaultMusicUrl` بحسب الحاجة. معاينة القالب من `previewPath` تعرض الغلاف والموسيقى في `data.event`. عند فكّ صورة البطاقة يرجع رابط الصورة السابق، وعند فكّ الغلاف أو الموسيقى تُزال القيمة الافتراضية من القالب.
- الدعوة ترث وسائط القالب ما دام التصميم لسه ما انحفظ. عند حفظ التصميم أو أول نشر تُلتقط نسخة من روابط الوسائط، فربط ملف جديد بالقالب ما يبدّل تصميمًا محفوظًا أو رابط دعوة منشورًا. غلاف المضيف وموسيقاه لهم الأولوية، واختيار الصمت من محرر الدعوة يبقى صمتًا.
- ترحيل `20261224220000_template_media_library` ينشئ سجل المكتبة والخانات المرتبطة بالقوالب، وهو مطبّق محليًا. اختُبر الرفع على خادم S3 تجريبي مع PostgreSQL المحلي. استخدم إعدادات R2 الحقيقية في بيئة النشر. العقد موجود في Swagger تحت **Admin - Media Library**.

#### القوالب السبعة من معرض الفرونت

انتقلت بطاقات المعرض إلى كتالوج الباك إند كقوالب زفاف قابلة للاختيار. الصور الأصلية موجودة في الباك إند، ولكل قالب لوحة ألوان وخط ونصوص افتراضية تظهر في المعاينة والمحرّر.

| القالب | الـslug |
| --- | --- |
| ورد أمالفي | `amalfi-rose` |
| الغروب الذهبي | `golden-sunset` |
| الوردي الناعم | `soft-blush` |
| الوردي المزهر | `pink-floral` |
| الأزرق والذهبي | `blue-and-gold` |
| العنابي الكلاسيكي | `burgundy-classic` |
| البنفسجي الليلي | `midnight-purple` |

1. استبدل البطاقات الثابتة ببيانات `GET /templates?category=WEDDING`. القائمة تشمل القوالب السبعة وأي قالب زفاف نشط آخر. اعرض `nameAr` و`subtitleAr` أو `nameEn` و`subtitleEn`، وحمّل الصورة من `previewImageUrl`. العنوان الفرعي ممكن يرجع `null` للقوالب اللي ما عندها عنوان فرعي مخزّن.
2. عند «عاين القالب» استدعِ `previewPath` من البطاقة، واعرض `data.event` بالعارض المشترك. `isPreview: true` و`rsvpOpen: false` تعني إن المعاينة للعرض فقط. استخدم `event.design` للألوان والخط والنصوص والأقسام.
3. عند الاختيار أرسل `templateId` إلى `POST /events` من `id` العائد في الكتالوج بصيغة UUID. استخدم `GET /templates/{slugOrId}/design-options` لمسودة قابلة للتعديل، وبعدها مسارات المعاينة والنشر الحالية. رابط الضيف يستخدم `event.coverImageUrl ?? event.template.previewImageUrl` لعرض الغلاف.
4. ترحيل البيانات `20261224210000_frontend_template_collection` يضيف القوالب السبعة ويحافظ على السجلات الموجودة لنفس الـslug. الترحيل مطبّق محليًا، وتحقّقنا من الصور والمعاينة والنشر ورابط الضيف لكل قالب. صور البطاقات تُخدم من الباك إند. المسارات وعقد الحقول موثّقان في Swagger تحت **Templates** و**Invitation Design**.

#### كتالوج القوالب الموحّد ومعايناته

| خطوة الواجهة | المسار | الاستخدام |
| --- | --- | --- |
| عرض الكتالوج | `GET /templates` | استخدم نفس القائمة للصفحة الرئيسية وصفحة القوالب واختيار القالب. الفلتر الاختياري `category` يقبل `WEDDING` و`ENGAGEMENT` و`GRADUATION`. اعرض `nameAr` أو `nameEn` وصورة `previewImageUrl`. |
| فتح القالب | `GET /templates/{slugOrId}` ثم رابط `previewPath` | المعاينة العامة `GET /templates/{slugOrId}/preview` تعرض مثالًا من نفس شكل بيانات الدعوة في `data.event`. اعرضها للقراءة فقط. صورة القالب تأتي كرابط جاهز، والصور الثلاث المضمّنة محفوظة في الباك إند وتُخدم من `GET /templates/assets/{filename}`. |
| اختيار وحفظ القالب | `POST /events`، `GET /templates/{slugOrId}/design-options`، `PATCH /events/{eventId}/design` | أرسل `templateId` من حقل `id` في الكتالوج. استخدم `data.defaults` وحقول التحرير والأقسام المدعومة. أرسل `expectedRevision` عند الحفظ. الأرشفة تخفي القالب من الكتالوج وتمنع اختياره لمناسبة جديدة. |
| معاينة ونشر الدعوة الفعلية | `GET /events/{eventId}/design/full-preview`، `GET /invitation-previews/{token}`، `GET /invitations/{token}` | استخدم نفس مكوّن العرض لكل الحالات. اعرض `event.coverImageUrl ?? event.template.previewImageUrl`. المعاينة بتعرض المسودة، ورابط الضيف يعرض التصميم المنشور. أول نشر عند اعتماد الدفع، وبعدها استخدم `POST /events/{eventId}/design/publish-all` للتعديلات. |

- القوالب المضمّنة هي `classic-royal-wedding` و`modern-floral-engagement` و`golden-excellence-graduation`. قوالب الإدارة الإضافية تستخدم خيارات فئتها وإعداداتها. رتّب الأقسام حسب `event.design.sections` بدل ربطها باسم القالب. كتالوج وتفاصيل القوالب النشطة والمعاينات العامة لا تحتاج JWT. القالب المفقود أو غير النشط يرجع `404`.
- ترحيل البيانات `20261224200000_template_catalog` يضيف القوالب المفقودة ويستبدل روابط الصور التجريبية مع الحفاظ على معرّفات القوالب الحالية. الترحيل مطبّق محليًا. صور القوالب المضمّنة تأتي من نشر الباك إند، و`PUBLIC_API_ORIGIN` يضبط عنوانها العام إذا كان الـAPI خلف وكيل. رفع الغلاف والموسيقى والمعرض يستمر باستخدام عقوده الحالية.

#### فصل التسجيل عن الدخول بالـOTP

| خطوة الواجهة | المسار | الطلب | الاستجابة |
| --- | --- | --- | --- |
| طلب رمز دخول | `POST /auth/otp/send` | `{ "phoneNumber": "0791234567" }` | `200` مع `data.expiresInSeconds`، أو `404` لرقم جديد |
| التحقق للدخول | `POST /auth/otp/verify` | `{ "phoneNumber": "0791234567", "code": "<رمز-من-6-أرقام>" }` | `200` مع الجلسة والحساب الحالي، أو `404` لرقم جديد |
| طلب رمز تسجيل | `POST /auth/signup/otp/send` | نفس طلب الإرسال | `200` مع مدة الصلاحية، أو `409` لرقم مسجّل |
| التحقق للتسجيل | `POST /auth/signup/otp/verify` | نفس طلب التحقق | `201` مع الجلسة وحساب `HOST` جديد، أو `409` لرقم مسجّل |

- صفحة `/login` تستعمل مساري الدخول الحاليين وتعرض رابط إنشاء حساب عند `404`. صفحة `/signup` تستعمل مساري التسجيل وتعرض رابط الدخول عند `409`. خَلّ الطلبين ضمن المسار نفسه لأن الرمز مخصص للعملية التي طلبته ويُستهلك مرة واحدة.
- نجاح التحقق يرجع `data.accessToken` و`data.refreshToken` و`data.user`. وجّه المستخدم حسب `data.user.role` من الخادم. المضيف الجديد يكمل الاسم والبريد عبر `PATCH /auth/profile` مع Bearer JWT. صفحة الضيف تعتمد على رابط الدعوة.
- اترك حقل الرمز فارغًا واطلب الرمز الفعلي. `400` يغطي الإدخال غير الصالح والرمز الخاطئ أو المنتهي أو المُستخدم، و`429` يغطي مهلة إعادة الإرسال أو حدّ الطلبات، و`503` على مساري الإرسال يعني إن التوصيل غير متاح. في التطوير مع `OTP_DEV_LOG_CODE=true` يظهر الرمز في سجل الباك إند.
- ترحيل `20261224190000_otp_purpose` مطلوب على بيئة الباك إند قبل النشر وطُبّق محليًا. تحقّقنا من التسجيل والدخول ورفض التكرار عبر HTTP محليًا، ونجحت اختبارات الباك إند. إنشاء صفحة التسجيل وربطها مطلوب من الفرونت.

#### معاينة التصميم الكامل ونشره بضغطة واحدة

1. صاحب المناسبة يستدعي `GET /events/{eventId}/design/full-preview` مع Bearer JWT. اعرض `data.event` بالنص والألوان والأقسام والغلاف والموسيقى والمعرض بنفس ترتيبه. احتفظ بـ`data.previewVersion` واعرض إمكانية النشر حسب `data.canPublish`.
2. أرسل `{ "previewVersion": "<value>" }` إلى `POST /events/{eventId}/design/publish-all`. ينشر كل أجزاء التصميم على روابط الضيوف الحالية. إذا رجع `409 INVITATION_PREVIEW_CONFLICT` اعرض معاينة جديدة قبل التأكيد.
3. أول نشر لدعوة غير مدفوعة يتم عند اعتماد الدفع. مسار الرابط المؤقت للعروض قبل الدفع موجود بملخص التصميم أدناه. النشر الكامل يستخدم البيانات الحالية ولا يحتاج ترحيلًا.

### إدارة الدعوات والضيوف حتى الرفعة `b9f72dc`

ملخص ميزات الباك إند الموثقة حتى الرفعة `b9f72dc`. المسارات الواردة مع `{eventId}` تعتمد على معرّف المناسبة الحالية.

#### إدارة المناسبة والضيوف

| الميزة | المسارات | شو يعمل الفرونت |
| --- | --- | --- |
| تعديل الضيوف | `GET/POST /events/{eventId}/guests`، `POST /events/{eventId}/guests/batch`، `PATCH /events/{eventId}/guests/{guestId}` | اعرض وعدّل بيانات الضيف وعدد المرافقين. استعمل السجل الراجع بعد الحفظ. |
| استيراد Excel | `POST /events/{eventId}/guests/import-excel/preview` ثم `POST /events/{eventId}/guests/import-excel/{previewId}/confirm` | ارفع `.xlsx` بحقل `file` أو بصيغة ثنائية، واعرض الصفوف الصالحة والمكررات والأخطاء و`quota`. اعتمد `canConfirm` قبل تأكيد المضيف. |
| الباقات | `GET /pricing-plans`، `GET /events/{eventId}/entitlements` | اعرض حدّ الدعوات والصور والميزات بناءً على الصلاحيات الفعلية. كل سجل ضيف يحسب دعوة واحدة والمرافقون يدخلون في سعة الطاولات. |
| ترقية Basic إلى VIP | `GET/POST /events/{eventId}/upgrade`، `POST /orders/{id}/cliq-receipt` | اعرض `amountDue` من التسعيرة وأرسلها في `expectedAmountDue`. تعامل مع `UPGRADE_PRICE_CHANGED` بإعادة التسعير. ترقية نفس المناسبة تحافظ على الروابط والـQR والردود. |
| الحضور والطاولات | `GET /events/{eventId}/guests/attendance-summary`، `GET/POST /events/{eventId}/tables`، `PATCH /events/{eventId}/tables/guests/{guestId}` | اعرض ملخص الحضور والسعة، ووزّع الضيف بطاولة عبر `tableId` أو فكّ التوزيع بـ`null`. |
| فريق الاستقبال | `GET /reception/events`، `GET/PUT /events/{eventId}/reception/team`، `POST /events/{eventId}/check-in`، `GET /events/{eventId}/reception/check-ins` | شاشة الفحص ترسل `qrCodeHash` وتعرض حالة الدخول والطاولة. السجل يعرض `actorId` و`actorName` عند توفره و`checkedInAt`. |
| منسّق المناسبة | `GET /coordinator/events`، `GET/PUT /events/{eventId}/coordinators`، `DELETE /events/{eventId}/coordinators/{userId}` | اعرض التكليفات، واضبط صلاحيات القراءة والكتابة لكل منسّق. تسجيل الرد بالنيابة يستخدم `PATCH /events/{eventId}/guests/{guestId}/rsvp` مع `RSVP_WRITE`. |

#### RSVP والتذكيرات وواتساب

| الميزة | المسارات | شو يعمل الفرونت |
| --- | --- | --- |
| الدعوة والرد | `GET /invitations/{token}`، `POST /invitations/{token}/rsvp` | اعرض حالة المناسبة واعتمد `data.event.rsvpOpen` لفتح الرد. أرسل إجابات الأسئلة في `answers` مع `questionId` و`value`. |
| آخر موعد للرد | `GET/PUT /events/{eventId}/rsvp-deadline` | اعرض أو احفظ `deadline` بصيغة ISO مع التوقيت، أو أزل الموعد بإرسال `null`. الرد المغلق يرجع `409`. |
| الأسئلة والملخص | `GET/POST /events/{eventId}/rsvp-questions`، `GET /events/{eventId}/rsvp-answers`، `GET /events/{eventId}/rsvp-questions/{questionId}/summary` | اعرض الإجابات حسب الضيف أو إحصاء الخيارات وقائمة غير المجيبين حسب السؤال. تقسيم صفحات الملخص يخص قائمة غير المجيبين. |
| التنزيلات | `GET /events/{eventId}/guests/export-excel`، `GET /events/{eventId}/rsvp-questions/summary/export-excel`، `GET /events/{eventId}/rsvp-questions/summary/export-pdf` | نزّل قائمة الضيوف وإجاباتهم أو ملخص الأسئلة كملف ثنائي. |
| التذكير التلقائي | `GET/POST/DELETE` على `/events/{eventId}/reminders/rsvp` و`/events/{eventId}/reminders/pre-event` و`/events/{eventId}/reminders/questions/{questionId}` | اعرض جدول تذكير اللي ما ردّوا، وتذكير المؤكدين قبل المناسبة، وتذكير السؤال كل واحد لحاله. أرسل `sendAt` و`channel` للجدولة. |
| إرسال الدعوات جماعيًا | `GET /events/{eventId}/invitations/whatsapp/preview`، `GET/POST /events/{eventId}/invitations/whatsapp`، `POST /events/{eventId}/invitations/whatsapp/{dispatchId}/retry` | اعرض المستلمين المؤهلين، ثم أكّد الإرسال وتابع كل دعوة. أظهر إعادة المحاولة فقط عند `retryable`. حالة `SENT` تعني قبول البوابة للرسالة. |
| تغيير الموعد أو المكان | `PATCH /events/{id}` ثم `POST /events/{eventId}/updates/whatsapp/{changeId}/preview` و`POST /events/{eventId}/updates/whatsapp/{changeId}/confirm` | استخدم `scheduleChangeId` من الحفظ، واعرض المستلمين، ثم أرسل `previewId` بعد تأكيد المضيف. تابع النتيجة بـ`GET /events/{eventId}/updates/whatsapp/{changeId}`. |
| إلغاء المناسبة | `POST /events/{eventId}/cancellation/preview` ثم `POST /events/{eventId}/cancellation/confirm` | اعرض المعاينة وأكّد بـ`previewId`. استخدم `notifyGuests: false` لما يختار المضيف الإلغاء بدون واتساب. اعرض حالة `CANCELLED` في الدعوة وعطّل الرد. |

#### تصاميم الدعوات والوسائط

| الميزة | المسارات | شو يعمل الفرونت |
| --- | --- | --- |
| محرّر الزفاف والخطوبة والتخرّج | `GET /templates/{slugOrId}/design-options`، `GET/PATCH /events/{eventId}/design`، `GET /events/{eventId}/design/preview` | اعرض النصوص والألوان والخطوط والأقسام الخاصة بالقالب. أرسل `expectedRevision` عند الحفظ واعرض المعاينة من المسودة. |
| رابط مؤقت قبل الدفع | `POST/DELETE /events/{eventId}/preview`، `GET /invitation-previews/{token}` | ابنِ رابط صفحة العرض من `token` واستعمل `previewPath` لجلب البيانات من الـAPI. اعرض وقت الانتهاء من `expiresAt`. |
| غلاف الدعوة | `GET/PUT /events/{eventId}/design/cover` | ارفع JPEG أو PNG أو WebP خامًا مع `expectedRevision` و`Content-Type` المناسب. اعرض `draftUrl` بعد الرفع. |
| مكتبة الموسيقى والرفع | `GET /audio-library`، `GET/PUT /events/{eventId}/design/music`، `PUT /events/{eventId}/design/music/upload` | فلتر حسب المناسبة وشغّل `previewUrl` قبل الاختيار. احفظ `trackId` أو ارفع MP3 خامًا أو أرسل `trackId: null` لإزالة الموسيقى من المسودة. |
| معرض الدعوة | `GET /events/{eventId}/design/gallery`، `POST /events/{eventId}/design/gallery/upload`، `PUT /events/{eventId}/design/gallery/order`، `DELETE /events/{eventId}/design/gallery/images/{imageId}` | اعرض حد الصور ورقم النسخة، واحفظ ترتيب كل `imageIds` في المسودة. نشر المعرض يخضع للباقة. |
