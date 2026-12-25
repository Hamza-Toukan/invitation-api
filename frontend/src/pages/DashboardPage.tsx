import {
  useState,
  useEffect,
  useMemo,
  useRef,
  useCallback,
  type FormEvent,
} from 'react';
import { useNavigate } from 'react-router-dom';
import { useLang } from '../i18n/LanguageContext';
import { useAuth } from '../context/AuthContext';
import { eventsService } from '../services/eventsService';
import { ApiError, apiClient, unwrapData } from '../services/api/client';
import { triggerFileDownload } from '../services/api/guests.api';
import { billingApi, type OrderResponse } from '../services/api/billing.api';
import { CliqCheckoutModal } from '../components/CliqCheckoutModal';
import type {
  EventDetails,
  Guest,
  GuestWish,
  GuestStatus,
} from '../services/types';
import { BrandLogo } from '../components/BrandLogo';
import { LangSwitch } from '../components/LangSwitch';
import { Btn } from '../components/Btn';
import { DraftDesignEditor } from '../components/DraftDesignEditor';
import { CreateDraftForm } from '../components/CreateDraftForm';
import { GuestFollowUpPanel } from '../components/GuestFollowUpPanel';
import {
  DEFAULT_EVENT_TIME_ZONE,
  VENUE_TIME_ZONES,
  formatEventDateOnly,
  isoToVenueDateTimeLocal,
  venueDateTimeLocalToIso,
} from '../utils/eventTime';
import '../styles/workspace.css';

// Icons
const ExternalIcon = () => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M14 5h5v5M19 5l-8 8" />
    <path d="M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4" />
  </svg>
);

const CopyIcon = () => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
  </svg>
);

const CheckIcon = () => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.5"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M20 6L9 17l-5-5" />
  </svg>
);

const EditIcon = () => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
    <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
  </svg>
);

const CalendarIcon = () => (
  <svg
    width="18"
    height="18"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
    <line x1="16" y1="2" x2="16" y2="6" />
    <line x1="8" y1="2" x2="8" y2="6" />
    <line x1="3" y1="10" x2="21" y2="10" />
  </svg>
);

const MapPinIcon = () => (
  <svg
    width="18"
    height="18"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
    <circle cx="12" cy="10" r="3" />
  </svg>
);

const UsersIcon = () => (
  <svg
    width="20"
    height="20"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
    <circle cx="9" cy="7" r="4" />
    <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
    <path d="M16 3.13a4 4 0 0 1 0 7.75" />
  </svg>
);

const SearchIcon = () => (
  <svg
    width="18"
    height="18"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <circle cx="11" cy="11" r="8" />
    <line x1="21" y1="21" x2="16.65" y2="16.65" />
  </svg>
);

const PlusIcon = () => (
  <svg
    width="18"
    height="18"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <line x1="12" y1="5" x2="12" y2="19" />
    <line x1="5" y1="12" x2="19" y2="12" />
  </svg>
);

const HeartIcon = () => (
  <svg
    width="18"
    height="18"
    viewBox="0 0 24 24"
    fill="currentColor"
    stroke="none"
  >
    <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
  </svg>
);

const CloseIcon = () => (
  <svg
    width="20"
    height="20"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <line x1="18" y1="6" x2="6" y2="18" />
    <line x1="6" y1="6" x2="18" y2="18" />
  </svg>
);

