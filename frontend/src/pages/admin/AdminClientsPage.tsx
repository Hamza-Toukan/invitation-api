import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLang } from '../../i18n/LanguageContext';
import { AdminLayout } from './AdminLayout';
import { adminApi } from '../../services/api/admin.api';
import type { ClientOverview } from '../../services/types';
import '../../styles/admin-data.css';

export function AdminClientsPage() {
  const { t, lang } = useLang();
  const navigate = useNavigate();
  const [clients, setClients] = useState<ClientOverview[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    adminApi
      .getClients()
      .then((data) => {
        if (active) setClients(Array.isArray(data) ? data : []);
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
    setError(false);
    setLoading(true);
    setAttempt((a) => a + 1);
  };
  const totalGuests = clients.reduce((acc, c) => acc + c.totalGuests, 0);
  const totalConfirmed = clients.reduce((acc, c) => acc + c.confirmedGuests, 0);
  const statuses = {
    PUBLISHED: lang === 'ar' ? 'منشورة' : 'Published',
    DRAFT: lang === 'ar' ? 'مسودة' : 'Draft',
    EXPIRED: lang === 'ar' ? 'منتهية' : 'Expired',
  };

  return (
    <AdminLayout
      title={t.admin.clientsTitle}
      subtitle={t.admin.clientsSubtitle}
    >
      <div
        className="workspace-metrics"
        aria-label={lang === 'ar' ? 'ملخص العملاء' : 'Client overview'}
      >
        {[
          { label: t.admin.totalClients, value: clients.length },
          {
            label: t.admin.publishedEvents,
            value: clients.filter((c) => c.status === 'PUBLISHED').length,
          },
          { label: t.admin.totalGuestsAcross, value: totalGuests },
          { label: t.dashboard.confirmed, value: totalConfirmed },
        ].map((card) => (
          <div className="workspace-metric" key={card.label}>
            <span>{card.label}</span>
            <strong>
              {loading || error
                ? '—'
                : card.value.toLocaleString(lang === 'ar' ? 'ar-JO' : 'en-US')}
            </strong>
          </div>
        ))}
      </div>

      <section className="workspace-panel" aria-busy={loading}>
        {error ? (
          <div
            className="admin-data-state admin-data-state--error"
            role="alert"
          >
            <h2>
              {lang === 'ar'
                ? 'تعذّر تحميل العملاء'
                : 'We couldn’t load your clients'}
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
              {lang === 'ar' ? 'جارٍ تحميل العملاء…' : 'Loading your clients…'}
            </p>
          </div>
        ) : clients.length === 0 ? (
          <div className="admin-data-state">
            <span className="admin-data-state__mark" aria-hidden="true">
              ◇
            </span>
            <h2>
              {lang === 'ar'
                ? 'لا توجد دعوات للعملاء بعد'
                : 'No client invitations yet'}
            </h2>
            <p>
              {lang === 'ar'
                ? 'ستظهر بيانات المضيفين والمناسبات هنا عند إنشاء الدعوات.'
                : 'Hosts and events will appear here when invitations are created.'}
            </p>
          </div>
        ) : (
          <div
            className="workspace-table-scroll"
            tabIndex={0}
            role="region"
            aria-label={
              lang === 'ar'
                ? 'جدول العملاء، قابل للتمرير أفقياً'
                : 'Clients table, scroll horizontally for more columns'
            }
          >
            <table className="workspace-table admin-clients-table">
              <caption className="sr-only">
                {lang === 'ar'
                  ? 'دعوات العملاء وتواريخ المناسبات وحالة تأكيد الحضور'
                  : 'Client invitations, event dates, and RSVP progress'}
              </caption>
              <thead>
                <tr>
                  <th scope="col">{t.admin.colClientName}</th>
                  <th scope="col">{t.admin.colEventTitle}</th>
                  <th scope="col">{t.admin.colEventDate}</th>
                  <th scope="col">{t.admin.colTemplate}</th>
                  <th scope="col">{t.admin.colRsvpProgress}</th>
                  <th scope="col">{t.admin.colStatus}</th>
                  <th scope="col">{t.admin.colManage}</th>
                </tr>
              </thead>
              <tbody>
                {clients.map((c) => {
                  const progress = c.totalGuests
                    ? Math.min(
                        100,
                        Math.max(
                          0,
                          Math.round((c.confirmedGuests / c.totalGuests) * 100),
                        ),
                      )
                    : 0;
                  return (
                    <tr key={c.id}>
                      <th scope="row">
                        <span className="admin-clients-name">{c.name}</span>
                        <bdi dir="ltr" className="admin-clients-contact">
                          {c.phoneNumber}
                        </bdi>
                      </th>
                      <td>{c.eventTitle}</td>
                      <td>
                        <time dateTime={c.eventDate}>
                          {new Date(c.eventDate).toLocaleDateString(
                            lang === 'ar' ? 'ar-JO' : 'en-US',
                            { month: 'short', day: 'numeric', year: 'numeric' },
                          )}
                        </time>
                      </td>
                      <td>
                        <span className="admin-clients-template">
                          {c.templateName}
                        </span>
                      </td>
                      <td>
                        <div className="admin-clients-progress">
                          <progress
                            value={progress}
                            max={100}
                            aria-label={`${c.name}: ${t.dashboard.confirmed}`}
                          />
                          <span>
                            {c.confirmedGuests}/{c.totalGuests}
                          </span>
                        </div>
                      </td>
                      <td>
                        <span
                          className={`admin-data-badge admin-data-badge--${c.status === 'PUBLISHED' ? 'accepted' : c.status === 'EXPIRED' ? 'declined' : 'pending'}`}
                        >
                          {statuses[c.status] || c.status}
                        </span>
                      </td>
                      <td>
                        <button
                          className="admin-data-button admin-data-button--quiet"
                          type="button"
                          onClick={() => navigate('/dashboard')}
                        >
                          {t.admin.viewDashboard}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </AdminLayout>
  );
}
