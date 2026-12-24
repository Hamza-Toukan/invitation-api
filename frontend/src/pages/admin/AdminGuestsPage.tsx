import { useState, useEffect, useMemo } from 'react';
import { useLang } from '../../i18n/LanguageContext';
import { AdminLayout } from './AdminLayout';
import { eventsService } from '../../services/eventsService';
import type { Guest } from '../../services/types';
import '../../styles/admin-data.css';

export function AdminGuestsPage() {
  const { t, lang } = useLang();
  const [guests, setGuests] = useState<Guest[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    eventsService
      .getGuests()
      .then((data) => {
        if (active) setGuests(Array.isArray(data) ? data : []);
      })
      .catch(() => {
        if (active) setError(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [attempt]);

  const retry = () => {
    setLoading(true);
    setError(false);
    setAttempt((a) => a + 1);
  };

  const filtered = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return guests.filter(
      (g) =>
        !query ||
        g.guest_name.toLocaleLowerCase().includes(query) ||
        g.phone_number?.includes(query),
    );
  }, [guests, search]);
  const statuses = {
    ACCEPTED: t.dashboard.confirmed,
    DECLINED: t.dashboard.declined,
    PENDING: t.dashboard.pending,
  };

  return (
    <AdminLayout
      title={t.admin.nav.guests}
      subtitle={
        lang === 'ar'
          ? 'تابع ردود الضيوف وحالة الوصول عبر جميع المناسبات.'
          : 'Keep track of guest responses and arrivals across every event.'
      }
    >
      <section className="admin-data-panel" aria-busy={loading}>
        <div className="admin-data-toolbar">
          <div className="admin-data-search">
            <label htmlFor="admin-guest-search">
              {lang === 'ar' ? 'البحث في الضيوف' : 'Find a guest'}
            </label>
            <div className="admin-data-search__control">
              <svg
                aria-hidden="true"
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
              >
                <circle cx="10.5" cy="10.5" r="6.5" />
                <path d="m16 16 4.5 4.5" />
              </svg>
              <input
                id="admin-guest-search"
                type="search"
                placeholder={t.dashboard.searchGuests}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-describedby="admin-guest-count"
              />
            </div>
          </div>
          <p id="admin-guest-count" className="admin-data-count" role="status">
            {lang === 'ar'
              ? `${filtered.length} من ${guests.length} ضيف`
              : `${filtered.length} of ${guests.length} guests`}
          </p>
        </div>
        {error ? (
          <div
            className="admin-data-state admin-data-state--error"
            role="alert"
          >
            <h2>
              {lang === 'ar'
                ? 'تعذّر تحميل قائمة الضيوف'
                : 'We couldn’t load your guests'}
            </h2>
            <p>
              {lang === 'ar'
                ? 'يرجى المحاولة مرة أخرى.'
                : 'Please try again in a moment.'}
            </p>
            <button className="admin-data-button" type="button" onClick={retry}>
              {lang === 'ar' ? 'إعادة المحاولة' : 'Try again'}
            </button>
          </div>
        ) : loading ? (
          <div className="admin-data-state" role="status">
            <span className="admin-data-loading" aria-hidden="true" />
            <p>
              {lang === 'ar' ? 'جارٍ تحميل الضيوف…' : 'Loading your guests…'}
            </p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="admin-data-state">
            <span className="admin-data-state__mark" aria-hidden="true">
              ◇
            </span>
            <h2>
              {search
                ? t.dashboard.noGuestsFound
                : lang === 'ar'
                  ? 'قائمة الضيوف تبدأ هنا'
                  : 'Your guest list starts here'}
            </h2>
            <p>
              {search
                ? lang === 'ar'
                  ? 'جرّب اسماً أو رقم هاتف آخر.'
                  : 'Try another name or phone number.'
                : lang === 'ar'
                  ? 'سيظهر الضيوف هنا عند إضافتهم إلى المناسبات.'
                  : 'Guests will appear here when they are added to an event.'}
            </p>
            {search && (
              <button
                className="admin-data-button"
                type="button"
                onClick={() => setSearch('')}
              >
                {lang === 'ar' ? 'مسح البحث' : 'Clear search'}
              </button>
            )}
          </div>
        ) : (
          <div className="admin-data-table-wrap">
            <table className="admin-data-table">
              <caption className="sr-only">
                {lang === 'ar'
                  ? 'الضيوف وتفاصيل تأكيد الحضور والوصول'
                  : 'Guests, RSVP details, and check-in status'}
              </caption>
              <thead>
                <tr>
                  <th scope="col">{t.dashboard.colGuest}</th>
                  <th scope="col">{t.dashboard.colPhone}</th>
                  <th scope="col">{t.dashboard.colCompanions}</th>
                  <th scope="col">{t.dashboard.colStatus}</th>
                  <th scope="col">{t.dashboard.colCheckedIn}</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((g) => (
                  <tr key={g.id}>
                    <th scope="row" data-label={t.dashboard.colGuest}>
                      {g.guest_name}
                    </th>
                    <td data-label={t.dashboard.colPhone}>
                      <bdi className="admin-data-phone" dir="ltr">
                        {g.phone_number || '—'}
                      </bdi>
                    </td>
                    <td data-label={t.dashboard.colCompanions}>
                      +{g.companions_confirmed || 0}
                    </td>
                    <td data-label={t.dashboard.colStatus}>
                      <span
                        className={`admin-data-badge admin-data-badge--${g.status.toLowerCase()}`}
                      >
                        {statuses[g.status] || g.status}
                      </span>
                    </td>
                    <td data-label={t.dashboard.colCheckedIn}>
                      <span
                        className={
                          g.checked_in
                            ? 'admin-data-checkin'
                            : 'admin-data-muted'
                        }
                      >
                        {g.checked_in
                          ? `✓ ${t.dashboard.checkedIn}`
                          : lang === 'ar'
                            ? 'لم يصل بعد'
                            : 'Not yet'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </AdminLayout>
  );
}
