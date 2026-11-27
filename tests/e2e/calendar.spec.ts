import { expect, test } from '@playwright/test';
import { join } from 'node:path';

test('sample schedules, recommendations and downloadable files are added once', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-12T03:00:00Z'));
  await page.route('**/api/**', route => route.fulfill({ json: { configured: false } }));
  await page.goto('/');
  const addSamples = async () => {
    await page.getByRole('button', { name: '설정', exact: true }).click();
    await page.getByRole('button', { name: '샘플 일정·파일 추가' }).click();
  };
  await addSamples();
  await expect(page.locator('.event-chip').filter({ hasText: '[샘플]' })).toHaveCount(3);
  await page.locator('.event-chip').filter({ hasText: '[샘플] 팀 회의' }).click();
  const downloadPromise = page.waitForEvent('download');
  await page.locator('.attached-items').getByRole('button', { name: '회의 안건.txt' }).click();
  expect((await downloadPromise).suggestedFilename()).toBe('회의 안건.txt');
  await page.locator('.event-chip').filter({ hasText: '[샘플] 스터디' }).click();
  await expect(page.locator('.recommend-list')).toContainText('스터디 노트.md');
  await page.reload();
  await addSamples();
  await expect(page.getByText('샘플 데이터가 이미 있습니다.')).toBeVisible();
  await expect(page.locator('.event-chip').filter({ hasText: '[샘플]' })).toHaveCount(3);
});

