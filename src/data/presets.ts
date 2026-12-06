import type { VoiceProfile, TtsModelId } from '../types/studio';

export const DEFAULT_TAMIL_SCRIPT =
  'வணக்கம் மக்களே! நான் தான் உங்க டக்கு! 😎 இன்னைக்கு நம்ம அழகிகள் உலகம் பார்ட் 2 பார்க்கப் போறோம்!';

export const VOICE_PROFILES: VoiceProfile[] = [
  {
    id: 'Puck',
    name: 'Puck',
    character: 'Energetic & Playful',
    bestFor: 'Creator intros, YouTube & Reels hooks',
    samplePitch: 'Bright mid-high',
  },
  {
    id: 'Fenrir',
    name: 'Fenrir',
    character: 'Bold & Punchy',
    bestFor: 'Mass promos, dramatic part-2 reveals',
    samplePitch: 'Deep & resonant',
  },
  {
    id: 'Kore',
    name: 'Kore',
    character: 'Warm & Articulate',
    bestFor: 'Storytelling, lifestyle & narration',
    samplePitch: 'Balanced & clear',
  },
  {
    id: 'Charon',
    name: 'Charon',
    character: 'Calm & Authoritative',
    bestFor: 'Cinema reviews, documentary voice',
    samplePitch: 'Low & steady',
  },
  {
    id: 'Zephyr',
    name: 'Zephyr',
    character: 'Crisp & Conversational',
    bestFor: 'Casual vlogs, commentary & shorts',
    samplePitch: 'Light & natural',
  },
];

export const MODEL_OPTIONS: { id: TtsModelId; label: string; note: string }[] = [
  {
    id: 'gemini-3.8-flash-tts',
    label: 'Expressive Director',
    note: 'Supports vocal cues (<laugh>, <breath>) & custom persona direction',
  },
  {
    id: 'gemini-3.8-flash-lite-tts',
    label: 'Standard Fast',
    note: 'Low-latency clean narration for straightforward scripts',
  },
];

export const STYLE_PRESETS: { label: string; style: string }[] = [
  {
    label: 'Dakku YouTube Intro',
    style:
      'Energetic, charismatic Tamil YouTube creator with a confident smile and punchy intro pacing',
  },
  {
    label: 'Mass Part 2 Trailer',
    style:
      'Bold, theatrical Tamil movie trailer announcer building excitement on the final phrase',
  },
  {
    label: 'Friendly Reel Host',
    style:
      'Warm, upbeat, conversational Tamil Instagram Reels host speaking close to the mic',
  },
  {
    label: 'Comedy Timing',
    style:
      'Playful, expressive, witty Tamil storyteller with lively emphasis and light chuckle',
  },
  {
    label: 'Calm Narrator',
    style:
      'Clear, steady, studio-grade Tamil narrator with measured pauses and crisp diction',
  },
];

export const SCRIPT_PRESETS: {
  id: string;
  label: string;
  text: string;
  style: string;
  voice: VoiceProfile['id'];
}[] = [
  {
    id: 'dakku-part2',
    label: 'Dakku Part 2 Intro',
    text: DEFAULT_TAMIL_SCRIPT,
    style:
      'Energetic, charismatic Tamil YouTube creator with a confident smile and punchy intro pacing',
    voice: 'Puck',
  },
  {
    id: 'dakku-expressive',
    label: 'Dakku + Breath & Laugh',
    text: 'வணக்கம் மக்களே! <laugh> நான் தான் உங்க டக்கு! <breath> இன்னைக்கு நம்ம அழகிகள் உலகம் பார்ட் 2 பார்க்கப் போறோம்!',
    style:
      'High-energy Tamil creator greeting fans warmly with a quick playful laugh before the reveal',
    voice: 'Puck',
  },
  {
    id: 'mass-promo',
    label: 'Mass Promo Cut',
    text: 'வணக்கம் மக்களே! காத்திருந்தது போதும்... நான் தான் உங்க டக்கு! இன்னைக்கு நம்ம அழகிகள் உலகம் பார்ட் 2 சும்மா தெறிக்க விடப் போறோம்!',
    style:
      'Dramatic, high-impact Tamil promo voice with crisp pauses and rising hype',
    voice: 'Fenrir',
  },
];

export const EXPRESSIVE_CUES: { token: string; label: string; hint: string }[] = [
  { token: ' <laugh> ', label: '<laugh>', hint: 'Natural chuckle' },
  { token: ' <breath> ', label: '<breath>', hint: 'Quick inhale pause' },
  { token: ' <gasp> ', label: '<gasp>', hint: 'Surprised intake' },
  { token: ' |yeah| ', label: '|yeah|', hint: 'Casual backchannel' },
  { token: ' |mhm| ', label: '|mhm|', hint: 'Affirmation cue' },
  { token: '... ', label: 'Pause (...)', hint: 'Dramatic beat' },
];
