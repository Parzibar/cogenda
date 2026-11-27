import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
const powershell = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
const script = `
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$roots = @([Environment]::GetFolderPath('Programs'), [Environment]::GetFolderPath('CommonPrograms'))
$registered = Get-StartApps | Where-Object { $_.Name -notmatch 'uninstall|제거' -and $_.AppID -match '^[A-Za-z]:.*[.]exe$' -and (Test-Path -LiteralPath $_.AppID -PathType Leaf) } | ForEach-Object { @{ name = $_.Name; path = $_.AppID } }
$links = Get-ChildItem -LiteralPath $roots -Filter '*.lnk' -File -Recurse -ErrorAction SilentlyContinue | Where-Object { $_.BaseName -notmatch 'uninstall|제거' } | ForEach-Object { @{ name = $_.BaseName; path = $_.FullName } }
ConvertTo-Json -InputObject (@($registered) + @($links)) -Compress
`;

export async function windowsApps() {
  if (process.platform !== 'win32') throw Object.assign(new Error('PC 앱 바로가기는 Windows에서 지원합니다.'), { status: 501 });
  const { stdout } = await run(powershell, ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, timeout: 8000 });
  const unique = new Map();
  for (const app of JSON.parse(stdout)) if (!unique.has(app.name)) unique.set(app.name, app);
  return [...unique.values()].sort((a, b) => a.name.localeCompare(b.name))
    .map(app => ({ ...app, id: createHash('sha256').update(app.path).digest('hex') }));
}

export async function launchWindowsApp(id) {
  const app = (await windowsApps()).find(item => item.id === id);
  if (!app) throw Object.assign(new Error('시작 메뉴에서 이 앱을 찾지 못했습니다. 바로가기를 다시 등록해 주세요.'), { status: 404 });
  await run(powershell, ['-NoProfile', '-NonInteractive', '-Command', 'Start-Process -FilePath $env:COGENDA_SHORTCUT -ErrorAction Stop'], {
    env: { ...process.env, COGENDA_SHORTCUT: app.path }, windowsHide: true, timeout: 5000,
  }).catch(() => { throw Object.assign(new Error('Windows에서 이 바로가기를 열지 못했습니다. 시작 메뉴에서 앱을 열 수 있는지 확인해 주세요.'), { status: 422 }); });
}
