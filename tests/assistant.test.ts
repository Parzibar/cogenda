import { expect, test } from 'vitest';
import { isCommand, parseLocalCommand } from '../src/assistant';
import { validateEvent } from '../src/db';

const friday = new Date(2026, 10, 27, 9);

test('resolves Korean time ranges and next week relative to the supplied date', () => {
  expect(parseLocalCommand('내일 오후 3시부터 5시까지 딥러닝 공부 일정 추가해 줘.', friday)).toEqual({
    action: 'CREATE_EVENT', title: '딥러닝 공부', date: '2026-11-28', startTime: '15:00', endTime: '17:00',
  });
  expect(parseLocalCommand('다음 주 월요일 오전 10시에 팀 회의 잡아 줘.', friday)).toMatchObject({ title: '팀 회의', date: '2026-11-30' });
});

test('does not guess missing dates or turn edits into creates', () => {
  expect(parseLocalCommand('회의 추가', friday).date).toBeUndefined();
  expect(parseLocalCommand('내일 회의를 오후 4시로 변경해 줘.', friday)).toMatchObject({ action: 'UPDATE_EVENT', target: '회의', targetDate: '2026-11-28', startTime: '16:00' });
  expect(isCommand({ action: 'UPDATE_EVENT', startTime: '29:00' })).toBe(false);
});

test('rejects impossible dates and an end before start', () => {
  expect(validateEvent({ title: '회의', startAt: '2026-11-31T10:00', endAt: '2026-12-01T11:00' })).toMatch(/날짜/);
  expect(validateEvent({ title: '회의', startAt: '2026-11-27T10:00', endAt: '2026-11-27T09:00' })).toMatch(/종료/);
});
