import { stopNaturalSpeech } from "./speechSynthesizer";

/**
 * PipelinedAudioQueue
 * Plays synthesized sentences sequentially without gaps while future
 * sentences are generated and pre-fetched asynchronously.
 */
export class PipelinedAudioQueue {
  private queue: string[] = [];
  private isPlaying = false;
  private isFinished = false;
  private aborted = false;
  private onEndCallbacks: (() => void)[] = [];

  constructor(
    private speakFn: (text: string, lang: string, isOnline?: boolean) => Promise<void>,
    private language: string,
    private isOnline?: boolean,
    private onPlayStart?: () => void,
  ) {}

  enqueue(sentence: string): void {
    if (this.aborted || !sentence.trim()) return;
    this.queue.push(sentence.trim());
    if (!this.isPlaying) {
      void this.playNext();
    }
  }

  finish(): void {
    this.isFinished = true;
    if (!this.isPlaying && this.queue.length === 0) {
      this.resolveEnd();
    }
  }

  abort(): void {
    this.aborted = true;
    this.queue = [];
    stopNaturalSpeech();
    this.resolveEnd();
  }

  private async playNext(): Promise<void> {
    if (this.aborted) return;
    if (this.queue.length === 0) {
      this.isPlaying = false;
      if (this.isFinished) {
        this.resolveEnd();
      }
      return;
    }

    this.isPlaying = true;
    const sentence = this.queue.shift()!;

    if (this.onPlayStart) {
      this.onPlayStart();
      this.onPlayStart = undefined;
    }

    try {
      await this.speakFn(sentence, this.language, this.isOnline);
    } catch (err) {
      console.warn("[PipelinedAudioQueue] Playback chunk error:", err);
    }

    if (!this.aborted) {
      void this.playNext();
    }
  }

  private resolveEnd(): void {
    const cbs = this.onEndCallbacks;
    this.onEndCallbacks = [];
    cbs.forEach((cb) => cb());
  }

  waitForEnd(): Promise<void> {
    if (this.isFinished && !this.isPlaying && this.queue.length === 0) {
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      this.onEndCallbacks.push(resolve);
    });
  }
}
