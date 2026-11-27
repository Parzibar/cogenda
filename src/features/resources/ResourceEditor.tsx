import { useEffect, useState, type FormEvent } from 'react';
import { ArrowDown, Check, File, FileText, Info, Link2, Paperclip, Pencil, Trash2, X } from 'lucide-react';
import { newId } from '../../db';
import type { Resource } from '../../types';
import { Modal } from '../../components/Modal';
import { localRequest } from '../../localService';

export function ResourceEditor({ resource, type, onType, onClose, onSave }: { resource?: Resource; type: Resource['type']; onType: (type: Resource['type']) => void; onClose: () => void; onSave: (resource: Resource) => Promise<void> }) {
  const [name, setName] = useState(resource?.name ?? ''); const [description, setDescription] = useState(resource?.description ?? ''); const [tags, setTags] = useState(resource?.tags.join(', ') ?? ''); const [url, setUrl] = useState(resource?.url ?? ''); const [file, setFile] = useState<File | null>(null); const [error, setError] = useState('');
  const [apps, setApps] = useState<{ id: string; name: string }[]>([]);
  const [appId, setAppId] = useState(resource?.desktopAppId ?? '');
  const [appsError, setAppsError] = useState('');
  const legacy = !!resource?.url && type === 'shortcut';
  const desktop = type === 'shortcut' && !legacy;
  const appName = apps.find(app => app.id === appId)?.name;
  const defaultName = type === 'file' ? file?.name : desktop ? appName : undefined;
  useEffect(() => {
    if (!desktop) return;
    let current = true;
    void localRequest<typeof apps>('windows-apps')
      .then(items => { if (current) { setApps(items); setAppsError(items.length ? '' : '시작 메뉴에 등록된 PC 앱이 없습니다.'); } })
      .catch(error => { if (current) setAppsError(error.message); });
    return () => { current = false; };
  }, [desktop]);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (desktop && !appName) { setError('시작 메뉴에서 앱을 선택해 주세요.'); return; }
    let address: URL | undefined;
    if (type === 'link' || legacy) {
      try {
        address = new URL(url);
        const allowed = legacy ? ['http:', 'https:', 'slack:', 'zoommtg:', 'msteams:', 'notion:'] : ['http:', 'https:'];
        if (!allowed.includes(address.protocol)) throw new Error();
      } catch { setError('유효한 주소를 입력해 주세요.'); return; }
    }
    const cleanName = name.trim() || defaultName || (address?.hostname || resource?.name || '');
    if (!cleanName || cleanName.length > 255) { setError('이름을 255자 이하로 입력해 주세요.'); return; }
    if (type === 'file' && !file) { setError('저장할 파일을 선택해 주세요.'); return; }
    if (type === 'file' && file && file.size > 50 * 1024 * 1024) { setError('파일은 50MB 이하로 저장할 수 있습니다.'); return; }
    const now = new Date().toISOString(); try { await onSave({ id: resource?.id ?? newId(), type, name: cleanName, description: description.trim(), tags: tags.split(',').map(tag => tag.trim()).filter(Boolean).slice(0, 10), url: address?.href, desktopAppId: desktop ? appId : undefined, blob: type === 'file' ? file ?? undefined : undefined, mimeType: type === 'file' ? file?.type : undefined, size: type === 'file' ? file?.size : undefined, createdAt: resource?.createdAt ?? now, updatedAt: now }); } catch { setError('자료를 저장하지 못했습니다. 브라우저 저장 공간을 확인해 주세요.'); }
  }
  return <Modal titleId="resource-modal-title" onClose={onClose}><form className="modal resource-modal" onSubmit={submit} aria-labelledby="resource-modal-title"><header className="modal-header"><div><span className="eyebrow">내 자료를 안전하게 보관</span><h2 id="resource-modal-title">{resource ? '자료 수정' : '자료 추가'}</h2></div><button type="button" className="icon-button" aria-label="닫기" onClick={onClose}><X size={19} /></button></header>
    <div className="resource-type-tabs" role="tablist" aria-label="자료 유형">{(['file', 'link', 'shortcut'] as Resource['type'][]).map((kind, index) => <button key={kind} type="button" role="tab" disabled={!!resource && type !== kind} aria-selected={type === kind} className={type === kind ? 'selected' : ''} onClick={() => onType(kind)}>{[<File size={15} />, <Link2 size={15} />, <ArrowDown size={15} />][index]}{['파일', '웹 링크', '앱 바로가기'][index]}</button>)}</div>
    <label className="form-field">이름<input autoFocus value={name} maxLength={255} onChange={event => setName(event.target.value)} placeholder={defaultName || '비워 두면 자동으로 지정'} /></label>
    {type === 'file' ? <label className="file-drop" onDragOver={event => event.preventDefault()} onDrop={event => { event.preventDefault(); setFile(event.dataTransfer.files[0] || null); }}><Paperclip size={21} /><b>{file ? file.name : '파일을 끌어오거나 선택하세요'}</b><span>{file ? `${(file.size / (1024 * 1024)).toFixed(1)}MB` : '최대 50MB · 파일은 이 브라우저에 저장됩니다.'}</span><input type="file" onChange={event => setFile(event.target.files?.[0] || null)} /></label> : desktop ? <label className="form-field">PC 앱<select required value={appId} onChange={event => setAppId(event.target.value)}><option value="">{apps.length ? '시작 메뉴에서 앱 선택' : appsError ? '앱 목록을 불러올 수 없습니다' : '시작 메뉴의 앱을 찾는 중…'}</option>{apps.map(app => <option key={app.id} value={app.id}>{app.name}</option>)}</select>{appsError && <span role="alert">{appsError}</span>}</label> : <label className="form-field">{type === 'shortcut' ? '앱 주소 또는 딥링크' : '웹 주소'}<input type="url" required value={url} onChange={event => setUrl(event.target.value)} placeholder="https://example.com" /></label>}
    <label className="form-field">설명 <span className="optional">선택</span><textarea rows={2} value={description} onChange={event => setDescription(event.target.value)} placeholder="어떤 자료인지 적어 주세요" /></label><label className="form-field">태그 <span className="optional">선택 · 쉼표로 구분</span><input value={tags} onChange={event => setTags(event.target.value)} placeholder="회의, 기획" /></label>
    <p className="local-storage-note"><Info size={15} />파일과 메모는 이 브라우저에 저장됩니다. 브라우저 저장 공간을 지우면 자료가 없어질 수 있어요.</p>{error && <p className="form-error" role="alert">{error}</p>}
    <footer className="modal-actions"><button type="button" className="secondary-button" onClick={onClose}>취소</button><button type="submit" className="primary-button"><Check size={16} />저장</button></footer>
  </form></Modal>;
}

