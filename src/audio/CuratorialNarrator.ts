import type { ArtworkItem } from '../data/artworks';

export interface CuratorialNarratorCallbacks {
  onSpeakingChange?: (speaking: boolean) => void;
}

/**
 * Speaks curatorial museum wall guide content via Web Speech Synthesis.
 * Splits text by Chinese sentence boundaries so long descriptions never stall on Chromium browsers.
 */
export class CuratorialNarrator {
  private callbacks: CuratorialNarratorCallbacks;
  private speaking = false;
  private sessionToken = 0;
  private preferredVoice: SpeechSynthesisVoice | null = null;
  private voicesBound = false;

  constructor(callbacks: CuratorialNarratorCallbacks = {}) {
    this.callbacks = callbacks;
    this.bindVoices();
  }

  private bindVoices() {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const pickVoice = () => {
      const voices = window.speechSynthesis.getVoices();
      if (!voices.length) return;
      this.preferredVoice =
        voices.find(
          (v) =>
            v.lang.toLowerCase().startsWith('zh') &&
            /natural|neural|xiaoxiao|yunxi|tingting|sinji|meijia|google/i.test(v.name)
        ) ??
        voices.find((v) => v.lang.toLowerCase() === 'zh-cn') ??
        voices.find((v) => v.lang.toLowerCase().startsWith('zh')) ??
        null;
    };

    pickVoice();
    if (!this.voicesBound) {
      this.voicesBound = true;
      window.speechSynthesis.addEventListener?.('voiceschanged', pickVoice);
    }
  }

  public isSupported(): boolean {
    return typeof window !== 'undefined' && 'speechSynthesis' in window;
  }

  public isSpeaking(): boolean {
    return this.speaking;
  }

  private setSpeaking(next: boolean) {
    if (this.speaking !== next) {
      this.speaking = next;
      this.callbacks.onSpeakingChange?.(next);
    }
  }

  public speakArtwork(artwork: ArtworkItem): boolean {
    if (!this.isSupported()) return false;

    this.stop();
    const token = ++this.sessionToken;

    const fullText = `${artwork.title}，${artwork.artist}，创作于${artwork.year}。创作背景：${artwork.background} 画作简介：${artwork.description}`;
    const sentences = fullText
      .split(/(?<=[。！？])/)
      .map((s) => s.trim())
      .filter(Boolean);

    if (sentences.length === 0) return false;

    this.setSpeaking(true);

    const speakNext = (idx: number) => {
      if (token !== this.sessionToken) return;
      if (idx >= sentences.length) {
        this.setSpeaking(false);
        return;
      }

      const utter = new SpeechSynthesisUtterance(sentences[idx]);
      utter.lang = 'zh-CN';
      utter.rate = 0.94;
      utter.pitch = 0.98;
      utter.volume = 1.0;
      if (this.preferredVoice) {
        utter.voice = this.preferredVoice;
      }

      utter.onend = () => {
        if (token === this.sessionToken) {
          speakNext(idx + 1);
        }
      };

      utter.onerror = () => {
        if (token === this.sessionToken) {
          this.setSpeaking(false);
        }
      };

      window.speechSynthesis.speak(utter);
    };

    speakNext(0);
    return true;
  }

  public stop() {
    this.sessionToken++;
    if (this.isSupported()) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore cancellation errors if speech engine was never initialized
      }
    }
    this.setSpeaking(false);
  }

  public dispose() {
    this.stop();
  }
}
