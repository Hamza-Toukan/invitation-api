import { useEffect, useRef, useState } from 'react';
import { useLang } from '../i18n/LanguageContext';

/** Download the showcase only near the viewport; user motion choices take priority. */
export function InvitationFilm() {
  const { lang, t } = useLang();
  const videoRef = useRef<HTMLVideoElement>(null);
  const userPaused = useRef(false);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const connection = (
      navigator as Navigator & { connection?: { saveData?: boolean } }
    ).connection;
    let inView = false;
    const sync = () => {
      if (
        !inView ||
        reduced.matches ||
        connection?.saveData ||
        userPaused.current
      ) {
        video.pause();
        return;
      }
      if (!video.getAttribute('src')) video.src = '/intro.mp4';
      void video.play().catch(() => {});
    };
    if (!('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver(
      (entries) => {
        inView = entries.some((entry) => entry.isIntersecting);
        sync();
      },
      { threshold: 0.15 },
    );
    observer.observe(video);
    reduced.addEventListener('change', sync);
    return () => {
      observer.disconnect();
      reduced.removeEventListener('change', sync);
      video.pause();
    };
  }, []);

  const toggle = () => {
    const video = videoRef.current;
    if (!video) return;
    if (playing) {
      userPaused.current = true;
      video.pause();
    } else {
      userPaused.current = false;
      if (!video.getAttribute('src')) video.src = '/intro.mp4';
      void video.play().catch(() => {});
    }
  };

  return (
    <div className="invitation-film">
      <div className="mockup mockup--phone mockup--photo">
        <video
          ref={videoRef}
          className="mockup__photo"
          poster="/phone2-poster.webp"
          aria-label={t.experience.heading}
          muted
          loop
          playsInline
          preload="none"
          width="288"
          height="592"
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
        />
      </div>
      <button
        type="button"
        className="film-toggle"
        onClick={toggle}
        aria-pressed={playing}
      >
        <span aria-hidden="true">{playing ? 'Ⅱ' : '▷'}</span>
        {lang === 'ar'
          ? playing
            ? 'إيقاف المعاينة مؤقتاً'
            : 'تشغيل المعاينة'
          : playing
            ? 'Pause preview'
            : 'Play preview'}
      </button>
    </div>
  );
}
