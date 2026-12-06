import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Download,
  Loader2,
  Mic,
  Play,
  RotateCcw,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react';
import { WaveformPlayer } from './components/WaveformPlayer';
import {
  DEFAULT_TAMIL_SCRIPT,
  EXPRESSIVE_CUES,
  MODEL_OPTIONS,
  SCRIPT_PRESETS,
  STYLE_PRESETS,
  VOICE_PROFILES,
} from './data/presets';
import type {
  DialogueLine,
  ScriptVariation,
  StudioMode,
  TakeItem,
  TtsGenerateResponse,
  TtsModelId,
  VoiceName,
} from './types/studio';
import { analyzeWavAudio, base64ToWavBlobUrl, formatBytes } from './utils/audio';

const DEFAULT_DIALOGUE: [DialogueLine, DialogueLine] = [
  {
    speaker: 'டக்கு',
    voice: 'Puck',
    style: 'Energetic, charismatic Tamil YouTube creator with confident swagger',
    text: 'வணக்கம் மக்களே! நான் தான் உங்க டக்கு! இன்னைக்கு நம்ம அழகிகள் உலகம் பார்ட் 2 பார்க்கப் போறோம்!',
  },
  {
    speaker: 'நண்பன்',
    voice: 'Kore',
    style: 'Excited, curious co-host responding naturally',
    text: '|yeah| டக்கு, பார்ட் 2 எப்போ வரும்னு ரசிகர்கள் ரொம்ப நாளா கேட்டுட்டு இருந்தாங்க! <breath> ஆரம்பிக்கலாமா?',
  },
];

