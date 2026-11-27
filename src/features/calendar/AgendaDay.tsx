import { ChevronRight, GripVertical, Plus } from 'lucide-react';
import type { EventItem } from '../../types';

type Props = {
  date: string;
  label: string;
  today: boolean;
  events: EventItem[];
  selectedId: string;
  onSelect: (id: string) => void;
  onAdd: (hour?: number) => void;
  onEdit: (event: EventItem) => void;
  onDrop: (id: string, time: string, resize: boolean) => void;
};

export function AgendaDay({ date, label, today, events, selectedId, onSelect, onAdd, onEdit, onDrop }: Props) {
  return <section className="agenda-day" aria-label={label}>
    <button className={`agenda-date ${today ? 'is-today' : ''}`} onClick={() => onSelect(events[0]?.id ?? '')}>
      <time dateTime={date}>{label}</time><span>{events.length}개 일정</span>
    </button>
    <div className="agenda-events">
      {events.length ? events.map(item => <div key={item.id} className="agenda-event-row">
        <button draggable onDragStart={event => event.dataTransfer.setData('application/x-moa-move', item.id)}
          className={`agenda-event ${selectedId === item.id ? 'chosen' : ''}`} onClick={() => onSelect(item.id)}>
          <time>{item.allDay ? '종일' : item.startAt.slice(11, 16)}</time>
          <span><b>{item.title}</b>{item.description && <small>{item.description}</small>}</span><ChevronRight size={16} />
        </button>
        {!item.allDay && <button draggable className="icon-button" aria-label={`${item.title} 종료 시간 조절`}
          title="시간대로 끌어서 종료 시간을 바꾸거나 클릭해 수정"
          onDragStart={event => event.dataTransfer.setData('application/x-moa-resize', item.id)}
          onClick={() => onEdit(item)}><GripVertical size={16} /></button>}
      </div>) : <p className="empty-day">등록된 일정이 없습니다.</p>}
      <button className="add-agenda" onClick={() => onAdd()}><Plus size={14} /> 일정 추가</button>
      <details className="time-slots"><summary>시간대별 일정 추가·이동·길이 조절</summary>
        <div>{Array.from({ length: 24 }, (_, hour) => {
          const time = `${String(hour).padStart(2, '0')}:00`;
          return <button key={hour} onClick={() => onAdd(hour)}
            onDragOver={event => event.preventDefault()} onDrop={event => {
              event.preventDefault();
              const resize = event.dataTransfer.getData('application/x-moa-resize');
              const move = event.dataTransfer.getData('application/x-moa-move');
              if (resize || move) onDrop(resize || move, time, Boolean(resize));
            }}>{time}</button>;
        })}</div>
      </details>
    </div>
  </section>;
}
