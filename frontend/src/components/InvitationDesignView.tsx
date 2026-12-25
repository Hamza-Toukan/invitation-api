import { useState, type ReactNode } from 'react';
import type { PreviewEvent, TemplateOrnament } from '../services/api/design.api';
import { useLang } from '../i18n/LanguageContext';
import { formatEventDateTime } from '../utils/eventTime';

function CoverOrnament({ ornament, color }: { ornament?: TemplateOrnament; color?: string }) {
  if (!ornament || ornament === 'NONE') return null;

  const accent = color || 'currentColor';
  if (ornament === 'BOTANICAL') {
    return (
      <div className="my-2 flex items-center justify-center gap-2 text-xs tracking-widest opacity-80" aria-hidden="true" style={{ color: accent }}>
        <span className="h-px w-8" style={{ backgroundColor: accent }} />
        <span>❧</span>
        <span className="h-px w-8" style={{ backgroundColor: accent }} />
      </div>
    );
  }
  if (ornament === 'GEOMETRIC') {
    return (
      <div className="my-2 flex items-center justify-center gap-2 text-xs opacity-80" aria-hidden="true" style={{ color: accent }}>
        <span className="h-px w-10" style={{ backgroundColor: accent }} />
        <span>◆</span>
        <span className="h-px w-10" style={{ backgroundColor: accent }} />
      </div>
    );
  }
  // CLASSIC
  return (
    <div className="my-2 flex items-center justify-center gap-2 text-xs opacity-80" aria-hidden="true" style={{ color: accent }}>
      <span className="h-px w-8" style={{ backgroundColor: accent }} />
      <span>✦</span>
      <span className="h-px w-8" style={{ backgroundColor: accent }} />
    </div>
  );
}

