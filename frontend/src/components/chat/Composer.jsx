import { useEffect, useRef, useState } from 'react';
import { Icon } from '../ui/index.jsx';
import { uploadFile } from '../../api/endpoints.js';
import { errorMessage } from '../../api/client.js';
import { emitQuiet } from '../../sockets/socketClient.js';
import { toast } from '../../stores/uiStore.js';
import { formatDuration } from '../../utils/format.js';

const TYPING_THROTTLE_MS = 3000;
const TYPING_IDLE_MS = 2500;
const MAX_RECORDING_S = 120;

function pickAudioMime() {
  if (typeof MediaRecorder === 'undefined') return null;
  for (const type of ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4', 'audio/webm']) {
    if (MediaRecorder.isTypeSupported(type)) return type;
  }
  return '';
}

/**
 * Saisie : texte (Entrée pour envoyer sur desktop), photo/vidéo, message vocal.
 * Les médias sont uploadés d'abord, puis le message part par la file d'envoi.
 */
export default function Composer({ conversationId, onSend }) {
  const [text, setText] = useState('');
  const [uploading, setUploading] = useState(null); // progression 0..1
  const [recording, setRecording] = useState(null); // { startedAt }
  const [elapsed, setElapsed] = useState(0);
  const fileRef = useRef(null);
  const recorderRef = useRef(null);
  const typingRef = useRef({ lastSent: 0, idleTimer: null });

  function stopTyping() {
    clearTimeout(typingRef.current.idleTimer);
    if (typingRef.current.lastSent) {
      emitQuiet('typing:stop', { conversationId });
      typingRef.current.lastSent = 0;
    }
  }

  function onChange(e) {
    setText(e.target.value);
    const now = Date.now();
    if (now - typingRef.current.lastSent > TYPING_THROTTLE_MS) {
      emitQuiet('typing:start', { conversationId });
      typingRef.current.lastSent = now;
    }
    clearTimeout(typingRef.current.idleTimer);
    typingRef.current.idleTimer = setTimeout(stopTyping, TYPING_IDLE_MS);
  }

  useEffect(() => () => {
    stopTyping();
    recorderRef.current?.stream?.getTracks().forEach((t) => t.stop());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversationId]);

  useEffect(() => {
    if (!recording) return undefined;
    const t = setInterval(() => {
      const s = (Date.now() - recording.startedAt) / 1000;
      setElapsed(s);
      if (s >= MAX_RECORDING_S) recorderRef.current?.stop();
    }, 250);
    return () => clearInterval(t);
  }, [recording]);

  function sendText() {
    const body = text.trim();
    if (!body) return;
    onSend({ type: 'text', body });
    setText('');
    stopTyping();
  }

  async function sendMedia(file, extra = {}) {
    if (!navigator.onLine) {
      toast('Connexion requise pour envoyer un média', 'error');
      return;
    }
    setUploading(0);
    try {
      const { url, kind } = await uploadFile(file, setUploading);
      onSend({ type: kind, mediaUrl: url, ...extra });
    } catch (err) {
      toast(errorMessage(err, 'Envoi du fichier impossible'), 'error');
    } finally {
      setUploading(null);
    }
  }

  function onPickFile(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!/^(image|video)\//.test(file.type)) {
      toast('Choisissez une photo ou une vidéo', 'error');
      return;
    }
    sendMedia(file);
  }

  async function toggleRecording() {
    if (recording) {
      recorderRef.current?.stop();
      return;
    }
    const mimeType = pickAudioMime();
    if (mimeType === null || !navigator.mediaDevices?.getUserMedia) {
      toast('Enregistrement vocal non pris en charge sur cet appareil', 'error');
      return;
    }
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      toast('Micro refusé. Autorisez-le dans les réglages du navigateur.', 'error');
      return;
    }
    // Débit bas : un vocal d'une minute pèse ~250 Ko
    const recorder = new MediaRecorder(stream, { ...(mimeType ? { mimeType } : {}), audioBitsPerSecond: 32_000 });
    const chunks = [];
    const startedAt = Date.now();
    recorder.ondataavailable = (ev) => ev.data.size && chunks.push(ev.data);
    recorder.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      setRecording(null);
      setElapsed(0);
      const duration = Math.round((Date.now() - startedAt) / 1000);
      if (duration < 1) return;
      const type = (recorder.mimeType || mimeType || 'audio/webm').split(';')[0];
      const ext = { 'audio/ogg': 'ogg', 'audio/mp4': 'm4a' }[type] ?? 'webm';
      sendMedia(new File(chunks, `vocal.${ext}`, { type }), { mediaDuration: duration });
    };
    recorderRef.current = recorder;
    recorder.start();
    setRecording({ startedAt });
  }

  const busy = uploading !== null;

  return (
    <div>
      {busy && (
        <div className="progress" style={{ margin: '0 12px 4px' }} aria-label="Envoi du fichier">
          <span style={{ width: `${Math.round(uploading * 100)}%` }} />
        </div>
      )}
      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault();
          sendText();
        }}
      >
        <input ref={fileRef} type="file" accept="image/*,video/*" hidden onChange={onPickFile} />
        {recording ? (
          <div className="recording" role="status">● Enregistrement {formatDuration(elapsed)} — touchez ■ pour envoyer</div>
        ) : (
          <>
            <button type="button" className="icon-btn" onClick={() => fileRef.current?.click()} disabled={busy} aria-label="Joindre une photo ou une vidéo">
              <Icon name="image" />
            </button>
            <textarea
              className="textarea"
              rows={1}
              placeholder="Message"
              value={text}
              onChange={onChange}
              maxLength={4000}
              aria-label="Votre message"
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && window.matchMedia('(pointer: fine)').matches) {
                  e.preventDefault();
                  sendText();
                }
              }}
            />
          </>
        )}
        {text.trim() && !recording ? (
          <button type="submit" className="composer__send" aria-label="Envoyer">
            <Icon name="send" size={20} />
          </button>
        ) : (
          <button
            type="button"
            className={`composer__send ${recording ? 'is-recording' : ''}`}
            onClick={toggleRecording}
            disabled={busy}
            aria-label={recording ? 'Arrêter et envoyer le vocal' : 'Enregistrer un message vocal'}
          >
            <Icon name={recording ? 'stop' : 'mic'} size={20} />
          </button>
        )}
      </form>
    </div>
  );
}
