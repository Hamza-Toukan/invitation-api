import { useEffect, useId, useMemo, useRef, useState, type RefObject } from 'react';
import { useLang } from '../i18n/LanguageContext';
import { Header } from '../components/Header';
import { Footer } from '../components/Footer';
import { Botanical } from '../components/Botanical';
import { Btn } from '../components/Btn';
import { InvitationDesignView } from '../components/InvitationDesignView';
import { useReveal } from '../hooks/useReveal';
import { useDialog } from '../hooks/useDialog';
import { templatesApi, type CatalogTemplate, type TemplatePreviewResponse } from '../services/api/templates.api';
import type { TemplateCategory } from '../services/types';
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

type CategoryFilter = 'ALL' | TemplateCategory;

export function TemplatesPage() {
  const { t, lang } = useLang();
  const pg = t.templatesPage;
  const isAr = lang === 'ar';
  const ref = useReveal({ group: true });
  const searchId = useId();

  const [templates, setTemplates] = useState<CatalogTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<CategoryFilter>('ALL');

  const [previewTemplate, setPreviewTemplate] = useState<CatalogTemplate | null>(null);
  const [previewData, setPreviewData] = useState<TemplatePreviewResponse | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState(false);
  const previewReqRef = useRef(0);

  const closePreview = () => {
    previewReqRef.current += 1;
    setPreviewTemplate(null);
    setPreviewData(null);
    setPreviewLoading(false);
    setPreviewError(false);
  };

  const previewRef = useDialog({
    open: !!previewTemplate,
    onClose: closePreview,
  });

  useEffect(() => {
    let active = true;
    templatesApi
      .list()
      .then((items) => {
        if (!active) return;
        setTemplates(items);
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setLoadError(true);
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [reloadKey]);

  useEffect(() => {
    document.title = pg.metaTitle;
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [pg.metaTitle]);

  const handleRetryLoad = () => {
    setLoading(true);
    setLoadError(false);
    setReloadKey((k) => k + 1);
  };

  const openTemplatePreview = (tpl: CatalogTemplate) => {
    const reqId = previewReqRef.current + 1;
    previewReqRef.current = reqId;
    setPreviewTemplate(tpl);
    setPreviewData(null);
    setPreviewError(false);
    setPreviewLoading(true);

    templatesApi
      .preview(tpl.previewPath)
      .then((data) => {
        if (previewReqRef.current !== reqId) return;
        setPreviewData(data);
        setPreviewLoading(false);
      })
      .catch(() => {
        if (previewReqRef.current !== reqId) return;
        setPreviewError(true);
        setPreviewLoading(false);
      });
  };

  const categories: { id: CategoryFilter; label: string }[] = [
    { id: 'ALL', label: pg.categories.all },
    { id: 'WEDDING', label: pg.categories.WEDDING },
    { id: 'ENGAGEMENT', label: pg.categories.ENGAGEMENT },
    { id: 'GRADUATION', label: pg.categories.GRADUATION },
  ];

  const filteredTemplates = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase();
    return templates.filter((tpl) => {
      const matchesCategory = category === 'ALL' || tpl.category === category;
      if (!matchesCategory) return false;
      if (!normalizedQuery) return true;
      const haystack = [
        tpl.nameAr,
        tpl.nameEn,
        tpl.subtitleAr ?? '',
        tpl.subtitleEn ?? '',
        tpl.slug,
      ]
        .join(' ')
        .toLocaleLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }, [templates, category, query]);

  const getTitle = (tpl: CatalogTemplate) => (isAr ? tpl.nameAr : tpl.nameEn);
  const getSubtitle = (tpl: CatalogTemplate) => (isAr ? tpl.subtitleAr : tpl.subtitleEn);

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
            <h1 className="section-title templates-page__title">{pg.heading}</h1>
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
        <section
          className="section templates-page__gallery"
          ref={ref as RefObject<HTMLElement>}
        >
          <div className="container">
            <div className="gallery-toolbar">
              <div
                className="gallery-filters"
                role="group"
                aria-label={isAr ? 'تصنيف القوالب' : 'Template categories'}
              >
                {categories.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={category === item.id}
                    onClick={() => setCategory(item.id)}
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

            {loading ? (
              <div className="gallery-empty" role="status">
                <p>{pg.loading}</p>
              </div>
            ) : loadError ? (
              <div className="gallery-empty" role="alert">
                <span aria-hidden="true">!</span>
                <h2>{pg.loadError}</h2>
                <Btn type="button" variant="secondary" onClick={handleRetryLoad}>
                  {pg.retry}
                </Btn>
              </div>
            ) : (
              <>
                <p className="gallery-results" role="status">
                  {isAr
                    ? `${filteredTemplates.length} تصاميم مختارة لكم`
                    : `${filteredTemplates.length} designs to make your own`}
                </p>
                <ul className="gallery-grid">
                  {filteredTemplates.map((tpl, i) => {
                    const title = getTitle(tpl);
                    const subtitle = getSubtitle(tpl);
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
                          onClick={() => openTemplatePreview(tpl)}
                          aria-label={`${pg.previewButton} — ${title}`}
                        >
                          {tpl.previewImageUrl && (
                            <img
                              className="gallery-card__image"
                              src={tpl.previewImageUrl}
                              alt={title}
                              width={590}
                              height={1146}
                              loading={i < 3 ? 'eager' : 'lazy'}
                              decoding="async"
                            />
                          )}
                          <span className="gallery-card__preview-label">
                            {pg.previewButton} <span aria-hidden="true">↗</span>
                          </span>
                        </button>
                        <div className="gallery-card__meta">
                          <h2 className="gallery-card__title">{title}</h2>
                          {subtitle && (
                            <p className="gallery-card__subtitle">{subtitle}</p>
                          )}
                        </div>
                        <div className="gallery-card__action">
                          <button
                            type="button"
                            className="gallery-card__badge"
                            onClick={() => openTemplatePreview(tpl)}
                            aria-label={`${pg.previewButton} — ${title}`}
                          >
                            {pg.previewButton} <span aria-hidden="true">↗</span>
                          </button>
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
                        setCategory('ALL');
                      }}
                    >
                      {pg.categories.all}
                    </Btn>
                  </div>
                )}
              </>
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

      {previewTemplate && (
        <div
          className="journey-dialog-backdrop"
          onClick={(event) => {
            if (event.target === event.currentTarget) closePreview();
          }}
        >
          <div
            ref={previewRef}
            className="template-preview-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="template-preview-title"
            tabIndex={-1}
            style={{ gridTemplateColumns: '1fr', maxWidth: '720px' }}
          >
            <button
              type="button"
              className="journey-dialog-close"
              onClick={closePreview}
              aria-label={isAr ? 'إغلاق المعاينة' : 'Close preview'}
            >
              ×
            </button>
            <div className="template-preview-dialog__copy" style={{ width: '100%' }}>
              <p className="eyebrow">{pg.previewReadOnly}</p>
              <h2 id="template-preview-title">{getTitle(previewTemplate)}</h2>
              {getSubtitle(previewTemplate) && (
                <p className="template-preview-dialog__subtitle">
                  {getSubtitle(previewTemplate)}
                </p>
              )}

              <div
                className="my-4 max-h-[60vh] overflow-y-auto rounded-xl border"
                style={{ borderColor: 'var(--border-soft)' }}
              >
                {previewLoading ? (
                  <p className="p-8 text-center" role="status">
                    {pg.previewLoading}
                  </p>
                ) : previewError || !previewData ? (
                  <div className="grid gap-3 p-8 text-center" role="alert">
                    <p>{pg.previewError}</p>
                    <div>
                      <Btn
                        type="button"
                        variant="secondary"
                        onClick={() => openTemplatePreview(previewTemplate)}
                      >
                        {pg.retry}
                      </Btn>
                    </div>
                  </div>
                ) : (
                  <div className="p-4">
                    <InvitationDesignView event={previewData.event} />
                    {previewData.event.musicUrl && (
                      <audio
                        key={previewData.event.musicUrl}
                        className="mx-auto mt-4 w-full"
                        controls
                        preload="none"
                        src={previewData.event.musicUrl}
                      />
                    )}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <Btn
                  href={`${WHATSAPP_URL}?text=${encodeURIComponent(
                    isAr
                      ? `أرغب بتصميم ${getTitle(previewTemplate)} لدعوتي`
                      : `I would love the ${getTitle(previewTemplate)} design for my invitation`,
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  size="lg"
                >
                  {pg.ctaAction}
                </Btn>
                <button
                  type="button"
                  className="template-preview-dialog__back"
                  onClick={closePreview}
                >
                  {isAr ? 'متابعة الاستكشاف' : 'Keep exploring'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
