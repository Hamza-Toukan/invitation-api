import { useEffect, useId, useMemo, useState, type RefObject } from 'react';
import { useLang } from '../i18n/LanguageContext';
import { Header } from '../components/Header';
import { Footer } from '../components/Footer';
import { Botanical } from '../components/Botanical';
import { Btn } from '../components/Btn';
import { useReveal } from '../hooks/useReveal';
import { useDialog } from '../hooks/useDialog';
import '../styles/journeys.css';
import { WHATSAPP_URL } from '../config/brand';

const ArrowIcon = () => (
  <svg
    width="18"
    height="18"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M5 12h14M13 6l6 6-6 6" />
  </svg>
);
const ExternalIcon = () => (
  <svg
    width="18"
    height="18"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M14 5h5v5M19 5l-8 8" />
    <path d="M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4" />
  </svg>
);

interface TemplateItem {
  id: number;
  slug: string;
  titleEn: string;
  titleAr: string;
  subtitleEn: string;
  subtitleAr: string;
  image: string;
  hasLiveDemo: boolean;
  demoUrl?: string;
}

const TEMPLATES: TemplateItem[] = [
  {
    id: 1,
    slug: 'amalfi-rose',
    titleEn: 'Amalfi Rose',
    titleAr: 'ورد أمالفي',
    subtitleEn: 'Rose Terrace',
    subtitleAr: 'شرفة الورد',
    image: '/templates/romance.jpg',
    hasLiveDemo: false,
  },
  {
    id: 2,
    slug: 'golden-sunset',
    titleEn: 'Golden Sunset',
    titleAr: 'الغروب الذهبي',
    subtitleEn: 'Sunset Glow',
    subtitleAr: 'توهّج الغروب',
    image: '/templates/yellow.jpg',
    hasLiveDemo: false,
  },
  {
    id: 3,
    slug: 'soft-blush',
    titleEn: 'Soft Blush',
    titleAr: 'الوردي الناعم',
    subtitleEn: 'Soft Floral',
    subtitleAr: 'زهور ناعمة',
    image: '/templates/white%20and%20pink.jpg',
    hasLiveDemo: false,
  },
  {
    id: 4,
    slug: 'pink-floral',
    titleEn: 'Pink Floral',
    titleAr: 'الوردي المزهر',
    subtitleEn: 'Floral Daylight',
    subtitleAr: 'طابع زهري',
    image: '/templates/pink.jpg',
    hasLiveDemo: false,
  },
  {
    id: 5,
    slug: 'blue-and-gold',
    titleEn: 'Blue & Gold',
    titleAr: 'الأزرق والذهبي',
    subtitleEn: 'Coastal Elegance',
    subtitleAr: 'أناقة ساحلية',
    image: '/templates/gold%20and%20sky.jpg',
    hasLiveDemo: false,
  },
  {
    id: 6,
    slug: 'burgundy-classic',
    titleEn: 'Burgundy Classic',
    titleAr: 'العنابي الكلاسيكي',
    subtitleEn: 'Classic Romance',
    subtitleAr: 'رومانسية كلاسيكية',
    image: '/templates/burgandy.jpg',
    hasLiveDemo: false,
  },
  {
    id: 7,
    slug: 'midnight-purple',
    titleEn: 'Midnight Purple',
    titleAr: 'البنفسجي الليلي',
    subtitleEn: 'Moonlit Garden',
    subtitleAr: 'حديقة ليلية',
    image: '/templates/purple.jpg',
    hasLiveDemo: false,
  },
];

