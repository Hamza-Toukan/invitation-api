import { useState, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { BrandLogo } from './BrandLogo';
import { Btn } from './Btn';
import { LangSwitch } from './LangSwitch';
import { useLang } from '../i18n/LanguageContext';
import { useDialog } from '../hooks/useDialog';
import { WHATSAPP_URL as WHATSAPP } from '../config/brand';
const MenuIcon = () => (
  <svg
    width="22"
    height="22"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M4 7h16M4 12h16M4 17h16" />
  </svg>
);
const CloseIcon = () => (
  <svg
    width="22"
    height="22"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M6 6l12 12M18 6L6 18" />
  </svg>
);

export function Header() {
  const { t, lang } = useLang();
  const navigate = useNavigate();
  const { pathname, hash } = useLocation();
  const [scrolled, setScrolled] = useState(false);
  const [activeSection, setActiveSection] = useState('home');
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useDialog({
    open: menuOpen,
    onClose: () => setMenuOpen(false),
  });

  const navItems = [
    { id: 'home', label: t.nav.home },
    { id: 'features', label: t.nav.features },
    { id: 'how', label: t.nav.how },
    { id: 'templates', label: t.nav.templates },
    { id: 'pricing', label: t.nav.pricing },
    { id: 'faq', label: t.nav.faq },
  ];

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 24);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 1120px)');
    const closeOnDesktop = () => {
      if (desktop.matches) setMenuOpen(false);
    };
    desktop.addEventListener('change', closeOnDesktop);
    return () => desktop.removeEventListener('change', closeOnDesktop);
  }, []);

  useEffect(() => {
    if (pathname !== '/' || !('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries)
          if (entry.isIntersecting) setActiveSection(entry.target.id);
      },
      { rootMargin: '-15% 0px -65% 0px' },
    );
    ['home', 'features', 'how', 'templates', 'pricing', 'faq'].forEach((id) => {
      const target = document.getElementById(id);
      if (target) observer.observe(target);
    });
    return () => observer.disconnect();
  }, [pathname]);

  const scrollTo = (id: string) => {
    setMenuOpen(false);
    if (id === 'home' && pathname === '/') {
      window.scrollTo({
        top: 0,
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
          ? 'instant'
          : 'smooth',
      });
    }
    if (pathname === '/' && hash === `#${id}`) {
      const target = document.getElementById(id);
      requestAnimationFrame(() => {
        target?.setAttribute('tabindex', '-1');
        target?.focus({ preventScroll: true });
        target?.scrollIntoView({
          block: 'start',
          behavior: window.matchMedia('(prefers-reduced-motion: reduce)')
            .matches
            ? 'instant'
            : 'smooth',
        });
      });
      return;
    }
    navigate(id === 'home' ? '/' : `/#${id}`);
  };

  const isActive = (id: string) => pathname === '/' && activeSection === id;

  return (
    <header className={`header${scrolled ? ' is-scrolled' : ''}`}>
      <div className="header__inner container">
        <a
          href="/"
          className="header__brand"
          onClick={(e) => {
            e.preventDefault();
            scrollTo('home');
          }}
          aria-label={`${t.brand.name} ${t.brand.by}`}
        >
          <BrandLogo />
        </a>

        <nav
          className="header__nav"
          aria-label={lang === 'ar' ? 'التنقل الرئيسي' : 'Primary navigation'}
        >
          <ul>
            {navItems.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  className={`header__link${isActive(item.id) ? ' is-active' : ''}`}
                  aria-current={isActive(item.id) ? 'page' : undefined}
                  onClick={() => scrollTo(item.id)}
                >
                  {item.label}
                </button>
              </li>
            ))}
          </ul>
        </nav>

        <div className="header__actions">
          <LangSwitch className="header__lang" />
          <Btn to="/login" variant="ghost" className="header__login">
            {t.nav.login}
          </Btn>
          <Btn to="/signup" variant="secondary" className="header__login">
            {t.nav.signup}
          </Btn>
          <Btn
            href={WHATSAPP}
            target="_blank"
            rel="noreferrer noopener"
            variant="primary"
            className="header__cta"
          >
            {t.nav.cta}
          </Btn>
          <button
            type="button"
            className="header__burger"
            aria-expanded={menuOpen}
            aria-controls="mobile-menu"
            aria-label={menuOpen ? t.nav.closeMenu : t.nav.openMenu}
            onClick={() => setMenuOpen((o) => !o)}
          >
            {menuOpen ? <CloseIcon /> : <MenuIcon />}
          </button>
        </div>
      </div>

      {/* Mobile Menu */}
      <div
        id="mobile-menu"
        ref={menuRef}
        className={`mobile-menu${menuOpen ? ' is-open' : ''}`}
        hidden={!menuOpen}
        role="dialog"
        aria-modal={menuOpen ? true : undefined}
        aria-label={lang === 'ar' ? 'القائمة الرئيسية' : 'Main menu'}
        tabIndex={-1}
      >
        <div className="mobile-menu__head">
          <span className="eyebrow">
            {lang === 'ar' ? 'أهلاً بك في ميرا' : 'Welcome to Mira'}
          </span>
          <button
            type="button"
            className="mobile-menu__close"
            aria-label={t.nav.closeMenu}
            onClick={() => setMenuOpen(false)}
          >
            <CloseIcon />
          </button>
        </div>
        <nav
          aria-label={lang === 'ar' ? 'التنقل عبر الجوال' : 'Mobile navigation'}
          className="mobile-menu__nav"
        >
          <ul>
            {navItems.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  className="mobile-menu__link"
                  onClick={() => scrollTo(item.id)}
                >
                  {item.label}
                </button>
              </li>
            ))}
          </ul>
        </nav>
        <div className="mobile-menu__actions">
          <Btn to="/login" variant="secondary" size="lg">
            {t.nav.login}
          </Btn>
          <Btn to="/signup" variant="secondary" size="lg" onClick={() => setMenuOpen(false)}>
            {t.nav.signup}
          </Btn>
          <Btn
            href={WHATSAPP}
            target="_blank"
            rel="noreferrer noopener"
            variant="primary"
            size="lg"
          >
            {t.nav.cta}
          </Btn>
        </div>
        <LangSwitch className="mobile-menu__lang" />
      </div>

      {menuOpen && (
        <button
          type="button"
          className="mobile-menu__scrim"
          aria-hidden="true"
          tabIndex={-1}
          onClick={() => setMenuOpen(false)}
        />
      )}
    </header>
  );
}
