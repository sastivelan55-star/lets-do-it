import React, { useEffect, useRef, useState } from 'react';
import {
  Download,
  ExternalLink,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { ResolvedMediaItem } from '../../../utils/mediaPreviewResolver';
import { processMediaItemPreview, resolveItemBlob } from '../../../utils/mediaPreviewQueue';
import { triggerBlobDownload } from '../../../services/noteMediaStorage';
import {
  releaseAudioPlayFocus,
  requestAudioPlayFocus,
  subscribeAudioFocus,
} from '../../../utils/audioPlaybackManager';
import { useNoteMediaContext } from './NoteMediaContext';

interface AudioNotePreviewProps {
  item: ResolvedMediaItem;
  noteId: string;
  visible: boolean;
  compact?: boolean;
  onOpenAttachment?: () => void;
}

function formatDuration(sec?: number): string {
  if (sec === undefined || !Number.isFinite(sec) || sec < 0) return '--:--';
  const total = Math.floor(sec);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export default function AudioNotePreview({
  item,
  noteId,
  visible,
  compact = false,
  onOpenAttachment,
}: AudioNotePreviewProps) {
  const { getDownloadUrl } = useNoteMediaContext();
  const playerId = `${noteId}:${item.id}`;
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const [audioUrl, setAudioUrl] = useState<string | undefined>(item.url);
  const [duration, setDuration] = useState<number>(item.durationSec || 0);
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [speed, setSpeed] = useState<number>(1);
  const [waveform, setWaveform] = useState<number[] | undefined>(undefined);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const unsub = subscribeAudioFocus((activeId) => {
      if (activeId !== playerId && audioRef.current && !audioRef.current.paused) {
        audioRef.current.pause();
        setIsPlaying(false);
      }
    });
    return () => {
      unsub();
      releaseAudioPlayFocus(playerId);
    };
  }, [playerId]);

  useEffect(() => {
    if (!visible || !item.localKey || waveform) return;
    let active = true;
    processMediaItemPreview(item, { getDownloadUrl }).then((res) => {
      if (!active) return;
      if (res.sourceBlobUrl && !audioUrl) setAudioUrl(res.sourceBlobUrl);
      if (res.durationSec) setDuration(res.durationSec);
      if (res.waveformPeaks) setWaveform(res.waveformPeaks);
    });
    return () => {
      active = false;
    };
  }, [visible, item, getDownloadUrl, waveform, audioUrl]);

  const ensurePlayableSource = async (): Promise<string | null> => {
    if (audioUrl) return audioUrl;
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const res = await processMediaItemPreview(item, { getDownloadUrl, forceRetry: true });
      if (res.status === 'error') {
        setErrorMsg(res.errorMessage || 'Audio unavailable');
        return null;
      }
      const nextUrl = res.sourceBlobUrl || item.url;
      if (nextUrl) setAudioUrl(nextUrl);
      if (res.durationSec) setDuration(res.durationSec);
      if (res.waveformPeaks) setWaveform(res.waveformPeaks);
      return nextUrl || null;
    } finally {
      setIsLoading(false);
    }
  };

  const togglePlay = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const audio = audioRef.current;
    if (isPlaying && audio) {
      audio.pause();
      setIsPlaying(false);
      releaseAudioPlayFocus(playerId);
      return;
    }

    const src = await ensurePlayableSource();
    if (!src || !audioRef.current) return;

    if (audioRef.current.src !== src) {
      audioRef.current.src = src;
    }
    audioRef.current.playbackRate = speed;
    audioRef.current.muted = isMuted;

    requestAudioPlayFocus(playerId, () => {
      audioRef.current?.pause();
      setIsPlaying(false);
    });

    try {
      await audioRef.current.play();
      setIsPlaying(true);
    } catch {
      setErrorMsg('Playback unavailable for this audio format');
      releaseAudioPlayFocus(playerId);
    }
  };

  const handleSeek = (ratio: number) => {
    if (!audioRef.current || !duration) return;
    const nextTime = Math.max(0, Math.min(duration, ratio * duration));
    audioRef.current.currentTime = nextTime;
    setCurrentTime(nextTime);
  };

  const cycleSpeed = (e: React.MouseEvent) => {
    e.stopPropagation();
    const steps = [1, 1.25, 1.5, 2];
    const next = steps[(steps.indexOf(speed) + 1) % steps.length];
    setSpeed(next);
    if (audioRef.current) audioRef.current.playbackRate = next;
  };

  const handleDownload = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const resolved = await resolveItemBlob(item, getDownloadUrl);
    if (resolved.blob) {
      triggerBlobDownload(resolved.blob, item.name);
    } else if (resolved.directUrl) {
      window.open(resolved.directUrl, '_blank', 'noopener,noreferrer');
    }
  };

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <div
      className={`note-audio-card${compact ? ' is-compact' : ''}`}
      onClick={(e) => e.stopPropagation()}
    >
      <audio
        ref={audioRef}
        preload="none"
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
        }}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onEnded={() => {
          setIsPlaying(false);
          setCurrentTime(0);
          releaseAudioPlayFocus(playerId);
        }}
        onError={() => {
          setIsPlaying(false);
          setErrorMsg('Audio format unsupported or offline');
          releaseAudioPlayFocus(playerId);
        }}
      />

      <div className="note-audio-top">
        <button
          type="button"
          className="note-audio-play-btn"
          aria-label={isPlaying ? `Pause ${item.name}` : `Play ${item.name}`}
          onClick={togglePlay}
          disabled={isLoading}
        >
          {isLoading ? (
            <Loader2 size={13} className="spin" aria-hidden="true" />
          ) : isPlaying ? (
            <Pause size={13} aria-hidden="true" />
          ) : (
            <Play size={13} aria-hidden="true" />
          )}
        </button>

        <div className="note-audio-meta">
          <span className="note-audio-title" title={item.name}>
            {item.name}
          </span>
          <span className="note-audio-time tabular-nums">
            {formatDuration(currentTime)} / {formatDuration(duration)}
          </span>
        </div>

        {!compact && (
          <div className="note-audio-actions">
            <button
              type="button"
              className="note-audio-mini-btn"
              onClick={cycleSpeed}
              aria-label={`Playback speed ${speed}x`}
              title="Playback speed"
            >
              {speed}x
            </button>
            <button
              type="button"
              className="note-audio-mini-btn"
              aria-label={isMuted ? 'Unmute' : 'Mute'}
              onClick={(e) => {
                e.stopPropagation();
                const next = !isMuted;
                setIsMuted(next);
                if (audioRef.current) audioRef.current.muted = next;
              }}
            >
              {isMuted ? <VolumeX size={12} aria-hidden="true" /> : <Volume2 size={12} aria-hidden="true" />}
            </button>
            <button
              type="button"
              className="note-audio-mini-btn"
              aria-label="Restart audio"
              onClick={(e) => {
                e.stopPropagation();
                if (audioRef.current) {
                  audioRef.current.currentTime = 0;
                  setCurrentTime(0);
                }
              }}
            >
              <RotateCcw size={12} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="note-audio-mini-btn"
              aria-label={`Download ${item.name}`}
              onClick={handleDownload}
            >
              <Download size={12} aria-hidden="true" />
            </button>
            {onOpenAttachment && (
              <button
                type="button"
                className="note-audio-mini-btn"
                aria-label={`Open ${item.name}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenAttachment();
                }}
              >
                <ExternalLink size={12} aria-hidden="true" />
              </button>
            )}
          </div>
        )}
      </div>

      {!compact && (
        <div
          className="note-audio-track"
          role="slider"
          aria-label="Seek audio"
          aria-valuemin={0}
          aria-valuemax={Math.round(duration || 100)}
          aria-valuenow={Math.round(currentTime)}
          tabIndex={0}
          onClick={(e) => {
            e.stopPropagation();
            const rect = e.currentTarget.getBoundingClientRect();
            const ratio = rect.width > 0 ? (e.clientX - rect.left) / rect.width : 0;
            handleSeek(ratio);
          }}
        >
          {waveform && waveform.length > 0 ? (
            <div className="note-audio-waveform">
              {waveform.map((amp, i) => {
                const barPct = ((i + 1) / waveform.length) * 100;
                return (
                  <span
                    key={i}
                    className={`note-audio-bar${barPct <= progressPct ? ' is-played' : ''}`}
                    style={{ height: `${Math.max(18, Math.round(amp * 100))}%` }}
                  />
                );
              })}
            </div>
          ) : (
            <div className="note-audio-bar-track">
              <div className="note-audio-bar-fill" style={{ width: `${progressPct}%` }} />
            </div>
          )}
        </div>
      )}

      {errorMsg && <span className="note-media-error-hint">{errorMsg}</span>}
    </div>
  );
}
