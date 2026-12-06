export type VoiceName = 'Puck' | 'Charon' | 'Kore' | 'Fenrir' | 'Zephyr';

export type TtsModelId = 'gemini-3.8-flash-tts' | 'gemini-3.8-flash-lite-tts';

export type StudioMode = 'single' | 'dialogue';

export interface VoiceProfile {
  id: VoiceName;
  name: string;
  character: string;
  bestFor: string;
  samplePitch: string;
}

export interface DialogueLine {
  speaker: string;
  voice: VoiceName;
  style: string;
  text: string;
}

export interface TtsGenerateRequest {
  mode: StudioMode;
  model: TtsModelId;
  text: string;
  voiceName: VoiceName;
  style: string;
  cleanEmojis: boolean;
  dialogue?: [DialogueLine, DialogueLine];
}

export interface TtsGenerateResponse {
  audioBase64: string;
  mimeType: string;
  spokenText: string;
  appliedStyle: string;
  model: TtsModelId;
  byteLength: number;
}

export interface ScriptVariation {
  title: string;
  deliveryStyle: string;
  script: string;
}

export interface TakeItem {
  id: string;
  createdAt: number;
  mode: StudioMode;
  model: TtsModelId;
  voiceLabel: string;
  style: string;
  scriptPreview: string;
  spokenText: string;
  audioUrl: string;
  byteLength: number;
  durationSeconds: number;
}
