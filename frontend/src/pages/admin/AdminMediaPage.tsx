import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useLang } from '../../i18n/LanguageContext';
import { AdminLayout } from './AdminLayout';
import { Btn } from '../../components/Btn';
import { ApiError } from '../../services/api/client';
import {
  adminApi,
  type TemplateMediaAsset,
  type TemplateMediaKind,
  type TemplateMediaLinks,
  type TemplateMediaPage,
} from '../../services/api/admin.api';
import { templatesApi, type CatalogTemplate } from '../../services/api/templates.api';
import '../../styles/admin-data.css';

type FilterKind = 'ALL' | TemplateMediaKind;

const PAGE_LIMIT = 12;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_MUSIC_BYTES = 8 * 1024 * 1024;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getApiErrorCode(details: unknown): string | undefined {
  if (!details || typeof details !== 'object') return undefined;
  const obj = details as Record<string, unknown>;
  if (typeof obj.error === 'string') return obj.error;
  if (obj.details && typeof obj.details === 'object') {
    const inner = obj.details as Record<string, unknown>;
    if (typeof inner.error === 'string') return inner.error;
  }
  return undefined;
}

function formatAdminMediaError(
  err: unknown,
  errors: {
    kindMismatch: string;
    notFound: string;
    tooLarge: string;
    unsupportedType: string;
    storageUnavailable: string;
    forbidden: string;
    unknown: string;
  },
): string {
  if (err instanceof ApiError) {
    const code = getApiErrorCode(err.details);
    if (err.statusCode === 400 && code === 'TEMPLATE_MEDIA_KIND_MISMATCH') {
      return errors.kindMismatch;
    }
    if (err.statusCode === 404) return errors.notFound;
    if (err.statusCode === 413) return errors.tooLarge;
    if (err.statusCode === 415) return errors.unsupportedType;
    if (err.statusCode === 503) return errors.storageUnavailable;
    if (err.statusCode === 401 || err.statusCode === 403) return errors.forbidden;
    return err.message || errors.unknown;
  }
  return err instanceof Error && err.message ? err.message : errors.unknown;
}

function AssetPreview({
  asset,
  height = 140,
}: {
  asset: Pick<TemplateMediaAsset, 'kind' | 'label' | 'url'>;
  height?: number;
}) {
  if (asset.kind === 'MUSIC') {
    return (
      <div
        className="flex items-center justify-center rounded-lg p-3"
        style={{
          backgroundColor: 'var(--ivory)',
          border: '1px solid var(--border-soft)',
          minHeight: '64px',
        }}
      >
        <audio key={asset.url} controls preload="none" src={asset.url} className="w-full" />
      </div>
    );
  }
  return (
    <img
      src={asset.url}
      alt={asset.label}
      loading="lazy"
      className="w-full rounded-lg object-cover"
      style={{
        height: `${height}px`,
        border: '1px solid var(--border-soft)',
        backgroundColor: 'var(--ivory)',
      }}
    />
  );
}

