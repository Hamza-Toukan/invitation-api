import { useCallback, useEffect, useState } from 'react';
import { ApiError, apiClient, unwrapData } from '../services/api/client';

interface Asset {
  revision: number;
  draftUrl: string | null;
  draftTrackId?: string | null;
}

interface Gallery {
  revision: number;
  limit: number | null;
  draft: { id: string; imageUrl: string; order?: number }[];
}

interface Track {
  id: string;
  title: string;
  category?: string;
  previewUrl?: string;
  file_url?: string;
}

interface MediaErrorState {
  message: string;
  isConflict: boolean;
}

async function read<T>(path: string): Promise<T> {
  return unwrapData<T>(await apiClient.get(path));
}

function formatMediaError(err: unknown, ar: boolean): MediaErrorState {
  if (err instanceof ApiError) {
    switch (err.statusCode) {
      case 409:
        return {
          isConflict: true,
          message: ar
            ? 'تغيّرت حالة المسودة منذ آخر تحميل. أعد التحميل للمتابعة.'
            : 'Draft media changed since last load. Reload to get the latest revision.',
        };
      case 413:
        return {
          isConflict: false,
          message: ar
            ? 'حجم الملف يتجاوز الحد المسموح به.'
            : 'File exceeds the maximum allowed size.',
        };
      case 415:
        return {
          isConflict: false,
          message: ar
            ? 'صيغة الملف غير مدعومة. استخدم JPEG/PNG/WebP للصور أو MP3 للصوت.'
            : 'Unsupported file format. Use JPEG, PNG, or WebP for images, or MP3 for audio.',
        };
      case 503:
        return {
          isConflict: false,
          message: ar
            ? 'خدمة تخزين الوسائط غير متاحة حاليًا. حاول لاحقًا.'
            : 'Media storage is currently unavailable. Please try again later.',
        };
      default:
        return { isConflict: false, message: err.message };
    }
  }
  return {
    isConflict: false,
    message: err instanceof Error ? err.message : String(err),
  };
}

