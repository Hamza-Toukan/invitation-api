import { useCallback, useEffect, useState } from 'react';
import { apiClient } from '../services/api/client';

interface Asset { revision: number; draftUrl: string | null; draftTrackId?: string }
interface Gallery { revision: number; limit: number; draft: { id: string; imageUrl: string }[] }
interface Track { id: string; title: string }
async function read<T>(path: string) { return (await apiClient.get<{data:T}>(path)).data; }

export function DraftMedia({eventId, ar}: {eventId: string; ar: boolean}) {
  const base = '/events/' + encodeURIComponent(eventId) + '/design/';
  const [cover, setCover] = useState<Asset>();
  const [music, setMusic] = useState<Asset>();
  const [gallery, setGallery] = useState<Gallery>();
  const [tracks, setTracks] = useState<Track[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    const [c,m,g,t] = await Promise.all([read<Asset>(base+'cover'),read<Asset>(base+'music'),read<Gallery>(base+'gallery'),read<Track[]>('/audio-library')]);
    setCover(c); setMusic(m); setGallery(g); setTracks(t);
  }, [base]);
  useEffect(() => { load().catch(e => setError(e.message)); }, [load]);
  async function run(action: () => Promise<unknown>) {
    setBusy(true); setError('');
    try { await action(); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }
  function uploader(label: string, path: string, method: 'PUT' | 'POST', audio = false) {
    return <label className="grid gap-1">{label}
      <input type="file" accept={audio ? 'audio/mpeg' : 'image/jpeg,image/png,image/webp'} onChange={e => {
        const file = e.target.files?.[0]; e.target.value = '';
        if (!file) return;
        if (file.size > (audio ? 8 : 5)*1024*1024) {setError(ar ? 'الملف أكبر من الحجم المسموح.' : 'File exceeds the size limit.'); return;}
        void run(() => apiClient.uploadRaw(base+path,file,method));
      }}/>
    </label>;
  }
  return <fieldset disabled={busy} className="my-5 grid gap-4 border-t pt-4">
    <legend>{ar ? 'وسائط المسودة · تُحفظ عند التعديل' : 'Draft media · changes save immediately'}</legend>
    {error && <p role="alert">{error} <button type="button" onClick={() => void run(async () => {})}>{ar ? 'إعادة تحميل' : 'Reload'}</button></p>}
    {cover && <>{cover.draftUrl && <img src={cover.draftUrl} className="max-h-40" alt={ar?'الغلاف':'Cover'}/>}
      {uploader(ar?'صورة الغلاف (5 MB)':'Cover image (5 MB)', 'cover?expectedRevision='+cover.revision,'PUT')}</>}
    {gallery && <div className="grid gap-2">
      <p>{ar?'معرض الصور':'Gallery'} ({gallery.draft.length}/{gallery.limit})</p>
      {gallery.draft.map((image,i) => <div key={image.id} className="flex items-center gap-3">
        <img src={image.imageUrl} className="h-16 w-16 object-cover" alt={String(i+1)}/>
        {[-1,1].map(step => <button key={step} disabled={!gallery.draft[i+step]} aria-label={(ar?'تحريك الصورة ':'Move image ')+(i+1)+(step<0?' ↑':' ↓')} onClick={() => {
          const ids = gallery.draft.map(p=>p.id);
          [ids[i],ids[i+step]]=[ids[i+step],ids[i]];
          void run(()=>apiClient.put(base+'gallery/order',{expectedRevision:gallery.revision,imageIds:ids}));
        }}>{step<0?'↑':'↓'}</button>)}
        <button onClick={()=>void run(()=>apiClient.delete(base+'gallery/images/'+image.id+'?expectedRevision='+gallery.revision))}>{ar?'حذف':'Remove'}</button>
      </div>)}
      {gallery.draft.length < gallery.limit && uploader(ar?'إضافة صورة (5 MB)':'Add image (5 MB)','gallery/upload?expectedRevision='+gallery.revision,'POST')}
    </div>}
    {music && <><label>{ar?'موسيقى الدعوة':'Invitation music'} <select value={music.draftTrackId ?? (music.draftUrl?'custom':'')} onChange={e=>{
      const trackId=e.target.value || null;
      void run(()=>apiClient.put(base+'music',{expectedRevision:music.revision,trackId}));
    }}>
      <option value="">{ar?'بدون موسيقى':'No music'}</option>
      {music.draftUrl && !music.draftTrackId && <option value="custom" disabled>{ar?'ملف مخصص':'Custom audio'}</option>}
      {tracks.map(t=><option key={t.id} value={t.id}>{t.title}</option>)}
    </select></label>
    {uploader(ar?'رفع MP3 (8 MB)':'Upload MP3 (8 MB)','music/upload?expectedRevision='+music.revision,'PUT',true)}</>}
  </fieldset>;
}
