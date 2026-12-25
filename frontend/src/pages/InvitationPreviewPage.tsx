import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { InvitationDesignView } from '../components/InvitationDesignView';
import { LangSwitch } from '../components/LangSwitch';
import { Btn } from '../components/Btn';
import { useLang } from '../i18n/LanguageContext';
import { ApiError } from '../services/api/client';
import { designApi, type PreviewEvent } from '../services/api/design.api';

interface PublishErrorState {
  message: string;
  isConflict?: boolean;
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

export function InvitationPreviewPage() {
  const { token, eventId } = useParams();
  return <InvitationPreview key={eventId ?? token} token={token} eventId={eventId} />;
}

function InvitationPreview({ token, eventId }: { token?: string; eventId?: string }) {
  const { lang, t } = useLang();
  const ar = lang === 'ar';
  const fp = t.fullPreview;

  const [event, setEvent] = useState<PreviewEvent>();
  const [previewVersion, setPreviewVersion] = useState<string | null>(null);
  const [canPublish, setCanPublish] = useState(false);
  const [publishedVersion, setPublishedVersion] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [reloading, setReloading] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [publishError, setPublishError] = useState<PublishErrorState | null>(null);

  useEffect(() => {
    if (!eventId && !token) return;
    let active = true;
    if (eventId) {
      designApi
        .openFullPreview(eventId)
        .then((res) => {
          if (!active) return;
          setEvent(res.event);
          setPreviewVersion(res.previewVersion);
          setCanPublish(Boolean(res.canPublish));
          setPublishError(null);
        })
        .catch(() => {
          if (active) setFailed(true);
        });
    } else if (token) {
      designApi
        .openPreview(token)
        .then((preview) => {
          if (!active) return;
          setEvent(preview);
          setPreviewVersion(null);
          setCanPublish(false);
        })
        .catch(() => {
          if (active) setFailed(true);
        });
    }
    return () => {
      active = false;
    };
  }, [token, eventId]);

  const handleReload = async () => {
    if (!eventId || reloading) return;
    setReloading(true);
    setPublishError(null);
    try {
      const res = await designApi.openFullPreview(eventId);
      setEvent(res.event);
      setPreviewVersion(res.previewVersion);
      setCanPublish(Boolean(res.canPublish));
      setPublishedVersion((current) =>
        current && current === res.previewVersion ? current : null,
      );
    } catch (err: unknown) {
      if (err instanceof ApiError && err.statusCode === 401) {
        setPublishError({ message: fp.errors.unauthorized });
      } else {
        setPublishError({
          message: err instanceof Error && err.message ? err.message : fp.errors.unknown,
        });
      }
    } finally {
      setReloading(false);
    }
  };

  const handlePublish = async () => {
    if (!eventId || !previewVersion || !canPublish || publishing) return;
    setPublishing(true);
    setPublishError(null);
    try {
      const result = await designApi.publishAll(eventId, previewVersion);
      setPublishedVersion(result.previewVersion);
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        const code = getApiErrorCode(err.details);
        if (err.statusCode === 409 && code === 'INVITATION_PREVIEW_CONFLICT') {
          setPublishError({ isConflict: true, message: fp.errors.conflict });
        } else if (err.statusCode === 409) {
          setPublishError({ message: err.message || fp.errors.notPublished });
        } else if (err.statusCode === 400 && code === 'PLAN_GALLERY_LIMIT_EXCEEDED') {
          setPublishError({ message: fp.errors.galleryLimit });
        } else if (err.statusCode === 403) {
          setPublishError({ message: fp.errors.planFeature });
        } else if (err.statusCode === 401) {
          setPublishError({ message: fp.errors.unauthorized });
        } else {
          setPublishError({ message: err.message || fp.errors.unknown });
        }
      } else {
        setPublishError({
          message: err instanceof Error && err.message ? err.message : fp.errors.unknown,
        });
      }
    } finally {
      setPublishing(false);
    }
  };

