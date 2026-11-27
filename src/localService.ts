export async function localRequest<T>(route: string, payload = {}): Promise<T> {
  const response = await fetch(`/api/${route}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload), signal: AbortSignal.timeout(12_000),
  }).catch(() => null);
  const data = await response?.json().catch(() => null);
  if (!response?.ok || !data) throw new Error(data?.error || '로컬 서비스를 연결하려면 터미널에서 npm run api를 실행해 주세요.');
  return data;
}
