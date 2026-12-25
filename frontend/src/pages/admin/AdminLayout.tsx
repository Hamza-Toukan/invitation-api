import React, { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useLang } from '../../i18n/LanguageContext';
import { useAuth } from '../../context/AuthContext';
import { BrandLogo } from '../../components/BrandLogo';
import { LangSwitch } from '../../components/LangSwitch';
import '../../styles/workspace.css';

const UsersIcon = () => (
  <svg
    width="20"
    height="20"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <circle cx="9" cy="8" r="3.4" />
    <path d="M3.5 20a5.5 5.5 0 0 1 11 0" />
    <path d="M16 5.2a3.4 3.4 0 0 1 0 6.6M17.5 20a5.5 5.5 0 0 0-3-4.9" />
  </svg>
);

const CalendarIcon = () => (
  <svg
    width="20"
    height="20"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <rect x="4" y="5.5" width="16" height="15" rx="2.2" />
    <path d="M4 9.5h16M8 3.5v4M16 3.5v4" />
  </svg>
);

const MessageIcon = () => (
  <svg
    width="20"
    height="20"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H9l-4 4V6Z" />
    <path d="M8 9h8M8 12h5" />
  </svg>
);

const CreditCardIcon = () => (
  <svg
    width="20"
    height="20"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <rect x="2" y="5" width="20" height="14" rx="2" />
    <line x1="2" y1="10" x2="22" y2="10" />
  </svg>
);

const MediaIcon = () => (
  <svg
    width="20"
    height="20"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <circle cx="8.5" cy="9.5" r="1.5" />
    <path d="m21 15-4.5-4.5L7 20" />
  </svg>
);

const LogoutIcon = () => (
  <svg
    width="18"
    height="18"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M15 5h3a1.5 1.5 0 0 1 1.5 1.5v11A1.5 1.5 0 0 1 18 19h-3" />
    <path d="M10 12h9M16 8.5 19.5 12 16 15.5" />
  </svg>
);

interface AdminLayoutProps {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}

export function AdminLayout({ title, subtitle, children }: AdminLayoutProps) {
  const { t, lang } = useLang();
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [collapsed, setCollapsed] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const drawerRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 901px)');
    const onDesktopChange = (event: MediaQueryListEvent) => {
      if (event.matches) setMenuOpen(false);
    };
    desktop.addEventListener('change', onDesktopChange);
    return () => desktop.removeEventListener('change', onDesktopChange);
  }, []);

  useEffect(() => {
    const dialog = drawerRef.current;
    if (!dialog) return;
    if (menuOpen && !dialog.open) dialog.showModal();
    if (!menuOpen && dialog.open) dialog.close();
    if (!menuOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [menuOpen]);

  const navLinks = [
    {
      to: '/admin/orders',
      label: t.admin.nav.orders,
      icon: <CreditCardIcon />,
    },
    { to: '/admin/clients', label: t.admin.nav.clients, icon: <UsersIcon /> },
    { to: '/admin/guests', label: t.admin.nav.guests, icon: <CalendarIcon /> },
    {
      to: '/admin/messages',
      label: t.admin.nav.messages,
      icon: <MessageIcon />,
    },
    {
      to: '/admin/media',
      label: t.admin.nav.media,
      icon: <MediaIcon />,
    },
  ];

  const renderNavigation = (compact = false) => (
    <nav aria-label={t.admin.nav.adminLabel} className="workspace-nav">
      {navLinks.map((link) => (
        <NavLink
          key={link.to}
          to={link.to}
          onClick={() => setMenuOpen(false)}
          aria-label={link.label}
          title={compact ? link.label : undefined}
          className={({ isActive }) =>
            `workspace-nav__link${isActive ? ' is-active' : ''}`
          }
        >
          <span aria-hidden="true">{link.icon}</span>
          {!compact && <span>{link.label}</span>}
        </NavLink>
      ))}
    </nav>
  );

  const renderFooter = (compact = false) => (
    <div className="workspace-sidebar__footer">
      {!compact && <LangSwitch />}
      <button
        type="button"
        className="workspace-logout"
        aria-label={t.admin.nav.logout}
        title={compact ? t.admin.nav.logout : undefined}
        onClick={() => {
          logout();
          navigate('/login');
        }}
      >
        <span aria-hidden="true">
          <LogoutIcon />
        </span>
        {!compact && <span>{t.admin.nav.logout}</span>}
      </button>
    </div>
  );

  return (
    <div className="workspace-admin-shell" data-collapsed={collapsed}>
      <a href="#workspace-main" className="skip-link">
        {lang === 'ar' ? 'انتقل إلى المحتوى' : 'Skip to content'}
      </a>
      <aside className="workspace-sidebar">
        <div className="workspace-sidebar__brand">
          <Link to="/" aria-label={t.admin.nav.brandHome}>
            <BrandLogo variant={collapsed ? 'monogram' : 'wordmark'} />
          </Link>
          <button
            type="button"
            className="workspace-icon-button"
            onClick={() => setCollapsed(!collapsed)}
            aria-label={collapsed ? t.admin.nav.expand : t.admin.nav.collapse}
            aria-expanded={!collapsed}
          >
            <span aria-hidden="true">⇄</span>
          </button>
        </div>
        {!collapsed && (
          <span className="workspace-overline">{t.admin.nav.adminLabel}</span>
        )}
        {renderNavigation(collapsed)}
        {renderFooter(collapsed)}
      </aside>

      <dialog
        ref={drawerRef}
        id="workspace-mobile-nav"
        className="workspace-drawer"
        aria-label={t.admin.nav.adminLabel}
        onClose={() => setMenuOpen(false)}
        onClick={(e) => {
          if (e.target === e.currentTarget) setMenuOpen(false);
        }}
      >
        <div className="workspace-drawer__inner">
          <div className="workspace-sidebar__brand">
            <Link to="/" aria-label={t.admin.nav.brandHome}>
              <BrandLogo />
            </Link>
            <button
              type="button"
              className="workspace-icon-button"
              onClick={() => setMenuOpen(false)}
              aria-label={t.admin.nav.closeMenu}
            >
              ×
            </button>
          </div>
          <span className="workspace-overline">{t.admin.nav.adminLabel}</span>
          {renderNavigation()}
          {renderFooter()}
        </div>
      </dialog>

      <div className="workspace-content">
        <header className="workspace-topbar">
          <button
            type="button"
            className="workspace-icon-button workspace-menu-toggle"
            aria-label={t.admin.nav.openMenu}
            aria-expanded={menuOpen}
            aria-controls="workspace-mobile-nav"
            onClick={() => setMenuOpen(true)}
          >
            <svg
              aria-hidden="true"
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
            >
              <path d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>
          <div className="workspace-topbar__heading">
            <span className="workspace-overline">
              MIRA / {t.admin.nav.adminLabel}
            </span>
            <h1>{title}</h1>
            <p>{subtitle}</p>
          </div>
          <div className="workspace-profile">
            <span className="workspace-avatar" aria-hidden="true">
              {user?.name ? user.name.slice(0, 2).toUpperCase() : 'MI'}
            </span>
            <div>
              <strong>
                {user?.name || (lang === 'ar' ? 'إدارة ميرا' : 'Mira team')}
              </strong>
              <span>{t.admin.nav.adminLabel}</span>
            </div>
          </div>
        </header>
        <main id="workspace-main" className="workspace-main" tabIndex={-1}>
          {children}
        </main>
      </div>
    </div>
  );
}