export function DraftMedia({ eventId, ar }: { eventId: string; ar: boolean }) {
  const base = '/events/' + encodeURIComponent(eventId) + '/design/';
  const [cover, setCover] = useState<Asset>();
  const [music, setMusic] = useState<Asset>();
  const [gallery, setGallery] = useState<Gallery>();
  const [tracks, setTracks] = useState<Track[]>([]);
  const [previewTrackId, setPreviewTrackId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MediaErrorState | null>(null);

  const load = useCallback(async () => {
    const [c, m, g, t] = await Promise.all([
      read<Asset>(base + 'cover'),
      read<Asset>(base + 'music'),
      read<Gallery>(base + 'gallery'),
      read<Track[]>('/audio-library'),
    ]);
    setCover(c);
    setMusic(m);
    setGallery(g);
    setTracks(Array.isArray(t) ? t : []);
  }, [base]);

  useEffect(() => {
    load().catch((e: unknown) => setError(formatMediaError(e, ar)));
  }, [load, ar]);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      await load();
    } catch (e: unknown) {
      setError(formatMediaError(e, ar));
    } finally {
      setBusy(false);
    }
  }

  function uploader(label: string, path: string, method: 'PUT' | 'POST', audio = false) {
    return (
      <label className="grid gap-1">
        {label}
        <input
          type="file"
          accept={audio ? 'audio/mpeg,.mp3' : 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp'}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (!file) return;
            if (file.size > (audio ? 8 : 5) * 1024 * 1024) {
              setError({
                isConflict: false,
                message: ar
                  ? 'حجم الملف يتجاوز الحد المسموح به.'
                  : 'File exceeds the maximum allowed size.',
              });
              return;
            }
            void run(() => apiClient.uploadRaw(base + path, file, method));
          }}
        />
      </label>
    );
  }

  const previewTrack = previewTrackId
    ? tracks.find((t) => t.id === previewTrackId)
    : undefined;
  const previewTrackUrl = previewTrack?.previewUrl || previewTrack?.file_url || null;

  return (
    <fieldset disabled={busy} className="my-5 grid gap-4 border-t pt-4">
      <legend>
        {ar
          ? 'وسائط المسودة · تُحفظ عند التعديل'
          : 'Draft media · changes save immediately'}
      </legend>

      {error && (
        <div role="alert" className="grid gap-2 rounded border border-red-300 bg-red-50 p-3 text-sm text-red-800">
          <p>{error.message}</p>
          <div>
            <button
              type="button"
              className="underline font-medium"
              onClick={() => void run(async () => {})}
            >
              {error.isConflict
                ? ar
                  ? 'إعادة تحميل أحدث نسخة'
                  : 'Reload latest revision'
                : ar
                  ? 'إعادة تحميل'
                  : 'Reload'}
            </button>
          </div>
        </div>
      )}

      {cover && (
        <div className="grid gap-2">
          {cover.draftUrl && (
            <img
              src={cover.draftUrl}
              className="max-h-40 rounded object-cover"
              alt={ar ? 'الغلاف' : 'Cover'}
            />
          )}
          {uploader(
            ar ? 'صورة الغلاف (5 MB)' : 'Cover image (5 MB)',
            'cover?expectedRevision=' + cover.revision,
            'PUT',
          )}
        </div>
      )}

      {gallery && (
        <div className="grid gap-2">
          <p>
            {ar ? 'معرض الصور' : 'Gallery'} (
            {gallery.limit === null
              ? gallery.draft.length
              : `${gallery.draft.length}/${gallery.limit}`}
            )
          </p>
          {gallery.draft.map((image, i) => (
            <div key={image.id} className="flex items-center gap-3">
              <img
                src={image.imageUrl}
                className="h-16 w-16 rounded object-cover"
                alt={String(i + 1)}
              />
              {[-1, 1].map((step) => (
                <button
                  type="button"
                  key={step}
                  disabled={!gallery.draft[i + step]}
                  aria-label={
                    (ar ? 'تحريك الصورة ' : 'Move image ') +
                    (i + 1) +
                    (step < 0 ? ' ↑' : ' ↓')
                  }
                  onClick={() => {
                    const ids = gallery.draft.map((p) => p.id);
                    [ids[i], ids[i + step]] = [ids[i + step], ids[i]];
                    void run(() =>
                      apiClient.put(base + 'gallery/order', {
                        expectedRevision: gallery.revision,
                        imageIds: ids,
                      }),
                    );
                  }}
                >
                  {step < 0 ? '↑' : '↓'}
                </button>
              ))}
              <button
                type="button"
                onClick={() =>
                  void run(() =>
                    apiClient.delete(
                      base +
                        'gallery/images/' +
                        image.id +
                        '?expectedRevision=' +
                        gallery.revision,
                    ),
                  )
                }
              >
                {ar ? 'حذف' : 'Remove'}
              </button>
            </div>
          ))}
          {(gallery.limit === null || gallery.draft.length < gallery.limit) &&
            uploader(
              ar ? 'إضافة صورة (5 MB)' : 'Add image (5 MB)',
              'gallery/upload?expectedRevision=' + gallery.revision,
              'POST',
            )}
        </div>
      )}

      {music && (
        <div className="grid gap-3">
          {music.draftUrl && (
            <div className="grid gap-1">
              <span className="text-sm font-medium">
                {ar ? 'معاينة موسيقى المسودة' : 'Draft music preview'}
              </span>
              <audio
                key={music.draftUrl}
                controls
                preload="none"
                src={music.draftUrl}
                className="w-full"
              />
            </div>
          )}

          <label className="grid gap-1">
            {ar ? 'موسيقى الدعوة' : 'Invitation music'}
            <select
              className="rounded border p-2"
              value={music.draftTrackId ?? (music.draftUrl ? 'custom' : '')}
              onChange={(e) => {
                const trackId = e.target.value || null;
                void run(() =>
                  apiClient.put(base + 'music', {
                    expectedRevision: music.revision,
                    trackId,
                  }),
                );
              }}
            >
              <option value="">{ar ? 'بدون موسيقى' : 'No music'}</option>
              {music.draftUrl && !music.draftTrackId && (
                <option value="custom" disabled>
                  {ar ? 'ملف مخصص' : 'Custom audio'}
                </option>
              )}
              {tracks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </select>
          </label>

          {tracks.some((t) => t.previewUrl || t.file_url) && (
            <div className="grid gap-2 rounded border p-3 text-sm">
              <p className="font-medium">
                {ar ? 'استمع قبل الاختيار' : 'Preview library tracks before selecting'}
              </p>
              <div className="flex flex-wrap gap-2">
                {tracks
                  .filter((t) => t.previewUrl || t.file_url)
                  .map((t) => {
                    const isPreviewing = previewTrackId === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        className="rounded border px-2 py-1"
                        aria-pressed={isPreviewing}
                        onClick={() => setPreviewTrackId(isPreviewing ? null : t.id)}
                      >
                        {isPreviewing ? '■ ' : '▶ '}
                        {t.title}
                      </button>
                    );
                  })}
              </div>
              {previewTrack && previewTrackUrl && (
                <div className="grid gap-1 pt-1">
                  <div className="flex items-center justify-between gap-2">
                    <span>
                      {ar ? 'معاينة:' : 'Previewing:'} {previewTrack.title}
                    </span>
                    <button
                      type="button"
                      className="underline"
                      onClick={() => setPreviewTrackId(null)}
                    >
                      {ar ? 'إغلاق' : 'Close'}
                    </button>
                  </div>
                  <audio
                    key={previewTrackUrl}
                    controls
                    autoPlay
                    src={previewTrackUrl}
                    className="w-full"
                  />
                </div>
              )}
            </div>
          )}

          {uploader(
            ar ? 'رفع MP3 (8 MB)' : 'Upload MP3 (8 MB)',
            'music/upload?expectedRevision=' + music.revision,
            'PUT',
            true,
          )}
        </div>
      )}
    </fieldset>
  );
}