test('creates, prepares, reloads and deletes a local event', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.setViewportSize({ width: 1487, height: 1058 });
  await page.goto('/');
  await expect(page).toHaveTitle(/Cogenda/);
  await page.getByRole('navigation', { name: '주요 메뉴' }).getByRole('button', { name: /자료실/ }).click();
  await page.getByRole('button', { name: '첫 자료 추가' }).click();
  await page.locator('input[type=file]').setInputFiles({ name: '회의 자료.txt', mimeType: 'text/plain', buffer: Buffer.from('test') });
  await page.getByRole('button', { name: '저장', exact: true }).click();
  await expect(page.getByRole('button', { name: /회의 자료.txt/ }).first()).toBeVisible();
  await page.getByRole('navigation', { name: '주요 메뉴' }).getByRole('button', { name: '캘린더' }).click();
  await page.getByLabel('AI 일정 명령').fill('내일 오후 3시부터 5시까지 회의 일정 추가해 줘.');
  await page.getByRole('button', { name: '실행', exact: true }).click();
  const detail = page.getByRole('complementary', { name: '선택한 일정 상세 정보' });
  await expect(detail.getByText('로컬 키워드 추천')).toBeVisible();
  await detail.getByRole('button', { name: '회의 자료.txt 일정에 첨부' }).click();
  await expect(detail.locator('.attached-items')).toContainText('회의 자료.txt');
  if (process.env.MOA_SCREENSHOTS) await page.screenshot({ path: join(process.env.MOA_SCREENSHOTS, 'moa-desktop.png') });
  await page.reload();
  await page.locator('.event-chip').filter({ hasText: '회의' }).click();
  await expect(detail.locator('.attached-items')).toContainText('회의 자료.txt');
  await expect(detail.getByText('로컬 키워드 추천')).toBeVisible();
  await page.getByLabel('AI 일정 명령').fill('내일 회의를 오후 4시로 변경해 줘.');
  await page.getByRole('button', { name: '실행', exact: true }).click();
  await page.getByRole('button', { name: '확인', exact: true }).click();
  await expect(page.getByLabel('시작', { exact: true })).toHaveValue('16:00');
  await page.keyboard.press('Escape');
  page.once('dialog', dialog => dialog.accept());
  await detail.getByRole('button', { name: '삭제', exact: true }).click();
  await expect(page.locator('.event-chip')).toHaveCount(0);
  await page.getByRole('button', { name: '실행 취소' }).click();
  await expect(page.locator('.event-chip')).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('calendar fits all requested viewport widths', async ({ page }) => {
  await page.goto('/');
  for (const width of [360, 390, 768, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth), String(width)).toBeLessThanOrEqual(width);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  if (process.env.MOA_SCREENSHOTS) await page.screenshot({ path: join(process.env.MOA_SCREENSHOTS, 'moa-mobile.png') });
});

test('opt-in assistant validates recommendation IDs and keeps file contents local', async ({ page }) => {
  await page.route('**/api/command', route => route.fulfill({ json: { action: 'CREATE_EVENT', title: '기획 회의', date: '2026-11-27', startTime: '10:00', endTime: '11:00' } }));
  await page.route('**/api/recommendations', async route => {
    const payload = route.request().postDataJSON();
    expect(payload.resources[0]).not.toHaveProperty('blob');
    expect(payload.resources[0]).not.toHaveProperty('url');
    await route.fulfill({ json: [{ resourceId: 'missing-id', reason: '표시 금지' }, { resourceId: payload.resources[0].id, reason: '테스트용 추천 사유' }] });
  });
  await page.goto('/');
  await page.getByRole('navigation', { name: '주요 메뉴' }).getByRole('button', { name: '자료실' }).click();
  await page.getByRole('button', { name: '첫 자료 추가' }).click();
  await page.getByRole('tab', { name: '웹 링크' }).click();
  await page.getByLabel('이름', { exact: true }).fill('기획 문서');
  await page.getByLabel('웹 주소', { exact: true }).fill('https://example.com/');
  await page.getByRole('button', { name: '저장', exact: true }).click();
  await expect(page.getByText('기획 문서')).toBeVisible();
  await page.getByRole('button', { name: '기획 문서 수정' }).click();
  await page.getByLabel('이름', { exact: true }).fill('기획 참고 문서');
  await page.getByRole('button', { name: '저장', exact: true }).click();
  await expect(page.getByText('기획 참고 문서')).toBeVisible();
  await page.getByRole('navigation', { name: '주요 메뉴' }).getByRole('button', { name: '캘린더' }).click();
  await page.getByRole('button', { name: '설정', exact: true }).click();
  await page.getByRole('checkbox', { name: /외부 AI 사용/ }).check();
  await page.getByRole('button', { name: '설정 닫기' }).click();
  await page.getByLabel('AI 일정 명령').fill('테스트 명령');
  await page.getByRole('button', { name: '실행', exact: true }).click();
  await expect(page.getByText('테스트용 추천 사유')).toBeVisible();
  await expect(page.getByText('표시 금지')).toHaveCount(0);
});

test('keyboard can create an event and speech input only fills the command field', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'SpeechRecognition', { value: class {
      onresult?: (event: object) => void;
      onend?: () => void;
      start() {
        this.onresult?.({ results: [[{ transcript: '내일 회의 추가' }]] });
        this.onend?.();
      }
    } });
  });
  await page.goto('/');
  await page.getByRole('button', { name: '음성으로 입력' }).click();
  await expect(page.getByLabel('AI 일정 명령')).toHaveValue('내일 회의 추가');
  await expect(page.locator('.event-chip')).toHaveCount(0);
  await page.locator('.calendar-bottom').getByRole('button', { name: '일정 추가' }).focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: '새 일정' });
  await expect(dialog).toBeVisible();
  await page.keyboard.type('Keyboard event');
  await expect(dialog.getByLabel('일정 이름')).toHaveValue('Keyboard event');
  await page.keyboard.press('Tab');
  await expect(dialog.getByLabel('날짜', { exact: true })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(dialog.getByLabel('일정 이름')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('.event-chip')).toContainText('Keyboard event');
  await page.getByRole('button', { name: '일', exact: true }).click();
  const day = page.locator('.agenda-day');
  await day.getByText('시간대별 일정 추가·이동·길이 조절').click();
  await day.getByRole('button', { name: /Keyboard event$/ }).dragTo(day.getByRole('button', { name: '11:00', exact: true }));
  await expect(day.locator('.agenda-event')).toContainText('11:00');
  await day.getByRole('button', { name: 'Keyboard event 종료 시간 조절' }).dragTo(day.getByRole('button', { name: '14:00', exact: true }));
  await expect(page.locator('.selected-event-banner')).toContainText('11:00 – 14:00');
});