export function InvitationDesignView({ event, rsvp }: { event: PreviewEvent; rsvp?: ReactNode }) {
  const { lang } = useLang();
  const ar = lang === 'ar';
  const { design } = event;
  const [nowMs] = useState(() => Date.now());

  const formattedDate = formatEventDateTime(
    event.date,
    event.timeZone,
    ar ? 'ar-JO' : 'en-US',
  );
  const parsedDateMs = event.date ? Date.parse(event.date) : Number.NaN;
  const hasValidDate = Number.isFinite(parsedDateMs);
  const hasValidLocation = Boolean(
    event.locationName || (event.locationUrl && /^https?:\/\//i.test(event.locationUrl)),
  );

  const sections = design?.sections ?? ['COVER', 'EVENT_DETAILS', 'GALLERY'];
  const coverUrl = event.coverImageUrl ?? event.template?.previewImageUrl ?? null;

  const presentation = design?.presentation;
  const coverLayout = presentation?.coverLayout ?? 'FRAMED';
  const coverOverlay = presentation?.coverOverlay ?? 'NONE';
  const imageFocusClass =
    presentation?.imageFocus === 'TOP'
      ? 'object-top'
      : presentation?.imageFocus === 'BOTTOM'
        ? 'object-bottom'
        : 'object-center';
  const ornament = presentation?.ornament ?? 'NONE';
  const heading = design?.heading ?? event.title;

  const renderCover = () => {
    if (coverLayout === 'FULL_BLEED' && coverUrl) {
      const isLightOverlay = coverOverlay === 'LIGHT';
      const overlayBg = isLightOverlay ? 'rgba(255, 255, 255, 0.72)' : 'rgba(11, 34, 37, 0.5)';
      const overlayTextColor = isLightOverlay ? '#1c1f24' : '#ffffff';
      return (
        <div className="relative overflow-hidden rounded-xl" style={{ minHeight: '22rem' }}>
          <img
            className={`h-full w-full object-cover ${imageFocusClass}`}
            style={{ position: 'absolute', inset: 0, height: '100%', width: '100%' }}
            src={coverUrl}
            alt=""
          />
          <div
            className="relative flex min-h-[22rem] flex-col items-center justify-center px-6 py-12"
            style={{ backgroundColor: overlayBg, color: overlayTextColor }}
          >
            <CoverOrnament ornament={ornament} color={overlayTextColor} />
            <h1 className="text-4xl font-semibold">{heading}</h1>
          </div>
        </div>
      );
    }

    if (coverLayout === 'EDITORIAL_SPLIT' && coverUrl) {
      return (
        <div className="grid items-center gap-6 sm:grid-cols-2">
          <div className="overflow-hidden rounded-xl">
            <img
              className={`h-72 w-full object-cover sm:h-80 ${imageFocusClass}`}
              src={coverUrl}
              alt=""
            />
          </div>
          <div className="flex flex-col items-center justify-center px-2">
            <CoverOrnament ornament={ornament} color={design?.primaryColor} />
            <h1 className="text-3xl font-semibold sm:text-4xl">{heading}</h1>
          </div>
        </div>
      );
    }

    if (coverLayout === 'ARCH' && coverUrl) {
      return (
        <>
          <div
            className="mx-auto mb-6 max-w-sm overflow-hidden"
            style={{
              borderTopLeftRadius: '9999px',
              borderTopRightRadius: '9999px',
              borderBottomLeftRadius: '0.75rem',
              borderBottomRightRadius: '0.75rem',
              border: design?.primaryColor ? `1px solid ${design.primaryColor}` : undefined,
            }}
          >
            <img
              className={`h-80 w-full object-cover ${imageFocusClass}`}
              src={coverUrl}
              alt=""
            />
          </div>
          <CoverOrnament ornament={ornament} color={design?.primaryColor} />
          <h1 className="text-4xl font-semibold">{heading}</h1>
        </>
      );
    }

    // FRAMED (and fallback when presentation is omitted)
    return (
      <>
        {coverUrl && (
          <div
            className="mx-auto mb-6 max-w-lg rounded-xl p-2"
            style={
              design?.primaryColor
                ? { border: `1px solid ${design.primaryColor}` }
                : undefined
            }
          >
            <img
              className={`max-h-96 w-full rounded-lg object-cover ${imageFocusClass}`}
              src={coverUrl}
              alt=""
            />
          </div>
        )}
        <CoverOrnament ornament={ornament} color={design?.primaryColor} />
        <h1 className="text-4xl font-semibold">{heading}</h1>
      </>
    );
  };

  const sectionContent = {
    COUNTDOWN: hasValidDate ? (
      <p>
        {Math.max(0, Math.ceil((parsedDateMs - nowMs) / 86400000))}{' '}
        {ar ? 'يوم حتى المناسبة' : 'days until the event'}
      </p>
    ) : null,
    RSVP: rsvp ?? (
      <p>{ar ? 'تأكيد الحضور متاح للضيوف بعد النشر' : 'Guests can RSVP after publication'}</p>
    ),
    COVER: renderCover(),
    WELCOME: design?.welcomeMessage ? <p>{design.welcomeMessage}</p> : null,
    ENGAGEMENT_ANNOUNCEMENT: design?.announcementText ? <p>{design.announcementText}</p> : null,
    GRADUATION_ACHIEVEMENT: design?.achievementText ? <p>{design.achievementText}</p> : null,
    EVENT_DETAILS:
      formattedDate || hasValidLocation ? (
        <>
          {formattedDate && <p>{formattedDate}</p>}
          {event.locationName && <p>{event.locationName}</p>}
          {event.locationUrl && /^https?:\/\//i.test(event.locationUrl) && (
            <a href={event.locationUrl} target="_blank" rel="noreferrer" className="underline">
              {ar ? 'فتح الخريطة' : 'Open map'}
            </a>
          )}
        </>
      ) : null,
    GALLERY:
      event.gallery.length > 0 ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {event.gallery.map((photo) => (
            <img key={photo.id} className="w-full rounded" src={photo.imageUrl} alt="" loading="lazy" />
          ))}
        </div>
      ) : null,
  };

  return (
    <div
      className="px-4 py-6 text-center"
      style={{
        backgroundColor: design?.backgroundColor,
        color: design?.textColor,
        fontFamily: design?.font,
      }}
    >
      {sections.map((section) => {
        const content = sectionContent[section as keyof typeof sectionContent];
        return content ? (
          <div
            key={section}
            className="my-6 whitespace-pre-wrap"
            style={{
              borderBottom:
                section === 'COVER' && design ? `1px solid ${design.primaryColor}` : undefined,
              paddingBottom: section === 'COVER' ? '1.5rem' : undefined,
            }}
          >
            {content}
          </div>
        ) : null;
      })}
      {design?.closingText && <p className="mt-8 whitespace-pre-wrap">{design.closingText}</p>}
    </div>
  );
}