export function TemplatesPage() {
  const { t, lang } = useLang();
  const pg = t.templatesPage;
  const ref = useReveal({ group: true });
  const [query, setQuery] = useState('');
  const [collection, setCollection] = useState('all');
  const [preview, setPreview] = useState<TemplateItem | null>(null);
  const previewRef = useDialog({
    open: !!preview,
    onClose: () => setPreview(null),
  });
  const searchId = useId();
  const isAr = lang === 'ar';
  const collections = [
    { id: 'all', label: isAr ? 'جميع التصاميم' : 'All designs' },
    { id: 'floral', label: isAr ? 'لمسات زهرية' : 'Floral' },
    { id: 'classic', label: isAr ? 'أناقة كلاسيكية' : 'Classic' },
  ];
  const filteredTemplates = useMemo(
    () =>
      TEMPLATES.filter((tpl) => {
        const matchesCollection =
          collection === 'all' ||
          (collection === 'floral'
            ? [1, 3, 4, 7].includes(tpl.id)
            : [2, 5, 6].includes(tpl.id));
        return (
          matchesCollection &&
          `${tpl.titleEn} ${tpl.titleAr} ${tpl.subtitleEn} ${tpl.subtitleAr}`
            .toLocaleLowerCase()
            .includes(query.trim().toLocaleLowerCase())
        );
      }),
    [collection, query],
  );

  useEffect(() => {
    document.title = pg.metaTitle;
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [pg.metaTitle]);

  const getTitle = (tpl: (typeof TEMPLATES)[0]) =>
    lang === 'ar' ? tpl.titleAr : tpl.titleEn;
  const getSubtitle = (tpl: (typeof TEMPLATES)[0]) =>
    lang === 'ar' ? tpl.subtitleAr : tpl.subtitleEn;

  return (
    <div className="landing templates-page">
      <a href="#main" className="skip-link">
        {isAr ? 'انتقل إلى المحتوى' : 'Skip to content'}
      </a>
      <Header />
      <main id="main" tabIndex={-1}>
        {/* Intro */}
        <section className="templates-page__intro">
          <Botanical variant="corner" className="templates-page__deco" />
          <div className="container templates-page__intro-inner">
            <p className="eyebrow">{pg.eyebrow}</p>
            <h1 className="section-title templates-page__title">
              {pg.heading}
            </h1>
            <p className="lead templates-page__lead">{pg.paragraph}</p>
            <div className="journey-collection-note">
              <span aria-hidden="true">✦</span>{' '}
              {isAr
                ? 'تفاصيل مدروسة. دعوة تشبهكم.'
                : 'Thoughtful details. An invitation that feels like you.'}
            </div>
          </div>
        </section>

        {/* Gallery */}
        <section className="section templates-page__gallery">
          <div className="container">
            <div className="gallery-toolbar">
              <div
                className="gallery-filters"
                role="group"
                aria-label={isAr ? 'مجموعة التصاميم' : 'Design collection'}
              >
                {collections.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={collection === item.id}
                    onClick={() => setCollection(item.id)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <div className="gallery-search">
                <label htmlFor={searchId} className="sr-only">
                  {isAr ? 'ابحث عن تصميم' : 'Search designs'}
                </label>
                <svg
                  aria-hidden="true"
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                >
                  <circle cx="10.5" cy="10.5" r="6.5" />
                  <path d="m16 16 5 5" />
                </svg>
                <input
                  id={searchId}
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder={isAr ? 'ابحث عن تصميم…' : 'Find your design…'}
                />
              </div>
            </div>
            <p className="gallery-results" role="status">
              {isAr
                ? `${filteredTemplates.length} تصاميم مختارة لكم`
                : `${filteredTemplates.length} designs to make your own`}
            </p>
            <ul
              className="gallery-grid"
              ref={ref as unknown as RefObject<HTMLUListElement>}
            >
              {filteredTemplates.map((tpl, i) => {
                const title = getTitle(tpl);
                return (
                  <li
                    key={tpl.id}
                    className="gallery-card reveal"
                    data-reveal
                    style={
                      {
                        '--reveal-delay': `${(i % 3) * 0.08}s`,
                      } as React.CSSProperties
                    }
                  >
                    <button
                      type="button"
                      className="gallery-card__preview"
                      onClick={() => setPreview(tpl)}
                      aria-label={`${isAr ? 'معاينة' : 'Preview'} ${title}`}
                    >
                      <picture className="picture-passthrough">
                        <source
                          srcSet={tpl.image.replace(/\.jpe?g$/i, '.webp')}
                          type="image/webp"
                        />
                        <img
                          className="gallery-card__image"
                          src={tpl.image}
                          alt={title}
                          width={590}
                          height={1146}
                          loading={i < 3 ? 'eager' : 'lazy'}
                          decoding="async"
                        />
                      </picture>
                      <span className="gallery-card__preview-label">
                        {isAr ? 'عرض التصميم' : 'Explore design'}{' '}
                        <span aria-hidden="true">↗</span>
                      </span>
                    </button>
                    <div className="gallery-card__meta">
                      <h2 className="gallery-card__title">{title}</h2>
                      <p className="gallery-card__subtitle">
                        {getSubtitle(tpl)}
                      </p>
                    </div>
                    <div className="gallery-card__action">
                      {tpl.hasLiveDemo && tpl.demoUrl ? (
                        <Btn
                          href={tpl.demoUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          variant="primary"
                          className="gallery-card__demo"
                          icon={<ExternalIcon />}
                          aria-label={`${pg.liveDemo} — ${title} (${pg.newTab})`}
                        >
                          {pg.liveDemo}
                        </Btn>
                      ) : (
                        <button
                          type="button"
                          className="gallery-card__badge"
                          onClick={() => setPreview(tpl)}
                          aria-label={`${pg.previewOnly} — ${title}`}
                        >
                          {pg.previewOnly} <span aria-hidden="true">↗</span>
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
            {filteredTemplates.length === 0 && (
              <div className="gallery-empty">
                <span aria-hidden="true">✧</span>
                <h2>
                  {isAr ? 'لنبحث عن شيء آخر' : 'A different detail, perhaps?'}
                </h2>
                <p>
                  {isAr
                    ? 'جرّب اسماً آخر أو استعرض جميع التصاميم.'
                    : 'Try another name or explore the complete collection.'}
                </p>
                <Btn
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    setQuery('');
                    setCollection('all');
                  }}
                >
                  {isAr ? 'عرض جميع التصاميم' : 'Show all designs'}
                </Btn>
              </div>
            )}
          </div>
        </section>

        {/* CTA */}
        <section className="section templates-page__cta">
          <div className="container templates-page__cta-inner">
            <h2 className="section-title">{pg.ctaHeading}</h2>
            <p className="lead">{pg.ctaParagraph}</p>
            <div className="templates-page__cta-actions">
              <Btn
                href={WHATSAPP_URL}
                target="_blank"
                rel="noreferrer noopener"
                variant="primary"
                size="lg"
              >
                {pg.ctaAction}
              </Btn>
              <Btn to="/" variant="secondary" size="lg" icon={<ArrowIcon />}>
                {pg.back}
              </Btn>
            </div>
          </div>
        </section>
      </main>
      <Footer />
      {preview && (
        <div
          className="journey-dialog-backdrop"
          onClick={(event) => {
            if (event.target === event.currentTarget) setPreview(null);
          }}
        >
          <div
            ref={previewRef}
            className="template-preview-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="template-preview-title"
            tabIndex={-1}
          >
            <button
              type="button"
              className="journey-dialog-close"
              onClick={() => setPreview(null)}
              aria-label={isAr ? 'إغلاق المعاينة' : 'Close preview'}
            >
              ×
            </button>
            <div className="template-preview-dialog__image">
              <picture>
                <source
                  srcSet={preview.image.replace(/\.jpe?g$/i, '.webp')}
                  type="image/webp"
                />
                <img
                  src={preview.image}
                  alt={getTitle(preview)}
                  width="590"
                  height="1146"
                />
              </picture>
            </div>
            <div className="template-preview-dialog__copy">
              <p className="eyebrow">{pg.eyebrow}</p>
              <h2 id="template-preview-title">{getTitle(preview)}</h2>
              <p className="template-preview-dialog__subtitle">
                {getSubtitle(preview)}
              </p>
              <p>
                {isAr
                  ? 'لمستكم الخاصة تصنع الفرق. ننسّق الأسماء والألوان وتفاصيل المناسبة لتصبح الدعوة حكايتكم.'
                  : 'Your details make it personal. We tailor the names, colours and celebration details to tell your story.'}
              </p>
              <Btn
                href={`${WHATSAPP_URL}?text=${encodeURIComponent(isAr ? `أرغب بتصميم ${getTitle(preview)} لدعوتي` : `I would love the ${getTitle(preview)} design for my invitation`)}`}
                target="_blank"
                rel="noopener noreferrer"
                size="lg"
              >
                {pg.ctaAction}
              </Btn>
              <button
                type="button"
                className="template-preview-dialog__back"
                onClick={() => setPreview(null)}
              >
                {isAr ? 'متابعة الاستكشاف' : 'Keep exploring'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
