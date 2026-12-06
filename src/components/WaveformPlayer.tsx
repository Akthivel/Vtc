import React, { useEffect, useRef, useState } from 'react';
import { Download, Pause, Play, RotateCcw, Volume2 } from 'lucide-react';
import type { TakeItem } from '../types/studio';
import { analyzeWavAudio, formatBytes, formatTimecode } from '../utils/audio';

interface WaveformPlayerProps {
  take: TakeItem | null;
  isGenerating: boolean;
  onGenerateClick: () => void;
}

const SPEED_OPTIONS = [0.85, 1.0, 1.15, 1.25];
const BAR_COUNT = 68;

export const WaveformPlayer: React.FC<WaveformPlayerProps> = ({
  take,
  isGenerating,
  onGenerateClick,
}) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const waveformRef = useRef<HTMLDivElement | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1.0);
  const [volume, setVolume] = useState(1.0);
  const [peaks, setPeaks] = useState<number[]>(() =>
    Array.from({ length: BAR_COUNT }, (_, idx) => 0.16 + ((idx * 7) % 5) * 0.04)
  );

  useEffect(() => {
    setIsPlaying(false);
    setCurrentTime(0);

    if (!take) {
      setDuration(0);
      setPeaks(Array.from({ length: BAR_COUNT }, (_, idx) => 0.16 + ((idx * 7) % 5) * 0.04));
      return;
    }

    setDuration(take.durationSeconds);

    let cancelled = false;
    analyzeWavAudio(take.audioUrl, BAR_COUNT)
      .then((result) => {
        if (!cancelled) {
          setPeaks(result.peaks);
          if (result.duration > 0) {
            setDuration(result.duration);
          }
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPeaks(Array.from({ length: BAR_COUNT }, (_, idx) => 0.25 + ((idx * 13) % 7) * 0.09));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [take]);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    el.playbackRate = playbackRate;
  }, [playbackRate, take]);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    el.volume = volume;
  }, [volume, take]);

  const togglePlay = async () => {
    const el = audioRef.current;
    if (!el || !take) return;
    if (isPlaying) {
      el.pause();
      setIsPlaying(false);
    } else {
      try {
        await el.play();
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
      }
    }
  };

  const handleRestart = async () => {
    const el = audioRef.current;
    if (!el || !take) return;
    el.currentTime = 0;
    setCurrentTime(0);
    try {
      await el.play();
      setIsPlaying(true);
    } catch {
      setIsPlaying(false);
    }
  };

  const handleSeek = (event: React.MouseEvent<HTMLDivElement>) => {
    const el = audioRef.current;
    const container = waveformRef.current;
    if (!el || !container || !take || duration <= 0) return;

    const rect = container.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    const targetTime = ratio * duration;
    el.currentTime = targetTime;
    setCurrentTime(targetTime);
  };

  const handleDownload = () => {
    if (!take) return;
    const link = document.createElement('a');
    link.href = take.audioUrl;
    const safeVoice = take.voiceLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    link.download = `kural-dakku-${safeVoice}-${take.id.slice(0, 6)}.wav`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const progressRatio = duration > 0 ? Math.min(1, currentTime / duration) : 0;

  return (
    <section
      aria-label="Master audio monitor"
      className="rounded-xl border border-slate-200 bg-white overflow-hidden"
    >
      {take && (
        <audio
          ref={audioRef}
          src={take.audioUrl}
          onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
          onLoadedMetadata={(e) => {
            if (e.currentTarget.duration && Number.isFinite(e.currentTarget.duration)) {
              setDuration(e.currentTarget.duration);
            }
          }}
          onEnded={() => {
            setIsPlaying(false);
            setCurrentTime(duration);
          }}
        />
      )}

      {/* Dark mastering deck */}
      <div className="bg-slate-900 px-6 py-5 text-slate-100">
        <div className="flex items-center justify-between gap-4 mb-5">
          <div>
            <p className="text-xs font-medium text-slate-400">Master Output Monitor</p>
            <h2 className="text-base font-semibold text-white tracking-wide mt-0.5">
              {take ? `${take.voiceLabel} · Take Ready` : 'No Active Audio Take'}
            </h2>
          </div>

          <div className="text-right">
            <div className="font-mono-tabular text-lg font-medium text-white tracking-tight">
              {formatTimecode(currentTime)}{' '}
              <span className="text-slate-500">/ {formatTimecode(duration)}</span>
            </div>
          </div>
        </div>

        {/* Waveform Stage */}
        {isGenerating ? (
          <div className="h-28 rounded-lg bg-slate-950/70 border border-slate-800 px-4 flex flex-col items-center justify-center gap-3">
            <div className="flex items-end gap-1.5 h-10" aria-hidden="true">
              {Array.from({ length: 16 }).map((_, i) => (
                <div
                  key={i}
                  className="w-1.5 rounded-sm bg-rose-500/80 animate-pulse"
                  style={{
                    height: `${28 + ((i * 19) % 72)}%`,
                    animationDelay: `${i * 75}ms`,
                  }}
                />
              ))}
            </div>
            <p className="text-xs text-slate-300 font-medium">
              Synthesizing Tamil voice-over WAV at 24 kHz...
            </p>
          </div>
        ) : take ? (
          <div
            ref={waveformRef}
            onClick={handleSeek}
            role="slider"
            tabIndex={0}
            aria-label="Audio waveform seek bar"
            aria-valuemin={0}
            aria-valuemax={Math.round(duration * 10)}
            aria-valuenow={Math.round(currentTime * 10)}
            onKeyDown={(e) => {
              const el = audioRef.current;
              if (!el || duration <= 0) return;
              if (e.key === 'ArrowRight') {
                el.currentTime = Math.min(duration, el.currentTime + 0.5);
              } else if (e.key === 'ArrowLeft') {
                el.currentTime = Math.max(0, el.currentTime - 0.5);
              } else if (e.key === ' ') {
                e.preventDefault();
                togglePlay();
              }
            }}
            className="relative h-28 rounded-lg bg-slate-950/80 border border-slate-800 px-3 flex items-center gap-[3px] cursor-pointer select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
          >
            {peaks.map((peak, index) => {
              const barRatio = index / peaks.length;
              const isPlayed = barRatio <= progressRatio;
              return (
                <div
                  key={index}
                  className="flex-1 flex items-center justify-center h-full"
                >
                  <div
                    className={`w-full rounded-sm transition-colors duration-100 ${
                      isPlayed ? 'bg-rose-500' : 'bg-slate-700 hover:bg-slate-600'
                    }`}
                    style={{ height: `${Math.round(peak * 82)}%` }}
                  />
                </div>
              );
            })}
            <div
              className="pointer-events-none absolute top-2 bottom-2 w-0.5 bg-white/90"
              style={{ left: `calc(${progressRatio * 100}% - 1px)` }}
            />
          </div>
        ) : (
          <div className="h-28 rounded-lg bg-slate-950/60 border border-dashed border-slate-700 px-6 flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-slate-200">
                Ready to render Dakku&apos;s Part 2 voice-over
              </p>
              <p className="text-xs text-slate-400 mt-1">
                Review your Tamil script and voice profile, then generate a studio WAV file.
              </p>
            </div>
            <button
              type="button"
              onClick={onGenerateClick}
              className="px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
            >
              Generate Now
            </button>
          </div>
        )}

        {/* Transport Controls */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!take || isGenerating}
              onClick={togglePlay}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:bg-slate-800 disabled:text-slate-500 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
            >
              {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              <span>{isPlaying ? 'Pause' : 'Play Take'}</span>
            </button>

            <button
              type="button"
              disabled={!take || isGenerating}
              onClick={handleRestart}
              aria-label="Replay from start"
              className="inline-flex items-center justify-center w-10 h-10 rounded-lg border border-slate-700 bg-slate-800/70 hover:bg-slate-800 disabled:opacity-40 text-slate-200 transition-colors cursor-pointer disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-800/80 border border-slate-700/80">
              {SPEED_OPTIONS.map((rate) => (
                <button
                  key={rate}
                  type="button"
                  onClick={() => setPlaybackRate(rate)}
                  className={`px-2 py-1 text-xs font-mono-tabular rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    playbackRate === rate
                      ? 'bg-slate-700 text-white font-semibold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {rate}x
                </button>
              ))}
            </div>

            <div className="hidden sm:flex items-center gap-2 text-slate-400">
              <Volume2 className="w-4 h-4 shrink-0" />
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={volume}
                aria-label="Playback volume"
                onChange={(e) => setVolume(Number(e.target.value))}
                className="w-16 accent-rose-500 cursor-pointer"
              />
            </div>

            <button
              type="button"
              disabled={!take || isGenerating}
              onClick={handleDownload}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
            >
              <Download className="w-4 h-4" />
              <span>Download WAV</span>
            </button>
          </div>
        </div>
      </div>

      {/* Audio Specifications Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 bg-slate-50 border-t border-slate-200">
        <div className="px-4 py-3">
          <div className="text-xs text-slate-500">Format</div>
          <div className="font-mono-tabular text-sm font-medium text-slate-900 mt-0.5">
            WAV 16-bit
          </div>
        </div>
        <div className="px-4 py-3">
          <div className="text-xs text-slate-500">Sample Rate</div>
          <div className="font-mono-tabular text-sm font-medium text-slate-900 mt-0.5">
            24,000 Hz
          </div>
        </div>
        <div className="px-4 py-3">
          <div className="text-xs text-slate-500">Duration</div>
          <div className="font-mono-tabular text-sm font-medium text-slate-900 mt-0.5">
            {take ? `${duration.toFixed(2)}s` : '—'}
          </div>
        </div>
        <div className="px-4 py-3">
          <div className="text-xs text-slate-500">File Size</div>
          <div className="font-mono-tabular text-sm font-medium text-slate-900 mt-0.5">
            {take ? formatBytes(take.byteLength) : '—'}
          </div>
        </div>
      </div>
    </section>
  );
};
