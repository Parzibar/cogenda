import { useEffect, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { Modal } from './Modal';
import { localRequest } from '../localService';

type KeyStatus = { configured: boolean; session: boolean };

export function Settings({ enabled, onEnabled, onClose }: { enabled: boolean; onEnabled: (value: boolean) => void; onClose: () => void }) {
  const [key, setKey] = useState('');
  const [status, setStatus] = useState<KeyStatus>();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { void localRequest<KeyStatus>('settings').then(setStatus).catch(error => setMessage(error.message)); }, []);

  async function saveKey(value: string) {
    setBusy(true);
    setMessage('');
    try {
      setStatus(await localRequest<KeyStatus>('settings', { key: value }));
      setKey('');
      setMessage(value ? '이번 실행에 사용할 API 키를 등록했습니다.' : '등록한 API 키를 지웠습니다.');
    } catch (error) { setMessage(error instanceof Error ? error.message : '키를 등록하지 못했습니다.'); }
    finally { setBusy(false); }
  }

  function submit(event: FormEvent) { event.preventDefault(); if (key.trim()) void saveKey(key.trim()); }

  return <Modal titleId="settings-title" onClose={onClose}><form className="modal" onSubmit={submit}>
    <header className="modal-header"><h2 id="settings-title">설정</h2><button type="button" className="icon-button" aria-label="설정 닫기" onClick={onClose}><X size={19} /></button></header>
    <label className="check-field"><input type="checkbox" checked={enabled} onChange={event => onEnabled(event.target.checked)} />외부 AI 사용</label>
    <p>외부 AI를 켜면 명령과 일정·자료의 이름, 설명, 태그가 OpenAI로 전송될 수 있습니다.</p>
    <label className="form-field">OpenAI API 키<input type="password" value={key} maxLength={303} onChange={event => setKey(event.target.value)} autoComplete="off" spellCheck={false} placeholder="sk-…" /></label>
    <p>화면에서 등록한 키는 로컬 서비스가 실행되는 동안만 사용합니다.</p>
    {status && <p>{status.configured ? (status.session ? '이번 실행에 등록한 키가 있습니다.' : '서버 환경변수의 키를 사용합니다.') : '등록된 키가 없습니다.'}</p>}
    {message && <p role="status">{message}</p>}
    <footer className="modal-actions">
      {status?.session && <button type="button" className="secondary-button" disabled={busy} onClick={() => void saveKey('')}>등록 키 지우기</button>}
      <button type="submit" className="primary-button" disabled={busy || !key.trim()}>키 등록</button>
    </footer>
  </form></Modal>;
}
