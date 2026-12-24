import { useEffect, useState, type FormEvent } from 'react';
import { apiClient } from '../services/api/client';
import { eventsService } from '../services/eventsService';
import { useLang } from '../i18n/LanguageContext';

interface Template { id: string; name: string; slug: string }
const supported = ['classic-royal-wedding', 'modern-floral-engagement', 'golden-excellence-graduation'];

export function CreateDraftForm() {
  const ar = useLang().lang === 'ar';
  const [templates, setTemplates] = useState<Template[]>();
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    let active = true;
    apiClient.get<{data: Template[]}>('/templates').then(({data}) => {
      if (active) setTemplates(data.filter(t => supported.includes(t.slug)));
    }).catch(err => { if (active) setError(err.message); });
    return () => { active = false; };
  }, []);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (saving) return;
    const data = new FormData(e.currentTarget);
    setSaving(true);
    setError('');
    try {
      await eventsService.createEvent({
        templateId: String(data.get('template')),
        eventTitle: String(data.get('title')).trim(),
        eventDate: new Date(String(data.get('date'))).toISOString(),
      });
      window.location.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setSaving(false);
    }
  }
  return <form className="mx-auto grid max-w-md gap-3 text-start" onSubmit={submit}>
    <label>{ar ? 'عنوان المناسبة' : 'Event title'} <input className="w-full rounded border p-2" name="title" required /></label>
    <label>{ar ? 'موعد المناسبة' : 'Event date'} <input className="w-full rounded border p-2" name="date" type="datetime-local" required /></label>
    <label>{ar ? 'القالب' : 'Template'} <select className="w-full rounded border p-2" name="template" required>
      {templates?.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
    </select></label>
    {templates?.length === 0 && <p role="status">{ar ? 'ما في قوالب متاحة للمحرّر حاليًا.' : 'No editable templates are available.'}</p>}
    {error && <p role="alert">{error}</p>}
    <button className="workspace-action" disabled={!templates?.length || saving}>{ar ? 'إنشاء مسودة' : 'Create draft'}</button>
  </form>;
}
