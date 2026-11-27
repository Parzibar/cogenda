import { useState } from 'react';
import { Check, X } from 'lucide-react';
import type { EventItem, Resource } from '../../types';
import { ResourceIcon } from '../resources/ResourceEditor';
import { Modal } from '../../components/Modal';
import { validateEvent } from '../../db';

const dateTime = (date: string, time: string) => `${date}T${time}`;

export function EventEditor({ event, resources, onClose, onSave }: { event: EventItem; resources: Resource[]; onClose: () => void; onSave: (event: EventItem) => Promise<boolean> }) {
  const [draft, setDraft] = useState(event);
  const [error, setError] = useState('');
  const update = (patch: Partial<EventItem>) => setDraft(current => ({ ...current, ...patch }));
  const date = draft.startAt.slice(0, 10);
  const endDate = draft.endAt.slice(0, 10);
  return <Modal titleId="event-modal-title" onClose={onClose}><form className="modal event-modal" onSubmit={async event => { event.preventDefault(); const problem = validateEvent(draft); if (problem) setError(problem); else if (!await onSave(draft)) setError('일정을 저장하지 못했습니다. 브라우저 저장 공간을 확인해 주세요.'); }} aria-labelledby="event-modal-title"><header className="modal-header"><div><span className="eyebrow">일정 관리</span><h2 id="event-modal-title">{draft.createdAt ? '일정 수정' : '새 일정'}</h2></div><button type="button" className="icon-button" aria-label="닫기" onClick={onClose}><X size={19} /></button></header>
    <label className="form-field">일정 이름<input autoFocus required maxLength={120} value={draft.title} onChange={event => update({ title: event.target.value })} placeholder="예: 팀 회의" /></label>
    <div className="form-grid"><label className="form-field">날짜<input type="date" required value={date} onChange={event => update({ startAt: dateTime(event.target.value, draft.startAt.slice(11, 16)), endAt: dateTime(event.target.value, draft.endAt.slice(11, 16)) })} /></label><label className="check-field"><input type="checkbox" checked={draft.allDay} onChange={event => update({ allDay: event.target.checked, ...(event.target.checked ? { startAt: dateTime(date, '00:00'), endAt: dateTime(date, '23:59') } : {}) })} />종일 일정</label></div>
    <label className="form-field">종료 날짜<input type="date" required min={date} value={endDate} onChange={event => update({ endAt: dateTime(event.target.value, draft.endAt.slice(11, 16)) })} /></label>
    {!draft.allDay && <div className="form-grid"><label className="form-field">시작<input type="time" required value={draft.startAt.slice(11, 16)} onChange={event => update({ startAt: dateTime(date, event.target.value) })} /></label><label className="form-field">종료<input type="time" required value={draft.endAt.slice(11, 16)} onChange={event => update({ endAt: dateTime(endDate, event.target.value) })} /></label></div>}
    <label className="form-field">메모 <span className="optional">선택</span><textarea rows={3} maxLength={1000} value={draft.description} onChange={event => update({ description: event.target.value })} placeholder="준비할 내용이나 참고사항" /></label>
    <fieldset className="resource-picker"><legend>일정에 연결할 자료 <span className="optional">선택</span></legend>{resources.length ? <div className="resource-checks">{resources.map(resource => <label key={resource.id}><input type="checkbox" checked={draft.resourceIds.includes(resource.id)} onChange={event => update({ resourceIds: event.target.checked ? [...draft.resourceIds, resource.id] : draft.resourceIds.filter(id => id !== resource.id) })} /><ResourceIcon resource={resource} /><span>{resource.name}</span></label>)}</div> : <p>자료실에 저장된 자료가 없습니다.</p>}</fieldset>
    {error && <p className="form-error" role="alert">{error}</p>}
    <footer className="modal-actions"><button type="button" className="secondary-button" onClick={onClose}>취소</button><button type="submit" className="primary-button"><Check size={16} />저장</button></footer>
  </form></Modal>;
}
