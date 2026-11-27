import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { CalendarDays, Check, ChevronLeft, ChevronRight, Clock3, File, FileText, Folder, Info, Link2, LoaderCircle, Mic, Paperclip, Plus, Search, Send, Settings2, Sparkles, Trash2, X } from 'lucide-react';
import { EventEditor } from './features/calendar/EventEditor';
import { AgendaDay } from './features/calendar/AgendaDay';
import { Settings } from './components/Settings';
import { addDemoData } from './demoData';
import { localRequest } from './localService';
import { ResourceEditor, ResourceIcon, ResourceRow, resourceMeta } from './features/resources/ResourceEditor';
import { db, newId, refreshRecommendations, validateEvent } from './db';
import { askAssistant, askRecommendations, type Command } from './assistant';
import type { EventItem, Recommendation, Resource } from './types';

type View = 'month' | 'week' | 'day';
const weekdays = ['월', '화', '수', '목', '금', '토', '일'];
const today = new Date();
const dateKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const parseKey = (key: string) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d); };
const dateTime = (date: string, time: string) => `${date}T${time}`;
const occursOn = (event: EventItem, day: string) => event.startAt < `${day}T24:00` && event.endAt > `${day}T00:00`;
const labelDate = (date: Date, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('ko-KR', options).format(date);
const firstDay = (date: Date) => { const d = new Date(date.getFullYear(), date.getMonth(), 1); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d; };
const addDays = (date: Date, n: number) => { const d = new Date(date); d.setDate(d.getDate() + n); return d; };
const blankEvent = (key = dateKey(new Date())): EventItem => ({ id: '', title: '', startAt: `${key}T09:00`, endAt: `${key}T10:00`, allDay: false, description: '', resourceIds: [], createdAt: '', updatedAt: '' });

export default function App() {
  const [events, setEvents] = useState<EventItem[]>([]);
  const [resources, setResources] = useState<Resource[]>([]);
  const [recommendations, setRecommendations] = useState<Recommendation[]>([]);
  const [selectedDate, setSelectedDate] = useState(dateKey(today));
  const [selectedId, setSelectedId] = useState('');
  const [cursor, setCursor] = useState(new Date(today.getFullYear(), today.getMonth(), 1));
  const [view, setView] = useState<View>('month');
  const [section, setSection] = useState<'calendar' | 'resources'>('calendar');
  const [eventDraft, setEventDraft] = useState<EventItem | null>(null);
  const [resourceOpen, setResourceOpen] = useState(false);
  const [editingResource, setEditingResource] = useState<Resource>();
  const [resourceType, setResourceType] = useState<Resource['type']>('file');
  const [commandText, setCommandText] = useState('');
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<{ command: Command; source: string } | null>(null);
  const [message, setMessage] = useState('');
  const [undoEvent, setUndoEvent] = useState<EventItem | null>(null);
  const [query, setQuery] = useState('');
  const [listening, setListening] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  async function loadDemo() {
    try {
      const now = new Date();
      const { eventCount, fileCount } = await addDemoData(now);
      await load();
      setSection('calendar');
      setView('month');
      setCursor(new Date(now.getFullYear(), now.getMonth(), 1));
      setSelectedDate(dateKey(now));
      setSelectedId('');
      setSettingsOpen(false);
      setMessage(eventCount || fileCount ? `샘플 일정 ${eventCount}개와 파일 ${fileCount}개를 추가했습니다.` : '샘플 데이터가 이미 있습니다.');
    } catch {
      setSettingsOpen(false);
      setMessage('샘플을 저장하지 못했습니다. 브라우저 저장 공간을 확인해 주세요.');
    }
  }
  const [keyStatus, setKeyStatus] = useState<'registered' | 'missing' | 'offline'>();
  const [aiEnabled, setAiEnabled] = useState(() => { try { return localStorage.getItem('moa.ai') === 'on'; } catch { return false; } });
  const recommendationJobs = useRef(new Map<string, symbol>());

  const load = async () => {
    const [nextEvents, nextResources, nextRecommendations] = await Promise.all([db.events.toArray(), db.resources.toArray(), db.recommendations.toArray()]);
    nextEvents.sort((a, b) => a.startAt.localeCompare(b.startAt));
    nextResources.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    setEvents(nextEvents); setResources(nextResources); setRecommendations(nextRecommendations);
  };
  useEffect(() => { void load().catch(() => setMessage('브라우저에서 저장된 데이터를 열 수 없습니다.')); }, []);
  useEffect(() => {
    if (aiEnabled) void localRequest<{ configured: boolean }>('settings')
      .then(result => setKeyStatus(result.configured ? 'registered' : 'missing'))
      .catch(() => setKeyStatus('offline'));
  }, [aiEnabled]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (eventDraft) setEventDraft(null);
      else if (resourceOpen) { setResourceOpen(false); setEditingResource(undefined); }
      else if (pending) setPending(null);
      else setSelectedId('');
    };
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey);
  }, [eventDraft, resourceOpen, pending]);
  useEffect(() => { if (!message) return; const timer = window.setTimeout(() => setMessage(''), 5000); return () => window.clearTimeout(timer); }, [message]);

  const selectedEvent = events.find(event => event.id === selectedId);
  const monthCells = useMemo(() => Array.from({ length: 42 }, (_, i) => addDays(firstDay(cursor), i)), [cursor]);
  const weekStart = useMemo(() => { const d = parseKey(selectedDate); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d; }, [selectedDate]);
  const visibleDays = view === 'month' ? [] : view === 'week' ? Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)) : [parseKey(selectedDate)];
  const matchingEvents = events;
  const eventResources = selectedEvent ? selectedEvent.resourceIds.map(id => resources.find(resource => resource.id === id)).filter((resource): resource is Resource => !!resource) : [];
  const recommended = selectedEvent ? recommendations.filter(item => item.eventId === selectedEvent.id).sort((a, b) => a.rank - b.rank).map(item => ({ ...item, resource: resources.find(resource => resource.id === item.resourceId) })).filter(item => item.resource) : [];

  async function refreshFor(event: EventItem, useAI = aiEnabled) {
    const job = Symbol();
    recommendationJobs.current.set(event.id, job);
    try {
      await refreshRecommendations(event);
      await load();
      if (!useAI) return;
      const [list, cached] = await Promise.all([db.resources.orderBy('updatedAt').reverse().toArray(), db.recommendations.where('eventId').equals(event.id).toArray()]);
      const preferred = new Set(cached.map(item => item.resourceId));
      const candidates = list.sort((a, b) => Number(preferred.has(b.id)) - Number(preferred.has(a.id))).slice(0, 30);
      const ai = await askRecommendations(event, candidates);
      if (!ai?.length) return;
      await db.transaction('rw', db.events, db.resources, db.recommendations, async () => {
        const current = await db.events.get(event.id);
        if (current?.updatedAt !== event.updatedAt || recommendationJobs.current.get(event.id) !== job) return;
        const valid = new Set(await db.resources.toCollection().primaryKeys());
        const items = ai.filter(item => valid.has(item.resourceId));
        if (!items.length) return;
        await db.recommendations.where('eventId').equals(event.id).delete();
        await db.recommendations.bulkPut(items.map((item, index) => ({ id: `${event.id}:${item.resourceId}`, eventId: event.id, resourceId: item.resourceId, rank: index + 1, reason: item.reason, generatedAt: new Date().toISOString(), source: 'ai' as const })));
      });
      await load();
    } catch {
      setMessage('추천을 저장하지 못했습니다. 일정과 자료는 그대로 사용할 수 있습니다.');
    } finally {
      if (recommendationJobs.current.get(event.id) === job) recommendationJobs.current.delete(event.id);
    }
  }

  async function saveEvent(event: EventItem) {
    const error = validateEvent(event); if (error) { setMessage(error); return false; }
    const now = new Date().toISOString();
    const saved = { ...event, title: event.title.trim(), description: event.description.trim(), createdAt: event.createdAt || now, updatedAt: now };
    try { await db.events.put(saved); } catch { setMessage('일정을 저장하지 못했습니다. 브라우저 저장 공간을 확인해 주세요.'); return false; }
    setSelectedId(saved.id); setSelectedDate(saved.startAt.slice(0, 10)); setCursor(new Date(`${saved.startAt.slice(0, 7)}-01T12:00:00`));
    setEventDraft(null); await load(); void refreshFor(saved); return true;
  }

  function openNew(key = selectedDate) { const item = blankEvent(key); item.id = newId(); setEventDraft(item); }
  function moveTo(item: EventItem, date: string, time = item.startAt.slice(11, 16)) {
    const startAt = dateTime(date, time);
    const end = new Date(new Date(startAt).getTime() + new Date(item.endAt).getTime() - new Date(item.startAt).getTime());
    return saveEvent({ ...item, startAt, endAt: `${dateKey(end)}T${end.toTimeString().slice(0, 5)}` });
  }
  function openHour(key: string, hour: number) {
    const item = blankEvent(key);
    item.id = newId();
    item.startAt = dateTime(key, `${String(hour).padStart(2, '0')}:00`);
    item.endAt = dateTime(key, hour === 23 ? '23:59' : `${String(hour + 1).padStart(2, '0')}:00`);
    setEventDraft(item);
  }
  function openEdit(event: EventItem) { setEventDraft({ ...event }); }
  async function deleteEvent(event: EventItem) {
    if (!window.confirm(`“${event.title}” 일정을 삭제할까요?`)) return;
    await db.transaction('rw', db.events, db.recommendations, async () => { await db.events.delete(event.id); await db.recommendations.where('eventId').equals(event.id).delete(); });
    setUndoEvent(event); setSelectedId(''); setMessage('일정을 삭제했습니다.'); await load();
  }

  async function storeResource(resource: Resource) {
    await db.resources.put(resource);
    await load(); closeResource(); setSection('resources');
    for (const event of events) void refreshFor(event, false);
    setMessage('자료를 저장했습니다.');
  }

  function closeResource() { setResourceOpen(false); setEditingResource(undefined); }

  async function removeResource(resource: Resource) {
    if (!window.confirm(`“${resource.name}” 자료를 삭제할까요? 일정에서 연결도 해제됩니다.`)) return;
    await db.transaction('rw', db.resources, db.events, db.recommendations, async () => {
      await db.resources.delete(resource.id);
      for (const event of await db.events.toArray()) if (event.resourceIds.includes(resource.id)) await db.events.put({ ...event, resourceIds: event.resourceIds.filter(id => id !== resource.id), updatedAt: new Date().toISOString() });
      await db.recommendations.where('resourceId').equals(resource.id).delete();
    });
    await load(); setMessage('자료를 삭제했습니다.');
    for (const event of await db.events.toArray()) void refreshFor(event, false);
  }

  async function executeCommand(command: Command) {
    if (command.action === 'CREATE_EVENT') {
      if (!command.title || !command.date) { setMessage('일정 이름과 날짜를 포함해 다시 입력해 주세요.'); return; }
      const item = blankEvent(command.date); item.id = newId(); item.title = command.title;
      item.allDay = !command.startTime && !command.endTime;
      item.startAt = dateTime(command.date, command.startTime || '09:00'); item.endAt = dateTime(command.date, command.endTime || '10:00');
      if (await saveEvent(item)) setMessage('일정을 추가했습니다.'); return;
    }
    const target = (command.target || command.title || '').trim().toLocaleLowerCase();
    const matches = events.filter(event => target && event.title.toLocaleLowerCase().includes(target) && (!command.targetDate || event.startAt.startsWith(command.targetDate)));
    if (command.action === 'SEARCH_EVENT') {
      if (matches.length === 1) { setSelectedId(matches[0].id); setSelectedDate(matches[0].startAt.slice(0, 10)); setCursor(new Date(`${matches[0].startAt.slice(0, 7)}-01T12:00:00`)); setSection('calendar'); setMessage('일정을 찾았습니다.'); }
      else setMessage(matches.length ? `“${target}”에 해당하는 일정이 ${matches.length}개예요. 이름을 더 구체적으로 입력해 주세요.` : '일치하는 일정이 없습니다.');
      return;
    }
    if (command.action === 'ATTACH_RESOURCE') {
      const event = matches[0];
      const name = command.resourceName?.trim().toLocaleLowerCase();
      const candidates = resources.filter(item => name && item.name.toLocaleLowerCase().includes(name));
      if (!event || candidates.length !== 1 || matches.length !== 1) { setMessage('연결할 일정이나 자료의 이름을 더 구체적으로 입력해 주세요.'); return; }
      const [resource] = candidates;
      await saveEvent({ ...event, resourceIds: [...new Set([...event.resourceIds, resource.id])] }); setMessage('자료를 일정에 연결했습니다.'); return;
    }
    if (matches.length !== 1) { setMessage(matches.length ? '일정이 여러 개 검색됐어요. 이름을 더 구체적으로 입력해 주세요.' : '대상 일정을 찾지 못했습니다.'); return; }
    const event = matches[0];
    if (command.action === 'DELETE_EVENT') await deleteEvent(event);
    if (command.action === 'UPDATE_EVENT') {
      const date = command.date || event.startAt.slice(0, 10);
      const startTime = command.startTime || event.startAt.slice(11, 16);
      const start = dateTime(date, startTime);
      const end = new Date(new Date(start).getTime() + new Date(event.endAt).getTime() - new Date(event.startAt).getTime());
      const endAt = command.endTime ? dateTime(date, command.endTime) : Number.isFinite(end.getTime()) ? `${dateKey(end)}T${end.toTimeString().slice(0, 5)}` : '';
      setEventDraft({ ...event, title: command.title || event.title, startAt: start, endAt, allDay: event.allDay && !command.startTime });
    }
  }

  async function runCommand(event: FormEvent) {
    event.preventDefault(); if (!commandText.trim() || busy) return;
    setBusy(true);
    try {
      const result = await askAssistant(commandText, new Date(), aiEnabled);
      setCommandText('');
      if (result.command.action === 'UNSUPPORTED') { setMessage(result.error || '이 명령은 해석하지 못했습니다. 직접 일정을 수정하거나 설정에서 외부 AI를 켜 주세요.'); return; }
      if (result.command.action === 'CREATE_EVENT' || result.command.action === 'SEARCH_EVENT' || result.command.action === 'ATTACH_RESOURCE') {
        await executeCommand(result.command);
      } else setPending({ command: result.command, source: result.source === 'ai' ? 'AI가 해석한 명령' : '로컬 명령 해석' });
      if (result.error) setMessage(current => `${result.error} ${current || '기본 일정 해석을 사용했습니다.'}`);
    } finally { setBusy(false); }
  }

  function movePeriod(amount: number) {
    const next = new Date(cursor);
    if (view === 'month') next.setMonth(next.getMonth() + amount);
    else { const selected = addDays(parseKey(selectedDate), amount * (view === 'week' ? 7 : 1)); setSelectedDate(dateKey(selected)); setSelectedId(''); setCursor(new Date(selected.getFullYear(), selected.getMonth(), 1)); return; }
    setCursor(next);
  }

  function onVoice() {
    const BrowserWindow = window as typeof window & { SpeechRecognition?: new () => SpeechRecognitionLike; webkitSpeechRecognition?: new () => SpeechRecognitionLike };
    const Speech = BrowserWindow.SpeechRecognition || BrowserWindow.webkitSpeechRecognition;
    if (!Speech) { setMessage('이 브라우저는 음성 입력을 지원하지 않습니다. 텍스트로 입력해 주세요.'); return; }
    const recognition = new Speech(); recognition.lang = 'ko-KR'; recognition.interimResults = false;
    recognition.onresult = result => setCommandText(result.results[0]?.[0]?.transcript ?? '');
    recognition.onend = () => setListening(false);
    recognition.onerror = () => { setListening(false); setMessage('음성 인식을 완료하지 못했습니다. 마이크 권한을 확인하거나 텍스트로 입력해 주세요.'); };
    try { setListening(true); recognition.start(); } catch { setListening(false); setMessage('마이크를 시작할 수 없습니다. 텍스트로 입력해 주세요.'); }
  }

  const periodLabel = view === 'month' ? labelDate(cursor, { year: 'numeric', month: 'long' }) : view === 'week' ? `${labelDate(weekStart, { month: 'short', day: 'numeric' })} – ${labelDate(addDays(weekStart, 6), { month: 'short', day: 'numeric' })}` : labelDate(parseKey(selectedDate), { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' });

  return <div className="app-shell">
    <aside className="sidebar">
      <a className="brand" href="#calendar" aria-label="Cogenda 홈" onClick={() => setSection('calendar')}><span className="brand-mark"><span /><span /><span /><span /></span><span>Cogenda</span></a>
      <p className="brand-caption">일정을 정리하고<br />작업 준비까지 도와주는<br />일정·업무 준비 파트너</p>
      <nav className="primary-nav" aria-label="주요 메뉴">
        <button className={section === 'calendar' ? 'active' : ''} onClick={() => setSection('calendar')}><CalendarDays size={19} />캘린더</button>
        <button className={section === 'resources' ? 'active' : ''} onClick={() => setSection('resources')}><Folder size={19} />자료실 </button>
      </nav>
      <div className="sidebar-footer"><div className="privacy-icon"><Settings2 size={16} /><strong>내 데이터는 이 기기에만</strong></div><p>일정과 자료는 브라우저의 로컬 저장소에 보관됩니다. 외부 AI를 사용할 때는 일정과 자료 설명이 전송될 수 있습니다.</p><button className="text-button" onClick={async () => { if (window.confirm('이 기기에 저장된 일정, 파일, 자료를 모두 삭제할까요? 되돌릴 수 없습니다.')) { await db.delete(); window.location.reload(); } }}><Trash2 size={14} />모든 로컬 데이터 삭제</button></div>
    </aside>

    <main className="workspace">
      <header className="command-header">
        <form className="command-bar" onSubmit={runCommand}>
          <Sparkles className="command-spark" size={18} aria-hidden="true" />
          <label className="sr-only" htmlFor="assistant-command">AI 일정 명령</label>
          <input id="assistant-command" value={commandText} onChange={event => setCommandText(event.target.value)} placeholder="일정을 말하거나 입력하세요…" maxLength={2000} />
          <button type="button" className="icon-button mic-button" aria-label={listening ? '음성 듣는 중' : '음성으로 입력'} disabled={listening} onClick={onVoice}>{listening ? <LoaderCircle className="spin" size={18} /> : <Mic size={18} />}</button>
          <button type="submit" aria-label="실행" className="primary-button command-submit" disabled={busy || !commandText.trim()}>{busy ? <LoaderCircle className="spin" size={17} /> : <Send size={16} />}<span>실행</span></button>
        </form>
        <button type="button" className="icon-button settings-button" aria-label="설정" title={keyStatus === 'registered' ? 'API 키 등록됨' : keyStatus === 'missing' ? 'API 키 미등록' : keyStatus === 'offline' ? 'AI 서버 연결 안 됨' : '설정'} onClick={() => setSettingsOpen(true)}><Settings2 size={19} />{keyStatus && <span aria-hidden="true">{keyStatus === 'registered' ? '키 등록됨' : keyStatus === 'missing' ? '키 미등록' : 'AI 서버 오프라인'}</span>}</button>
      </header>

      {pending && <div className="command-confirm" role="dialog" aria-label="AI 명령 확인"><div><strong>실행 전에 확인해 주세요</strong><p>{pending.command.action === 'DELETE_EVENT' ? `“${pending.command.target || ''}” 일정 삭제` : pending.command.action === 'UPDATE_EVENT' ? `“${pending.command.target || ''}” 일정 수정` : '일정 변경'} · {pending.source}</p></div><button className="primary-button small" onClick={async () => { const current = pending; setPending(null); await executeCommand(current.command); }}>확인</button><button className="icon-button" aria-label="취소" onClick={() => setPending(null)}><X size={17} /></button></div>}

      <div className="content-layout">
        <section className="main-view" aria-label={section === 'calendar' ? '캘린더' : '자료실'}>
          {section === 'calendar' ? <>
            <div className="calendar-toolbar">
              <div className="period-heading"><h1>{periodLabel}</h1><div className="period-arrows"><button className="icon-button" aria-label="이전" onClick={() => movePeriod(-1)}><ChevronLeft size={19} /></button><button className="icon-button" aria-label="다음" onClick={() => movePeriod(1)}><ChevronRight size={19} /></button></div><button className="today-button" onClick={() => { const now = new Date(); setCursor(new Date(now.getFullYear(), now.getMonth(), 1)); setSelectedDate(dateKey(now)); setSelectedId(''); }}>오늘</button></div>
              <div className="view-switch" role="group" aria-label="캘린더 보기">{(['month', 'week', 'day'] as View[]).map((item, i) => <button key={item} className={view === item ? 'selected' : ''} aria-pressed={view === item} onClick={() => setView(item)}>{['월', '주', '일'][i]}</button>)}</div>
            </div>
            {view === 'month' ? <div className="month-calendar" role="grid" aria-label={periodLabel}>
              <div className="weekday-row" role="row">{weekdays.map((day, index) => <div role="columnheader" key={day} className={index === 5 ? 'saturday' : index === 6 ? 'sunday' : ''}>{day}</div>)}</div>
              <div className="month-grid">{monthCells.map(date => {
                const key = dateKey(date); const todayCell = key === dateKey(today); const eventsToday = matchingEvents.filter(event => occursOn(event, key));
                return <div key={key} role="gridcell" aria-selected={selectedDate === key} className={`day-cell ${date.getMonth() !== cursor.getMonth() ? 'outside' : ''} ${selectedDate === key ? 'is-selected' : ''}`} onClick={() => { setSelectedDate(key); setSelectedId(eventsToday[0]?.id || ''); }} onDoubleClick={() => openNew(key)} onDragOver={event => event.preventDefault()} onDrop={event => { const id = event.dataTransfer.getData('text/plain'); const item = events.find(item => item.id === id); if (item) void moveTo(item, key); }}>
                  <button className={`day-number ${todayCell ? 'today-number' : ''}`} aria-label={labelDate(date, { month: 'long', day: 'numeric', weekday: 'long' })} aria-current={todayCell ? 'date' : undefined} onClick={event => { event.stopPropagation(); setSelectedDate(key); if (eventsToday.length) { setView('day'); setSelectedId(''); } else openNew(key); }}><span>{date.getDate()}</span>{todayCell && <span className="today-dot" />}</button>
                  <button className="day-add" aria-label={`${labelDate(date, { month: 'long', day: 'numeric' })} 일정 추가`} onClick={event => { event.stopPropagation(); setSelectedDate(key); openNew(key); }}><Plus size={14} /></button>
                  <div className="day-events">{eventsToday.slice(0, 3).map(item => <button key={item.id} draggable onDragStart={event => event.dataTransfer.setData('text/plain', item.id)} className={`event-chip ${selectedId === item.id ? 'chosen' : ''}`} onClick={event => { event.stopPropagation(); setSelectedId(item.id); setSelectedDate(key); }}><span className="event-dot" /><span className="event-text"><b>{item.title}</b><small>{item.allDay ? '종일' : item.startAt.slice(11, 16)}</small></span></button>)}{eventsToday.length > 3 && <button className="more-events" onClick={event => { event.stopPropagation(); setSelectedDate(key); setView('day'); }}>+{eventsToday.length - 3}개</button>}</div>
                </div>;
              })}</div>
            </div> : <div className={`agenda-view ${view}`}>
              {visibleDays.map(day => {
                const key = dateKey(day);
                const dayEvents = matchingEvents.filter(item => occursOn(item, key));
                return <AgendaDay key={key} date={key} label={labelDate(day, { month: 'short', day: 'numeric', weekday: 'short' })}
                  today={key === dateKey(today)} events={dayEvents} selectedId={selectedId}
                  onSelect={id => { setSelectedDate(key); setSelectedId(id); }}
                  onAdd={hour => hour === undefined ? openNew(key) : openHour(key, hour)}
                  onEdit={openEdit}
                  onDrop={(id, time, resize) => {
                    const item = events.find(row => row.id === id);
                    if (!item || item.allDay) return;
                    if (resize) void saveEvent({ ...item, endAt: dateTime(key, time) });
                    else void moveTo(item, key, time);
                  }} />;
              })}
            </div>}
            <div className="calendar-bottom"><span><span className="legend-dot" />내 일정 </span><button className="primary-button add-event" onClick={() => openNew()}><Plus size={17} />일정 추가</button></div>
          </> : <>
            <div className="library-heading"><div><span className="eyebrow">내 작업 준비 공간</span><h1>자료실</h1><p>파일과 링크를 저장해 일정에 다시 연결할 수 있어요.</p></div><button className="primary-button" onClick={() => setResourceOpen(true)}><Plus size={17} />자료 추가</button></div>
            <div className="library-controls"><label className="search-field"><Search size={17} /><input aria-label="자료 이름 검색" value={query} onChange={event => setQuery(event.target.value)} placeholder="자료 이름 검색" /></label><span>{resources.length}개 자료</span></div>
            {resources.length ? <div className="resource-list">{resources.filter(item => `${item.name} ${item.description} ${item.tags.join(' ')}`.toLocaleLowerCase().includes(query.toLocaleLowerCase())).map(resource => <ResourceRow key={resource.id} resource={resource} onOpen={() => openResource(resource)} onDelete={() => void removeResource(resource)} onEdit={resource.type !== 'file' ? () => { setEditingResource(resource); setResourceType(resource.type); setResourceOpen(true); } : undefined} />)}</div> : <div className="empty-library"><div className="empty-icon"><Folder size={24} /></div><h2>아직 저장된 자료가 없어요</h2><p>자주 쓰는 파일, 웹 링크, 앱 바로가기를 저장해 보세요.<br />일정에 연결하거나 관련 자료 추천에 활용할 수 있어요.</p><button className="primary-button" onClick={() => setResourceOpen(true)}><Plus size={16} />첫 자료 추가</button></div>}
          </>}
        </section>

        <aside className={`detail-panel ${selectedEvent ? 'has-event' : ''}`} aria-label="선택한 일정 상세 정보">
          <div className="detail-header"><div><span className="eyebrow">{selectedEvent ? '일정 상세' : '오늘을 준비해요'}</span><h2>{selectedEvent ? labelDate(parseKey(selectedEvent.startAt.slice(0, 10)), { month: 'long', day: 'numeric', weekday: 'long' }) : labelDate(parseKey(selectedDate), { month: 'long', day: 'numeric', weekday: 'long' })}</h2></div><div className="detail-arrows"><button className="icon-button" aria-label="이전 날짜" onClick={() => { const d = addDays(parseKey(selectedDate), -1); setSelectedDate(dateKey(d)); setSelectedId(''); }}><ChevronLeft size={17} /></button><button className="icon-button" aria-label="다음 날짜" onClick={() => { const d = addDays(parseKey(selectedDate), 1); setSelectedDate(dateKey(d)); setSelectedId(''); }}><ChevronRight size={17} /></button></div></div>
          {selectedEvent ? <>
            <div className="selected-event-banner"><span className="banner-dot" /><div><b>{selectedEvent.title}</b><span>{selectedEvent.allDay ? '종일' : `${selectedEvent.startAt.slice(11, 16)} – ${selectedEvent.endAt.slice(11, 16)}`}</span></div><button className="icon-button" aria-label="일정 상세 닫기" onClick={() => setSelectedId('')}><X size={18} /></button></div>
            <div className="event-details">
              <div className="detail-row"><CalendarDays size={17} /><span>일정명</span><button className="inline-value" onClick={() => openEdit(selectedEvent)}>{selectedEvent.title}</button></div>
              <div className="detail-row"><Clock3 size={17} /><span>시간</span><button className="inline-value" onClick={() => openEdit(selectedEvent)}>{selectedEvent.allDay ? '종일' : `${selectedEvent.startAt.slice(11, 16)} – ${selectedEvent.endAt.slice(11, 16)}`}</button></div>
              {selectedEvent.description && <div className="detail-row memo-row"><FileText size={17} /><span>메모</span><p>{selectedEvent.description}</p></div>}
              <div className="detail-row attached-row"><Paperclip size={17} /><span>첨부 자료</span><div className="attached-items">{eventResources.length ? eventResources.map(resource => <button key={resource.id} className="resource-pill" onClick={() => openResource(resource)}>{resource.type === 'file' ? <File size={14} /> : <Link2 size={14} />}{resource.name}</button>) : <span className="muted">아직 첨부한 자료가 없어요.</span>}<button className="add-attach" onClick={() => { openEdit(selectedEvent); }}><Plus size={13} />자료 연결</button></div></div>
            </div>
            <section className="recommend-section"><div className="section-title"><div><Sparkles size={17} /><h3>미리 준비된 자료</h3></div><button className="icon-button info-button" aria-label="추천 안내" title="일정과 자료의 이름·설명·태그를 비교해 관련 자료를 미리 찾습니다."><Info size={16} /></button></div><p className="section-caption">일정을 열면 저장된 추천을 바로 확인할 수 있어요.</p>
              {recommended.length ? <div className="recommend-list">{recommended.map(item => item.resource && <div className="recommend-card" key={item.id}><div className="recommend-main"><ResourceIcon resource={item.resource} /><button onClick={() => item.resource && openResource(item.resource)}><b>{item.resource.name}</b><small>{resourceMeta(item.resource)}</small></button><button className="attach-button" onClick={() => void saveEvent({ ...selectedEvent, resourceIds: [...new Set([...selectedEvent.resourceIds, item.resource!.id])] })} aria-label={`${item.resource.name} 일정에 첨부`}>{selectedEvent.resourceIds.includes(item.resource.id) ? <Check size={15} /> : '첨부'}</button></div><p className="recommend-reason"><Sparkles size={13} /><span>{item.reason}</span><small>{item.source === 'ai' ? 'AI 추천' : '로컬 키워드 추천'}</small></p></div>)}</div> : <div className="empty-recommend"><div className="empty-recommend-icon"><Sparkles size={17} /></div><span>관련 자료가 아직 없어요.<br />자료를 추가하면 일정에 맞춰 찾아드릴게요.</span></div>}
              <button className="upload-tile" onClick={() => setResourceOpen(true)}><Paperclip size={18} /><span><b>내 자료 추가하기</b><small>파일, 웹 링크, 앱 바로가기</small></span><Plus size={17} /></button>
            </section>
            <div className="detail-actions"><button className="secondary-button" onClick={() => openEdit(selectedEvent)}>수정</button><button className="danger-button" onClick={() => void deleteEvent(selectedEvent)}><Trash2 size={15} />삭제</button></div>
          </> : <>
            <div className="day-agenda-heading"><h3>일정</h3><span>{events.filter(item => occursOn(item, selectedDate)).length}개</span></div>
            <div className="selected-day-events">{events.filter(item => occursOn(item, selectedDate)).length ? events.filter(item => occursOn(item, selectedDate)).map(item => <button key={item.id} className="agenda-event" onClick={() => setSelectedId(item.id)}><time>{item.allDay ? '종일' : item.startAt.slice(11, 16)}</time><span><b>{item.title}</b><small>{item.description || '자세히 보기'}</small></span><ChevronRight size={15} /></button>) : <div className="empty-panel"><div className="empty-panel-mark"><CalendarDays size={19} /></div><b>이 날은 아직 비어 있어요</b><span>일정을 추가하고 필요한 자료를<br />미리 준비해 보세요.</span></div>}<button className="wide-add" onClick={() => openNew(selectedDate)}><Plus size={15} />일정 추가</button></div>
            <div className="panel-tip"><Info size={15} /><span>일정과 자료는 이 브라우저에 저장돼요.</span></div>
          </>}
        </aside>
      </div>
    </main>

    <nav className="mobile-nav" aria-label="하단 메뉴"><button className={section === 'calendar' ? 'active' : ''} onClick={() => setSection('calendar')}><CalendarDays size={19} /><span>캘린더</span></button><button className={section === 'resources' ? 'active' : ''} onClick={() => setSection('resources')}><Folder size={19} /><span>자료실</span></button><button onClick={() => openNew()}><Plus size={20} /><span>일정 추가</span></button></nav>
    <button className="floating-add" aria-label="일정 추가" onClick={() => openNew()}><Plus size={24} /></button>

    {settingsOpen && <Settings onDemo={loadDemo} onStatus={setKeyStatus} enabled={aiEnabled} onClose={() => setSettingsOpen(false)} onEnabled={enabled => { setAiEnabled(enabled); try { localStorage.setItem('moa.ai', enabled ? 'on' : 'off'); } catch { setMessage('브라우저가 AI 사용 설정 저장을 허용하지 않습니다.'); } recommendationJobs.current.clear(); }} />}
    {eventDraft && <EventEditor key={eventDraft.id} event={eventDraft} resources={resources} onClose={() => setEventDraft(null)} onSave={saveEvent} />}
    {resourceOpen && <ResourceEditor resource={editingResource} type={resourceType} onType={setResourceType} onClose={closeResource} onSave={storeResource} />}
    {message && <div className="toast" role="status"><span>{message}</span>{undoEvent && message.startsWith('일정을 삭제') && <button onClick={async () => { const event = undoEvent; setUndoEvent(null); setMessage(''); await db.events.put(event); await refreshFor(event); await load(); }}>실행 취소</button>}<button className="toast-close" aria-label="알림 닫기" onClick={() => setMessage('')}><X size={15} /></button></div>}
  </div>;

  async function openResource(resource: Resource) {
    if (resource.desktopAppId) {
      try { await localRequest('windows-apps/launch', { id: resource.desktopAppId }); }
      catch (error) { setMessage(error instanceof Error ? error.message : 'PC 앱을 열지 못했습니다.'); }
      return;
    }
    if (resource.type === 'file' && resource.blob) { const url = URL.createObjectURL(resource.blob); const link = document.createElement('a'); link.href = url; link.download = resource.name; link.target = '_blank'; link.rel = 'noopener noreferrer'; link.click(); window.setTimeout(() => URL.revokeObjectURL(url), 60_000); }
    else if (resource.url) window.open(resource.url, '_blank', 'noopener,noreferrer');
  }
}

type SpeechRecognitionLike = { lang: string; interimResults: boolean; onresult: (result: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onerror: () => void; onend: () => void; start: () => void };