  if (failed || (!token && !eventId)) {
    return (
      <main className="p-8" role="alert">
        {eventId
          ? ar
            ? 'تعذر تحميل المسودة. تأكد أنك مسجل الدخول بحساب المضيف.'
            : 'Unable to load the draft. Check that you are signed in as the host.'
          : ar
            ? 'رابط المعاينة غير متاح. اطلب رابطًا جديدًا من المضيف.'
            : 'This preview is unavailable. Ask the host for a new link.'}
      </main>
    );
  }

  if (!event) {
    return (
      <main className="p-8" role="status">
        {ar ? 'جارٍ تحميل المعاينة…' : 'Loading preview…'}
      </main>
    );
  }

  const isCurrentPublished = Boolean(publishedVersion && publishedVersion === previewVersion);

  return (
    <main
      className="min-h-screen px-5 py-8 text-center"
      style={{
        backgroundColor: event.design?.backgroundColor,
        color: event.design?.textColor,
        fontFamily: event.design ? `${event.design.font.toLowerCase()}, serif` : undefined,
      }}
    >
      <div className="mx-auto max-w-2xl">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            {eventId && (
              <Link
                to="/dashboard"
                className="text-sm font-semibold underline underline-offset-4"
                style={{ color: 'var(--teal)' }}
              >
                {fp.backToDashboard}
              </Link>
            )}
            <span
              className="rounded-full px-3 py-1 text-xs font-semibold"
              style={{
                backgroundColor: 'var(--ivory)',
                border: '1px solid var(--border-soft)',
                color: 'var(--teal)',
              }}
            >
              {eventId ? fp.hostBadge : fp.tokenBadge}
            </span>
          </div>
          <LangSwitch />
        </div>

        {eventId && (
          <section
            aria-label={fp.hostBadge}
            className="mb-6 grid gap-3 rounded-xl p-4 text-start"
            style={{
              backgroundColor: 'var(--ivory)',
              border: '1px solid var(--border-soft)',
              color: 'var(--ink)',
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              {canPublish ? (
                <>
                  <p className="m-0 text-sm" style={{ color: 'var(--taupe)' }}>
                    {ar
                      ? 'راجع تفاصيل الدعوة ثم انشرها دفعة واحدة على روابط الضيوف.'
                      : 'Review the complete draft below, then publish all changes to guest links.'}
                  </p>
                  <Btn
                    type="button"
                    variant="primary"
                    disabled={publishing || reloading || isCurrentPublished}
                    onClick={() => void handlePublish()}
                  >
                    {publishing
                      ? fp.publishing
                      : isCurrentPublished
                        ? fp.publishedBadge
                        : fp.publishAction}
                  </Btn>
                </>
              ) : (
                <p className="m-0 text-sm" style={{ color: 'var(--taupe)' }}>
                  {fp.cannotPublishHint}
                </p>
              )}
            </div>

            {isCurrentPublished && (
              <p
                role="status"
                className="m-0 rounded-lg px-3 py-2 text-sm font-medium"
                style={{
                  backgroundColor: 'rgba(18, 54, 58, 0.08)',
                  color: 'var(--teal)',
                  border: '1px solid rgba(18, 54, 58, 0.2)',
                }}
              >
                ✓ {fp.publishSuccess}
              </p>
            )}

            {publishError && (
              <div
                role="alert"
                className="grid gap-2 rounded-lg px-3 py-2 text-sm"
                style={{
                  backgroundColor: 'rgba(160, 83, 69, 0.1)',
                  color: 'var(--clay-dark)',
                  border: '1px solid rgba(160, 83, 69, 0.35)',
                }}
              >
                <p className="m-0 font-medium">{publishError.message}</p>
                {publishError.isConflict && (
                  <div>
                    <button
                      type="button"
                      className="font-bold underline underline-offset-2"
                      style={{ color: 'var(--teal)' }}
                      disabled={reloading}
                      onClick={() => void handleReload()}
                    >
                      {reloading ? fp.reloading : fp.reloadPreview}
                    </button>
                  </div>
                )}
              </div>
            )}
          </section>
        )}

        <InvitationDesignView event={event} />
        {event.musicUrl && (
          <audio className="mx-auto mt-4" controls preload="none" src={event.musicUrl} />
        )}
      </div>
    </main>
  );
}