export function ResourceIcon({ resource }: { resource: Resource }) {
  const Icon = resource.type === 'file' ? FileText : resource.type === 'shortcut' ? ArrowDown : Link2;
  return <span className={`resource-icon ${resource.type}`}><Icon size={18} /></span>;
}

export function ResourceRow({ resource, onOpen, onDelete, onEdit }: { resource: Resource; onOpen: () => void; onDelete: () => void; onEdit?: () => void }) {
  return <article className="library-item"><button className="library-item-main" onClick={onOpen}><ResourceIcon resource={resource} /><span><b>{resource.name}</b><small>{resource.description || resource.url || resourceMeta(resource)}</small>{resource.tags.length > 0 && <em>{resource.tags.map(tag => <span key={tag}>#{tag}</span>)}</em>}</span></button>{onEdit && <button className="icon-button" aria-label={`${resource.name} 수정`} onClick={onEdit}><Pencil size={17} /></button>}<button className="icon-button library-delete" aria-label={`${resource.name} 삭제`} onClick={onDelete}><Trash2 size={17} /></button></article>;
}

export function resourceMeta(resource: Resource) {
  if (resource.type === 'file') return `${resource.mimeType?.split('/').pop()?.toUpperCase() || 'FILE'} · ${resource.size ? `${(resource.size / (1024 * 1024)).toFixed(1)}MB` : '크기 정보 없음'}`;
  return resource.type === 'shortcut' ? '앱 바로가기' : '웹 링크';
}
