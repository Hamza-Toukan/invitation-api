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

  const { design } = event;
  const date = new Date(event.date).toLocaleString(lang, { dateStyle: 'long', timeStyle: 'short' });
  const sections = design?.sections ?? ['COVER', 'EVENT_DETAILS', 'GALLERY'];
  const sectionContent = {
    COVER: <>
      {event.coverImageUrl && <img className="mx-auto mb-6 max-h-96 w-full rounded object-cover" src={event.coverImageUrl} alt="" />}
      <h1 className="text-4xl font-semibold">{design?.heading ?? event.title}</h1>
    </>,
    WELCOME: design?.welcomeMessage && <p>{design.welcomeMessage}</p>,
    ENGAGEMENT_ANNOUNCEMENT: design?.announcementText && <p>{design.announcementText}</p>,
    GRADUATION_ACHIEVEMENT: design?.achievementText && <p>{design.achievementText}</p>,
    EVENT_DETAILS: <><p>{date}</p>{event.locationName && <p>{event.locationName}</p>}</>,
    GALLERY: event.gallery.length > 0 && <div className="grid gap-3 sm:grid-cols-2">
      {event.gallery.map((photo) => <img key={photo.id} className="w-full rounded" src={photo.imageUrl} alt="" loading="lazy" />)}
    </div>,
  };

  return <main className="min-h-screen px-5 py-8 text-center" style={{
    backgroundColor: design?.backgroundColor,
    color: design?.textColor,
    fontFamily: design ? `${design.font.toLowerCase()}, serif` : undefined,
  }}>
    <div className="mx-auto max-w-2xl">
      <div className="mb-9 flex items-center justify-between gap-3">
        <p className="text-sm">{ar ? 'معاينة قبل الدفع' : 'Preview before payment'}</p>
        <LangSwitch />
      </div>
      {sections.map((section) => {
        const content = sectionContent[section as keyof typeof sectionContent];
        return content ? <div key={section} className="my-6 whitespace-pre-wrap" style={{
          borderBottom: section === 'COVER' && design ? `1px solid ${design.primaryColor}` : undefined,
          paddingBottom: section === 'COVER' ? '1.5rem' : undefined,
        }}>{content}</div> : null;
      })}
      {design?.closingText && <p className="mt-8 whitespace-pre-wrap">{design.closingText}</p>}
    </div>
  </main>;
}
