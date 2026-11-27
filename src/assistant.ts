import type { EventItem, Resource } from './types';

export type Command = {
  action: 'CREATE_EVENT' | 'UPDATE_EVENT' | 'DELETE_EVENT' | 'ATTACH_RESOURCE' | 'SEARCH_EVENT' | 'UNSUPPORTED';
  title?: string;
  target?: string;
  targetDate?: string;
  date?: string;
  startTime?: string;
  endTime?: string;
  resourceName?: string;
};

export async function askAssistant(text: string, now: Date, enabled: boolean): Promise<{ command: Command; source: 'ai' | 'local' }> {
  if (!enabled) return { command: parseLocalCommand(text, now), source: 'local' };
  try {
    const response = await fetch('/api/command', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(12_000),
      body: JSON.stringify({ text, now: now.toISOString(), timezone: Intl.DateTimeFormat().resolvedOptions().timeZone }),
    });
    if (response.ok) {
      const data: unknown = await response.json();
      if (isCommand(data)) return { command: data, source: 'ai' };
    }
  } catch { /* Local commands keep core scheduling available without the optional AI service. */ }
  return { command: parseLocalCommand(text, now), source: 'local' };
}

export function isCommand(value: unknown): value is Command {
  if (!value || typeof value !== 'object') return false;
  const command = value as Record<string, unknown>;
  return ['CREATE_EVENT', 'UPDATE_EVENT', 'DELETE_EVENT', 'ATTACH_RESOURCE', 'SEARCH_EVENT'].includes(String(command.action)) &&
    ['title', 'target', 'date', 'targetDate', 'startTime', 'endTime', 'resourceName'].every(key => command[key] === undefined || (typeof command[key] === 'string' && String(command[key]).length <= 200)) &&
    ['date', 'targetDate'].every(key => command[key] === undefined || /^\d{4}-\d{2}-\d{2}$/.test(String(command[key]))) &&
    ['startTime', 'endTime'].every(key => command[key] === undefined || /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(String(command[key])));
}

export function parseLocalCommand(text: string, now: Date): Command {
  const cleaned = text.trim();
  const day = new Date(now);
  const dayWords = /(?:이번|다음)\s*주\s*[월화수목금토일](?:요일)?|[월화수목금토일]요일|오늘|내일|모레/;
  const expression = cleaned.match(dayWords)?.[0];
  const weekday = expression?.match(/([월화수목금토일])(?:요일)?$/)?.[1];
  if (expression === '내일' || expression === '모레') day.setDate(day.getDate() + (expression === '내일' ? 1 : 2));
  else if (weekday) {
    const delta = '월화수목금토일'.indexOf(weekday) - ((day.getDay() + 6) % 7);
    day.setDate(day.getDate() + delta + (expression?.startsWith('다음') || (!expression?.startsWith('이번') && delta < 0) ? 7 : 0));
  }
  const targetDate = expression ? localDate(day) : undefined;
  if (/변경|수정|바꿔/.test(cleaned)) {
    const match = cleaned.match(/^(.+?)(?:\s*일정)?(?:을|를)?\s*(?:내일|오늘|모레)?\s*(오전|오후)?\s*(\d{1,2})시(?:\s*(\d{1,2})분)?(?:로|에)?\s*(?:변경|수정|바꿔)/);
    if (!match) return { action: 'UNSUPPORTED' };
    let hour = Number(match[3]) % 12; if (match[2] === '오후') hour += 12; else if (match[2] !== '오전') hour = Number(match[3]);
    const time = `${String(hour).padStart(2, '0')}:${String(Number(match[4] || 0)).padStart(2, '0')}`;
    return { action: 'UPDATE_EVENT', target: match[1].replace(dayWords, '').trim(), targetDate, startTime: time };
  }
  const title = cleaned.replace(dayWords, ' ')
    .replace(/(?:오전|오후)?\s*\d{1,2}시(?:\s*\d{1,2}분)?(?:에)?/g, ' ').replace(/부터|까지|오전|오후/g, ' ')
    .replace(/일정|약속/g, ' ').replace(/(추가해 줘|추가해줘|추가|등록해 줘|등록해줘|등록|만들어 줘|만들어줘|만들어|잡아 줘|잡아줘|잡아)/g, ' ').replace(/[.?!]/g, ' ').replace(/^\s*에\s+/, ' ').replace(/\s+/g, ' ').trim();
  const times = [...cleaned.matchAll(/(오전|오후)?\s*(\d{1,2})시(?:\s*(\d{1,2})분)?/g)];
  const toTime = (match: RegExpMatchArray | undefined, fallback: string, inheritedMeridian?: string) => {
    if (!match) return fallback;
    let hour = Number(match[2]) % 12;
    const meridian = match[1] || inheritedMeridian;
    if (meridian === '오후') hour += 12;
    if (meridian !== '오전' && meridian !== '오후') hour = Number(match[2]);
    return `${String(hour).padStart(2, '0')}:${String(Number(match[3] ?? 0)).padStart(2, '0')}`;
  };
  const query = cleaned.replace(dayWords, ' ').replace(/일정|약속/g, ' ').replace(/(삭제해 줘|삭제해줘|삭제|지워 줘|지워줘|취소해 줘|취소해줘|취소|찾아 줘|찾아줘|검색해 줘|검색해줘|검색|언제)/g, ' ').replace(/[.?!]/g, ' ').replace(/\s+/g, ' ').trim();
  const attachment = cleaned.replace(dayWords, '').match(/^\s*(.+?)(?:\s*일정)?에\s*(.+?)(?:을|를)?\s*첨부/);
  if (attachment) return { action: 'ATTACH_RESOURCE', target: attachment[1], targetDate, resourceName: attachment[2] };
  if (/삭제|지워|취소/.test(cleaned)) return { action: 'DELETE_EVENT', target: query, targetDate };
  if (/찾아|검색|언제/.test(cleaned)) return { action: 'SEARCH_EVENT', target: query, targetDate };
  if (!/추가|등록|만들어|잡아/.test(cleaned)) return { action: 'UNSUPPORTED' };
  const startTime = toTime(times[0], '09:00');
  const inheritedMeridian = times[0]?.[1];
  return { action: 'CREATE_EVENT', title, date: targetDate, startTime: times.length ? startTime : undefined, endTime: times.length ? toTime(times[1], `${String((Number(startTime.slice(0, 2)) + 1) % 24).padStart(2, '0')}:${startTime.slice(3)}`, inheritedMeridian) : undefined };
}

function localDate(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export async function askRecommendations(event: EventItem, resources: Resource[]) {
  try {
    const response = await fetch('/api/recommendations', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(28_000),
      body: JSON.stringify({ event: { id: event.id, title: event.title, description: event.description }, resources: resources.map(({ id, name, type, description, tags }) => ({ id, name, type, description, tags })) }),
    });
    if (response.ok) {
      const result: unknown = await response.json();
      if (Array.isArray(result)) {
        const allowed = new Set(resources.map(resource => resource.id));
        return result.filter((item): item is { resourceId: string; reason: string } => !!item && typeof item.reason === 'string' && item.reason.trim().length > 0 && allowed.delete(item.resourceId)).slice(0, 5);
      }
    }
  } catch { /* Saved local recommendations remain available when AI is offline. */ }
  return [];
}
