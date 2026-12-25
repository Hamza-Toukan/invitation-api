import { useEffect, useState, type FormEvent } from 'react';
import { templatesApi, type CatalogTemplate } from '../services/api/templates.api';
import { eventsService } from '../services/eventsService';
import { useLang } from '../i18n/LanguageContext';
import {
  DEFAULT_EVENT_TIME_ZONE,
  VENUE_TIME_ZONES,
  venueDateTimeLocalToIso,
} from '../utils/eventTime';

export function CreateDraftForm() {
  const ar = useLang().lang === 'ar';
  const [templates, setTemplates] = useState<CatalogTemplate[]>();
  const [timeZone, setTimeZone] = useState(DEFAULT_EVENT_TIME_ZONE);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    templatesApi
      .list()
      .then((items) => {
        if (active) setTemplates(items);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      active = false;
    };
  }, []);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (saving) return;
    const data = new FormData(e.currentTarget);
    setSaving(true);
    setError('');
    try {
      const selectedTz = String(data.get('timeZone') || timeZone || DEFAULT_EVENT_TIME_ZONE);
      await eventsService.createEvent({
        templateId: String(data.get('template')),
        eventTitle: String(data.get('title')).trim(),
        eventDate: venueDateTimeLocalToIso(String(data.get('date')), selectedTz),
        timeZone: selectedTz,
      });
      window.location.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setSaving(false);
    }
  }

  return (
    <form className="mx-auto grid max-w-md gap-3 text-start" onSubmit={submit}>
      <label>
        {ar ? 'عنوان المناسبة' : 'Event title'}{' '}
        <input className="w-full rounded border p-2" name="title" required />
      </label>
      <label>
        {ar ? 'موعد المناسبة' : 'Event date'}{' '}
        <input className="w-full rounded border p-2" name="date" type="datetime-local" required />
      </label>
      <label>
        {ar ? 'منطقة التوقيت للمكان' : 'Venue time zone'}{' '}
        <select
          className="w-full rounded border p-2"
          name="timeZone"
          value={timeZone}
          onChange={(e) => setTimeZone(e.target.value)}
        >
          {VENUE_TIME_ZONES.map((tz) => (
            <option key={tz.value} value={tz.value}>
              {ar ? tz.labelAr : tz.labelEn} — {tz.value}
            </option>
          ))}
        </select>
      </label>
      <label>
        {ar ? 'القالب' : 'Template'}{' '}
        <select className="w-full rounded border p-2" name="template" required>
          {templates?.map((t) => (
            <option key={t.id} value={t.id}>
              {ar ? t.nameAr : t.nameEn}
            </option>
          ))}
        </select>
      </label>
      {templates?.length === 0 && (
        <p role="status">
          {ar ? 'لا توجد قوالب متاحة حاليًا.' : 'No templates are currently available.'}
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      <button className="workspace-action" disabled={!templates?.length || saving}>
        {ar ? 'إنشاء مسودة' : 'Create draft'}
      </button>
    </form>
  );
}
