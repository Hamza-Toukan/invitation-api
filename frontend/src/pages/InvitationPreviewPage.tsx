import { InvitationDesignView } from '../components/InvitationDesignView';
import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useLang } from '../i18n/LanguageContext';
import { designApi, type PreviewEvent } from '../services/api/design.api';
import { LangSwitch } from '../components/LangSwitch';

export function InvitationPreviewPage() {
  const { token, eventId } = useParams();
  return <InvitationPreview key={eventId ?? token} token={token} eventId={eventId} />;
}

function InvitationPreview({ token, eventId }: { token?: string; eventId?: string }) {
  const { lang } = useLang();
  const ar = lang === 'ar';
  const [event, setEvent] = useState<PreviewEvent>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!eventId && !token) return;
    let active = true;
    const previewRequest = eventId ? designApi.openHostPreview(eventId) : designApi.openPreview(token!);
    previewRequest
      .then((preview) => { if (active) setEvent(preview); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [token, eventId]);

  if (failed || (!token && !eventId)) return <main className="p-8" role="alert">
    {eventId
      ? (ar ? 'تعذر تحميل المسودة. تأكد أنك مسجل الدخول بحساب المضيف.' : 'Unable to load the draft. Check that you are signed in as the host.')
      : (ar ? 'رابط المعاينة غير متاح. اطلب رابطًا جديدًا من المضيف.' : 'This preview is unavailable. Ask the host for a new link.')}
  </main>;
  if (!event) return <main className="p-8" role="status">{ar ? 'جارٍ تحميل المعاينة…' : 'Loading preview…'}</main>;

  return <main className="min-h-screen px-5 py-8 text-center" style={{
    backgroundColor: event.design?.backgroundColor,
    color: event.design?.textColor,
    fontFamily: event.design ? `${event.design.font.toLowerCase()}, serif` : undefined,
  }}>
    <div className="mx-auto max-w-2xl">
      <div className="mb-9 flex items-center justify-between gap-3">
        <p className="text-sm">{ar ? 'معاينة قبل الدفع' : 'Preview before payment'}</p>
        <LangSwitch />
      </div>
      <InvitationDesignView event={event} />
      {event.musicUrl && <audio className="mx-auto mt-4" controls preload="none" src={event.musicUrl} />}
    </div>
  </main>;
}
