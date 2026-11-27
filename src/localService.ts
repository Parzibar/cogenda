export async function localRequest<T>(route: string, payload = {}): Promise<T> {
  const pagesAI = window.location.origin === 'https://parzibar.github.io' &&
    ['settings', 'command', 'recommendations'].includes(route);
  const target = pagesAI ? 'http://127.0.0.1:8787' : '';
  const response = await fetch(`${target}/api/${route}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload), signal: AbortSignal.timeout(30_000),
  }).catch(() => null);
  const data = await response?.json().catch(() => null);
  if (!response?.ok || !data) throw new Error(data?.error || (pagesAI
    ? '로컬 AI 서버에 연결할 수 없습니다. npm run api를 실행하고 브라우저에서 로컬 네트워크 접근을 허용해 주세요.'
    : '로컬 서비스를 연결하려면 터미널에서 npm run api를 실행해 주세요.'));
  return data;
}
