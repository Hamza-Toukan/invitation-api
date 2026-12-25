import { useEffect, useState, type FormEvent } from 'react';
import { useLang } from '../i18n/LanguageContext';
import { DraftMedia } from './DraftMedia';
import { designApi, type InvitationDesign } from '../services/api/design.api';

const textFields = ['heading', 'welcomeMessage', 'closingText', 'announcementText', 'achievementText'] as const;
const colors = ['primaryColor', 'backgroundColor', 'textColor'] as const;
const labels = {
  heading: ['العنوان', 'Heading'],
  welcomeMessage: ['رسالة الترحيب', 'Welcome message'],
  closingText: ['النص الختامي', 'Closing text'],
  announcementText: ['إعلان الخطوبة', 'Engagement announcement'],
  achievementText: ['نص التخرّج', 'Graduation message'],
  primaryColor: ['اللون الأساسي', 'Accent color'],
  backgroundColor: ['لون الخلفية', 'Background color'],
  textColor: ['لون النص', 'Text color'],
};

export function DraftDesignEditor({ eventId, templateSlug }: { eventId: string; templateSlug: string }) {
  const { lang, t } = useLang();
  const ar = lang === 'ar';
  const [open, setOpen] = useState(false);
  const [design, setDesign] = useState<InvitationDesign>();
  const [revision, setRevision] = useState(0);
  const [options, setOptions] = useState<Awaited<ReturnType<typeof designApi.options>>>();
  const [link, setLink] = useState<Awaited<ReturnType<typeof designApi.createPreview>>>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!open) return;
    let active = true;
    Promise.all([designApi.load(eventId), designApi.options(templateSlug)])
      .then(([state, choices]) => {
        if (!active) return;
        setDesign(state.draft);
        setRevision(state.revision);
        setOptions(choices);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : String(err));
      });
    return () => { active = false; };
  }, [eventId, open, templateSlug]);

  function edit(field: keyof InvitationDesign, value: string) {
    setDesign((current) => current && { ...current, [field]: value });
    setSaved(false);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!design || !options) return;
    const intent = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value');
    setBusy(true);
    setError('');
    setSaved(false);
    try {
      const fields = textFields.filter((field) => field in options.textLimits);
      const changes = Object.fromEntries([...fields, ...colors, 'font' as const]
        .map((field) => [field, design[field]]));
      const state = await designApi.save(eventId, revision, { ...changes, sections: design.sections });
      setDesign(state.draft);
      setRevision(state.revision);
      setSaved(true);
      if (intent === 'preview') setLink(await designApi.createPreview(eventId));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return <button type="button" className="workspace-button" onClick={() => setOpen(true)}>
      {ar ? 'تعديل التصميم والمعاينة' : 'Edit design and preview'}
    </button>;
  }

  return (
    <section className="workspace-card my-4 p-5">
      <h2 className="mb-3 text-xl font-semibold">{ar ? 'تصميم الدعوة' : 'Invitation design'}</h2>
      {error && <p role="alert">{error}</p>}
      {!design && !error && <p role="status">{ar ? 'جارٍ تحميل التصميم…' : 'Loading design…'}</p>}
      {design && options && (
        <form onSubmit={save} className="grid gap-4">
          <fieldset disabled={busy} className="grid gap-3 sm:grid-cols-2">
            {textFields.filter((field) => field in options.textLimits).map((field) => (
              <label key={field} className="grid gap-1">
                {labels[field][ar ? 0 : 1]}
                <input className="rounded border p-2" value={design[field] ?? ''} required={field === 'heading'}
                  maxLength={options.textLimits[field]} onChange={(e) => edit(field, e.target.value)} />
              </label>
            ))}
            {colors.map((field) => (
              <label key={field} className="flex items-center gap-2">
                {labels[field][ar ? 0 : 1]}
                <input type="color" value={design[field]} onChange={(e) => edit(field, e.target.value)} />
              </label>
            ))}
            <label className="flex items-center gap-2">
              {ar ? 'الخط' : 'Font'}
              <select className="rounded border p-2" value={design.font} onChange={(e) => edit('font', e.target.value)}>
                {options.fonts.map((font) => <option key={font}>{font}</option>)}
              </select>
            </label>
          </fieldset>
          <fieldset disabled={busy} className="grid gap-2">
            <legend>{ar ? 'الأقسام وترتيبها' : 'Sections and order'}</legend>
            {[...design.sections, ...options.sections.map(s => s.id).filter(id => !design.sections.includes(id))].map((id, i) => {
              const enabled = design.sections.includes(id);
              const names: Record<string,string> = { COVER:'الغلاف', WELCOME:'الترحيب', GALLERY:'معرض الصور', EVENT_DETAILS:'تفاصيل المناسبة', RSVP:'تأكيد الحضور', COUNTDOWN:'العد التنازلي', ENGAGEMENT_ANNOUNCEMENT:'إعلان الخطوبة', GRADUATION_ACHIEVEMENT:'إنجاز التخرج' };
              const name = ar ? names[id] ?? id : id.replaceAll('_', ' ').toLowerCase();
              const change = (sections: string[]) => { setDesign({...design, sections}); setSaved(false); };
              return <div key={id} className="flex gap-3">
                <label><input type="checkbox" checked={enabled} disabled={options.sections.find(s => s.id === id)?.required}
                  onChange={() => change(enabled ? design.sections.filter(s => s !== id) : [...design.sections,id])} /> {name}</label>
                {enabled && [-1,1].map(step => <button type="button" key={step} disabled={!design.sections[i+step]} aria-label={name + (step < 0 ? ' ↑' : ' ↓')}
                  onClick={() => { const order = [...design.sections]; [order[i],order[i+step]] = [order[i+step],order[i]]; change(order); }}>{step < 0 ? '↑' : '↓'}</button>)}
              </div>;
            })}
          </fieldset>
          <div className="flex flex-wrap gap-2">
            <button type="submit" className="workspace-button" disabled={busy}>{ar ? 'حفظ المسودة' : 'Save draft'}</button>
            <button type="submit" className="workspace-button" disabled={busy} value="preview">
              {ar ? 'حفظ وإنشاء رابط معاينة' : 'Save and create preview link'}
            </button>
            <a
              href={`/dashboard/preview/${encodeURIComponent(eventId)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="workspace-button"
            >
              {t.fullPreview.openFullPreview}
            </a>
          </div>
        </form>
      )}
      {design && <DraftMedia eventId={eventId} ar={ar} />}
      {saved && <p role="status">{ar ? 'تم حفظ المسودة.' : 'Draft saved.'}</p>}
      {link && (
        <div className="mt-3">
          <a href={`/preview/${encodeURIComponent(link.token)}`} target="_blank" rel="noopener noreferrer" className="underline">
            {ar ? 'فتح المعاينة قبل الدفع' : 'Open preview before payment'}
          </a>
          <p>{ar ? 'ينتهي الرابط في' : 'Link expires'} {new Date(link.expiresAt).toLocaleString(lang)}</p>
        </div>
      )}
    </section>
  );
}
