import Dexie, { type EntityTable } from 'dexie';
import type { EventItem, Recommendation, Resource } from './types';

class MoaDatabase extends Dexie {
  events!: EntityTable<EventItem, 'id'>;
  resources!: EntityTable<Resource, 'id'>;
  recommendations!: EntityTable<Recommendation, 'id'>;

  constructor() {
    super('moa-schedule');
    this.version(1).stores({
      events: 'id, startAt, updatedAt',
      resources: 'id, type, name, updatedAt',
      recommendations: 'id, eventId, resourceId, rank',
    });
  }
}

export const db = new MoaDatabase();

export function newId() {
  return crypto.randomUUID();
}

export function validateEvent(event: Pick<EventItem, 'title' | 'startAt' | 'endAt'>) {
  if (!event.title.trim() || event.title.length > 120) return '일정 이름을 1~120자로 입력해 주세요.';
  const start = new Date(event.startAt).getTime();
  const end = new Date(event.endAt).getTime();
  const valid = (input: string) => {
    if (!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(input)) return false;
    const date = new Date(input);
    return date.getFullYear() === Number(input.slice(0, 4)) && date.getMonth() + 1 === Number(input.slice(5, 7)) && date.getDate() === Number(input.slice(8, 10));
  };
  if (!valid(event.startAt) || !valid(event.endAt)) return '날짜와 시간을 확인해 주세요.';
  if (end <= start) return '종료 시간은 시작 시간보다 뒤여야 합니다.';
  return '';
}

export async function refreshRecommendations(event: EventItem) {
  await db.transaction('rw', db.resources, db.events, db.recommendations, async () => {
    if ((await db.events.get(event.id))?.updatedAt !== event.updatedAt) return;
    const resources = await db.resources.toArray();
    const terms = [...new Set(`${event.title} ${event.description}`.toLocaleLowerCase().match(/[\p{L}\p{N}]{2,}/gu) ?? [])];
    const reused = new Set((await db.events.toArray())
      .filter(previous => previous.id !== event.id && previous.startAt < event.startAt && terms.some(term => previous.title.toLocaleLowerCase().includes(term)))
      .flatMap(previous => previous.resourceIds));
    const matches = resources.map(resource => {
      const text = `${resource.name} ${resource.description} ${resource.tags.join(' ')}`.toLocaleLowerCase();
      return { resource, count: terms.filter(term => text.includes(term)).length, reused: reused.has(resource.id) };
    }).filter(match => match.count > 0 || match.reused)
      .sort((a, b) => b.count + Number(b.reused) - a.count - Number(a.reused)).slice(0, 5);
    await db.recommendations.where('eventId').equals(event.id).delete();
    await db.recommendations.bulkPut(matches.map(({ resource, count, reused }, index) => ({
      id: `${event.id}:${resource.id}`, eventId: event.id, resourceId: resource.id,
      rank: index + 1, reason: reused ? '비슷한 이전 일정에 연결한 자료예요.' : `일정과 자료 정보에서 ${count}개 키워드가 일치해요.`,
      generatedAt: new Date().toISOString(), source: 'local' as const,
    })));
  });
}