function EventCountdown({ date }: { date: string }) {
  const { t } = useLang();
  const [remaining, setRemaining] = useState(0);
  useEffect(() => {
    const target = new Date(date).getTime();
    const update = () =>
      setRemaining(
        Number.isFinite(target) ? Math.max(0, target - Date.now()) : 0,
      );
    update();
    const interval = window.setInterval(update, 1000);
    return () => window.clearInterval(interval);
  }, [date]);
  const items = [
    {
      label: t.dashboard.countdownDays,
      value: Math.floor(remaining / 86400000),
    },
    {
      label: t.dashboard.countdownHours,
      value: Math.floor(remaining / 3600000) % 24,
    },
    {
      label: t.dashboard.countdownMinutes,
      value: Math.floor(remaining / 60000) % 60,
    },
    {
      label: t.dashboard.countdownSeconds,
      value: Math.floor(remaining / 1000) % 60,
    },
  ];
  return (
    <div className="workspace-countdown">
      <span>{t.dashboard.countdownTo}</span>
      <div
        className="workspace-countdown__units"
        aria-label={t.dashboard.countdownTo}
      >
        {items.map((item) => (
          <div key={item.label}>
            <strong>{String(item.value).padStart(2, '0')}</strong>
            <span>{item.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function DashboardPage() {
  const { t, lang } = useLang();
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [event, setEvent] = useState<EventDetails | null>(null);
  const [guests, setGuests] = useState<Guest[]>([]);
  const [wishes, setWishes] = useState<GuestWish[]>([]);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'ALL' | GuestStatus>('ALL');
  const [copied, setCopied] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [retryKey, setRetryKey] = useState(0);
  const [showCreateDraft, setShowCreateDraft] = useState(false);
  const [notice, setNotice] = useState<{
    message: string;
    error?: boolean;
  } | null>(null);
  const [isSavingEvent, setIsSavingEvent] = useState(false);
  const [isAddingGuest, setIsAddingGuest] = useState(false);
  const [formError, setFormError] = useState('');
  const [processingGuestId, setProcessingGuestId] = useState<string | null>(
    null,
  );
  const editDialogRef = useRef<HTMLDialogElement>(null);
  const guestDialogRef = useRef<HTMLDialogElement>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const guestCopyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Modals state
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isAddGuestOpen, setIsAddGuestOpen] = useState(false);
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [orders, setOrders] = useState<OrderResponse[]>([]);

  // Edit form state
  const [editForm, setEditForm] = useState({
    title: '',
    date: '',
    timeZone: DEFAULT_EVENT_TIME_ZONE,
    location: '',
  });

  // Add guest form state
  const [guestForm, setGuestForm] = useState({
    name: '',
    phone: '',
    companions: 0,
    notes: '',
  });

  // Photo upload state
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isUploading, setIsUploading] = useState(false);

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !event) return;
    if (file.size > 5 * 1024 * 1024) {
      setNotice({
        message:
          lang === 'ar'
            ? 'حجم الصورة يتجاوز الحد المسموح به (5 MB).'
            : 'Image exceeds the maximum allowed size (5 MB).',
        error: true,
      });
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    try {
      setIsUploading(true);
      const galleryRes = await apiClient.get(
        `/events/${encodeURIComponent(event.id)}/design/gallery`,
      );
      const galleryState = unwrapData<{
        revision: number;
        limit: number | null;
        draft: { id: string; imageUrl: string; order: number }[];
      }>(galleryRes);
      const uploadRes = await apiClient.uploadRaw(
        `/events/${encodeURIComponent(event.id)}/design/gallery/upload?expectedRevision=${galleryState.revision}`,
        file,
        'POST',
      );
      const updated = unwrapData<{
        revision: number;
        images: { id: string; imageUrl: string; order: number }[];
      }>(uploadRes);
      const now = new Date().toISOString();
      const mappedImages = (Array.isArray(updated?.images) ? updated.images : []).map(
        (img) => ({
          id: img.id,
          image_url: img.imageUrl,
          imageUrl: img.imageUrl,
          display_order: img.order,
          displayOrder: img.order,
          createdAt: now,
        }),
      );
      setEvent((prev) =>
        prev ? { ...prev, gallery: mappedImages } : prev,
      );
    } catch (err: unknown) {
      console.error('Gallery upload error:', err);
      const isAr = lang === 'ar';
      let message = isAr ? 'تعذر رفع الصورة.' : 'The photo could not be uploaded.';
      if (err instanceof ApiError) {
        switch (err.statusCode) {
          case 403:
            message = isAr
              ? 'معرض الصور غير متاح في باقتك الحالية.'
              : 'The photo gallery is not included in your current plan.';
            break;
          case 409:
            message = isAr
              ? 'تغيّرت حالة المعرض منذ آخر تحميل. يرجى المحاولة مرة أخرى.'
              : 'The gallery changed since last load. Please try again.';
            break;
          case 413:
            message = isAr
              ? 'حجم الصورة يتجاوز الحد المسموح به (5 MB).'
              : 'Image exceeds the maximum allowed size (5 MB).';
            break;
          case 415:
            message = isAr
              ? 'صيغة الصورة غير مدعومة. استخدم JPEG أو PNG أو WebP.'
              : 'Unsupported image format. Use JPEG, PNG, or WebP.';
            break;
          case 503:
            message = isAr
              ? 'خدمة تخزين الوسائط غير متاحة حاليًا. حاول لاحقًا.'
              : 'Media storage is currently unavailable. Please try again later.';
            break;
          default:
            message = err.message || message;
        }
      } else if (err instanceof Error && err.message) {
        message = err.message;
      }
      setNotice({ message, error: true });
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  // Guest management states
  const [copiedGuestId, setCopiedGuestId] = useState<string | null>(null);
  const excelInputRef = useRef<HTMLInputElement>(null);
  const [isImportingExcel, setIsImportingExcel] = useState(false);
  const [isExportingExcel, setIsExportingExcel] = useState(false);

  const updateOrdersState = useCallback((fetchedOrders: any) => {
    const arr: OrderResponse[] = Array.isArray(fetchedOrders)
      ? fetchedOrders
      : Array.isArray(fetchedOrders?.data)
        ? fetchedOrders.data
        : Array.isArray(fetchedOrders?.data?.data)
          ? fetchedOrders.data.data
          : Array.isArray(fetchedOrders?.orders)
            ? fetchedOrders.orders
            : [];
    setOrders(arr);
  }, []);

  useEffect(() => {
    document.title = t.dashboard.metaTitle;
  }, [t.dashboard.metaTitle]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const ev = await eventsService.getMyEvent();
        if (!active) return;
        setEvent(ev);
        if (ev) {
          const tz = ev.time_zone || ev.timeZone || DEFAULT_EVENT_TIME_ZONE;
          setEditForm({
            title: ev.event_title || '',
            date: isoToVenueDateTimeLocal(ev.event_date, tz),
            timeZone: tz,
            location: ev.location_name || '',
          });
          try {
            const result = await eventsService.getGuests(ev.id);
            if (active) setGuests(Array.isArray(result) ? result : []);
          } catch {
            if (active)
              setNotice({
                message:
                  lang === 'ar'
                    ? 'تعذر تحميل قائمة الضيوف. يرجى إعادة المحاولة.'
                    : 'The guest list could not be loaded. Please refresh to try again.',
                error: true,
              });
          }
        }
      } catch {
        if (active) setLoadError(true);
      } finally {
        if (active) setIsLoading(false);
      }
    };
    void load();
    eventsService
      .getWishes()
      .then((result) => {
        if (active) setWishes(Array.isArray(result) ? result : []);
      })
      .catch(() => {
        if (active)
          setNotice({
            message:
              lang === 'ar'
                ? 'تعذر تحميل رسائل التهنئة.'
                : 'Guest wishes could not be loaded.',
            error: true,
          });
      });
    billingApi
      .getMyOrders()
      .then((result) => {
        if (active) updateOrdersState(result);
      })
      .catch(() => {
        if (active)
          setNotice({
            message:
              lang === 'ar'
                ? 'تعذر تحميل سجل المدفوعات.'
                : 'Payment history could not be loaded.',
            error: true,
          });
      });
    return () => {
      active = false;
    };
  }, [retryKey, updateOrdersState, lang]);

  useEffect(() => {
    const syncDialog = (dialog: HTMLDialogElement | null, open: boolean) => {
      if (open && dialog && !dialog.open) dialog.showModal();
      if (!open && dialog?.open) dialog.close();
    };
    syncDialog(editDialogRef.current, isEditModalOpen);
    syncDialog(guestDialogRef.current, isAddGuestOpen);
    if (!isEditModalOpen && !isAddGuestOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [isEditModalOpen, isAddGuestOpen]);

  useEffect(
    () => () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      if (guestCopyTimerRef.current) clearTimeout(guestCopyTimerRef.current);
    },
    [],
  );

  const handleCopyLink = async () => {
    const link = event
      ? `${window.location.origin}/invite/${event.slug || event.id}`
      : window.location.origin;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopied(false), 2500);
    } catch {
      setNotice({
        message:
          lang === 'ar'
            ? 'تعذر نسخ الرابط. يرجى المحاولة مرة أخرى.'
            : 'The link could not be copied. Please try again.',
        error: true,
      });
    }
  };

  const handleCopyGuestLink = async (g: Guest) => {
    const token = g.invitation_token || g.invitationToken;
    const baseUrl = window.location.origin;
    const invitePath = event?.slug
      ? `/invite/${event.slug}`
      : `/invite/${event?.id}`;
    const link = token
      ? `${baseUrl}${invitePath}?token=${token}`
      : `${baseUrl}${invitePath}`;
    try {
      await navigator.clipboard.writeText(link);
      setCopiedGuestId(g.id);
      if (guestCopyTimerRef.current) clearTimeout(guestCopyTimerRef.current);
      guestCopyTimerRef.current = setTimeout(
        () => setCopiedGuestId(null),
        2500,
      );
    } catch {
      setNotice({
        message:
          lang === 'ar'
            ? 'تعذر نسخ رابط الدعوة.'
            : 'The guest link could not be copied.',
        error: true,
      });
    }
  };

  const handleToggleCheckIn = async (guestId: string) => {
    if (processingGuestId) return;
    setProcessingGuestId(guestId);
    try {
      const targetGuest = guests.find((g) => g.id === guestId);
      const updated = await eventsService.toggleGuestCheckIn(
        guestId,
        event?.id,
        targetGuest?.invitation_token || targetGuest?.invitationToken,
      );
      setGuests((prev) =>
        (Array.isArray(prev) ? prev : []).map((g) =>
          g.id === updated.id ? updated : g,
        ),
      );
      const updatedEv = await eventsService.getMyEvent();
      setEvent(updatedEv);
    } catch (err: any) {
      setNotice({
        message:
          err?.message ||
          (lang === 'ar'
            ? 'تعذر تحديث تسجيل الوصول.'
            : 'Check-in could not be updated.'),
        error: true,
      });
    } finally {
      setProcessingGuestId(null);
    }
  };

  const handleDeleteGuest = async (guestId: string) => {
    if (
      processingGuestId ||
      !confirm(
        lang === 'ar'
          ? 'هل أنت متأكد من حذف هذا الضيف؟'
          : 'Are you sure you want to delete this guest?',
      )
    )
      return;
    setProcessingGuestId(guestId);
    try {
      await eventsService.deleteGuest(guestId, event?.id);
      setGuests((prev) =>
        (Array.isArray(prev) ? prev : []).filter((g) => g.id !== guestId),
      );
      const updatedEv = await eventsService.getMyEvent();
      setEvent(updatedEv);
    } catch (err: any) {
      setNotice({
        message:
          err?.message ||
          (lang === 'ar'
            ? 'تعذر حذف الضيف.'
            : 'The guest could not be deleted.'),
        error: true,
      });
    } finally {
      setProcessingGuestId(null);
    }
  };

  const handleImportExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !event) return;
    try {
      setIsImportingExcel(true);
      const res = await eventsService.importExcel(file, event.id);
      setNotice({
        message:
          lang === 'ar'
            ? `تم استيراد ${res.totalImported} ضيف بنجاح`
            : `Successfully imported ${res.totalImported} guests`,
      });
      const refreshedGuests = await eventsService.getGuests(event.id);
      setGuests(Array.isArray(refreshedGuests) ? refreshedGuests : []);
      const updatedEv = await eventsService.getMyEvent();
      setEvent(updatedEv);
    } catch (err: any) {
      setNotice({
        message:
          err?.message ||
          (lang === 'ar'
            ? 'تعذر استيراد الملف.'
            : 'The Excel file could not be imported.'),
        error: true,
      });
    } finally {
      setIsImportingExcel(false);
      if (excelInputRef.current) excelInputRef.current.value = '';
    }
  };

  const handleExportExcel = async () => {
    if (!event) return;
    try {
      setIsExportingExcel(true);
      const blob = await eventsService.exportExcel(event.id);
      triggerFileDownload(blob, `guests-${event.slug || event.id}.xlsx`);
    } catch (err: any) {
      setNotice({
        message:
          err?.message ||
          (lang === 'ar'
            ? 'تعذر تصدير قائمة الضيوف.'
            : 'The guest list could not be exported.'),
        error: true,
      });
    } finally {
      setIsExportingExcel(false);
    }
  };

  const handleSaveEvent = async (e: FormEvent) => {
    e.preventDefault();
    if (!event) return;
    if (isSavingEvent) return;
    setIsSavingEvent(true);
    setFormError('');
    try {
      const tz = editForm.timeZone || DEFAULT_EVENT_TIME_ZONE;
      const updated = await eventsService.updateEvent(event.id, {
        eventTitle: editForm.title,
        eventDate: venueDateTimeLocalToIso(editForm.date, tz),
        timeZone: tz,
        locationName: editForm.location,
      });
      const updatedTz = updated.time_zone || updated.timeZone || tz;
      setEditForm({
        title: updated.event_title || editForm.title,
        date: isoToVenueDateTimeLocal(updated.event_date, updatedTz),
        timeZone: updatedTz,
        location: updated.location_name || '',
      });
      setEvent(updated);
      setIsEditModalOpen(false);
    } catch (err: any) {
      setFormError(
        err?.message ||
          (lang === 'ar'
            ? 'تعذر حفظ التعديلات.'
            : 'Your changes could not be saved.'),
      );
    } finally {
      setIsSavingEvent(false);
    }
  };

  const handleAddGuest = async (e: FormEvent) => {
    e.preventDefault();
    if (!guestForm.name.trim() || isAddingGuest) return;
    setIsAddingGuest(true);
    setFormError('');
    try {
      const added = await eventsService.addGuest(
        {
          guestName: guestForm.name.trim(),
          phoneNumber: guestForm.phone.trim() || null,
          companionsAllowed: Number(guestForm.companions) || 0,
          notes: guestForm.notes.trim() || null,
        },
        event?.id,
      );

      setGuests((prev) => [added, ...prev]);
      const updatedEv = await eventsService.getMyEvent();
      setEvent(updatedEv);
      setGuestForm({ name: '', phone: '', companions: 0, notes: '' });
      setIsAddGuestOpen(false);
    } catch (err: any) {
      setFormError(
        err?.message ||
          (lang === 'ar'
            ? 'تعذر إضافة الضيف.'
            : 'The guest could not be added.'),
      );
    } finally {
      setIsAddingGuest(false);
    }
  };

  const filteredGuests = useMemo(() => {
    const list = Array.isArray(guests) ? guests : [];
    return list.filter((g) => {
      const matchFilter = filter === 'ALL' || g.status === filter;
      const matchSearch =
        !search.trim() ||
        (g.guest_name &&
          g.guest_name.toLowerCase().includes(search.toLowerCase())) ||
        (g.phone_number && g.phone_number.includes(search));
      return matchFilter && matchSearch;
    });
  }, [guests, filter, search]);

  const rsvp = event?.rsvpSummary || {
    totalGuests: 0,
    acceptedCount: 0,
    declinedCount: 0,
    pendingCount: 0,
    checkedInCount: 0,
  };

  const acceptedPct = rsvp.totalGuests
    ? Math.round((rsvp.acceptedCount / rsvp.totalGuests) * 100)
    : 0;
  const declinedPct = rsvp.totalGuests
    ? Math.round((rsvp.declinedCount / rsvp.totalGuests) * 100)
    : 0;

  return (
    <div
      className="workspace-host-shell"
      style={{ minHeight: '100vh', background: 'var(--admin-bg, #fdf7f4)' }}
    >
      <a className="skip-link" href="#workspace-host-main">
        {lang === 'ar' ? 'انتقل إلى المحتوى' : 'Skip to content'}
      </a>
      {/* Top Header */}
      <header
        className="workspace-host-header"
        style={{
          background: 'var(--ivory)',
          borderBottom: '1px solid var(--border-soft)',
          padding: '0.8rem 1.5rem',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          position: 'sticky',
          top: 0,
          zIndex: 50,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <a href="/" style={{ textDecoration: 'none' }}>
            <BrandLogo />
          </a>
          <span
            style={{
              fontSize: '0.78rem',
              background: 'var(--rose-tint)',
              color: 'var(--rose-gold-deep)',
              padding: '0.2rem 0.6rem',
              borderRadius: 'var(--radius-pill)',
              fontWeight: 600,
            }}
          >
            {lang === 'ar' ? 'مساحة المضيف' : 'Host workspace'}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <LangSwitch />
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <span
              style={{
                width: '36px',
                height: '36px',
                borderRadius: '50%',
                background: 'var(--gradient-rose)',
                color: 'var(--ivory)',
                display: 'grid',
                placeItems: 'center',
                fontWeight: 700,
                fontSize: '0.9rem',
              }}
            >
              {user?.name ? user.name.trim().charAt(0) : 'H'}
            </span>
            <span
              style={{
                fontSize: '0.9rem',
                fontWeight: 600,
                color: 'var(--cocoa)',
              }}
              className="workspace-host-name"
            >
              {user?.name || (lang === 'ar' ? 'المضيف' : 'Host')}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              logout();
              navigate('/login');
            }}
            style={{
              background: 'none',
              border: '1px solid var(--border-soft)',
              borderRadius: 'var(--radius-pill)',
              padding: '0.35rem 0.85rem',
              fontSize: '0.85rem',
              color: 'var(--taupe)',
              cursor: 'pointer',
              fontWeight: 500,
            }}
          >
            {t.admin.nav.logout}
          </button>
        </div>
      </header>

      {/* Main Container */}
      <main
        tabIndex={-1}
        id="workspace-host-main"
        className="container workspace-host-main"
        style={{ paddingBlock: '2rem 4rem' }}
      >
        <div className="workspace-welcome">
          <span className="workspace-overline">
            MIRA / {lang === 'ar' ? 'مساحة المضيف' : 'Host workspace'}
          </span>
          <h1>
            {t.dashboard.welcome.replace(
              '{name}',
              user?.name?.split(' ')[0] || (lang === 'ar' ? 'المضيف' : 'host'),
            )}
          </h1>
          <p>{t.dashboard.tagline}</p>
        </div>
        {notice && (
          <div
            className={`workspace-notice${notice.error ? ' workspace-notice--error' : ''}`}
            role={notice.error ? 'alert' : 'status'}
          >
            <span>{notice.message}</span>
            <button
              type="button"
              className="workspace-icon-button"
              onClick={() => setNotice(null)}
              aria-label={t.billing.close}
            >
              ×
            </button>
          </div>
        )}
        {isLoading ? (
          <div className="workspace-loading" role="status">
            <div className="workspace-skeleton" />
            <div className="workspace-skeleton" />
            <span>
              {lang === 'ar'
                ? 'جارٍ تحميل تفاصيل مناسبتك…'
                : 'Loading your celebration…'}
            </span>
          </div>
        ) : loadError ? (
          <div className="workspace-empty" role="alert">
            <h2>
              {lang === 'ar'
                ? 'تعذر تحميل مساحة المضيف'
                : 'Your workspace could not be loaded'}
            </h2>
            <p>
              {lang === 'ar'
                ? 'يرجى التحقق من الاتصال والمحاولة مرة أخرى.'
                : 'Please check your connection and try again.'}
            </p>
            <button
              type="button"
              className="workspace-action"
              onClick={() => {
                setIsLoading(true);
                setLoadError(false);
                setRetryKey((key) => key + 1);
              }}
            >
              {lang === 'ar' ? 'إعادة المحاولة' : 'Try again'}
            </button>
          </div>
        ) : !event ? (
          <div className="workspace-empty">
            <CalendarIcon />
            <h2>
              {lang === 'ar'
                ? 'مناسبتك تبدأ من هنا'
                : 'Your next celebration starts here'}
            </h2>
            <p>
              {lang === 'ar'
                ? 'أنشئ مسودة لتبدأ بتعديل دعوتك.'
                : 'Create a draft to start editing your invitation.'}
            </p>
            {showCreateDraft ? (
              <div className="grid gap-3">
                <CreateDraftForm />
                <button
                  type="button"
                  onClick={() => setShowCreateDraft(false)}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: 'var(--taupe)',
                    fontSize: '0.88rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                    textDecoration: 'underline',
                    justifySelf: 'center',
                  }}
                >
                  {lang === 'ar' ? 'إلغاء' : 'Cancel'}
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="workspace-action"
                onClick={() => setShowCreateDraft(true)}
              >
                {lang === 'ar' ? 'إنشاء مسودة جديدة' : 'Create new draft'}
              </button>
            )}
          </div>
        ) : null}
        {event && !isLoading && !loadError && (
          <>
            {/* Welcome & Event Hero Card */}
            {event && (
              <div
                className="workspace-event-hero"
                style={{
                  background: 'var(--gradient-blush)',
                  border: '1px solid var(--border-soft)',
                  borderRadius: 'var(--radius-lg)',
                  padding: 'clamp(1.5rem, 3.5vw, 2.5rem)',
                  boxShadow: 'var(--shadow-sm)',
                  marginBottom: '2rem',
                  position: 'relative',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    flexWrap: 'wrap',
                    gap: '1.5rem',
                  }}
                >
                  <div>
                    <span
                      style={{
                        display: 'inline-block',
                        fontSize: '0.82rem',
                        fontWeight: 600,
                        letterSpacing: '0.12em',
                        textTransform: 'uppercase',
                        color: 'var(--rose-gold)',
                        marginBottom: '0.4rem',
                      }}
                    >
                      {event.template.name} • {event.status}
                    </span>
                    <h2
                      style={{
                        fontFamily: 'var(--font-heading)',
                        fontSize: 'clamp(1.8rem, 3.5vw, 2.8rem)',
                        color: 'var(--cocoa)',
                        marginBottom: '0.75rem',
                      }}
                    >
                      {event.event_title}
                    </h2>
                    <div
                      style={{
                        display: 'flex',
                        gap: '1.5rem',
                        flexWrap: 'wrap',
                        color: 'var(--taupe)',
                        fontSize: '0.95rem',
                      }}
                    >
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.4rem',
                        }}
                      >
                        <CalendarIcon />
                        {formatEventDateOnly(
                          event.event_date,
                          event.time_zone || event.timeZone,
                          lang === 'ar' ? 'ar-JO' : 'en-US',
                        ) ?? ''}
                      </span>
                      {event.location_name && (
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.4rem',
                          }}
                        >
                          <MapPinIcon />
                          {event.location_name}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Action Buttons */}
                  <div
                    style={{
                      display: 'flex',
                      gap: '0.75rem',
                      flexWrap: 'wrap',
                    }}
                  >
                    <Btn
                      href={
                        event.status === 'DRAFT'
                          ? `/dashboard/preview/${event.id}`
                          : event.slug
                          ? `/invite/${event.slug}`
                          : event.template.demoUrl &&
                              !event.template.demoUrl.includes('pages.dev')
                            ? event.template.demoUrl
                            : `/invite/${event.id}`
                      }
                      target="_blank"
                      rel="noopener noreferrer"
                      variant="primary"
                      icon={<ExternalIcon />}
                    >
                      {t.dashboard.previewInvite}
                    </Btn>
                    <button
                      type="button"
                      onClick={handleCopyLink}
                      className="workspace-button"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.5rem',
                        fontWeight: 600,
                        fontSize: '0.92rem',
                        color: 'var(--cocoa)',
                        cursor: 'pointer',
                      }}
                    >
                      {copied ? <CheckIcon /> : <CopyIcon />}
                      {copied ? t.dashboard.copied : t.dashboard.copyLink}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setFormError('');
                        setIsEditModalOpen(true);
                      }}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.5rem',
                        background: 'transparent',
                        border: '1px solid var(--border-soft)',
                        borderRadius: 'var(--radius-pill)',
                        padding: '0.65rem 1.1rem',
                        fontWeight: 600,
                        fontSize: '0.92rem',
                        color: 'var(--rose-gold-deep)',
                        cursor: 'pointer',
                      }}
                    >
                      <EditIcon /> {t.dashboard.editEvent}
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsCheckoutOpen(true)}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.5rem',
                        background:
                          event.status === 'DRAFT'
                            ? 'var(--teal)'
                            : 'var(--sand-card)',
                        color:
                          event.status === 'DRAFT'
                            ? 'var(--ivory)'
                            : 'var(--teal)',
                        border:
                          event.status === 'DRAFT'
                            ? 'none'
                            : '1px solid var(--border-soft)',
                        borderRadius: 'var(--radius-pill)',
                        padding: '0.65rem 1.3rem',
                        fontWeight: 600,
                        fontSize: '0.92rem',
                        cursor: 'pointer',
                        boxShadow:
                          event.status === 'DRAFT'
                            ? '0 4px 14px rgba(18, 54, 58, 0.25)'
                            : 'var(--shadow-xs)',
                      }}
                    >
                      <span>💳</span> {lang === 'ar' ? 'الباقات والنشر' : 'Plans and publishing'}
                    </button>
                  </div>
                </div>

                <EventCountdown date={event.event_date} />
              </div>
            )}

            {event?.status === 'DRAFT' && (
              <DraftDesignEditor key={event.id} eventId={event.id} templateSlug={event.template.slug} />
            )}

            {/* RSVP Stats Grid & Donut Chart */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns:
                  'repeat(auto-fit, minmax(min(100%, 320px), 1fr))',
                gap: '1.5rem',
                marginBottom: '2.5rem',
              }}
            >
              {/* Donut Chart Card */}
              <div
                className="workspace-card"
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                }}
              >
                <h2
                  style={{
                    fontSize: '1.2rem',
                    color: 'var(--cocoa)',
                    marginBottom: '1rem',
                  }}
                >
                  {t.dashboard.rsvpStatsTitle}
                </h2>

                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '2rem',
                    flexWrap: 'wrap',
                  }}
                >
                  {/* SVG Donut */}
                  <div
                    style={{
                      position: 'relative',
                      width: '130px',
                      height: '130px',
                    }}
                  >
                    <svg
                      width="130"
                      height="130"
                      viewBox="0 0 100 100"
                      style={{ transform: 'rotate(-90deg)' }}
                    >
                      <circle
                        cx="50"
                        cy="50"
                        r="40"
                        stroke="rgba(184, 115, 90, 0.12)"
                        strokeWidth="12"
                        fill="none"
                      />
                      {/* Confirmed green segment */}
                      <circle
                        cx="50"
                        cy="50"
                        r="40"
                        stroke="#4f7d5b"
                        strokeWidth="12"
                        fill="none"
                        strokeDasharray={`${acceptedPct * 2.51} 251.2`}
                        strokeLinecap="round"
                      />
                      {/* Declined red segment */}
                      <circle
                        cx="50"
                        cy="50"
                        r="40"
                        stroke="#b0564f"
                        strokeWidth="12"
                        fill="none"
                        strokeDashoffset={`-${acceptedPct * 2.51}`}
                        strokeDasharray={`${declinedPct * 2.51} 251.2`}
                      />
                    </svg>
                    <div
                      style={{
                        position: 'absolute',
                        inset: 0,
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <span
                        style={{
                          fontSize: '1.4rem',
                          fontWeight: 700,
                          color: 'var(--cocoa)',
                          lineHeight: 1,
                        }}
                      >
                        {acceptedPct}%
                      </span>
                      <span
                        style={{ fontSize: '0.72rem', color: 'var(--taupe)' }}
                      >
                        {t.dashboard.confirmed}
                      </span>
                    </div>
                  </div>

                  {/* Legend */}
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.6rem',
                      fontSize: '0.88rem',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.5rem',
                      }}
                    >
                      <span
                        style={{
                          width: '12px',
                          height: '12px',
                          borderRadius: '3px',
                          background: '#4f7d5b',
                        }}
                      />
                      <span>
                        {t.dashboard.confirmed}:{' '}
                        <strong>{rsvp.acceptedCount}</strong>
                      </span>
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.5rem',
                      }}
                    >
                      <span
                        style={{
                          width: '12px',
                          height: '12px',
                          borderRadius: '3px',
                          background: '#b0564f',
                        }}
                      />
                      <span>
                        {t.dashboard.declined}:{' '}
                        <strong>{rsvp.declinedCount}</strong>
                      </span>
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.5rem',
                      }}
                    >
                      <span
                        style={{
                          width: '12px',
                          height: '12px',
                          borderRadius: '3px',
                          background: '#a9752f',
                        }}
                      />
                      <span>
                        {t.dashboard.pending}:{' '}
                        <strong>{rsvp.pendingCount}</strong>
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Quick Counter Chips */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(2, 1fr)',
                  gap: '1rem',
                }}
              >
                {[
                  {
                    label: t.dashboard.totalInvited,
                    val: rsvp.totalGuests,
                    color: 'var(--cocoa)',
                    icon: <UsersIcon />,
                  },
                  {
                    label: t.dashboard.confirmed,
                    val: rsvp.acceptedCount,
                    color: '#4f7d5b',
                    icon: <CheckIcon />,
                  },
                  {
                    label: t.dashboard.declined,
                    val: rsvp.declinedCount,
                    color: '#b0564f',
                    icon: <CloseIcon />,
                  },
                  {
                    label: t.dashboard.checkedIn,
                    val: rsvp.checkedInCount,
                    color: 'var(--rose-gold-deep)',
                    icon: <MapPinIcon />,
                  },
                ].map((stat, i) => (
                  <div
                    key={i}
                    className="workspace-card"
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                      }}
                    >
                      <span
                        style={{
                          fontSize: '0.85rem',
                          color: 'var(--taupe)',
                          fontWeight: 600,
                        }}
                      >
                        {stat.label}
                      </span>
                      <span style={{ color: stat.color }}>{stat.icon}</span>
                    </div>
                    <span
                      style={{
                        fontSize: '2rem',
                        fontFamily: 'var(--font-serif-en)',
                        fontWeight: 700,
                        color: stat.color,
                        marginTop: '0.5rem',
                      }}
                    >
                      {stat.val}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <GuestFollowUpPanel eventId={event.id} />

            {/* Guest Management Table Section */}
            <section
              className="workspace-card"
              style={{ marginBottom: '2.5rem' }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: '1.5rem',
                  flexWrap: 'wrap',
                  gap: '1rem',
                }}
              >
                <h2
                  style={{
                    fontSize: '1.35rem',
                    color: 'var(--cocoa)',
                    margin: 0,
                  }}
                >
                  {t.dashboard.guestsTitle} ({filteredGuests.length})
                </h2>
                <div
                  style={{
                    display: 'flex',
                    gap: '0.6rem',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                  }}
                >
                  <input
                    type="file"
                    ref={excelInputRef}
                    accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                    style={{ display: 'none' }}
                    onChange={handleImportExcel}
                  />
                  <button
                    type="button"
                    onClick={() => excelInputRef.current?.click()}
                    disabled={isImportingExcel}
                    className="workspace-button"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.4rem',
                      color: 'var(--cocoa)',
                      fontWeight: 600,
                      fontSize: '0.85rem',
                      cursor: isImportingExcel ? 'not-allowed' : 'pointer',
                      opacity: isImportingExcel ? 0.6 : 1,
                    }}
                  >
                    📥{' '}
                    {isImportingExcel
                      ? lang === 'ar'
                        ? 'جارٍ الاستيراد…'
                        : 'Importing…'
                      : lang === 'ar'
                        ? 'استيراد Excel'
                        : 'Import Excel'}
                  </button>
                  <button
                    type="button"
                    onClick={handleExportExcel}
                    disabled={isExportingExcel}
                    className="workspace-button"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.4rem',
                      color: 'var(--cocoa)',
                      fontWeight: 600,
                      fontSize: '0.85rem',
                      cursor: isExportingExcel ? 'not-allowed' : 'pointer',
                      opacity: isExportingExcel ? 0.6 : 1,
                    }}
                  >
                    📤{' '}
                    {isExportingExcel
                      ? lang === 'ar'
                        ? 'جارٍ التصدير…'
                        : 'Exporting…'
                      : lang === 'ar'
                        ? 'تصدير Excel'
                        : 'Export Excel'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setFormError('');
                      setIsAddGuestOpen(true);
                    }}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.4rem',
                      background: 'var(--gradient-rose)',
                      color: 'var(--ivory)',
                      border: 'none',
                      borderRadius: 'var(--radius-pill)',
                      padding: '0.6rem 1.25rem',
                      fontWeight: 600,
                      fontSize: '0.9rem',
                      cursor: 'pointer',
                      boxShadow: 'var(--shadow-sm)',
                    }}
                  >
                    <PlusIcon /> {t.dashboard.addGuest}
                  </button>
                </div>
              </div>

              {/* Search & Filter Toolbar */}
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: '1.25rem',
                  flexWrap: 'wrap',
                  gap: '1rem',
                }}
              >
                {/* Search */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.5rem',
                    background: 'var(--ivory-pale)',
                    border: '1px solid var(--border-soft)',
                    borderRadius: 'var(--radius-pill)',
                    padding: '0.4rem 1rem',
                    flex: '1',
                    maxWidth: '360px',
                  }}
                >
                  <span style={{ color: 'var(--taupe)' }}>
                    <SearchIcon />
                  </span>
                  <input
                    type="search"
                    aria-label={t.dashboard.searchGuests}
                    value={search}
                    placeholder={t.dashboard.searchGuests}
                    onChange={(e) => setSearch(e.target.value)}
                    style={{
                      border: 'none',
                      background: 'none',
                      outline: 'none',
                      fontSize: '0.9rem',
                      color: 'var(--cocoa)',
                      width: '100%',
                    }}
                  />
                </div>

                {/* Filter Tabs */}
                <div
                  style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}
                >
                  {(['ALL', 'ACCEPTED', 'DECLINED', 'PENDING'] as const).map(
                    (f) => {
                      const label =
                        f === 'ALL'
                          ? t.dashboard.filterAll
                          : f === 'ACCEPTED'
                            ? t.dashboard.filterConfirmed
                            : f === 'DECLINED'
                              ? t.dashboard.filterDeclined
                              : t.dashboard.filterPending;
                      const active = filter === f;
                      return (
                        <button
                          key={f}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setFilter(f)}
                          style={{
                            border: active
                              ? '1px solid transparent'
                              : '1px solid var(--border-soft)',
                            background: active ? 'var(--cocoa)' : 'transparent',
                            color: active ? 'var(--ivory)' : 'var(--taupe)',
                            borderRadius: 'var(--radius-pill)',
                            padding: '0.35rem 0.85rem',
                            fontSize: '0.82rem',
                            fontWeight: 600,
                            cursor: 'pointer',
                          }}
                        >
                          {label}
                        </button>
                      );
                    },
                  )}
                </div>
              </div>

              {/* Table */}
              <div
                className="workspace-table-scroll"
                tabIndex={0}
                role="region"
                aria-label={t.dashboard.guestsTitle}
              >
                <table
                  className="workspace-table"
                  style={{
                    width: '100%',
                    borderCollapse: 'collapse',
                    textAlign: 'start',
                    fontSize: '0.92rem',
                  }}
                >
                  <thead>
                    <tr
                      style={{
                        borderBottom: '1px solid var(--border-fine)',
                        color: 'var(--taupe)',
                      }}
                    >
                      <th
                        scope="col"
                        style={{
                          padding: '0.75rem 0.5rem',
                          textAlign: 'start',
                        }}
                      >
                        {t.dashboard.colGuest}
                      </th>
                      <th
                        scope="col"
                        style={{
                          padding: '0.75rem 0.5rem',
                          textAlign: 'start',
                        }}
                      >
                        {t.dashboard.colPhone}
                      </th>
                      <th
                        scope="col"
                        style={{
                          padding: '0.75rem 0.5rem',
                          textAlign: 'center',
                        }}
                      >
                        {t.dashboard.colCompanions}
                      </th>
                      <th
                        scope="col"
                        style={{
                          padding: '0.75rem 0.5rem',
                          textAlign: 'center',
                        }}
                      >
                        {t.dashboard.colStatus}
                      </th>
                      <th
                        scope="col"
                        style={{
                          padding: '0.75rem 0.5rem',
                          textAlign: 'center',
                        }}
                      >
                        {t.dashboard.colCheckedIn}
                      </th>
                      <th
                        scope="col"
                        style={{
                          padding: '0.75rem 0.5rem',
                          textAlign: 'center',
                        }}
                      >
                        {t.dashboard.colActions}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {!Array.isArray(filteredGuests) ||
                    filteredGuests.length === 0 ? (
                      <tr>
                        <td
                          colSpan={6}
                          style={{
                            padding: '2rem',
                            textAlign: 'center',
                            color: 'var(--taupe)',
                          }}
                        >
                          {t.dashboard.noGuestsFound}
                        </td>
                      </tr>
                    ) : (
                      filteredGuests.map((g) => (
                        <tr
                          key={g.id}
                          style={{
                            borderBottom: '1px solid var(--border-fine)',
                          }}
                        >
                          <td style={{ padding: '0.85rem 0.5rem' }}>
                            <span
                              style={{ fontWeight: 600, color: 'var(--cocoa)' }}
                            >
                              {g.guest_name}
                            </span>
                            {g.notes && (
                              <span
                                style={{
                                  display: 'block',
                                  fontSize: '0.78rem',
                                  color: 'var(--taupe)',
                                }}
                              >
                                {g.notes}
                              </span>
                            )}
                          </td>
                          <td
                            dir="ltr"
                            style={{
                              padding: '0.85rem 0.5rem',
                              fontFamily: 'monospace',
                            }}
                          >
                            {g.phone_number || '—'}
                          </td>
                          <td
                            style={{
                              padding: '0.85rem 0.5rem',
                              textAlign: 'center',
                            }}
                          >
                            +{g.companions_confirmed || 0}
                          </td>
                          <td
                            style={{
                              padding: '0.85rem 0.5rem',
                              textAlign: 'center',
                            }}
                          >
                            <span
                              style={{
                                display: 'inline-block',
                                padding: '0.2rem 0.65rem',
                                borderRadius: 'var(--radius-pill)',
                                fontSize: '0.78rem',
                                fontWeight: 600,
                                background:
                                  g.status === 'ACCEPTED'
                                    ? 'rgba(79, 125, 91, 0.15)'
                                    : g.status === 'DECLINED'
                                      ? 'rgba(176, 86, 79, 0.15)'
                                      : 'rgba(169, 117, 47, 0.15)',
                                color:
                                  g.status === 'ACCEPTED'
                                    ? '#4f7d5b'
                                    : g.status === 'DECLINED'
                                      ? '#b0564f'
                                      : '#a9752f',
                              }}
                            >
                              {g.status === 'ACCEPTED'
                                ? t.dashboard.confirmed
                                : g.status === 'DECLINED'
                                  ? t.dashboard.declined
                                  : t.dashboard.pending}
                            </span>
                          </td>
                          <td
                            style={{
                              padding: '0.85rem 0.5rem',
                              textAlign: 'center',
                            }}
                          >
                            <button
                              type="button"
                              disabled={processingGuestId !== null}
                              aria-pressed={g.checked_in}
                              onClick={() => handleToggleCheckIn(g.id)}
                              style={{
                                border: '1px solid',
                                borderColor: g.checked_in
                                  ? '#4f7d5b'
                                  : 'var(--border-soft)',
                                background: g.checked_in
                                  ? '#4f7d5b'
                                  : 'transparent',
                                color: g.checked_in
                                  ? 'var(--ivory)'
                                  : 'var(--taupe)',
                                borderRadius: 'var(--radius-pill)',
                                padding: '0.25rem 0.75rem',
                                fontSize: '0.78rem',
                                cursor: 'pointer',
                                fontWeight: 600,
                              }}
                            >
                              {g.checked_in
                                ? `✓ ${t.dashboard.checkedIn}`
                                : t.dashboard.checkInAction}
                            </button>
                          </td>
                          <td
                            style={{
                              padding: '0.85rem 0.5rem',
                              textAlign: 'center',
                            }}
                          >
                            <div
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.35rem',
                              }}
                            >
                              <button
                                type="button"
                                aria-label={`${lang === 'ar' ? 'نسخ رابط الدعوة الخاص' : 'Copy invitation link for'} ${g.guest_name}`}
                                title={
                                  lang === 'ar'
                                    ? 'نسخ رابط الدعوة الخاص'
                                    : 'Copy guest invitation link'
                                }
                                onClick={() => handleCopyGuestLink(g)}
                                style={{
                                  background:
                                    copiedGuestId === g.id
                                      ? 'var(--cocoa)'
                                      : 'transparent',
                                  color:
                                    copiedGuestId === g.id
                                      ? 'var(--ivory)'
                                      : 'var(--taupe)',
                                  border: '1px solid var(--border-soft)',
                                  borderRadius: 'var(--radius-pill)',
                                  padding: '0.25rem 0.55rem',
                                  fontSize: '0.75rem',
                                  cursor: 'pointer',
                                  fontWeight: 600,
                                }}
                              >
                                {copiedGuestId === g.id ? '✓' : '🔗'}
                              </button>
                              <button
                                type="button"
                                aria-label={`${lang === 'ar' ? 'حذف الضيف' : 'Delete guest'} ${g.guest_name}`}
                                title={
                                  lang === 'ar' ? 'حذف الضيف' : 'Delete guest'
                                }
                                disabled={processingGuestId !== null}
                                onClick={() => handleDeleteGuest(g.id)}
                                style={{
                                  background: 'transparent',
                                  color: '#b0564f',
                                  border: '1px solid rgba(176,86,79,0.3)',
                                  borderRadius: 'var(--radius-pill)',
                                  padding: '0.25rem 0.5rem',
                                  fontSize: '0.75rem',
                                  cursor: 'pointer',
                                  fontWeight: 600,
                                }}
                              >
                                ✕
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Wishes Wall & Gallery Grid */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns:
                  'repeat(auto-fit, minmax(min(100%, 320px), 1fr))',
                gap: '1.5rem',
              }}
            >
              {/* Wishes Wall */}
              <div className="workspace-card">
                <h2
                  style={{
                    fontSize: '1.25rem',
                    color: 'var(--cocoa)',
                    marginBottom: '0.4rem',
                  }}
                >
                  💌 {t.dashboard.wishesTitle}
                </h2>
                <p
                  style={{
                    fontSize: '0.85rem',
                    color: 'var(--taupe)',
                    marginBottom: '1.25rem',
                  }}
                >
                  {t.dashboard.wishesSubtitle}
                </p>

                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.85rem',
                    maxHeight: '380px',
                    overflowY: 'auto',
                  }}
                >
                  {Array.isArray(wishes) && wishes.length > 0 ? (
                    wishes.map((w) => (
                      <div
                        key={w.id}
                        style={{
                          background: 'var(--ivory-pale)',
                          border: '1px solid var(--border-fine)',
                          borderRadius: 'var(--radius-md)',
                          padding: '1rem',
                          fontSize: '0.9rem',
                        }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            marginBottom: '0.35rem',
                          }}
                        >
                          <span
                            style={{ fontWeight: 600, color: 'var(--cocoa)' }}
                          >
                            {w.author_name}
                          </span>
                          <span style={{ color: 'var(--rose-gold)' }}>
                            <HeartIcon />
                          </span>
                        </div>
                        <p
                          style={{
                            color: 'var(--taupe)',
                            lineHeight: 1.5,
                            margin: 0,
                          }}
                        >
                          {w.message}
                        </p>
                      </div>
                    ))
                  ) : (
                    <div
                      style={{
                        textAlign: 'center',
                        padding: '1.5rem',
                        color: 'var(--taupe)',
                        fontSize: '0.88rem',
                      }}
                    >
                      {lang === 'ar'
                        ? 'لا توجد رسائل تهنئة حتى الآن'
                        : 'No guestbook wishes yet'}
                    </div>
                  )}
                </div>
              </div>

              {/* Photo Gallery Preview */}
              <div className="workspace-card">
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: '0.4rem',
                  }}
                >
                  <h2
                    style={{
                      fontSize: '1.25rem',
                      color: 'var(--cocoa)',
                      margin: 0,
                    }}
                  >
                    📸 {t.dashboard.galleryTitle}
                  </h2>
                  <input
                    type="file"
                    ref={fileInputRef}
                    accept="image/jpeg,image/png,image/webp"
                    style={{ display: 'none' }}
                    onChange={handleFileSelect}
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isUploading}
                    style={{
                      background: 'none',
                      border: '1px dashed var(--border-soft)',
                      borderRadius: 'var(--radius-pill)',
                      padding: '0.3rem 0.75rem',
                      fontSize: '0.8rem',
                      color: 'var(--rose-gold-deep)',
                      fontWeight: 600,
                      cursor: isUploading ? 'not-allowed' : 'pointer',
                      opacity: isUploading ? 0.6 : 1,
                    }}
                  >
                    {isUploading
                      ? lang === 'ar'
                        ? 'جارٍ الرفع…'
                        : 'Uploading…'
                      : `+ ${t.dashboard.uploadPhoto}`}
                  </button>
                </div>
                <p
                  style={{
                    fontSize: '0.85rem',
                    color: 'var(--taupe)',
                    marginBottom: '1.25rem',
                  }}
                >
                  {t.dashboard.gallerySubtitle}
                </p>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(2, 1fr)',
                    gap: '0.75rem',
                  }}
                >
                  {(Array.isArray(event?.gallery) ? event.gallery : []).map(
                    (img) => (
                      <div
                        key={img.id}
                        style={{
                          borderRadius: 'var(--radius-md)',
                          overflow: 'hidden',
                          aspectRatio: '4/3',
                          border: '1px solid var(--border-soft)',
                        }}
                      >
                        <img
                          src={img.image_url}
                          alt={
                            lang === 'ar' ? 'صورة من المناسبة' : 'Event memory'
                          }
                          loading="lazy"
                          decoding="async"
                          style={{
                            width: '100%',
                            height: '100%',
                            objectFit: 'cover',
                          }}
                        />
                      </div>
                    ),
                  )}
                </div>
              </div>

              {/* Billing & Orders History Section */}
              <div
                className="workspace-card"
                style={{ gridColumn: '1 / -1', marginTop: '1rem' }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: '1.25rem',
                    flexWrap: 'wrap',
                    gap: '1rem',
                  }}
                >
                  <div>
                    <h2
                      style={{
                        fontSize: '1.25rem',
                        color: 'var(--cocoa)',
                        margin: 0,
                      }}
                    >
                      💳 {t.billing.ordersHistoryTitle}
                    </h2>
                    <p
                      style={{
                        fontSize: '0.85rem',
                        color: 'var(--taupe)',
                        marginTop: '0.25rem',
                        margin: '0.25rem 0 0 0',
                      }}
                    >
                      {event?.status === 'DRAFT'
                        ? t.billing.orderStatusDraft
                        : t.billing.pricingSubtitle}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsCheckoutOpen(true)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.5rem',
                      background: 'var(--teal)',
                      color: 'var(--ivory)',
                      border: 'none',
                      borderRadius: 'var(--radius-pill)',
                      padding: '0.5rem 1.2rem',
                      fontSize: '0.85rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    + {t.billing.activateEvent}
                  </button>
                </div>

                {!Array.isArray(orders) || orders.length === 0 ? (
                  <div
                    style={{
                      textAlign: 'center',
                      padding: '2rem 1rem',
                      color: 'var(--taupe)',
                      fontSize: '0.9rem',
                    }}
                  >
                    <p style={{ margin: 0 }}>{t.billing.noOrders}</p>
                    {event?.status === 'DRAFT' && (
                      <button
                        type="button"
                        onClick={() => setIsCheckoutOpen(true)}
                        style={{
                          marginTop: '0.75rem',
                          background: 'none',
                          border: '1px dashed var(--brass)',
                          color: 'var(--teal)',
                          padding: '0.45rem 1rem',
                          borderRadius: 'var(--radius-pill)',
                          fontSize: '0.85rem',
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        {t.billing.proceedToPayment} →
                      </button>
                    )}
                  </div>
                ) : (
                  <div
                    className="workspace-table-scroll"
                    tabIndex={0}
                    role="region"
                    aria-label={t.billing.ordersHistoryTitle}
                  >
                    <table
                      className="workspace-table"
                      style={{
                        width: '100%',
                        borderCollapse: 'collapse',
                        fontSize: '0.88rem',
                      }}
                    >
                      <thead>
                        <tr
                          style={{
                            borderBottom: '1px solid var(--border-soft)',
                            textAlign: lang === 'ar' ? 'right' : 'left',
                            color: 'var(--taupe)',
                          }}
                        >
                          <th scope="col" style={{ padding: '0.75rem' }}>
                            {t.billing.colOrderNumber}
                          </th>
                          <th scope="col" style={{ padding: '0.75rem' }}>
                            {t.billing.colAmount}
                          </th>
                          <th scope="col" style={{ padding: '0.75rem' }}>
                            {t.billing.colStatus}
                          </th>
                          <th scope="col" style={{ padding: '0.75rem' }}>
                            {t.billing.colReceipt}
                          </th>
                          <th scope="col" style={{ padding: '0.75rem' }}>
                            {t.billing.colDate}
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {orders.map((ord) => {
                          const isPending = ord.status === 'PENDING';
                          const isCompleted =
                            ord.status === 'COMPLETED' ||
                            ord.status === 'VERIFIED';
                          const receiptUrl =
                            ord.manualVerification?.receipt_image_url ||
                            ord.manualVerification?.receiptImageUrl;

                          return (
                            <tr
                              key={ord.id}
                              style={{
                                borderBottom: '1px solid var(--border-fine)',
                              }}
                            >
                              <td
                                style={{
                                  padding: '0.75rem',
                                  fontWeight: 600,
                                  color: 'var(--cocoa)',
                                }}
                              >
                                {ord.orderNumber ||
                                  ord.id.slice(0, 8).toUpperCase()}
                              </td>
                              <td
                                style={{
                                  padding: '0.75rem',
                                  color: 'var(--teal)',
                                  fontWeight: 600,
                                }}
                              >
                                {ord.amount} {ord.currency}
                              </td>
                              <td style={{ padding: '0.75rem' }}>
                                <span
                                  style={{
                                    display: 'inline-block',
                                    padding: '0.2rem 0.65rem',
                                    borderRadius: 'var(--radius-pill)',
                                    fontSize: '0.75rem',
                                    fontWeight: 600,
                                    background: isPending
                                      ? 'rgba(184, 138, 74, 0.15)'
                                      : isCompleted
                                        ? 'rgba(34, 197, 94, 0.15)'
                                        : 'rgba(239, 68, 68, 0.15)',
                                    color: isPending
                                      ? 'var(--brass)'
                                      : isCompleted
                                        ? '#166534'
                                        : '#991b1b',
                                  }}
                                >
                                  {isPending
                                    ? `⏳ ${t.billing.orderStatusPending}`
                                    : isCompleted
                                      ? `✓ ${t.billing.orderStatusCompleted}`
                                      : `✕ ${t.billing.orderStatusRejected}`}
                                </span>
                              </td>
                              <td style={{ padding: '0.75rem' }}>
                                {receiptUrl ? (
                                  <a
                                    href={receiptUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    style={{
                                      color: 'var(--brass)',
                                      textDecoration: 'underline',
                                      fontSize: '0.8rem',
                                    }}
                                  >
                                    {t.billing.viewReceipt} ↗
                                  </a>
                                ) : (
                                  <span
                                    style={{
                                      color: 'var(--taupe)',
                                      fontSize: '0.8rem',
                                    }}
                                  >
                                    —
                                  </span>
                                )}
                              </td>
                              <td
                                style={{
                                  padding: '0.75rem',
                                  color: 'var(--taupe)',
                                  fontSize: '0.8rem',
                                }}
                              >
                                {new Date(ord.createdAt).toLocaleDateString(
                                  lang === 'ar' ? 'ar-JO' : 'en-US',
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </main>

      {/* Edit Event Settings Modal */}
      <dialog
        ref={editDialogRef}
        className="workspace-dialog"
        aria-labelledby="workspace-edit-title"
        onClose={() => setIsEditModalOpen(false)}
        onClick={(e) => {
          if (e.target === e.currentTarget) setIsEditModalOpen(false);
        }}
      >
        <div className="workspace-dialog__panel">
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: '1.5rem',
            }}
          >
            <h3
              id="workspace-edit-title"
              style={{ fontSize: '1.3rem', color: 'var(--cocoa)', margin: 0 }}
            >
              {t.dashboard.eventDetailsModal}
            </h3>
            <button
              type="button"
              onClick={() => setIsEditModalOpen(false)}
              aria-label={t.billing.close}
              style={{
                background: 'none',
                border: 'none',
                color: 'var(--taupe)',
                cursor: 'pointer',
              }}
            >
              <CloseIcon />
            </button>
          </div>

          <form
            onSubmit={handleSaveEvent}
            style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}
          >
            {formError && (
              <p className="workspace-form-error" role="alert">
                {formError}
              </p>
            )}
            <div className="field">
              <label className="field__label" htmlFor="event-title">
                {t.admin.colEventTitle}
              </label>
              <div className="field__control">
                <input
                  id="event-title"
                  required
                  type="text"
                  className="field__input"
                  value={editForm.title}
                  onChange={(e) =>
                    setEditForm({ ...editForm, title: e.target.value })
                  }
                />
              </div>
            </div>

            <div className="field">
              <label className="field__label" htmlFor="event-date">
                {t.dashboard.dateLabel}
              </label>
              <div className="field__control">
                <input
                  id="event-date"
                  required
                  type="datetime-local"
                  className="field__input"
                  value={editForm.date}
                  onChange={(e) =>
                    setEditForm({ ...editForm, date: e.target.value })
                  }
                />
              </div>
            </div>

            <div className="field">
              <label className="field__label" htmlFor="event-timezone">
                {lang === 'ar' ? 'منطقة التوقيت للمكان' : 'Venue time zone'}
              </label>
              <div className="field__control">
                <select
                  id="event-timezone"
                  className="field__input"
                  value={editForm.timeZone}
                  onChange={(e) =>
                    setEditForm({ ...editForm, timeZone: e.target.value })
                  }
                >
                  {!VENUE_TIME_ZONES.some((tz) => tz.value === editForm.timeZone) && (
                    <option value={editForm.timeZone}>{editForm.timeZone}</option>
                  )}
                  {VENUE_TIME_ZONES.map((tz) => (
                    <option key={tz.value} value={tz.value}>
                      {lang === 'ar' ? tz.labelAr : tz.labelEn} — {tz.value}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="field">
              <label className="field__label" htmlFor="event-location">
                {t.dashboard.venueLabel}
              </label>
              <div className="field__control">
                <input
                  id="event-location"
                  type="text"
                  className="field__input"
                  value={editForm.location}
                  onChange={(e) =>
                    setEditForm({ ...editForm, location: e.target.value })
                  }
                />
              </div>
            </div>

            <div style={{ display: 'flex', gap: '0.75rem', marginTop: '1rem' }}>
              <Btn
                type="submit"
                variant="primary"
                size="md"
                disabled={isSavingEvent}
              >
                {isSavingEvent ? t.dashboard.saving : t.dashboard.saveChanges}
              </Btn>
              <button
                type="button"
                onClick={() => setIsEditModalOpen(false)}
                style={{
                  border: '1px solid var(--border-soft)',
                  background: 'none',
                  borderRadius: 'var(--radius-pill)',
                  padding: '0.5rem 1.2rem',
                  cursor: 'pointer',
                }}
              >
                {t.dashboard.cancel}
              </button>
            </div>
          </form>
        </div>
      </dialog>

      {/* Add Guest Modal */}
      <dialog
        ref={guestDialogRef}
        className="workspace-dialog"
        aria-labelledby="workspace-guest-title"
        onClose={() => setIsAddGuestOpen(false)}
        onClick={(e) => {
          if (e.target === e.currentTarget) setIsAddGuestOpen(false);
        }}
      >
        <div className="workspace-dialog__panel">
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: '1.5rem',
            }}
          >
            <h3
              id="workspace-guest-title"
              style={{ fontSize: '1.3rem', color: 'var(--cocoa)', margin: 0 }}
            >
              {t.dashboard.addGuestModalTitle}
            </h3>
            <button
              type="button"
              onClick={() => setIsAddGuestOpen(false)}
              aria-label={t.billing.close}
              style={{
                background: 'none',
                border: 'none',
                color: 'var(--taupe)',
                cursor: 'pointer',
              }}
            >
              <CloseIcon />
            </button>
          </div>

          <form
            onSubmit={handleAddGuest}
            style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}
          >
            {formError && (
              <p className="workspace-form-error" role="alert">
                {formError}
              </p>
            )}
            <div className="field">
              <label className="field__label" htmlFor="guest-name">
                {t.dashboard.guestNameLabel} *
              </label>
              <div className="field__control">
                <input
                  id="guest-name"
                  type="text"
                  required
                  className="field__input"
                  autoComplete="name"
                  placeholder={lang === 'ar' ? 'الاسم الكامل' : 'Full name'}
                  value={guestForm.name}
                  onChange={(e) =>
                    setGuestForm({ ...guestForm, name: e.target.value })
                  }
                />
              </div>
            </div>

            <div className="field">
              <label className="field__label" htmlFor="guest-phone">
                {t.dashboard.colPhone}
              </label>
              <div className="field__control">
                <input
                  id="guest-phone"
                  type="tel"
                  className="field__input"
                  dir="ltr"
                  autoComplete="tel"
                  placeholder="+962 79…"
                  value={guestForm.phone}
                  onChange={(e) =>
                    setGuestForm({ ...guestForm, phone: e.target.value })
                  }
                />
              </div>
            </div>

            <div className="field">
              <label className="field__label" htmlFor="guest-companions">
                {t.dashboard.companionsLabel}
              </label>
              <div className="field__control">
                <input
                  id="guest-companions"
                  type="number"
                  min="0"
                  max="10"
                  className="field__input"
                  value={guestForm.companions}
                  onChange={(e) =>
                    setGuestForm({
                      ...guestForm,
                      companions: Number(e.target.value),
                    })
                  }
                />
              </div>
            </div>

            <div className="field">
              <label className="field__label" htmlFor="guest-notes">
                {t.dashboard.notesLabel}
              </label>
              <div className="field__control">
                <input
                  id="guest-notes"
                  type="text"
                  className="field__input"
                  placeholder={lang === 'ar' ? 'مثال: طاولة ٤' : 'e.g. Table 4'}
                  value={guestForm.notes}
                  onChange={(e) =>
                    setGuestForm({ ...guestForm, notes: e.target.value })
                  }
                />
              </div>
            </div>

            <div style={{ display: 'flex', gap: '0.75rem', marginTop: '1rem' }}>
              <Btn
                type="submit"
                variant="primary"
                size="md"
                disabled={isAddingGuest}
              >
                {isAddingGuest
                  ? lang === 'ar'
                    ? 'جارٍ الإضافة…'
                    : 'Adding guest…'
                  : t.dashboard.addGuest}
              </Btn>
              <button
                type="button"
                onClick={() => setIsAddGuestOpen(false)}
                style={{
                  border: '1px solid var(--border-soft)',
                  background: 'none',
                  borderRadius: 'var(--radius-pill)',
                  padding: '0.5rem 1.2rem',
                  cursor: 'pointer',
                }}
              >
                {t.dashboard.cancel}
              </button>
            </div>
          </form>
        </div>
      </dialog>

      {/* CliQ Billing & Payment Modal */}
      {event && isCheckoutOpen && (
        <CliqCheckoutModal
          isOpen={isCheckoutOpen}
          onClose={() => setIsCheckoutOpen(false)}
          eventId={event.id}
          eventStatus={event.status}
          eventTitle={event.event_title}
          onOrderCompleted={() => {
            billingApi
              .getMyOrders()
              .then(updateOrdersState)
              .catch(() => setOrders([]));
            eventsService
              .getMyEvent()
              .then((ev) => {
                if (ev) setEvent(ev);
              })
              .catch(() => {});
          }}
        />
      )}
    </div>
  );
}