export default function App() {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const takesRef = useRef<TakeItem[]>([]);

  const [mode, setMode] = useState<StudioMode>('single');
  const [model, setModel] = useState<TtsModelId>('gemini-3.8-flash-tts');
  const [voiceName, setVoiceName] = useState<VoiceName>('Puck');
  const [scriptText, setScriptText] = useState<string>(DEFAULT_TAMIL_SCRIPT);
  const [deliveryStyle, setDeliveryStyle] = useState<string>(STYLE_PRESETS[0].style);
  const [cleanEmojis, setCleanEmojis] = useState<boolean>(true);
  const [dialogue, setDialogue] = useState<[DialogueLine, DialogueLine]>(DEFAULT_DIALOGUE);

  const [takes, setTakes] = useState<TakeItem[]>([]);
  const [activeTakeId, setActiveTakeId] = useState<string | null>(null);

  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [isPolishing, setIsPolishing] = useState<boolean>(false);
  const [variations, setVariations] = useState<ScriptVariation[]>([]);
  const [polishError, setPolishError] = useState<string | null>(null);

  useEffect(() => {
    takesRef.current = takes;
  }, [takes]);

  useEffect(() => {
    return () => {
      for (const item of takesRef.current) {
        URL.revokeObjectURL(item.audioUrl);
      }
    };
  }, []);

  const activeTake = takes.find((t) => t.id === activeTakeId) ?? takes[0] ?? null;

  const insertCueAtCursor = (token: string) => {
    const el = textareaRef.current;
    if (!el) {
      setScriptText((prev) => `${prev}${token}`);
      return;
    }
    const start = el.selectionStart ?? scriptText.length;
    const end = el.selectionEnd ?? scriptText.length;
    const nextValue = `${scriptText.slice(0, start)}${token}${scriptText.slice(end)}`;
    setScriptText(nextValue);
    setModel('gemini-3.8-flash-tts');

    requestAnimationFrame(() => {
      el.focus();
      const cursorPos = start + token.length;
      el.setSelectionRange(cursorPos, cursorPos);
    });
  };

  const applyPreset = (presetId: string) => {
    const found = SCRIPT_PRESETS.find((p) => p.id === presetId);
    if (!found) return;
    setMode('single');
    setScriptText(found.text);
    setDeliveryStyle(found.style);
    setVoiceName(found.voice);
    setErrorMessage(null);
  };

  const handleGenerate = async () => {
    if (isGenerating) return;
    setErrorMessage(null);
    setIsGenerating(true);

    try {
      const response = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode,
          model,
          text: scriptText,
          voiceName,
          style: deliveryStyle,
          cleanEmojis,
          dialogue: mode === 'dialogue' ? dialogue : undefined,
        }),
      });

      const payload = (await response.json()) as Partial<TtsGenerateResponse> & {
        error?: string;
      };

      if (!response.ok || !payload.audioBase64) {
        throw new Error(payload.error || 'Failed to generate voice-over.');
      }

      const audioUrl = base64ToWavBlobUrl(
        payload.audioBase64,
        payload.mimeType || 'audio/wav'
      );

      let durationSeconds = 0;
      try {
        const analysis = await analyzeWavAudio(audioUrl, 48);
        durationSeconds = analysis.duration;
      } catch {
        // Fallback duration estimate from 24kHz 16-bit mono PCM byte length
        const pcmBytes = Math.max(0, (payload.byteLength ?? 44) - 44);
        durationSeconds = pcmBytes / (24000 * 2);
      }

      const newTake: TakeItem = {
        id: crypto.randomUUID(),
        createdAt: Date.now(),
        mode,
        model: payload.model ?? model,
        voiceLabel:
          mode === 'dialogue'
            ? `${dialogue[0].voice} + ${dialogue[1].voice}`
            : voiceName,
        style: payload.appliedStyle || deliveryStyle,
        scriptPreview:
          mode === 'dialogue'
            ? `${dialogue[0].speaker}: ${dialogue[0].text}`
            : scriptText.trim(),
        spokenText: payload.spokenText || scriptText.trim(),
        audioUrl,
        byteLength: payload.byteLength ?? 0,
        durationSeconds,
      };

      setTakes((prev) => [newTake, ...prev]);
      setActiveTakeId(newTake.id);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to generate voice-over.';
      setErrorMessage(msg);
    } finally {
      setIsGenerating(false);
    }
  };

  const handlePolishScript = async () => {
    if (isPolishing || !scriptText.trim()) return;
    setIsPolishing(true);
    setPolishError(null);

    try {
      const response = await fetch('/api/script/polish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: scriptText }),
      });

      const data = (await response.json()) as {
        variations?: ScriptVariation[];
        error?: string;
      };

      if (!response.ok) {
        throw new Error(data.error || 'Could not generate script variations.');
      }

      setVariations(data.variations ?? []);
    } catch (err) {
      setPolishError(
        err instanceof Error ? err.message : 'Could not generate script variations.'
      );
    } finally {
      setIsPolishing(false);
    }
  };

  const handleDeleteTake = (id: string) => {
    setTakes((prev) => {
      const target = prev.find((t) => t.id === id);
      if (target) {
        URL.revokeObjectURL(target.audioUrl);
      }
      const next = prev.filter((t) => t.id !== id);
      if (activeTakeId === id) {
        setActiveTakeId(next[0]?.id ?? null);
      }
      return next;
    });
  };

  const handleDownloadTake = (take: TakeItem) => {
    const link = document.createElement('a');
    link.href = take.audioUrl;
    const safeVoice = take.voiceLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    link.download = `kural-dakku-${safeVoice}-${take.id.slice(0, 6)}.wav`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const updateDialogueLine = (
    index: 0 | 1,
    patch: Partial<DialogueLine>
  ) => {
    setDialogue((prev) => {
      const copy: [DialogueLine, DialogueLine] = [{ ...prev[0] }, { ...prev[1] }];
      copy[index] = { ...copy[index], ...patch };
      return copy;
    });
  };

  const charCount =
    mode === 'single'
      ? scriptText.trim().length
      : dialogue[0].text.trim().length + dialogue[1].text.trim().length;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-slate-200">
        <div className="max-w-[1360px] mx-auto px-6 lg:px-10 h-16 flex items-center justify-between gap-8">
          <a
            href="#script-studio"
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            Kural Studio
          </a>

          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600"
          >
            <a
              href="#script-studio"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Script Editor
            </a>
            <a
              href="#voice-profiles"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Voice Profiles
            </a>
            <a
              href="#takes-history"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Session Takes
            </a>
            <a
              href="#cue-reference"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Cue Guide
            </a>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={handleGenerate}
              disabled={isGenerating}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 disabled:bg-rose-400 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-wait focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
            >
              {isGenerating ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Mic className="w-4 h-4" />
              )}
              <span>{isGenerating ? 'Generating...' : 'Generate Voice-Over'}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[1360px] w-full mx-auto px-6 lg:px-10 py-8">
        {/* Studio Title & Clean Unboxed Metadata */}
        <div className="mb-8 flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-6">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 [text-wrap:balance]">
              Tamil Creator Voice-Over Studio
            </h1>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span>Tamil (ta-IN)</span>
              <span aria-hidden="true">·</span>
              <span>24 kHz 16-bit WAV</span>
              <span aria-hidden="true">·</span>
              <span>Expressive Director &amp; Dual Dialogue</span>
            </div>
          </div>

          {/* Interactive Mode Segmented Switch */}
          <div
            role="tablist"
            aria-label="Voice mode"
            className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start sm:self-auto"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'single'}
              onClick={() => setMode('single')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                mode === 'single'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Single Speaker
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'dialogue'}
              onClick={() => {
                setMode('dialogue');
                setModel('gemini-3.8-flash-tts');
              }}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                mode === 'dialogue'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Dual Dialogue
            </button>
          </div>
        </div>

        {/* Error Alert Banner */}
        {errorMessage && (
          <div
            role="alert"
            className="mb-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 flex items-start justify-between gap-4 text-sm text-red-900"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
            <button
              type="button"
              onClick={() => setErrorMessage(null)}
              className="text-xs font-medium text-red-700 hover:text-red-900 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Main 2-Column Studio Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Column: Script & Delivery Director */}
          <div className="lg:col-span-7 space-y-8">
            {/* Script Workspace */}
            <section
              id="script-studio"
              className="rounded-xl border border-slate-200 bg-white p-6"
            >
              <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    01. Tamil Script &amp; Vocal Cues
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Edit your script or insert natural breaths and laughs before rendering.
                  </p>
                </div>

                {mode === 'single' && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {SCRIPT_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => applyPreset(preset.id)}
                        className={`px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          scriptText.trim() === preset.text.trim()
                            ? 'border-slate-900 bg-slate-900 text-white'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {mode === 'single' ? (
                <>
                  <label htmlFor="tamil-script-input" className="sr-only">
                    Tamil voice-over script
                  </label>
                  <textarea
                    ref={textareaRef}
                    id="tamil-script-input"
                    rows={4}
                    value={scriptText}
                    onChange={(e) => setScriptText(e.target.value)}
                    placeholder="உங்கள் தமிழ் ஸ்கிரிப்டை இங்கே தட்டச்சு செய்யவும்..."
                    className="w-full rounded-lg border border-slate-200 bg-slate-50/70 px-4 py-3.5 text-lg leading-relaxed font-tamil text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-rose-500/30 focus:border-rose-500 transition-colors resize-y"
                  />

                  {/* Expressive Cue Insertion Bar */}
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-100">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-medium text-slate-500 mr-1">
                        Insert cue:
                      </span>
                      {EXPRESSIVE_CUES.map((cue) => (
                        <button
                          key={cue.label}
                          type="button"
                          title={cue.hint}
                          onClick={() => insertCueAtCursor(cue.token)}
                          className="px-2 py-1 text-xs font-mono-tabular rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          {cue.label}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-3">
                      <span className="text-xs font-mono-tabular text-slate-500">
                        {charCount} / 2500 chars
                      </span>
                      <button
                        type="button"
                        onClick={handlePolishScript}
                        disabled={isPolishing || !scriptText.trim()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {isPolishing ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Wand2 className="w-3.5 h-3.5 text-rose-600" />
                        )}
                        <span>{isPolishing ? 'Writing...' : 'Suggest Variations'}</span>
                      </button>
                    </div>
                  </div>

                  {/* Emoji Translation Toggle */}
                  <div className="mt-4 flex items-center justify-between gap-4 text-xs text-slate-600">
                    <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={cleanEmojis}
                        onChange={(e) => setCleanEmojis(e.target.checked)}
                        className="w-4 h-4 rounded border-slate-300 text-rose-600 focus:ring-rose-500 cursor-pointer"
                      />
                      <span>
                        Convert emojis like 😎 into vocal mood instead of reading emoji names aloud
                      </span>
                    </label>

                    {scriptText !== DEFAULT_TAMIL_SCRIPT && (
                      <button
                        type="button"
                        onClick={() => setScriptText(DEFAULT_TAMIL_SCRIPT)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Reset original</span>
                      </button>
                    )}
                  </div>

                  {/* AI Script Variations Output */}
                  {polishError && (
                    <p className="mt-3 text-xs text-red-600">{polishError}</p>
                  )}

                  {variations.length > 0 && (
                    <div className="mt-5 pt-5 border-t border-slate-200">
                      <div className="flex items-center justify-between mb-3">
                        <span className="text-xs font-semibold text-slate-700">
                          Suggested Tamil Delivery Variations
                        </span>
                        <button
                          type="button"
                          onClick={() => setVariations([])}
                          className="text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
                        >
                          Clear
                        </button>
                      </div>
                      <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg overflow-hidden">
                        {variations.map((item, idx) => (
                          <div
                            key={idx}
                            className="p-3.5 bg-slate-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-slate-900">
                                {item.title}{' '}
                                <span className="font-normal text-slate-500">
                                  · {item.deliveryStyle}
                                </span>
                              </div>
                              <p className="text-sm font-tamil text-slate-700 mt-1 leading-relaxed">
                                {item.script}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setScriptText(item.script);
                                setDeliveryStyle(item.deliveryStyle);
                              }}
                              className="px-3 py-1.5 text-xs font-semibold rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-slate-800 whitespace-nowrap shrink-0 self-start sm:self-center cursor-pointer"
                            >
                              Use Take
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              ) : (
                /* Dual-Speaker Dialogue Editor */
                <div className="space-y-5">
                  {([0, 1] as const).map((idx) => {
                    const line = dialogue[idx];
                    return (
                      <div
                        key={idx}
                        className="pt-4 first:pt-0 border-t first:border-t-0 border-slate-200 space-y-3"
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div>
                            <label className="block text-xs font-medium text-slate-600 mb-1">
                              Speaker {idx + 1} Name
                            </label>
                            <input
                              type="text"
                              value={line.speaker}
                              onChange={(e) =>
                                updateDialogueLine(idx, { speaker: e.target.value })
                              }
                              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-tamil text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-rose-500/30 focus:border-rose-500"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-slate-600 mb-1">
                              Voice
                            </label>
                            <select
                              value={line.voice}
                              onChange={(e) =>
                                updateDialogueLine(idx, {
                                  voice: e.target.value as VoiceName,
                                })
                              }
                              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-rose-500/30 focus:border-rose-500"
                            >
                              {VOICE_PROFILES.map((vp) => (
                                <option key={vp.id} value={vp.id}>
                                  {vp.name} ({vp.character})
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-slate-600 mb-1">
                              Tone Direction
                            </label>
                            <input
                              type="text"
                              value={line.style}
                              onChange={(e) =>
                                updateDialogueLine(idx, { style: e.target.value })
                              }
                              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-rose-500/30 focus:border-rose-500"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-slate-600 mb-1">
                            Dialogue Line
                          </label>
                          <textarea
                            rows={2}
                            value={line.text}
                            onChange={(e) =>
                              updateDialogueLine(idx, { text: e.target.value })
                            }
                            className="w-full rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-base font-tamil text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-rose-500/30 focus:border-rose-500"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Voice Profile & Delivery Direction */}
            <section
              id="voice-profiles"
              className="rounded-xl border border-slate-200 bg-white p-6 space-y-6"
            >
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    02. Voice Profile &amp; Delivery Direction
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Select a studio voice persona and tune the Tamil performance style.
                  </p>
                </div>

                {/* Engine Model Selector */}
                <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  {MODEL_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={mode === 'dialogue' && opt.id !== 'gemini-3.8-flash-tts'}
                      title={opt.note}
                      onClick={() => setModel(opt.id)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                        model === opt.id
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {mode === 'single' && (
                <>
                  {/* Voice Selection Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                    {VOICE_PROFILES.map((profile) => {
                      const selected = voiceName === profile.id;
                      return (
                        <button
                          key={profile.id}
                          type="button"
                          onClick={() => setVoiceName(profile.id)}
                          className={`text-left rounded-lg border p-3.5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 ${
                            selected
                              ? 'border-rose-600 bg-rose-50/50'
                              : 'border-slate-200 bg-white hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-semibold text-slate-900">
                              {profile.name}
                            </span>
                            {selected && (
                              <Check className="w-4 h-4 text-rose-600 shrink-0" />
                            )}
                          </div>
                          <div className="text-xs font-medium text-slate-700 mt-1">
                            {profile.character}
                          </div>
                          <div className="text-xs text-slate-500 mt-1 leading-snug">
                            {profile.bestFor}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Delivery Style Prompt */}
                  <div className="pt-4 border-t border-slate-100">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                      <label
                        htmlFor="delivery-style-input"
                        className="text-xs font-semibold text-slate-700"
                      >
                        Director Style Prompt
                      </label>
                      <span className="text-xs text-slate-500">
                        Guides vocal energy, pacing, and emotion
                      </span>
                    </div>

                    <input
                      id="delivery-style-input"
                      type="text"
                      value={deliveryStyle}
                      onChange={(e) => setDeliveryStyle(e.target.value)}
                      placeholder="e.g. Energetic Tamil YouTube creator with a warm smile"
                      className="w-full rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-rose-500/30 focus:border-rose-500"
                    />

                    <div className="mt-3 flex flex-wrap items-center gap-1.5">
                      {STYLE_PRESETS.map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => setDeliveryStyle(preset.style)}
                          className={`px-2.5 py-1 text-xs rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            deliveryStyle === preset.style
                              ? 'border-rose-600 bg-rose-50 text-rose-800 font-medium'
                              : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                          }`}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}

              {/* Primary Bottom Action Bar */}
              <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-4">
                <div className="text-xs text-slate-500">
                  Engine:{' '}
                  <span className="font-mono-tabular font-medium text-slate-800">
                    {mode === 'dialogue' ? 'gemini-3.8-flash-tts' : model}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={handleGenerate}
                  disabled={isGenerating}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-rose-600 hover:bg-rose-500 disabled:bg-rose-400 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-wait focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                >
                  {isGenerating ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Sparkles className="w-4 h-4" />
                  )}
                  <span>
                    {isGenerating ? 'Synthesizing Audio...' : 'Create Voice-Over Take'}
                  </span>
                </button>
              </div>
            </section>
          </div>

          {/* Right Column: Master Monitor, Takes History & Cue Guide */}
          <div className="lg:col-span-5 space-y-8">
            <WaveformPlayer
              take={activeTake}
              isGenerating={isGenerating}
              onGenerateClick={handleGenerate}
            />

            {/* Session Takes List */}
            <section
              id="takes-history"
              className="rounded-xl border border-slate-200 bg-white overflow-hidden"
            >
              <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Session Takes
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Compare multiple deliveries and export any take as WAV.
                  </p>
                </div>
                <span className="font-mono-tabular text-xs font-medium text-slate-500">
                  {takes.length} {takes.length === 1 ? 'take' : 'takes'}
                </span>
              </div>

              {takes.length === 0 ? (
                <div className="px-5 py-8 text-center">
                  <p className="text-sm font-medium text-slate-700">
                    No takes recorded in this session yet
                  </p>
                  <p className="text-xs text-slate-500 mt-1 max-w-xs mx-auto leading-relaxed">
                    Click Generate Voice-Over to synthesize Dakku&apos;s Part 2 intro and inspect the waveform.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-200">
                  {takes.map((item, idx) => {
                    const isActive = activeTake?.id === item.id;
                    const takeNumber = takes.length - idx;
                    return (
                      <div
                        key={item.id}
                        className={`px-5 py-3.5 flex items-center justify-between gap-3 transition-colors ${
                          isActive ? 'bg-rose-50/40' : 'hover:bg-slate-50'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setActiveTakeId(item.id)}
                          className="flex-1 min-w-0 text-left cursor-pointer focus-visible:outline-none"
                        >
                          <div className="flex items-center gap-2 text-xs">
                            <span className="font-mono-tabular font-semibold text-slate-900">
                              Take {String(takeNumber).padStart(2, '0')}
                            </span>
                            <span aria-hidden="true" className="text-slate-400">
                              ·
                            </span>
                            <span className="font-medium text-slate-700">
                              {item.voiceLabel}
                            </span>
                            <span aria-hidden="true" className="text-slate-400">
                              ·
                            </span>
                            <span className="font-mono-tabular text-slate-500">
                              {item.durationSeconds.toFixed(1)}s
                            </span>
                            <span aria-hidden="true" className="text-slate-400">
                              ·
                            </span>
                            <span className="font-mono-tabular text-slate-500">
                              {formatBytes(item.byteLength)}
                            </span>
                          </div>
                          <p className="text-xs font-tamil text-slate-600 truncate mt-1">
                            {item.scriptPreview}
                          </p>
                        </button>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => setActiveTakeId(item.id)}
                            aria-label={`Load Take ${takeNumber}`}
                            className={`w-8 h-8 inline-flex items-center justify-center rounded-md transition-colors cursor-pointer ${
                              isActive
                                ? 'bg-rose-600 text-white'
                                : 'text-slate-600 hover:bg-slate-200/70 hover:text-slate-900'
                            }`}
                          >
                            <Play className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDownloadTake(item)}
                            aria-label={`Download Take ${takeNumber} WAV`}
                            className="w-8 h-8 inline-flex items-center justify-center rounded-md text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 transition-colors cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteTake(item.id)}
                            aria-label={`Delete Take ${takeNumber}`}
                            className="w-8 h-8 inline-flex items-center justify-center rounded-md text-slate-400 hover:bg-red-50 hover:text-red-600 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Spoken Cue & Output Reference */}
            <section
              id="cue-reference"
              className="rounded-xl border border-slate-200 bg-white p-5"
            >
              <h2 className="text-sm font-semibold text-slate-900">
                Expressive Cue Reference
              </h2>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                Inline tags work with the Expressive Director engine to add natural creator timing.
              </p>

              <div className="mt-4 divide-y divide-slate-100 text-xs">
                <div className="py-2 flex items-center justify-between gap-4">
                  <code className="font-mono-tabular font-medium text-slate-900">
                    &lt;laugh&gt; / &lt;breath&gt; / &lt;gasp&gt;
                  </code>
                  <span className="text-slate-500 text-right">
                    Natural vocal reactions
                  </span>
                </div>
                <div className="py-2 flex items-center justify-between gap-4">
                  <code className="font-mono-tabular font-medium text-slate-900">
                    |yeah| / |mhm|
                  </code>
                  <span className="text-slate-500 text-right">
                    Conversational backchanneling
                  </span>
                </div>
                <div className="py-2 flex items-center justify-between gap-4">
                  <code className="font-mono-tabular font-medium text-slate-900">
                    ... or !
                  </code>
                  <span className="text-slate-500 text-right">
                    Pause beat &amp; punch emphasis
                  </span>
                </div>
              </div>

              {activeTake && (
                <div className="mt-4 pt-4 border-t border-slate-200">
                  <div className="text-xs font-medium text-slate-700">
                    Last Synthesized Input
                  </div>
                  <p className="mt-1 text-xs font-tamil text-slate-600 leading-relaxed">
                    {activeTake.spokenText}
                  </p>
                  <p className="mt-1.5 text-xs text-slate-500">
                    Direction: {activeTake.style}
                  </p>
                </div>
              )}
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}
