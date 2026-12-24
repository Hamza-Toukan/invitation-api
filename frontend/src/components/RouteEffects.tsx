import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useLang } from '../i18n/LanguageContext';

/** Native anchors remain useful across lazy-loaded routes and language changes. */
export function RouteEffects() {
  const { pathname, hash } = useLocation();
  const { t } = useLang();

  useEffect(() => {
    document.title = t.meta.title;
  }, [t, pathname]);

  useEffect(() => {
    if (!hash) window.scrollTo({ top: 0, behavior: 'instant' });
    let observer: MutationObserver | undefined;
    const revealTarget = () => {
      let target: HTMLElement | null;
      try {
        target = hash
          ? document.getElementById(decodeURIComponent(hash.slice(1)))
          : document.querySelector('main');
      } catch {
        return false;
      }
      if (
        !target ||
        target.closest('[hidden], [inert]') ||
        target.getClientRects().length === 0
      )
        return false;
      target.setAttribute('tabindex', '-1');
      target.focus({ preventScroll: true });
      if (hash) target.scrollIntoView({ block: 'start', behavior: 'instant' });
      return true;
    };
    if (!revealTarget()) {
      observer = new MutationObserver(() => {
        if (revealTarget()) observer?.disconnect();
      });
      observer.observe(document.getElementById('root')!, {
        childList: true,
        subtree: true,
      });
    }
    return () => observer?.disconnect();
  }, [pathname, hash]);

  return null;
}
