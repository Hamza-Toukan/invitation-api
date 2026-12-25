import { useState, useEffect, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLang } from '../../i18n/LanguageContext';
import { useAuth } from '../../context/AuthContext';
import { AdminLayout } from './AdminLayout';
import { ApiError } from '../../services/api/client';
import {
  adminApi,
  type AdminPaginationMeta,
  type AdminUserRecord,
} from '../../services/api/admin.api';
import type { ClientOverview, UserRole } from '../../services/types';
import '../../styles/admin-data.css';

const USERS_PAGE_LIMIT = 15;

function getApiErrorCode(details: unknown): string | undefined {
  if (!details || typeof details !== 'object') return undefined;
  const obj = details as Record<string, unknown>;
  if (typeof obj.error === 'string') return obj.error;
  if (obj.details && typeof obj.details === 'object') {
    const inner = obj.details as Record<string, unknown>;
    if (typeof inner.error === 'string') return inner.error;
  }
  return undefined;
}

export function AdminClientsPage() {
  const { t, lang } = useLang();
  const { user: currentUser, isSuperAdmin, refreshMe } = useAuth();
  const navigate = useNavigate();
  const uT = t.admin.users;

  // Clients overview state
  const [clients, setClients] = useState<ClientOverview[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  // Platform users & roles state
  const [users, setUsers] = useState<AdminUserRecord[]>([]);
  const [usersMeta, setUsersMeta] = useState<AdminPaginationMeta>({
    total: 0,
    page: 1,
    limit: USERS_PAGE_LIMIT,
    totalPages: 1,
  });
  const [usersLoading, setUsersLoading] = useState(true);
  const [usersError, setUsersError] = useState<string | null>(null);
  const [userSearchInput, setUserSearchInput] = useState('');
  const [appliedUserSearch, setAppliedUserSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'' | UserRole>('');
  const [usersPage, setUsersPage] = useState(1);
  const [usersRefreshKey, setUsersRefreshKey] = useState(0);
  const [draftRoles, setDraftRoles] = useState<Record<string, UserRole>>({});
  const [savingUserId, setSavingUserId] = useState<string | null>(null);
  const [roleNotice, setRoleNotice] = useState<{
    message: string;
    isError?: boolean;
    isConflict?: boolean;
  } | null>(null);

  // Sync current user role from GET /auth/me on mount
  useEffect(() => {
    void refreshMe().catch(() => {});
  }, [refreshMe]);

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

  useEffect(() => {
    let active = true;
    adminApi
      .listUsers({
        search: appliedUserSearch || undefined,
        role: roleFilter || undefined,
        page: usersPage,
        limit: USERS_PAGE_LIMIT,
      })
      .then((res) => {
        if (!active) return;
        setUsers(res.data);
        setUsersMeta(res.meta);
        setUsersError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setUsersError(
          err instanceof Error && err.message ? err.message : uT.errors.loadFailed,
        );
      })
      .finally(() => {
        if (active) setUsersLoading(false);
      });
    return () => {
      active = false;
    };
  }, [appliedUserSearch, roleFilter, usersPage, usersRefreshKey, uT.errors.loadFailed]);

  const retry = () => {
    setError(false);
    setLoading(true);
    setAttempt((a) => a + 1);
  };

  const reloadUsers = () => {
    setUsersLoading(true);
    setUsersError(null);
    setRoleNotice(null);
    setDraftRoles({});
    setUsersRefreshKey((k) => k + 1);
  };

  const handleUserSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    setAppliedUserSearch(userSearchInput.trim());
    setUsersPage(1);
    setUsersLoading(true);
  };

  const handleUpdateRole = async (target: AdminUserRecord) => {
    const nextRole = draftRoles[target.id] ?? target.role;
    if (nextRole === target.role || savingUserId) return;

    setSavingUserId(target.id);
    setRoleNotice(null);
    try {
      const updated = await adminApi.updateUserRole(target.id, nextRole);
      const savedRole = (updated?.role || nextRole) as UserRole;
      setUsers((prev) =>
        prev.map((item) =>
          item.id === target.id ? { ...item, role: savedRole } : item,
        ),
      );
      setDraftRoles((prev) => {
        const next = { ...prev };
        delete next[target.id];
        return next;
      });
      setRoleNotice({
        message: uT.roleUpdated.replace('{role}', uT.roles[savedRole] || savedRole),
      });

      if (target.id === currentUser?.id) {
        const refreshed = await refreshMe().catch(() => null);
        if (refreshed?.role === 'HOST') {
          navigate('/dashboard', { replace: true });
        }
      }
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        const code = getApiErrorCode(err.details);
        if (err.statusCode === 403) {
          setRoleNotice({ message: uT.errors.forbidden, isError: true });
          void refreshMe().catch(() => {});
        } else if (err.statusCode === 409 && code === 'LAST_SUPER_ADMIN_REQUIRED') {
          setRoleNotice({ message: uT.errors.lastSuperAdmin, isError: true });
        } else if (err.statusCode === 409 && code === 'USER_ROLE_UPDATE_CONFLICT') {
          setRoleNotice({
            message: uT.errors.conflict,
            isError: true,
            isConflict: true,
          });
        } else if (err.statusCode === 404) {
          setRoleNotice({ message: uT.errors.notFound, isError: true });
        } else {
          setRoleNotice({
            message: err.message || uT.errors.unknown,
            isError: true,
          });
        }
      } else {
        setRoleNotice({
          message: err instanceof Error && err.message ? err.message : uT.errors.unknown,
          isError: true,
        });
      }
    } finally {
      setSavingUserId(null);
    }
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

      <section className="workspace-panel mb-6" aria-busy={loading}>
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

      {/* Platform Users & Roles Section */}
      <section className="workspace-panel" aria-busy={usersLoading}>
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="m-0 text-lg font-semibold" style={{ color: 'var(--teal)' }}>
              {uT.heading}
            </h2>
            <p className="mt-1 text-sm" style={{ color: 'var(--taupe)' }}>
              {uT.subtitle}
            </p>
          </div>
          <button
            type="button"
            className="admin-data-button"
            onClick={reloadUsers}
            disabled={usersLoading}
          >
            {uT.refresh}
          </button>
        </div>

        <form
          onSubmit={handleUserSearchSubmit}
          className="mb-4 flex flex-wrap items-center gap-2"
        >
          <input
            type="search"
            className="min-w-[200px] flex-1 rounded-lg border p-2 text-sm"
            style={{ borderColor: 'var(--border-soft)', backgroundColor: 'var(--sand-card)' }}
            placeholder={uT.searchPlaceholder}
            value={userSearchInput}
            onChange={(e) => setUserSearchInput(e.target.value)}
          />
          <select
            className="rounded-lg border p-2 text-sm"
            style={{ borderColor: 'var(--border-soft)', backgroundColor: 'var(--sand-card)' }}
            aria-label={uT.allRoles}
            value={roleFilter}
            onChange={(e) => {
              setRoleFilter(e.target.value as '' | UserRole);
              setUsersPage(1);
              setUsersLoading(true);
            }}
          >
            <option value="">{uT.allRoles}</option>
            <option value="HOST">{uT.roles.HOST}</option>
            <option value="ADMIN">{uT.roles.ADMIN}</option>
            <option value="SUPER_ADMIN">{uT.roles.SUPER_ADMIN}</option>
          </select>
          <button type="submit" className="admin-data-button">
            {lang === 'ar' ? 'بحث' : 'Search'}
          </button>
        </form>

        {roleNotice && (
          <div
            role={roleNotice.isError ? 'alert' : 'status'}
            className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm font-medium"
            style={{
              backgroundColor: roleNotice.isError
                ? 'rgba(160, 83, 69, 0.1)'
                : 'rgba(18, 54, 58, 0.08)',
              color: roleNotice.isError ? 'var(--clay-dark)' : 'var(--teal)',
              border: roleNotice.isError
                ? '1px solid rgba(160, 83, 69, 0.35)'
                : '1px solid rgba(18, 54, 58, 0.2)',
            }}
          >
            <span>{roleNotice.message}</span>
            {roleNotice.isConflict && (
              <button
                type="button"
                className="font-bold underline"
                style={{ color: 'var(--teal)' }}
                onClick={reloadUsers}
              >
                {uT.reloadList}
              </button>
            )}
          </div>
        )}

        {usersError ? (
          <div className="admin-data-state admin-data-state--error" role="alert">
            <p>{usersError}</p>
            <button type="button" className="admin-data-button" onClick={reloadUsers}>
              {uT.reloadList}
            </button>
          </div>
        ) : usersLoading ? (
          <div className="admin-data-state" role="status">
            <span className="admin-data-loading" aria-hidden="true" />
            <p>{uT.loading}</p>
          </div>
        ) : users.length === 0 ? (
          <div className="admin-data-state">
            <p>{uT.empty}</p>
          </div>
        ) : (
          <>
            <div className="workspace-table-scroll" tabIndex={0} role="region" aria-label={uT.heading}>
              <table className="workspace-table">
                <thead>
                  <tr>
                    <th scope="col">{uT.colUser}</th>
                    <th scope="col">{uT.colActivity}</th>
                    <th scope="col">{uT.colRole}</th>
                    {isSuperAdmin && <th scope="col">{uT.colRoleAction}</th>}
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => {
                    const phone = u.phone_number || u.phoneNumber || '';
                    const selectedRole = draftRoles[u.id] ?? u.role;
                    const isDirty = selectedRole !== u.role;
                    const isSaving = savingUserId === u.id;
                    return (
                      <tr key={u.id}>
                        <th scope="row">
                          <span className="admin-clients-name">
                            {u.name || uT.unnamedUser}
                          </span>
                          {phone && (
                            <bdi dir="ltr" className="admin-clients-contact">
                              {phone}
                            </bdi>
                          )}
                          {u.email && (
                            <span className="block text-xs font-normal" style={{ color: 'var(--taupe)' }}>
                              {u.email}
                            </span>
                          )}
                        </th>
                        <td className="text-xs" style={{ color: 'var(--taupe)' }}>
                          {uT.eventsCount.replace('{n}', String(u._count?.events ?? 0))} ·{' '}
                          {uT.ordersCount.replace('{n}', String(u._count?.orders ?? 0))}
                        </td>
                        <td>
                          <span
                            className={`admin-data-badge admin-data-badge--${u.role === 'SUPER_ADMIN' ? 'accepted' : u.role === 'ADMIN' ? 'pending' : 'neutral'}`}
                          >
                            {uT.roles[u.role] || u.role}
                          </span>
                        </td>
                        {isSuperAdmin && (
                          <td>
                            <div className="flex flex-wrap items-center gap-2">
                              <select
                                className="rounded-lg border px-2 py-1.5 text-xs"
                                style={{
                                  borderColor: 'var(--border-soft)',
                                  backgroundColor: 'var(--sand-card)',
                                }}
                                aria-label={`${uT.colRoleAction}: ${u.name || phone}`}
                                value={selectedRole}
                                disabled={Boolean(savingUserId)}
                                onChange={(e) => {
                                  const val = e.target.value as UserRole;
                                  setDraftRoles((prev) => ({ ...prev, [u.id]: val }));
                                  setRoleNotice(null);
                                }}
                              >
                                <option value="HOST">{uT.roles.HOST}</option>
                                <option value="ADMIN">{uT.roles.ADMIN}</option>
                                <option value="SUPER_ADMIN">{uT.roles.SUPER_ADMIN}</option>
                              </select>
                              <button
                                type="button"
                                className="admin-data-button"
                                disabled={!isDirty || Boolean(savingUserId)}
                                onClick={() => void handleUpdateRole(u)}
                              >
                                {isSaving ? uT.savingRole : uT.saveRole}
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs" style={{ color: 'var(--taupe)' }}>
                {uT.totalUsers.replace('{total}', String(usersMeta.total))}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  className="admin-data-button"
                  disabled={usersPage <= 1 || usersLoading}
                  onClick={() => {
                    setUsersLoading(true);
                    setUsersPage((p) => Math.max(1, p - 1));
                  }}
                >
                  {uT.previous}
                </button>
                <button
                  type="button"
                  className="admin-data-button"
                  disabled={usersPage >= usersMeta.totalPages || usersLoading}
                  onClick={() => {
                    setUsersLoading(true);
                    setUsersPage((p) => p + 1);
                  }}
                >
                  {uT.next}
                </button>
              </div>
            </div>
          </>
        )}
      </section>
    </AdminLayout>
  );
}