export function AdminMediaPage() {
  const { t, lang } = useLang();
  const isAr = lang === 'ar';
  const m = t.admin.media;
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Upload state
  const [uploadKind, setUploadKind] = useState<TemplateMediaKind>('TEMPLATE_IMAGE');
  const [uploadLabel, setUploadLabel] = useState('');
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [lastUploaded, setLastUploaded] = useState<TemplateMediaAsset | null>(null);

  // Library browser state
  const [filterKind, setFilterKind] = useState<FilterKind>('ALL');
  const [page, setPage] = useState(1);
  const [libraryRefreshKey, setLibraryRefreshKey] = useState(0);
  const [mediaPage, setMediaPage] = useState<TemplateMediaPage | null>(null);
  const [libraryLoading, setLibraryLoading] = useState(true);
  const [libraryError, setLibraryError] = useState<string | null>(null);

  // All assets grouped by kind (for linking dropdowns)
  const [allAssetsRefreshKey, setAllAssetsRefreshKey] = useState(0);
  const [assetsByKind, setAssetsByKind] = useState<Record<TemplateMediaKind, TemplateMediaAsset[]>>({
    TEMPLATE_IMAGE: [],
    COVER_IMAGE: [],
    MUSIC: [],
  });

  // Template linking state
  const [templates, setTemplates] = useState<CatalogTemplate[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [links, setLinks] = useState<TemplateMediaLinks | null>(null);
  const [linksLoading, setLinksLoading] = useState(false);
  const [draftPreviewId, setDraftPreviewId] = useState<string | null>(null);
  const [draftCoverId, setDraftCoverId] = useState<string | null>(null);
  const [draftMusicId, setDraftMusicId] = useState<string | null>(null);
  const [savingLinks, setSavingLinks] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [linkSaved, setLinkSaved] = useState(false);
  const [effectiveTemplate, setEffectiveTemplate] = useState<CatalogTemplate | null>(null);

  // Fetch paginated library
  useEffect(() => {
    let active = true;
    adminApi
      .listMedia({
        kind: filterKind === 'ALL' ? undefined : filterKind,
        page,
        limit: PAGE_LIMIT,
      })
      .then((res) => {
        if (!active) return;
        setMediaPage(res);
        setLibraryError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setLibraryError(formatAdminMediaError(err, m.errors));
      })
      .finally(() => {
        if (active) setLibraryLoading(false);
      });
    return () => {
      active = false;
    };
  }, [filterKind, page, libraryRefreshKey, m.errors]);

  // Fetch up to 100 assets per kind for linking dropdowns
  useEffect(() => {
    let active = true;
    Promise.all([
      adminApi.listMedia({ kind: 'TEMPLATE_IMAGE', page: 1, limit: 100 }),
      adminApi.listMedia({ kind: 'COVER_IMAGE', page: 1, limit: 100 }),
      adminApi.listMedia({ kind: 'MUSIC', page: 1, limit: 100 }),
    ])
      .then(([images, covers, music]) => {
        if (!active) return;
        setAssetsByKind({
          TEMPLATE_IMAGE: images.items,
          COVER_IMAGE: covers.items,
          MUSIC: music.items,
        });
      })
      .catch(() => {
        // Non-blocking; library error banner handles auth/network errors
      });
    return () => {
      active = false;
    };
  }, [allAssetsRefreshKey]);

  // Fetch templates list once
  useEffect(() => {
    let active = true;
    templatesApi
      .list()
      .then((items) => {
        if (!active) return;
        setTemplates(items);
        if (items.length > 0) {
          setSelectedTemplateId((prev) => prev || items[0].id);
        }
      })
      .catch((err: unknown) => {
        if (!active) return;
        setLinkError(formatAdminMediaError(err, m.errors));
      });
    return () => {
      active = false;
    };
  }, [m.errors]);

  // Fetch selected template's current links
  useEffect(() => {
    if (!selectedTemplateId) return;
    let active = true;
    Promise.all([
      adminApi.getTemplateMedia(selectedTemplateId),
      templatesApi.get(selectedTemplateId),
    ])
      .then(([currentLinks, tpl]) => {
        if (!active) return;
        setLinks(currentLinks);
        setDraftPreviewId(currentLinks.previewAsset?.id ?? null);
        setDraftCoverId(currentLinks.coverAsset?.id ?? null);
        setDraftMusicId(currentLinks.musicAsset?.id ?? null);
        setEffectiveTemplate(tpl);
        setLinkError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setLinkError(formatAdminMediaError(err, m.errors));
      })
      .finally(() => {
        if (active) setLinksLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedTemplateId, m.errors]);

  const handleFilterChange = (next: FilterKind) => {
    if (next === filterKind) return;
    setFilterKind(next);
    setPage(1);
    setLibraryLoading(true);
    setLibraryError(null);
  };

  const handleTemplateChange = (nextId: string) => {
    setSelectedTemplateId(nextId);
    setLinksLoading(Boolean(nextId));
    setLinkError(null);
    setLinkSaved(false);
  };

  const handleUpload = async (e: FormEvent) => {
    e.preventDefault();
    setUploadError(null);

    const trimmedLabel = uploadLabel.trim();
    if (!trimmedLabel || trimmedLabel.length > 120) {
      setUploadError(m.upload.labelRequired);
      return;
    }
    if (!uploadFile) {
      setUploadError(m.upload.fileRequired);
      return;
    }
    const maxBytes = uploadKind === 'MUSIC' ? MAX_MUSIC_BYTES : MAX_IMAGE_BYTES;
    if (uploadFile.size > maxBytes) {
      setUploadError(m.errors.tooLarge);
      return;
    }

    setUploading(true);
    try {
      const created = await adminApi.uploadMedia(uploadKind, trimmedLabel, uploadFile);
      setLastUploaded(created);
      setUploadLabel('');
      setUploadFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      setPage(1);
      setLibraryLoading(true);
      setLibraryRefreshKey((k) => k + 1);
      setAllAssetsRefreshKey((k) => k + 1);
    } catch (err: unknown) {
      setUploadError(formatAdminMediaError(err, m.errors));
    } finally {
      setUploading(false);
    }
  };

  const handleSaveLinks = async () => {
    if (!selectedTemplateId || savingLinks) return;
    setLinkError(null);
    setLinkSaved(false);

    const payload: Record<string, string | null> = {};
    if (draftPreviewId !== (links?.previewAsset?.id ?? null)) {
      payload.previewAssetId = draftPreviewId;
    }
    if (draftCoverId !== (links?.coverAsset?.id ?? null)) {
      payload.coverAssetId = draftCoverId;
    }
    if (draftMusicId !== (links?.musicAsset?.id ?? null)) {
      payload.musicAssetId = draftMusicId;
    }

    if (Object.keys(payload).length === 0) {
      setLinkError(m.linking.noChanges);
      return;
    }

    setSavingLinks(true);
    try {
      const updated = await adminApi.updateTemplateMedia(selectedTemplateId, payload);
      setLinks(updated);
      setDraftPreviewId(updated.previewAsset?.id ?? null);
      setDraftCoverId(updated.coverAsset?.id ?? null);
      setDraftMusicId(updated.musicAsset?.id ?? null);
      const refreshedTpl = await templatesApi.get(selectedTemplateId);
      setEffectiveTemplate(refreshedTpl);
      setTemplates((prev) =>
        prev.map((item) => (item.id === refreshedTpl.id ? refreshedTpl : item)),
      );
      setLinkSaved(true);
    } catch (err: unknown) {
      setLinkError(formatAdminMediaError(err, m.errors));
    } finally {
      setSavingLinks(false);
    }
  };

  const findAsset = (kind: TemplateMediaKind, id: string | null): TemplateMediaAsset | null => {
    if (!id) return null;
    const fromList = assetsByKind[kind].find((a) => a.id === id);
    if (fromList) return fromList;
    if (kind === 'TEMPLATE_IMAGE' && links?.previewAsset?.id === id) return links.previewAsset;
    if (kind === 'COVER_IMAGE' && links?.coverAsset?.id === id) return links.coverAsset;
    if (kind === 'MUSIC' && links?.musicAsset?.id === id) return links.musicAsset;
    return null;
  };

  const slotConfigs: {
    key: 'preview' | 'cover' | 'music';
    kind: TemplateMediaKind;
    title: string;
    value: string | null;
    onChange: (next: string | null) => void;
  }[] = [
    {
      key: 'preview',
      kind: 'TEMPLATE_IMAGE',
      title: m.linking.previewSlot,
      value: draftPreviewId,
      onChange: (next) => {
        setDraftPreviewId(next);
        setLinkSaved(false);
        setLinkError(null);
      },
    },
    {
      key: 'cover',
      kind: 'COVER_IMAGE',
      title: m.linking.coverSlot,
      value: draftCoverId,
      onChange: (next) => {
        setDraftCoverId(next);
        setLinkSaved(false);
        setLinkError(null);
      },
    },
    {
      key: 'music',
      kind: 'MUSIC',
      title: m.linking.musicSlot,
      value: draftMusicId,
      onChange: (next) => {
        setDraftMusicId(next);
        setLinkSaved(false);
        setLinkError(null);
      },
    },
  ];

  return (
    <AdminLayout title={m.title} subtitle={m.subtitle}>
      {/* Section A1: Upload Form */}
      <section className="workspace-panel mb-6">
        <h2 className="mb-4 text-lg font-semibold" style={{ color: 'var(--teal)' }}>
          {m.upload.heading}
        </h2>
        <form onSubmit={handleUpload} className="grid gap-4 md:grid-cols-4 md:items-end">
          <label className="grid gap-1 text-sm">
            <span className="font-medium">{m.upload.kindLabel}</span>
            <select
              className="rounded-lg border p-2.5"
              style={{ borderColor: 'var(--border-soft)', backgroundColor: 'var(--sand-card)' }}
              value={uploadKind}
              onChange={(e) => {
                setUploadKind(e.target.value as TemplateMediaKind);
                setUploadFile(null);
                if (fileInputRef.current) fileInputRef.current.value = '';
                setUploadError(null);
              }}
              disabled={uploading}
            >
              <option value="TEMPLATE_IMAGE">{m.kinds.TEMPLATE_IMAGE}</option>
              <option value="COVER_IMAGE">{m.kinds.COVER_IMAGE}</option>
              <option value="MUSIC">{m.kinds.MUSIC}</option>
            </select>
          </label>

          <label className="grid gap-1 text-sm">
            <span className="font-medium">{m.upload.labelField}</span>
            <input
              type="text"
              className="rounded-lg border p-2.5"
              style={{ borderColor: 'var(--border-soft)', backgroundColor: 'var(--sand-card)' }}
              placeholder={m.upload.labelPlaceholder}
              value={uploadLabel}
              maxLength={120}
              onChange={(e) => {
                setUploadLabel(e.target.value);
                setUploadError(null);
              }}
              disabled={uploading}
            />
          </label>

          <label className="grid gap-1 text-sm">
            <span className="font-medium">{m.upload.fileLabel}</span>
            <input
              ref={fileInputRef}
              type="file"
              accept={
                uploadKind === 'MUSIC'
                  ? 'audio/mpeg,.mp3'
                  : 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp'
              }
              className="rounded-lg border p-2 text-sm"
              style={{ borderColor: 'var(--border-soft)', backgroundColor: 'var(--sand-card)' }}
              onChange={(e) => {
                setUploadFile(e.target.files?.[0] ?? null);
                setUploadError(null);
              }}
              disabled={uploading}
            />
          </label>

          <Btn type="submit" variant="primary" disabled={uploading}>
            {uploading ? m.upload.uploading : m.upload.submit}
          </Btn>
        </form>

        <p className="mt-2 text-xs" style={{ color: 'var(--taupe)' }}>
          {uploadKind === 'MUSIC' ? m.upload.sizeHintMusic : m.upload.sizeHintImage}
        </p>

        {uploadError && (
          <p
            role="alert"
            className="mt-3 rounded-lg px-3 py-2 text-sm font-medium"
            style={{
              backgroundColor: 'rgba(160, 83, 69, 0.1)',
              color: 'var(--clay-dark)',
              border: '1px solid rgba(160, 83, 69, 0.35)',
            }}
          >
            {uploadError}
          </p>
        )}

        {lastUploaded && (
          <div
            role="status"
            className="mt-4 grid gap-2 rounded-xl p-4"
            style={{
              backgroundColor: 'rgba(18, 54, 58, 0.06)',
              border: '1px solid rgba(18, 54, 58, 0.2)',
            }}
          >
            <p className="m-0 text-sm font-semibold" style={{ color: 'var(--teal)' }}>
              ✓ {m.upload.successHeading} {lastUploaded.label}
            </p>
            <div className="max-w-sm">
              <AssetPreview asset={lastUploaded} height={140} />
            </div>
          </div>
        )}
      </section>

      {/* Section A2: Central Media Library Grid */}
      <section className="workspace-panel mb-6" aria-busy={libraryLoading}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="m-0 text-lg font-semibold" style={{ color: 'var(--teal)' }}>
            {m.library.heading}
          </h2>
          <div className="flex flex-wrap gap-2" role="group" aria-label={m.library.heading}>
            {(['ALL', 'TEMPLATE_IMAGE', 'COVER_IMAGE', 'MUSIC'] as FilterKind[]).map((kind) => (
              <button
                key={kind}
                type="button"
                aria-pressed={filterKind === kind}
                onClick={() => handleFilterChange(kind)}
                className="rounded-full px-3 py-1.5 text-xs font-semibold transition-colors"
                style={{
                  backgroundColor: filterKind === kind ? 'var(--teal)' : 'var(--ivory)',
                  color: filterKind === kind ? 'var(--ivory)' : 'var(--teal)',
                  border: '1px solid var(--border-soft)',
                }}
              >
                {m.kinds[kind]}
              </button>
            ))}
          </div>
        </div>

        {libraryError ? (
          <div className="admin-data-state admin-data-state--error" role="alert">
            <p>{libraryError}</p>
            <button
              type="button"
              className="workspace-action"
              onClick={() => {
                setLibraryLoading(true);
                setLibraryError(null);
                setLibraryRefreshKey((k) => k + 1);
              }}
            >
              {isAr ? 'إعادة المحاولة' : 'Try again'}
            </button>
          </div>
        ) : libraryLoading ? (
          <p role="status" className="py-8 text-center text-sm" style={{ color: 'var(--taupe)' }}>
            {m.library.loading}
          </p>
        ) : !mediaPage || mediaPage.items.length === 0 ? (
          <p className="py-8 text-center text-sm" style={{ color: 'var(--taupe)' }}>
            {m.library.empty}
          </p>
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {mediaPage.items.map((asset) => (
                <article
                  key={asset.id}
                  className="grid gap-2 rounded-xl p-3"
                  style={{
                    backgroundColor: 'var(--sand-card)',
                    border: '1px solid var(--border-soft)',
                  }}
                >
                  <AssetPreview asset={asset} height={150} />
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="m-0 text-sm font-semibold" style={{ color: 'var(--ink)' }}>
                      {asset.label}
                    </h3>
                    <span
                      className="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold"
                      style={{ backgroundColor: 'var(--ivory)', color: 'var(--teal)' }}
                    >
                      {m.kinds[asset.kind]}
                    </span>
                  </div>
                  <p className="m-0 text-xs" style={{ color: 'var(--taupe)' }}>
                    {formatBytes(asset.sizeBytes)} ·{' '}
                    {new Date(asset.createdAt).toLocaleDateString(isAr ? 'ar-JO' : 'en-US')}
                  </p>
                </article>
              ))}
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs" style={{ color: 'var(--taupe)' }}>
                {m.library.pageOf
                  .replace('{page}', String(mediaPage.page))
                  .replace('{total}', String(mediaPage.total))}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  className="workspace-button"
                  disabled={page <= 1 || libraryLoading}
                  onClick={() => {
                    setLibraryLoading(true);
                    setPage((p) => Math.max(1, p - 1));
                  }}
                >
                  {m.library.previous}
                </button>
                <button
                  type="button"
                  className="workspace-button"
                  disabled={!mediaPage.hasMore || libraryLoading}
                  onClick={() => {
                    setLibraryLoading(true);
                    setPage((p) => p + 1);
                  }}
                >
                  {m.library.next}
                </button>
              </div>
            </div>
          </>
        )}
      </section>

      {/* Section B: Template Media Linking */}
      <section className="workspace-panel" aria-busy={linksLoading || savingLinks}>
        <h2 className="mb-1 text-lg font-semibold" style={{ color: 'var(--teal)' }}>
          {m.linking.heading}
        </h2>
        <p className="mb-4 text-sm" style={{ color: 'var(--taupe)' }}>
          {m.linking.subtitle}
        </p>

        <label className="mb-5 grid max-w-md gap-1 text-sm">
          <span className="font-medium">{m.linking.selectTemplate}</span>
          <select
            className="rounded-lg border p-2.5"
            style={{ borderColor: 'var(--border-soft)', backgroundColor: 'var(--sand-card)' }}
            value={selectedTemplateId}
            onChange={(e) => handleTemplateChange(e.target.value)}
            disabled={templates.length === 0 || savingLinks}
          >
            {templates.map((tpl) => (
              <option key={tpl.id} value={tpl.id}>
                {isAr ? tpl.nameAr : tpl.nameEn} ({tpl.category})
              </option>
            ))}
          </select>
        </label>

        {linkError && (
          <p
            role="alert"
            className="mb-4 rounded-lg px-3 py-2 text-sm font-medium"
            style={{
              backgroundColor: 'rgba(160, 83, 69, 0.1)',
              color: 'var(--clay-dark)',
              border: '1px solid rgba(160, 83, 69, 0.35)',
            }}
          >
            {linkError}
          </p>
        )}

        {linkSaved && (
          <p
            role="status"
            className="mb-4 rounded-lg px-3 py-2 text-sm font-medium"
            style={{
              backgroundColor: 'rgba(18, 54, 58, 0.08)',
              color: 'var(--teal)',
              border: '1px solid rgba(18, 54, 58, 0.2)',
            }}
          >
            ✓ {m.linking.savedSuccess}
          </p>
        )}

        {linksLoading ? (
          <p role="status" className="py-6 text-sm" style={{ color: 'var(--taupe)' }}>
            {m.linking.loadingLinks}
          </p>
        ) : (
          selectedTemplateId && (
            <>
              <div className="grid gap-4 md:grid-cols-3">
                {slotConfigs.map((slot) => {
                  const selectedAsset = findAsset(slot.kind, slot.value);
                  const options = assetsByKind[slot.kind];
                  return (
                    <div
                      key={slot.key}
                      className="grid gap-3 rounded-xl p-4"
                      style={{
                        backgroundColor: 'var(--ivory)',
                        border: '1px solid var(--border-soft)',
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="m-0 text-sm font-semibold" style={{ color: 'var(--teal)' }}>
                          {slot.title}
                        </h3>
                        {slot.value && (
                          <button
                            type="button"
                            className="text-xs font-semibold underline"
                            style={{ color: 'var(--clay-dark)' }}
                            onClick={() => slot.onChange(null)}
                            disabled={savingLinks}
                          >
                            {m.linking.unlink}
                          </button>
                        )}
                      </div>

                      {selectedAsset ? (
                        <AssetPreview asset={selectedAsset} height={140} />
                      ) : (
                        <div
                          className="flex items-center justify-center rounded-lg p-4 text-xs"
                          style={{
                            border: '1px dashed var(--border-soft)',
                            color: 'var(--taupe)',
                            minHeight: slot.kind === 'MUSIC' ? '64px' : '140px',
                          }}
                        >
                          {m.linking.noneOption}
                        </div>
                      )}

                      <select
                        className="rounded-lg border p-2 text-sm"
                        style={{
                          borderColor: 'var(--border-soft)',
                          backgroundColor: 'var(--sand-card)',
                        }}
                        aria-label={slot.title}
                        value={slot.value ?? ''}
                        onChange={(e) => slot.onChange(e.target.value || null)}
                        disabled={savingLinks}
                      >
                        <option value="">{m.linking.noneOption}</option>
                        {options.map((asset) => (
                          <option key={asset.id} value={asset.id}>
                            {asset.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  );
                })}
              </div>

              <div className="mt-5 flex flex-wrap items-center gap-3">
                <Btn
                  type="button"
                  variant="primary"
                  disabled={savingLinks}
                  onClick={() => void handleSaveLinks()}
                >
                  {savingLinks ? m.linking.saving : m.linking.saveButton}
                </Btn>
              </div>

              {effectiveTemplate && (
                <div
                  className="mt-5 grid gap-1 rounded-lg p-3 text-xs"
                  style={{
                    backgroundColor: 'var(--ivory-pale)',
                    border: '1px solid var(--border-soft)',
                    color: 'var(--taupe)',
                  }}
                >
                  <strong style={{ color: 'var(--teal)' }}>
                    {m.linking.effectiveSummary}
                  </strong>
                  <span>previewImageUrl: {effectiveTemplate.previewImageUrl ?? 'null'}</span>
                  <span>defaultCoverUrl: {effectiveTemplate.defaultCoverUrl ?? 'null'}</span>
                  <span>defaultMusicUrl: {effectiveTemplate.defaultMusicUrl ?? 'null'}</span>
                </div>
              )}
            </>
          )
        )}
      </section>
    </AdminLayout>
  );
}
