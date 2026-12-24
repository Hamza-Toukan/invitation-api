import { useLang } from '../i18n/LanguageContext';
import { Btn } from '../components/Btn';
import { BrandLogo } from '../components/BrandLogo';
import { Botanical } from '../components/Botanical';
import { useEffect } from 'react';
import '../styles/journeys.css';

export function NotFoundPage() {
  const { t, lang } = useLang();
  const isAr = lang === 'ar';
  useEffect(() => {
    document.title = isAr
      ? 'الصفحة غير موجودة — ميرا'
      : 'Page not found — Mira';
  }, [isAr]);
  return (
    <main className="journey-not-found">
      <Botanical variant="corner" />
      <BrandLogo />
      <span className="journey-not-found__code" aria-hidden="true">
        404
      </span>
      <h1>
        {isAr ? 'يبدو أن الطريق تغيّر' : 'This page took a different path'}
      </h1>
      <p>
        {isAr
          ? 'لم نتمكن من العثور على هذه الصفحة. لنعد إلى بداية حكايتكم.'
          : 'We couldn’t find this page. Let’s get you back to the start of something special.'}
      </p>
      <div className="journey-not-found__actions">
        <Btn to="/" variant="primary" size="lg">
          {t.nav.home}
        </Btn>
        <Btn to="/templates" variant="secondary" size="lg">
          {t.nav.templates}
        </Btn>
      </div>
    </main>
  );
}
