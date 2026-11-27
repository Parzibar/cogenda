import { db, refreshRecommendations } from './db';
import type { EventItem, Resource } from './types';

export async function addDemoData(now = new Date()) {
  const stamp = now.toISOString();
  const samples = [
    ['meeting', '회의 안건.txt', '회의 안건', '1. 지난주 작업 공유\n2. 이번 주 우선순위 정하기\n3. 다음 회의 전 할 일 정리\n'],
    ['tasks', '발표 준비 체크리스트.csv', '발표 준비', '\uFEFF항목,상태\n발표 자료 초안,완료\n발표 시간 재기,예정\n최종 검토,예정\n'],
    ['study', '스터디 노트.md', '스터디 자료', '# 스터디 준비\n\n- 지난 시간 내용을 5분간 복습\n- 모르는 개념 2개 정리\n- 예제 문제를 함께 풀기\n'],
  ];
  const resources: Resource[] = samples.map(([id, name, description, content]) => {
    const blob = new Blob([content], { type: name.endsWith('.csv') ? 'text/csv;charset=utf-8' : 'text/plain;charset=utf-8' });
    return { id: `demo-file-${id}`, name, description, type: 'file', tags: ['샘플'], blob, size: blob.size, mimeType: blob.type, createdAt: stamp, updatedAt: stamp };
  });
  const schedule = [
    ['meeting', '팀 회의', '회의 안건을 검토하고 이번 주 작업을 나눕니다.', 0, '10:00', '11:00', ['demo-file-meeting']],
    ['study', '스터디', '스터디 노트로 지난 시간 내용을 복습합니다.', 1, '15:00', '16:00', []],
    ['presentation', '발표 리허설', '발표 준비 체크리스트를 보며 시간을 맞춰 봅니다.', 2, '14:00', '15:00', ['demo-file-tasks']],
  ] as const;
  const events: EventItem[] = schedule.map(([id, title, description, offset, start, end, resourceIds]) => {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
    const day = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    return { id: `demo-event-${id}`, title: `[샘플] ${title}`, description, startAt: `${day}T${start}`, endAt: `${day}T${end}`, resourceIds: [...resourceIds], allDay: false, createdAt: stamp, updatedAt: stamp };
  });
  const inserted: EventItem[] = [];
  let fileCount = 0;
  await db.transaction('rw', db.events, db.resources, db.recommendations, async () => {
    for (const file of resources) {
      if (await db.resources.get(file.id)) continue;
      await db.resources.add(file);
      fileCount++;
    }
    for (const event of events) {
      if (await db.events.get(event.id)) continue;
      await db.events.add(event);
      inserted.push(event);
    }
    if (inserted.length || fileCount) {
      for (const event of events) {
        const saved = await db.events.get(event.id);
        if (saved) await refreshRecommendations(saved);
      }
    }
  });
  return { eventCount: inserted.length, fileCount };
}
