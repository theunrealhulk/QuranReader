// A small bridge between the reader screen and the adhan manager. The reader
// registers its pause function here; the adhan manager calls it when a prayer
// time arrives so the verse audio stops before the adhan plays.
let pauseReadingAudioFn: (() => void) | null = null;

export function registerReadingAudioPause(callback: () => void): () => void {
  pauseReadingAudioFn = callback;
  return () => {
    if (pauseReadingAudioFn === callback) pauseReadingAudioFn = null;
  };
}

export function pauseReadingAudio(): void {
  if (pauseReadingAudioFn) {
    try {
      pauseReadingAudioFn();
    } catch {
      // Ignore errors from the reader so the adhan still plays.
    }
  }
}