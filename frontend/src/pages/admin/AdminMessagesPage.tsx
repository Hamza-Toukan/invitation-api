import { useState, useEffect } from 'react';
import { useLang } from '../../i18n/LanguageContext';
import { AdminLayout } from './AdminLayout';
import { eventsService } from '../../services/eventsService';
import type { GuestWish } from '../../services/types';
import '../../styles/admin-data.css';

export function AdminMessagesPage() {
  const { t, lang } = useLang();
  const [wishes, setWishes] = useState<GuestWish[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [actionError, setActionError] = useState(false);
  const [notice, setNotice] = useState('');
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'pending' | 'approved'>('all');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    eventsService
      .getWishes()
      .then((data) => {
        if (active) setWishes(Array.isArray(data) ? data : []);
      })
      .catch(() => {
        if (active) setLoadError(true);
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
    setLoadError(false);
    setAttempt((a) => a + 1);
  };

  const handleToggle = async (wishId: string) => {
    if (pendingId) return;
    setPendingId(wishId);
    setActionError(false);
    setNotice('');
    try {
      const updated = await eventsService.toggleWishApproval(wishId);
      setWishes((prev) => prev.map((w) => (w.id === updated.id ? updated : w)));
      setNotice(
        updated.is_approved
          ? lang === 'ar'
            ? 'تم اعتماد الرسالة.'
            : 'Message approved.'
          : lang === 'ar'
            ? 'تم إخفاء الرسالة.'
            : 'Message hidden.',
      );
    } catch {
      setActionError(true);
    } finally {
      setPendingId(null);
    }
  };

  const filters = [
    {
      value: 'all' as const,
      label: lang === 'ar' ? 'جميع الرسائل' : 'All messages',
    },
    {
      value: 'pending' as const,
      label: lang === 'ar' ? 'بانتظار المراجعة' : 'Pending review',
    },
    {
      value: 'approved' as const,
      label: lang === 'ar' ? 'المعتمدة' : 'Approved',
    },
  ];
  const filtered = wishes.filter(
    (w) =>
      filter === 'all' ||
      (filter === 'approved' ? w.is_approved : !w.is_approved),
  );

  return (
    <AdminLayout
      title={t.admin.nav.messages}
      subtitle={
        lang === 'ar'
          ? 'راجع كلمات الضيوف الجميلة واختر ما يظهر على جدار التهاني.'
          : 'Review your guests’ kind words and curate the wishes wall.'
      }
    >
      <div className="admin-data-toolbar admin-data-toolbar--messages">
        <div
          className="admin-data-filters"
          role="group"
          aria-label={lang === 'ar' ? 'تصفية الرسائل' : 'Filter messages'}
        >
          {filters.map((item) => (
            <button
              type="button"
              key={item.value}
              aria-pressed={filter === item.value}
              onClick={() => setFilter(item.value)}
            >
              {item.label}
            </button>
          ))}
        </div>
        <p className="admin-data-count" role="status">
          {lang === 'ar'
            ? `${filtered.length} رسالة`
            : `${filtered.length} ${filtered.length === 1 ? 'message' : 'messages'}`}
        </p>
      </div>
      {notice && (
        <p className="admin-data-notice" role="status">
          ✓ {notice}
        </p>
      )}
      {actionError && (
        <p className="admin-data-notice admin-data-notice--error" role="alert">
          {lang === 'ar'
            ? 'تعذّر تحديث الرسالة. يرجى المحاولة مرة أخرى.'
            : 'We couldn’t update this message. Please try again.'}
        </p>
      )}
      {loadError ? (
        <div
          className="admin-data-panel admin-data-state admin-data-state--error"
          role="alert"
        >
          <h2>
            {lang === 'ar'
              ? 'تعذّر تحميل الرسائل'
              : 'We couldn’t load the messages'}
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
        <div className="admin-data-panel admin-data-state" role="status">
          <span className="admin-data-loading" aria-hidden="true" />
          <p>{lang === 'ar' ? 'جارٍ تحميل الرسائل…' : 'Loading messages…'}</p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="admin-data-panel admin-data-state">
          <span className="admin-data-state__mark" aria-hidden="true">
            ❝
          </span>
          <h2>
            {lang === 'ar' ? 'لا توجد رسائل هنا بعد' : 'No messages here yet'}
          </h2>
          <p>
            {lang === 'ar'
              ? 'ستظهر تهاني الضيوف هنا لتتمكّن من مراجعتها.'
              : 'Guest wishes will appear here, ready for your review.'}
          </p>
          {filter !== 'all' && (
            <button
              className="admin-data-button"
              type="button"
              onClick={() => setFilter('all')}
            >
              {lang === 'ar' ? 'عرض جميع الرسائل' : 'View all messages'}
            </button>
          )}
        </div>
      ) : (
        <div className="admin-data-message-grid">
          {filtered.map((w) => (
            <article
              className="admin-data-message"
              key={w.id}
              aria-busy={pendingId === w.id}
            >
              <div className="admin-data-message__head">
                <span className="admin-data-message__quote" aria-hidden="true">
                  ❝
                </span>
                <span
                  className={`admin-data-badge admin-data-badge--${w.is_approved ? 'accepted' : 'pending'}`}
                >
                  {w.is_approved
                    ? lang === 'ar'
                      ? 'معتمدة'
                      : 'Approved'
                    : lang === 'ar'
                      ? 'بانتظار المراجعة'
                      : 'Pending review'}
                </span>
              </div>
              <blockquote className="admin-data-message__text">
                <p>{w.message}</p>
              </blockquote>
              <div className="admin-data-message__author">
                <span>{w.author_name}</span>
                {w.createdAt && !Number.isNaN(Date.parse(w.createdAt)) && (
                  <time dateTime={w.createdAt}>
                    {new Date(w.createdAt).toLocaleDateString(
                      lang === 'ar' ? 'ar-JO' : 'en-US',
                      { month: 'short', day: 'numeric', year: 'numeric' },
                    )}
                  </time>
                )}
              </div>
              <div className="admin-data-message__actions">
                <button
                  className={`admin-data-button ${w.is_approved ? 'admin-data-button--quiet' : ''}`}
                  type="button"
                  onClick={() => handleToggle(w.id)}
                  disabled={pendingId !== null}
                  aria-label={`${w.is_approved ? (lang === 'ar' ? 'إخفاء رسالة' : 'Hide message from') : lang === 'ar' ? 'اعتماد رسالة' : 'Approve message from'} ${w.author_name}`}
                >
                  {pendingId === w.id
                    ? lang === 'ar'
                      ? 'جارٍ الحفظ…'
                      : 'Saving…'
                    : w.is_approved
                      ? lang === 'ar'
                        ? 'إخفاء الرسالة'
                        : 'Hide message'
                      : lang === 'ar'
                        ? 'اعتماد الرسالة'
                        : 'Approve message'}
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </AdminLayout>
  );
}