test('settings register a masked key, and reviewed voice edits persist', async ({ page }) => {
  const date = await page.evaluate(() => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date()));
  let configured = false;
  await page.route('**/api/settings', async route => {
    const { key, check } = route.request().postDataJSON();
    if (check) {
      await route.fulfill({ status: 502, json: { error: 'OpenAI가 지금 요청을 받지 못하고 있습니다. 잠시 후 다시 시도해 주세요.' } });
      return;
    }
    if (key !== undefined) configured = Boolean(key);
    await route.fulfill({ json: { configured, session: configured, verified: Boolean(key || check) } });
  });
  await page.route('**/api/recommendations', route => route.fulfill({ json: [] }));
  await page.route('**/api/command', async route => {
    expect(route.request().postDataJSON().text).toBe('오늘 회의를 오후 4시로 변경해 줘');
    await route.fulfill({ json: { action: 'UPDATE_EVENT', target: '회의', targetDate: date, startTime: '16:00' } });
  });
  await page.addInitScript(() => {
    Object.defineProperty(window, 'SpeechRecognition', { value: class {
      onresult?: (event: object) => void;
      onend?: () => void;
      start() {
        this.onresult?.({ results: [[{ transcript: '오늘 회의를 오후 4시로 변경해 줘' }]] });
        this.onend?.();
      }
    } });
  });
  await page.goto('/');
  await page.locator('.calendar-bottom').getByRole('button', { name: '일정 추가' }).click();
  await page.getByLabel('일정 이름').fill('회의');
  await page.getByRole('button', { name: '저장', exact: true }).click();
  await page.getByRole('button', { name: '설정', exact: true }).click();
  const keyInput = page.getByLabel('OpenAI API 키');
  await expect(page.getByText('API 키 미등록', { exact: true })).toBeVisible();
  await expect(keyInput).toHaveAttribute('type', 'password');
  await keyInput.fill('sk-test-only-example');
  await page.getByRole('button', { name: '키 등록' }).click();
  await expect(page.getByText('이번 실행에 등록한 키가 있습니다.')).toBeVisible();
  await expect(page.getByRole('checkbox', { name: '외부 AI 사용' })).toBeChecked();
  await page.getByRole('button', { name: '연결 확인', exact: true }).click();
  await expect(page.getByText('연결 확인 실패', { exact: true })).toBeVisible();
  await expect(page.getByText('API 키 등록됨', { exact: true })).toBeVisible();
  await expect(keyInput).toBeEmpty();
  await page.getByRole('checkbox', { name: '외부 AI 사용' }).check();
  await page.getByRole('button', { name: '설정 닫기' }).click();
  await expect(page.locator('.settings-button')).toContainText('키 등록됨');
  await page.getByRole('button', { name: '음성으로 입력' }).click();
  await expect(page.getByLabel('AI 일정 명령')).toHaveValue('오늘 회의를 오후 4시로 변경해 줘');
  await expect(page.locator('.selected-event-banner')).toContainText('09:00 – 10:00');
  await page.getByRole('button', { name: '실행', exact: true }).click();
  await page.getByRole('button', { name: '확인', exact: true }).click();
  await expect(page.getByLabel('시작', { exact: true })).toHaveValue('16:00');
  await expect(page.getByLabel('종료', { exact: true })).toHaveValue('17:00');
  await page.getByRole('button', { name: '저장', exact: true }).click();
  await expect(page.locator('.selected-event-banner')).toContainText('16:00 – 17:00');
  await page.reload();
  await page.locator('.event-chip').filter({ hasText: '회의' }).click();
  await expect(page.locator('.selected-event-banner')).toContainText('16:00 – 17:00');
});

test('Windows app shortcuts use the selected app name and launch by ID', async ({ page }) => {
  const id = 'b'.repeat(64);
  await page.route('**/api/windows-apps', route => route.fulfill({ json: [{ id, name: '카카오톡' }] }));
  await page.route('**/api/windows-apps/launch', route => route.fulfill({ json: {} }));
  await page.goto('/');
  await page.getByRole('navigation', { name: '주요 메뉴' }).getByRole('button', { name: '자료실' }).click();
  await page.getByRole('button', { name: '첫 자료 추가' }).click();
  await page.getByRole('tab', { name: '앱 바로가기' }).click();
  await page.getByRole('combobox', { name: 'PC 앱', exact: true }).selectOption({ label: '카카오톡' });
  await page.getByRole('button', { name: '저장', exact: true }).click();
  const request = page.waitForRequest('**/api/windows-apps/launch');
  await page.getByRole('button', { name: '카카오톡 앱 바로가기', exact: true }).click();
  expect((await request).postDataJSON()).toEqual({ id });
});
