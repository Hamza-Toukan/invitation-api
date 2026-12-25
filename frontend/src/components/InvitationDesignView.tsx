import type { ReactNode } from 'react';
import type { PreviewEvent } from '../services/api/design.api';
import { useLang } from '../i18n/LanguageContext';

export function InvitationDesignView({ event, rsvp }: { event: PreviewEvent; rsvp?: ReactNode }) {
  const {lang} = useLang();
  const ar = lang === 'ar';
  const { design } = event;
  const date = new Date(event.date).toLocaleString(lang, { dateStyle: 'long', timeStyle: 'short' });
  const sections = design?.sections ?? ['COVER', 'EVENT_DETAILS', 'GALLERY'];
  const coverUrl = event.coverImageUrl ?? event.template?.previewImageUrl ?? null;
  const sectionContent = {
    COUNTDOWN: <p>{Math.max(0, Math.ceil((Date.parse(event.date) - Date.now()) / 86400000))} {ar ? 'يوم حتى المناسبة' : 'days until the event'}</p>,
    RSVP: rsvp ?? <p>{ar ? 'تأكيد الحضور متاح للضيوف بعد النشر' : 'Guests can RSVP after publication'}</p>,
    COVER: <>
      {coverUrl && <img className="mx-auto mb-6 max-h-96 w-full rounded object-cover" src={coverUrl} alt="" />}
      <h1 className="text-4xl font-semibold">{design?.heading ?? event.title}</h1>
    </>,
    WELCOME: design?.welcomeMessage && <p>{design.welcomeMessage}</p>,
    ENGAGEMENT_ANNOUNCEMENT: design?.announcementText && <p>{design.announcementText}</p>,
    GRADUATION_ACHIEVEMENT: design?.achievementText && <p>{design.achievementText}</p>,
    EVENT_DETAILS: <><p>{date}</p><p>{event.locationName}</p>{event.locationUrl && /^https?:\/\//i.test(event.locationUrl) && <a href={event.locationUrl} target="_blank" rel="noreferrer">{ar ? "فتح الخريطة" : "Open map"}</a>}</>,
    GALLERY: event.gallery.length > 0 && <div className="grid gap-3 sm:grid-cols-2">
      {event.gallery.map((photo) => <img key={photo.id} className="w-full rounded" src={photo.imageUrl} alt="" loading="lazy" />)}
    </div>,
  };

  return <div className="px-4 py-6 text-center" style={{backgroundColor:design?.backgroundColor, color:design?.textColor, fontFamily:design?.font}}>
      {sections.map((section) => {
        const content = sectionContent[section as keyof typeof sectionContent];
        return content ? <div key={section} className="my-6 whitespace-pre-wrap" style={{
          borderBottom: section === 'COVER' && design ? `1px solid ${design.primaryColor}` : undefined,
          paddingBottom: section === 'COVER' ? '1.5rem' : undefined,
        }}>{content}</div> : null;
      })}
      {design?.closingText && <p className="mt-8 whitespace-pre-wrap">{design.closingText}</p>}
  </div>;
}
