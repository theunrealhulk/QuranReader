import { setAudioModeAsync } from 'expo-audio';

// Use one audio mode everywhere so a screen mount cannot turn off adhan
// background playback.
export async function applyPlaybackAudioMode(): Promise<void> {
  await setAudioModeAsync({
    playsInSilentMode: true,
    shouldPlayInBackground: true,
    interruptionMode: 'doNotMix',
  });
}
