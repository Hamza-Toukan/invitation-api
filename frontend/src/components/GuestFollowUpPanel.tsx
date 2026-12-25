import { useEffect, useState, type FormEvent } from 'react';
import { useLang } from '../i18n/LanguageContext';
import { ApiError } from '../services/api/client';
import {
  guestsApi,
  type FollowUpDispatchFilter,
  type GuestFollowUpCategory,
  type GuestFollowUpResponse,
} from '../services/api/guests.api';
import type { GuestStatus } from '../services/types';

const PAGE_LIMIT = 15;

export function GuestFollowUpPanel({ eventId }: { eventId: string }) {
  const { t, lang } = useLang();
  const isAr = lang === 'ar';
  const fu = t.dashboard.followUp;

  const [category, setCategory] = useState<GuestFollowUpCategory>('INVITATION_FOLLOW_UP');
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [rsvpStatus, setRsvpStatus] = useState<'' | GuestStatus>('');
  const [dispatchStatus, setDispatchStatus] = useState<'' | FollowUpDispatchFilter>('');
  const [page, setPage] = useState(1);
  const [refreshKey, setRefreshKey] = useState(0);

  const [data, setData] = useState<GuestFollowUpResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [retryingDispatchId, setRetryingDispatchId] = useState<string | null>(null);
  const [retryNotice, setRetryNotice] = useState<{ message: string; isError?: boolean } | null>(null);

  useEffect(() => {
    let active = true;
    guestsApi
      .getFollowUp(eventId, {
        category,
        search: appliedSearch || undefined,
        rsvpStatus: rsvpStatus || undefined,
        dispatchStatus: dispatchStatus || undefined,
        page,
        limit: PAGE_LIMIT,
      })
      .then((res) => {
        if (!active) return;
        setData(res);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error && err.message ? err.message : fu.errors.loadFailed);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [eventId, category, appliedSearch, rsvpStatus, dispatchStatus, page, refreshKey, fu.errors.loadFailed]);

  const reload = () => {
    setLoading(true);
    setError(null);
    setRefreshKey((k) => k + 1);
  };

  const selectCategory = (next: GuestFollowUpCategory) => {
    if (next === category) return;
    setCategory(next);
    setPage(1);
    setLoading(true);
    setRetryNotice(null);
  };

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    setAppliedSearch(searchInput.trim());
    setPage(1);
    setLoading(true);
  };

  const clearFilters = () => {
    setSearchInput('');
    setAppliedSearch('');
    setRsvpStatus('');
    setDispatchStatus('');
    setPage(1);
    setLoading(true);
    setRetryNotice(null);
  };

  const handleRetry = async (dispatchId: string, attemptId: string) => {
    if (retryingDispatchId) return;
    setRetryingDispatchId(dispatchId);
    setRetryNotice(null);
    try {
      await guestsApi.retryWhatsappDispatch(eventId, dispatchId, attemptId);
      setRetryNotice({ message: fu.retryQueued });
      reload();
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        if (err.statusCode === 403) {
          setRetryNotice({ message: fu.errors.forbidden, isError: true });
        } else if (err.statusCode === 409) {
          setRetryNotice({ message: fu.errors.conflict, isError: true });
          reload();
        } else if (err.statusCode === 503) {
          setRetryNotice({ message: fu.errors.unavailable, isError: true });
        } else {
          setRetryNotice({ message: err.message || fu.errors.unknown, isError: true });
        }
      } else {
        setRetryNotice({
          message: err instanceof Error && err.message ? err.message : fu.errors.unknown,
          isError: true,
        });
      }
    } finally {
      setRetryingDispatchId(null);
    }
  };

  const activeGroup = data?.groups.find((g) => g.category === category);
  const counts = data?.counts ?? {
    invitationFollowUp: 0,
    awaitingRsvp: 0,
    unassignedTables: 0,
  };

  const cards: { id: GuestFollowUpCategory; label: string; count: number }[] = [
    {
      id: 'INVITATION_FOLLOW_UP',
      label: fu.categories.INVITATION_FOLLOW_UP,
      count: counts.invitationFollowUp,
    },
    {
      id: 'AWAITING_RSVP',
      label: fu.categories.AWAITING_RSVP,
      count: counts.awaitingRsvp,
    },
    {
      id: 'UNASSIGNED_TABLE',
      label: fu.categories.UNASSIGNED_TABLE,
      count: counts.unassignedTables,
    },
  ];

  const rsvpLabels: Record<GuestStatus, string> = {
    PENDING: isAr ? 'بانتظار الرد' : 'Pending',
    ACCEPTED: isAr ? 'مؤكد' : 'Accepted',
    DECLINED: isAr ? 'اعتذر' : 'Declined',
  };

  return (
    <section
      className="workspace-card"
      style={{ marginBottom: '2.5rem' }}
      aria-label={fu.title}
      aria-busy={loading}
    >
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="m-0 text-xl font-semibold" style={{ color: 'var(--teal)' }}>
            {fu.title}
          </h2>
          <p className="mt-1 text-sm" style={{ color: 'var(--taupe)' }}>
            {fu.subtitle}
          </p>
        </div>
        <button
          type="button"
          className="workspace-button"
          onClick={reload}
          disabled={loading}
        >
          {fu.refresh}
        </button>
      </div>

      {/* 3 Summary Count Cards (acting as Category Tabs) */}
      <div className="workspace-metrics mb-4" role="group" aria-label={fu.title}>
        {cards.map((card) => {
          const isActive = category === card.id;
          return (
            <button
              key={card.id}
              type="button"
              className="workspace-metric text-start transition-colors"
              aria-pressed={isActive}
              onClick={() => selectCategory(card.id)}
              style={{
                cursor: 'pointer',
                border: isActive ? '2px solid var(--teal)' : '1px solid var(--border-soft)',
                backgroundColor: isActive ? 'var(--ivory)' : 'var(--sand-card)',
              }}
            >
              <span>{card.label}</span>
              <strong style={{ color: isActive ? 'var(--teal)' : undefined }}>
                {loading && !data ? '—' : card.count}
              </strong>
            </button>
          );
        })}
      </div>

      {/* Availability Notices */}
      {data && !data.whatsappSendingAvailable && (
        <p
          className="mb-3 rounded-lg px-3 py-2 text-xs font-medium"
          style={{
            backgroundColor: 'var(--ivory)',
            border: '1px solid var(--border-soft)',
            color: 'var(--taupe)',
          }}
        >
          {fu.whatsappUnavailable}
        </p>
      )}

      {category === 'UNASSIGNED_TABLE' && data && !data.tableSeatingInUse && (
        <p
          className="mb-3 rounded-lg px-3 py-2 text-xs font-medium"
          style={{
            backgroundColor: 'var(--ivory)',
            border: '1px solid var(--border-soft)',
            color: 'var(--taupe)',
          }}
        >
          {fu.tableSeatingInactive}
        </p>
      )}

      {retryNotice && (
        <p
          role={retryNotice.isError ? 'alert' : 'status'}
          className="mb-3 rounded-lg px-3 py-2 text-sm font-medium"
          style={{
            backgroundColor: retryNotice.isError
              ? 'rgba(160, 83, 69, 0.1)'
              : 'rgba(18, 54, 58, 0.08)',
            color: retryNotice.isError ? 'var(--clay-dark)' : 'var(--teal)',
            border: retryNotice.isError
              ? '1px solid rgba(160, 83, 69, 0.35)'
              : '1px solid rgba(18, 54, 58, 0.2)',
          }}
        >
          {retryNotice.message}
        </p>
      )}

      {/* Search & Filter Toolbar */}
      <form
        onSubmit={handleSearchSubmit}
        className="mb-4 flex flex-wrap items-center gap-2"
      >
        <input
          type="search"
          className="min-w-[200px] flex-1 rounded-lg border p-2 text-sm"
          style={{ borderColor: 'var(--border-soft)', backgroundColor: 'var(--sand-card)' }}
          placeholder={fu.searchPlaceholder}
          value={searchInput}
          maxLength={100}
          onChange={(e) => setSearchInput(e.target.value)}
        />
        <select
          className="rounded-lg border p-2 text-sm"
          style={{ borderColor: 'var(--border-soft)', backgroundColor: 'var(--sand-card)' }}
          aria-label={fu.allRsvp}
          value={rsvpStatus}
          onChange={(e) => {
            setRsvpStatus(e.target.value as '' | GuestStatus);
            setPage(1);
            setLoading(true);
          }}
        >
          <option value="">{fu.allRsvp}</option>
          <option value="PENDING">{rsvpLabels.PENDING}</option>
          <option value="ACCEPTED">{rsvpLabels.ACCEPTED}</option>
          <option value="DECLINED">{rsvpLabels.DECLINED}</option>
        </select>
        <select
          className="rounded-lg border p-2 text-sm"
          style={{ borderColor: 'var(--border-soft)', backgroundColor: 'var(--sand-card)' }}
          aria-label={fu.allDispatch}
          value={dispatchStatus}
          onChange={(e) => {
            setDispatchStatus(e.target.value as '' | FollowUpDispatchFilter);
            setPage(1);
            setLoading(true);
          }}
        >
          <option value="">{fu.allDispatch}</option>
          {(['NOT_QUEUED', 'QUEUED', 'SENT', 'FAILED', 'UNKNOWN', 'SKIPPED'] as FollowUpDispatchFilter[]).map(
            (st) => (
              <option key={st} value={st}>
                {fu.dispatchStatuses[st]}
              </option>
            ),
          )}
        </select>
        <button type="submit" className="workspace-button">
          {isAr ? 'بحث' : 'Search'}
        </button>
        {(appliedSearch || rsvpStatus || dispatchStatus) && (
          <button type="button" className="text-xs font-semibold underline" style={{ color: 'var(--teal)' }} onClick={clearFilters}>
            {fu.clearFilters}
          </button>
        )}
      </form>

      {/* Content */}
      {error ? (
        <div
          role="alert"
          className="grid gap-2 rounded-lg p-4 text-sm"
          style={{
            backgroundColor: 'rgba(160, 83, 69, 0.08)',
            border: '1px solid rgba(160, 83, 69, 0.3)',
            color: 'var(--clay-dark)',
          }}
        >
          <p className="m-0 font-medium">{error}</p>
          <div>
            <button type="button" className="font-bold underline" style={{ color: 'var(--teal)' }} onClick={reload}>
              {fu.refresh}
            </button>
          </div>
        </div>
      ) : loading ? (
        <p role="status" className="py-6 text-center text-sm" style={{ color: 'var(--taupe)' }}>
          {fu.loading}
        </p>
      ) : !activeGroup || activeGroup.guests.length === 0 ? (
        <p className="py-6 text-center text-sm" style={{ color: 'var(--taupe)' }}>
          {fu.empty}
        </p>
      ) : (
        <>
          <div className="grid gap-3">
            {activeGroup.guests.map((guest) => {
              const dispatchKey = guest.dispatch?.status as FollowUpDispatchFilter | undefined;
              const dispatchLabel =
                dispatchKey && dispatchKey in fu.dispatchStatuses
                  ? fu.dispatchStatuses[dispatchKey]
                  : guest.dispatch?.status;
              const canRetry = Boolean(
                data?.whatsappSendingAvailable && guest.dispatch?.retryable,
              );
              const isRetrying = Boolean(
                guest.dispatch && retryingDispatchId === guest.dispatch.id,
              );

              return (
                <article
                  key={guest.guestId}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl p-3"
                  style={{
                    backgroundColor: 'var(--ivory-pale)',
                    border: '1px solid var(--border-soft)',
                  }}
                >
                  <div className="grid gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <strong className="text-sm" style={{ color: 'var(--ink)' }}>
                        {guest.guestName}
                      </strong>
                      <span
                        className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                        style={{ backgroundColor: 'var(--ivory)', color: 'var(--teal)' }}
                      >
                        {rsvpLabels[guest.rsvpStatus]}
                      </span>
                      {dispatchLabel && (
                        <span
                          className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                          style={{
                            backgroundColor:
                              guest.dispatch?.status === 'FAILED'
                                ? 'rgba(160, 83, 69, 0.14)'
                                : guest.dispatch?.status === 'UNKNOWN'
                                  ? 'rgba(184, 138, 74, 0.18)'
                                  : 'rgba(18, 54, 58, 0.1)',
                            color:
                              guest.dispatch?.status === 'FAILED'
                                ? 'var(--clay-dark)'
                                : guest.dispatch?.status === 'UNKNOWN'
                                  ? 'var(--brass-dark)'
                                  : 'var(--teal)',
                          }}
                        >
                          {dispatchLabel}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs" style={{ color: 'var(--taupe)' }}>
                      {guest.phoneNumber ? (
                        <span dir="ltr" style={{ fontFamily: 'monospace' }}>
                          {guest.phoneNumber}
                        </span>
                      ) : (
                        <span>{fu.noPhone}</span>
                      )}
                      {(category === 'UNASSIGNED_TABLE' || guest.rsvpStatus === 'ACCEPTED') && (
                        <span className="font-semibold" style={{ color: 'var(--teal)' }}>
                          · {fu.seatsNeeded.replace('{n}', String(guest.seatsNeeded))}
                        </span>
                      )}
                    </div>

                    {guest.invitationReasons.length > 0 && (
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        {guest.invitationReasons.map((reason) => (
                          <span
                            key={reason}
                            className="rounded px-2 py-0.5 text-[11px] font-medium"
                            style={{
                              backgroundColor: 'rgba(160, 83, 69, 0.1)',
                              color: 'var(--clay-dark)',
                              border: '1px solid rgba(160, 83, 69, 0.25)',
                            }}
                          >
                            {fu.reasons[reason]}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {canRetry && guest.dispatch && (
                    <button
                      type="button"
                      className="workspace-button"
                      disabled={isRetrying || Boolean(retryingDispatchId)}
                      onClick={() => void handleRetry(guest.dispatch!.id, guest.dispatch!.attemptId)}
                    >
                      {isRetrying ? fu.retrying : fu.retryButton}
                    </button>
                  )}
                </article>
              );
            })}
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs" style={{ color: 'var(--taupe)' }}>
              {fu.resultsCount.replace('{total}', String(activeGroup.total))}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                className="workspace-button"
                disabled={page <= 1 || loading}
                onClick={() => {
                  setLoading(true);
                  setPage((p) => Math.max(1, p - 1));
                }}
              >
                {fu.previous}
              </button>
              <button
                type="button"
                className="workspace-button"
                disabled={!activeGroup.hasMore || loading}
                onClick={() => {
                  setLoading(true);
                  setPage((p) => p + 1);
                }}
              >
                {fu.next}
              </button>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
