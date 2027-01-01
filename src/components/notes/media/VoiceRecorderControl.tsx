import { useEffect, useRef, useState } from 'react';
import { Check, Mic, Pause, Play, Square, Trash2 } from 'lucide-react';

interface VoiceRecorderControlProps {
  onSaveRecording: (blob: Blob, durationSec: number) => void | Promise<void>;
  onCancel?: () => void;
}

export default function VoiceRecorderControl({
  onSaveRecording,
  onCancel,
}: VoiceRecorderControlProps) {
  const [status, setStatus] = useState<'idle' | 'recording' | 'paused' | 'preview' | 'error'>('idle');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [errorMsg, setErrorMsg] = useState('');
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>('');

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);

  const stopTracks = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        try {
          track.stop();
        } catch {
          // ignore track stop failure
        }
      }
      streamRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      stopTracks();
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const startRecording = async () => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setErrorMsg('Audio recording is not supported in this browser.');
      setStatus('error');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        stopTracks();
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        setRecordedBlob(blob);
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        setPreviewUrl(URL.createObjectURL(blob));
        setStatus('preview');
      };

      recorder.start(250);
      setElapsedSec(0);
      setErrorMsg('');
      setStatus('recording');
      timerRef.current = window.setInterval(() => {
        setElapsedSec((s) => s + 1);
      }, 1000);
    } catch {
      stopTracks();
      setErrorMsg('Microphone permission denied or unavailable.');
      setStatus('error');
    }
  };

  const pauseRecording = () => {
    const rec = mediaRecorderRef.current;
    if (rec && rec.state === 'recording' && typeof rec.pause === 'function') {
      rec.pause();
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      setStatus('paused');
    }
  };

  const resumeRecording = () => {
    const rec = mediaRecorderRef.current;
    if (rec && rec.state === 'paused' && typeof rec.resume === 'function') {
      rec.resume();
      timerRef.current = window.setInterval(() => {
        setElapsedSec((s) => s + 1);
      }, 1000);
      setStatus('recording');
    }
  };

  const stopRecording = () => {
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== 'inactive') {
      rec.stop();
    } else {
      stopTracks();
      setStatus('idle');
    }
  };

  const handleDiscard = () => {
    stopTracks();
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl('');
    setRecordedBlob(null);
    setElapsedSec(0);
    setStatus('idle');
    onCancel?.();
  };

  const handleSave = async () => {
    if (!recordedBlob) return;
    await onSaveRecording(recordedBlob, Math.max(1, elapsedSec));
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl('');
    setRecordedBlob(null);
    setElapsedSec(0);
    setStatus('idle');
  };

  const mins = Math.floor(elapsedSec / 60);
  const secs = elapsedSec % 60;
  const formattedTime = `${mins}:${String(secs).padStart(2, '0')}`;

  if (status === 'idle') {
    return (
      <button
        type="button"
        className="btn btn-secondary btn-xs"
        onClick={() => void startRecording()}
      >
        <Mic size={12} aria-hidden="true" />
        <span>Record Voice Note</span>
      </button>
    );
  }

  return (
    <div className="note-recorder-bar" role="region" aria-label="Voice note recorder">
      {status === 'recording' || status === 'paused' ? (
        <>
          <span className={`note-recorder-dot${status === 'recording' ? ' is-live' : ''}`} aria-hidden="true" />
          <span className="tabular-nums" style={{ fontSize: '0.78rem', fontWeight: 600 }}>
            {status === 'recording' ? 'Recording' : 'Paused'} · {formattedTime}
          </span>
          {status === 'recording' ? (
            <button type="button" className="btn btn-secondary btn-xs" onClick={pauseRecording}>
              <Pause size={11} /> Pause
            </button>
          ) : (
            <button type="button" className="btn btn-secondary btn-xs" onClick={resumeRecording}>
              <Play size={11} /> Resume
            </button>
          )}
          <button type="button" className="btn btn-primary btn-xs" onClick={stopRecording}>
            <Square size={11} /> Stop
          </button>
          <button type="button" className="btn btn-secondary btn-xs" onClick={handleDiscard} aria-label="Cancel recording">
            <Trash2 size={11} />
          </button>
        </>
      ) : status === 'preview' ? (
        <>
          {previewUrl && <audio src={previewUrl} controls style={{ height: 28, maxWidth: 210 }} />}
          <span className="tabular-nums note-preview-more">{formattedTime}</span>
          <button type="button" className="btn btn-primary btn-xs" onClick={() => void handleSave()}>
            <Check size={12} /> Save Audio
          </button>
          <button type="button" className="btn btn-secondary btn-xs" onClick={handleDiscard}>
            <Trash2 size={12} /> Discard
          </button>
        </>
      ) : (
        <>
          <span style={{ fontSize: '0.78rem', color: 'var(--error, #fb7185)' }}>{errorMsg}</span>
          <button type="button" className="btn btn-secondary btn-xs" onClick={handleDiscard}>
            Dismiss
          </button>
        </>
      )}
    </div>
  );
}
