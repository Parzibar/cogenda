import { useEffect, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { Modal } from './Modal';
import { localRequest } from '../localService';

type KeyStatus = { configured: boolean; session: boolean; verified?: boolean };

export function Settings({ enabled, onEnabled, onClose, onStatus, onDemo }: { enabled: boolean; onEnabled: (value: boolean) => void; onClose: () => void; onStatus: (value: 'registered' | 'missing' | 'offline') => void; onDemo: () => Promise<void> }) {
  const [key, setKey] = useState('');
  const [status, setStatus] = useState<KeyStatus>();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [addingDemo, setAddingDemo] = useState(false);
  const [connection, setConnection] = useState<'ok' | 'failed'>();
  useEffect(() => {
    let active = true;
    void localRequest<KeyStatus>('settings').then(result => {
      if (!active) return;
      setStatus(result);
      onStatus(result.configured ? 'registered' : 'missing');
    }).catch(error => { if (active) { setMessage(error.message); onStatus('offline'); } });
    return () => { active = false; };
  }, [onStatus]);

  async function saveKey(value?: string) {
    setBusy(true);
    setMessage('');
    try {
      const result = await localRequest<KeyStatus>('settings', value === undefined ? { check: true } : { key: value });
      setStatus(result);
      onStatus(result.configured ? 'registered' : 'missing');
      setConnection(result.verified ? 'ok' : undefined);
      setKey('');
      if (value) onEnabled(true);
      setMessage(value === '' ? '등록한 API 키를 지웠습니다.' : value ? '키를 저장하고 외부 AI를 켰습니다. 바로 일정 명령을 실행할 수 있습니다.' : 'OpenAI 연결이 정상입니다.');
    } catch (error) { setConnection('failed'); setMessage(error instanceof Error ? error.message : 'OpenAI 연결을 확인하지 못했습니다.'); }
    finally { setBusy(false); }
  }

  function submit(event: FormEvent) { event.preventDefault(); if (key.trim()) void saveKey(key.trim()); }

  return <Modal titleId="settings-title" onClose={onClose}><form className="modal" onSubmit={submit}>
    <header className="modal-header"><h2 id="settings-title">설정</h2><button type="button" className="icon-button" aria-label="설정 닫기" onClick={onClose}><X size={19} /></button></header>
    <label className="check-field"><input type="checkbox" checked={enabled} onChange={event => onEnabled(event.target.checked)} />외부 AI 사용</label>
    <p>외부 AI를 켜면 명령과 일정·자료의 이름, 설명, 태그가 OpenAI로 전송될 수 있습니다.</p>
    <label className="form-field">OpenAI API 키<input type="password" value={key} maxLength={512} onChange={event => setKey(event.target.value)} autoComplete="off" spellCheck={false} placeholder="sk-…" /></label>
    <p>화면에서 등록한 키는 로컬 서비스가 실행되는 동안만 사용합니다.</p>
    <p className="key-status" aria-live="polite">
      <strong>{status?.configured ? 'API 키 등록됨' : status ? 'API 키 미등록' : message ? '등록 상태를 확인할 수 없음' : '등록 상태 확인 중'}</strong>
      {status?.configured && <span>{status.session ? '이번 실행에 등록한 키가 있습니다.' : '서버 환경변수의 키를 사용합니다.'}</span>}
      {connection && <span>{connection === 'ok' ? '연결 정상' : '연결 확인 실패'}</span>}
    </p>
    <p>키 등록은 OpenAI 요청 없이 저장합니다. 실제 접속 상태는 일정 명령을 실행하거나 연결 확인을 눌러 확인할 수 있습니다.</p>
    {message && <p role="status">{message}</p>}
    <footer className="modal-actions">
      {status?.session && <button type="button" className="secondary-button" disabled={busy} onClick={() => void saveKey('')}>등록 키 지우기</button>}
      {status?.configured && <button type="button" className="secondary-button" disabled={busy} onClick={() => void saveKey()}>연결 확인</button>}
      <button type="submit" className="primary-button" disabled={busy || !key.trim()}>키 등록</button>
    </footer>
    <section className="key-status" aria-label="테스트 데이터">
      <p>테스트용 일정과 파일을 이 브라우저에 추가합니다.</p>
      <button type="button" className="secondary-button" disabled={addingDemo} onClick={async () => {
        setAddingDemo(true);
        try { await onDemo(); } finally { setAddingDemo(false); }
      }}>샘플 일정·파일 추가</button>
    </section>
  </form></Modal>;
}
