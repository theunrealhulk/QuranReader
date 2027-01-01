import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  NativeSyntheticEvent,
  NativeTouchEvent,
  Modal,
  FlatList,
  Animated,
  PanResponder,
  useWindowDimensions,
  Platform,
  type ScrollViewInstance,
  type TextLayoutEvent,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useIsFocused } from '@react-navigation/native';
import { registerReadingAudioPause } from '../utils/readingAudio';
import { useAudioPlayer } from 'expo-audio';
import { applyPlaybackAudioMode } from '../utils/audioMode';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { RootStackParamList } from '../navigation/RootNavigator';
import { BackButton, headerStyles } from '../components/BackButton';
import {
  BASMALAH,
  surahs,
  hizbItems,
  getWarshSurahSegments,
  getRangeSegments,
  getRobosForHizb,
  getThomnsForHizb,
  syncSelectionForVerse,
  syncSelectionForRange,
  syncSelectionForSurah,
  type RangeItem,
  type TextSegment,
} from '../data/quran';
import { MAX_FONT, MIN_FONT, useSettings, type ReaderMode } from '../theme/settings';
import { QURAN_FONT_FAMILY, QURAN_FONT_SOURCE } from '../theme/fonts';
import { colorizeRuns } from '../utils/tajweedColor';
import { WebView } from 'react-native-webview';
import { Asset } from 'expo-asset';
import { FIXED_LAYOUT_STYLE } from '../theme/layout';
import { getAyahAudioUrls } from '../utils/recitations';

type Props = NativeStackScreenProps<RootStackParamList, 'Reader'>;

function getPinchDistance(touches: NativeTouchEvent['touches']) {
  if (!touches || touches.length < 2) return null;
  const [a, b] = [touches[0], touches[1]];
  const dx = a.pageX - b.pageX;
  const dy = a.pageY - b.pageY;
  return Math.sqrt(dx * dx + dy * dy);
}

type PickerKind = 'surah' | 'hizb' | 'robo' | 'thomn' | null;

// Splits a verse line into the text and the ending ayah marker (﴿n﴾).
function splitVerseLine(line: string) {
  const match = line.match(/^(.*?)(﴿\s*(\d+)\s*﴾)\s*$/);
  if (!match) return { text: line, marker: null, aya: null };
  return { text: match[1], marker: match[2], aya: Number(match[3]) };
}

type QueueEntry = { key: string; url: string; fileIndex: number; fileCount: number };

// One entry per audio file. A verse can use more than one file.
function buildQueueEntries(
  subfolder: string,
  verses: { surahNumber: number; aya: number }[],
): QueueEntry[] {
  const entries: QueueEntry[] = [];
  for (const verse of verses) {
    const urls = getAyahAudioUrls(subfolder, verse.surahNumber, verse.aya);
    const key = `${verse.surahNumber}:${verse.aya}`;
    urls.forEach((url, fileIndex) => {
      entries.push({ key, url, fileIndex, fileCount: urls.length });
    });
  }
  return entries;
}

// All verses shown in the current selection, in reading order.
function getSegmentVerses(segments: TextSegment[]): { surahNumber: number; aya: number }[] {
  const verses: { surahNumber: number; aya: number }[] = [];
  for (const seg of segments) {
    seg.text.split('\n').forEach((line, lineIndex) => {
      const parsed = splitVerseLine(line);
      const aya = parsed.aya ?? seg.firstAya + lineIndex;
      verses.push({ surahNumber: seg.surahNumber, aya });
    });
  }
  return verses;
}

type VerseLineProps = {
  text: string;
  marker: string | null;
  surahNumber: number;
  aya: number;
  segKey: string;
  fontSize: number;
  fontFamily: string;
  isPlaying: boolean;
  isLastPlayed: boolean;
  isResumeHighlighted: boolean;
  progress: number;
  onPressMarker: (surahNumber: number, aya: number) => void;
  onLineLayout: (key: string, segKey: string, y: number, height: number) => void;
};

type LineRange = { start: number; end: number };
type TextPart = { s: string; done: boolean; marker: boolean };

// Splits the full verse text into colored parts by wrapped line.
// The color moves letter by letter, and only on the current wrapped line.
function buildTextParts(
  fullText: string,
  ranges: LineRange[],
  doneChars: number,
  markerStart: number,
): TextPart[] {
  const parts: TextPart[] = [];
  const push = (from: number, to: number, done: boolean) => {
    if (to <= from) return;
    // Keep the ayah marker bold so the line breaks match the base text.
    if (from < markerStart && to > markerStart) {
      parts.push({ s: fullText.slice(from, markerStart), done, marker: false });
      parts.push({ s: fullText.slice(markerStart, to), done, marker: true });
    } else {
      parts.push({ s: fullText.slice(from, to), done, marker: from >= markerStart });
    }
  };
  let pos = 0;
  for (const range of ranges) {
    const start = Math.max(range.start, pos);
    const end = Math.max(range.end, start);
    if (start > pos) push(pos, start, false);
    if (doneChars >= end) {
      push(start, end, true);
    } else if (doneChars <= start) {
      push(start, end, false);
    } else {
      const cut = Math.max(start, Math.min(end, Math.floor(doneChars)));
      push(start, cut, true);
      push(cut, end, false);
    }
    pos = end;
  }
  if (pos < fullText.length) push(pos, fullText.length, false);
  return parts;
}

type ColoredPart = { s: string; color: string | null; marker: boolean; done: boolean };

function buildColoredParts(
  fullText: string,
  textLength: number,
  runs: { start: number; end: number; color: string | null }[],
  doneChars: number,
  markerStart: number,
): ColoredPart[] {
  const colorAt = (i: number) => {
    if (i >= textLength) return null;
    const run = runs.find((r) => i >= r.start && i < r.end);
    return run ? run.color : null;
  };
  const parts: ColoredPart[] = [];
  let buf = '';
  let currentColor: string | null = null;
  let currentMarker = false;
  let currentDone = false;
  let currentKey: string | null = null;
  for (let i = 0; i < fullText.length; i++) {
    const done = doneChars > 0 && i < doneChars;
    const color = done ? '#C2410C' : colorAt(i);
    const marker = i >= markerStart;
    const key = `${color}|${marker}|${done}`;
    if (currentKey !== null && key !== currentKey) {
      parts.push({ s: buf, color: currentColor, marker: currentMarker, done: currentDone });
      buf = '';
    }
    if (buf === '') {
      currentColor = color;
      currentMarker = marker;
      currentDone = done;
    }
    buf += fullText[i];
    currentKey = key;
  }
  if (buf) parts.push({ s: buf, color: currentColor, marker: currentMarker, done: currentDone });
  return parts;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function buildVerseHtml(
  parts: ColoredPart[],
  fontSize: number,
  fontUrl: string | null,
  underlineMarker = false,
): string {
  const fontFace = fontUrl ? `@font-face { font-family: 'QuranFont'; src: url('${fontUrl}'); }` : '';
  const fontFamily = fontUrl
    ? "'QuranFont', serif"
    : "'Geeza Pro','Noto Naskh Arabic','Droid Arabic Naskh','Tahoma','Arial',serif";
  let offset = 0;
  const body = parts
    .map((part) => {
      const s = escapeHtml(part.s);
      const start = offset;
      const end = offset + part.s.length;
      offset = end;
      const data = `data-start="${start}" data-end="${end}"`;
      if (part.marker) {
        return `<span class="marker" ${data} onclick="window.ReactNativeWebView.postMessage('marker')">${s}</span>`;
      }
      if (part.color) return `<span style="color:${part.color}" ${data}>${s}</span>`;
      return `<span ${data}>${s}</span>`;
    })
    .join('');
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${fontFace}
    body { margin:0; padding:0; background:transparent; font-family: ${fontFamily}; font-size:${fontSize}px; line-height:${Math.round(fontSize * 2)}px; color:#1E2D25; text-align:right; direction:rtl; text-rendering:optimizeLegibility; font-feature-settings:"liga" 1, "calt" 1; -webkit-font-feature-settings:"liga" 1, "calt" 1; word-break:keep-all; overflow-wrap:break-word; }
    .done { color:#C2410C !important; }
    .marker { color:#1F6F4A; font-weight:bold; cursor:pointer; }
    ${underlineMarker ? '.marker { text-decoration:underline; text-decoration-thickness:2px; text-underline-offset:3px; color:#1F6F4A; }' : ''}
    span { display:inline; }
  </style></head><body>${body}<script>
    function postHeight(){ window.ReactNativeWebView && window.ReactNativeWebView.postMessage('height:' + document.body.scrollHeight); }
    window.addEventListener('load', postHeight);
    postHeight();
  </script></body></html>`;
}

// One verse line. While its audio plays, the text color changes letter by
// letter from the right (reading start) up to the current audio position.
// The text is drawn only once, so the layout never overlaps.
const VerseLine = memo(function VerseLine({
  text,
  marker,
  surahNumber,
  aya,
  segKey,
  fontSize,
  fontFamily,
  isPlaying,
  isLastPlayed,
  isResumeHighlighted,
  progress,
  onPressMarker,
  onLineLayout,
}: VerseLineProps) {
  const fullText = marker ? `${text}${marker}` : text;
  const markerStart = text.length;
  const rawDone = isPlaying && progress > 0 ? progress * fullText.length : 0;
  let doneChars = rawDone;
  if (doneChars > 0) {
    let d = Math.ceil(doneChars);
    const isMark = /[\u064B-\u065F\u0670\u06D6-\u06ED\u08F0-\u08F3\u0653\u0654\u0655\u0656\u0657\u0658\u0659\u065A\u06E1]/;
    while (d < fullText.length && isMark.test(fullText[d])) d++;
    doneChars = d;
  }
  const runs = useMemo(() => colorizeRuns(text), [text]);
  const parts = useMemo(
    () => buildColoredParts(fullText, text.length, runs, doneChars, markerStart),
    [fullText, text.length, runs, doneChars, markerStart],
  );
  // Static parts for the WebView: tajweed colors only, no audio highlight.
  // This keeps the WebView from reloading on every progress tick.
  const staticParts = useMemo(
    () => buildColoredParts(fullText, text.length, runs, 0, markerStart),
    [fullText, text.length, runs, markerStart],
  );
  const [webHeight, setWebHeight] = useState(Math.max(fontSize * 2.4, 40));
  const webViewRef = useRef<WebView>(null);
  const [fontUrl, setFontUrl] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    const asset = Asset.fromModule(QURAN_FONT_SOURCE);
    asset
      .downloadAsync()
      .then(() => {
        if (!cancelled) setFontUrl(asset.localUri ?? asset.uri);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);
  const isLastPlayedMarker = isLastPlayed && marker !== null;

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const js = `(function(){var done=${doneChars}, underline=${isLastPlayedMarker ? 'true' : 'false'};var spans=document.querySelectorAll('span[data-start]');for(var i=0;i<spans.length;i++){var end=parseInt(spans[i].getAttribute('data-end'),10);if(end<=done)spans[i].classList.add('done');else spans[i].classList.remove('done');}var marker=document.querySelector('span.marker');if(marker){marker.style.textDecoration=underline?'underline':'none';marker.style.textUnderlineOffset='3px';}})();true;`;
    webViewRef.current?.injectJavaScript(js);
  }, [doneChars, isLastPlayedMarker]);

  return (
    <View
      style={[
        styles.verseLine,
        isPlaying && styles.verseLinePlaying,
        isResumeHighlighted && styles.verseLineResume,
      ]}
      onLayout={(e) => {
        const { y, height } = e.nativeEvent.layout;
        onLineLayout(`${surahNumber}:${aya}`, segKey, y, height);
      }}
    >
      {Platform.OS === 'web' ? (
        <Text
          style={[
            styles.quranText,
            { fontSize, lineHeight: Math.round(fontSize * 2), fontFamily },
          ]}
        >
          {parts.map((part, i) => {
            const colorStyle = part.done
              ? styles.highlightColor
              : part.color
                ? { color: part.color }
                : undefined;
            if (part.marker) {
              return (
                <Text
                  key={i}
                  onPress={() => onPressMarker(surahNumber, aya)}
                  style={[
                    styles.verseMarker,
                    isLastPlayedMarker && styles.verseMarkerLastPlayed,
                    colorStyle,
                  ]}
                >
                  {part.s}
                </Text>
              );
            }
            return (
              <Text key={i} style={colorStyle}>
                {part.s}
              </Text>
            );
          })}
        </Text>
      ) : (
        <WebView
          ref={webViewRef}
          originWhitelist={['*']}
          allowFileAccess={true}
          allowFileAccessFromFileURLs={true}
          key={`${fontUrl ?? ''}:${isLastPlayedMarker ? 'u' : 'n'}`}
          source={{ html: buildVerseHtml(staticParts, fontSize, fontUrl, isLastPlayedMarker) }}
          style={{ width: '100%', height: webHeight, backgroundColor: 'transparent' }}
          scrollEnabled={false}
          onLoad={() => {
            const js = `(function(){var done=${doneChars}, underline=${isLastPlayedMarker ? 'true' : 'false'};var spans=document.querySelectorAll('span[data-start]');for(var i=0;i<spans.length;i++){var end=parseInt(spans[i].getAttribute('data-end'),10);if(end<=done)spans[i].classList.add('done');else spans[i].classList.remove('done');}var marker=document.querySelector('span.marker');if(marker){marker.style.textDecoration=underline?'underline':'none';marker.style.textUnderlineOffset='3px';}})();true;`;
            webViewRef.current?.injectJavaScript(js);
          }}
          onMessage={(e) => {
            const msg = e.nativeEvent.data;
            if (msg === 'marker') onPressMarker(surahNumber, aya);
            if (msg.startsWith('height:')) {
              const h = Number(msg.slice(7));
              if (h > 0) setWebHeight(h);
            }
          }}
        />
      )}
    </View>
  );
});

export function ReaderScreen({ navigation }: Props) {
  const {
    surah,
    thomnPos,
    roboPos,
    hizb,
    mode,
    fontSize,
    scrollOffset,
    lastPlayedKey,
    hydrated,
    reciterSubfolder,
    setReaderSelection,
    setFontSize,
    setScrollOffset,
    setLastPlayedKey,
  } = useSettings();
  const quranFontFamily = QURAN_FONT_FAMILY;
  const isFocused = useIsFocused();
  const [scrollEnabled, setScrollEnabled] = useState(true);
  const [picker, setPicker] = useState<PickerKind>(null);
  const [playingKey, setPlayingKey] = useState<string | null>(null);
  // Verse remembered as last recited gets a background until the next play.
  const [resumeHighlightKey, setResumeHighlightKey] = useState<string | null>(null);
  // Render long content in small chunks so the screen stays responsive.
  const VERSE_CHUNK_SIZE = 12;
  const [visibleVerseCount, setVisibleVerseCount] = useState(VERSE_CHUNK_SIZE);
  const segmentsRef = useRef<TextSegment[]>([]);
  const [playingProgress, setPlayingProgress] = useState(0);
  const [playingAll, setPlayingAll] = useState(false);
  const [restartVisible, setRestartVisible] = useState(false);
  // 100ms updates keep the reading highlight in sync with the audio.
  const player = useAudioPlayer(undefined, { updateInterval: 100 });
  const queueRef = useRef<{ entries: QueueEntry[]; index: number } | null>(null);
  // Saved selection queue to continue after a verse the user taps while playing.
  const interruptedRef = useRef<{ entries: QueueEntry[]; nextIndex: number } | null>(null);
  // Entries of the whole current selection, used when a verse playback ends.
  const selectionEntriesRef = useRef<QueueEntry[]>([]);

  // Keep background playback on so adhan playback is not paused.
  useEffect(() => {
    applyPlaybackAudioMode().catch(() => {});
  }, []);

  // Let the adhan manager pause verse audio when a prayer time arrives.
  useEffect(() => {
    const unregister = registerReadingAudioPause(() => {
      if (player.playing) player.pause();
      queueRef.current = null;
      setPlayingKey(null);
      setPlayingAll(false);
      setPlayingProgress(0);
      setRestartVisible(false);
    });
    return unregister;
  }, [player]);

  // Keep the screen on while the reading screen is shown.
  useEffect(() => {
    if (!isFocused) return;
    activateKeepAwakeAsync('reader').catch(() => {});
    return () => {
      deactivateKeepAwake('reader');
    };
  }, [isFocused]);

  // Play the next file in the queue (next verse or next part of a verse),
  // and move the reading highlight with the audio position.
  useEffect(() => {
    const sub = player.addListener('playbackStatusUpdate', (status) => {
      const queue = queueRef.current;
      if (!queue) return;
      // A missing or broken audio file (e.g. 404) must not replay the
      // previous verse: stop and reset the playing state instead.
      if (status.error) {
        queueRef.current = null;
        setPlayingKey(null);
        setPlayingAll(false);
        setPlayingProgress(0);
        return;
      }
      const entry = queue.entries[queue.index];
      if (!entry) return;
      if (status.didJustFinish) {
        if (queue.index + 1 < queue.entries.length) {
          queue.index += 1;
          const next = queue.entries[queue.index];
          setPlayingKey(next.key);
          setPlayingProgress(next.fileIndex / next.fileCount);
          player.replace({ uri: next.url });
          player.play();
        } else {
          // The verse ended. Show the restart button beside play, and let the
          // play button continue the selection after this verse.
          const selectionEntries = selectionEntriesRef.current;
          let lastIndex = -1;
          selectionEntries.forEach((e, i) => {
            if (e.key === entry.key) lastIndex = i;
          });
          if (lastIndex >= 0) {
            interruptedRef.current = { entries: selectionEntries, nextIndex: lastIndex + 1 };
            setRestartVisible(true);
          }
          queueRef.current = null;
          setLastPlayedKey(entry.key);
          setPlayingKey(null);
          setPlayingAll(false);
          setPlayingProgress(0);
        }
        return;
      }
      // Hold the highlight while there is no sound (loading, paused, buffering).
      if (!status.playing) return;
      const fileRatio =
        status.duration > 0 ? Math.min(1, status.currentTime / status.duration) : 0;
      const ratio = (entry.fileIndex + fileRatio) / entry.fileCount;
      setPlayingProgress(Math.min(1, Math.max(0, ratio)));
    });
    return () => sub.remove();
  }, [player]);

  const playVerse = useCallback(
    (surahNumber: number, aya: number) => {
      const key = `${surahNumber}:${aya}`;
      setResumeHighlightKey(null);
      pendingRestoreKeyRef.current = null;
      if (playingKey === key && player.playing) {
        player.pause();
        queueRef.current = null;
        setLastPlayedKey(key);
        setPlayingKey(null);
        setPlayingAll(false);
        setPlayingProgress(0);
        return;
      }
      // When the selection is playing (or was interrupted by a verse tap),
      // remember to continue the selection after this verse.
      const selectionEntries =
        playingAll && queueRef.current
          ? queueRef.current.entries
          : interruptedRef.current?.entries;
      if ((playingAll || restartVisible) && selectionEntries) {
        let lastIndex = -1;
        selectionEntries.forEach((entry, i) => {
          if (entry.key === key) lastIndex = i;
        });
        if (lastIndex >= 0) {
          interruptedRef.current = { entries: selectionEntries, nextIndex: lastIndex + 1 };
          setRestartVisible(true);
        }
      }
      const entries = buildQueueEntries(reciterSubfolder, [{ surahNumber, aya }]);
      if (entries.length === 0) return;
      queueRef.current = { entries, index: 0 };
      setLastPlayedKey(key);
      setPlayingKey(key);
      setPlayingAll(false);
      setPlayingProgress(0);
      player.replace({ uri: entries[0].url });
      player.play();
    },
    [playingKey, player, reciterSubfolder, playingAll, restartVisible, setLastPlayedKey],
  );

  const initialDistanceRef = useRef<number | null>(null);
  const initialFontSizeRef = useRef(fontSize);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const scrollOffsetRef = useRef(scrollOffset);
  const restoredRef = useRef(false);
  const pendingRestoreYRef = useRef<number | null>(null);
  const pendingRestoreKeyRef = useRef<string | null>(null);
  const restoreAttemptsRef = useRef(0);
  const contentHeightRef = useRef(0);

  // Layout of each verse line in the scroll content, to auto-scroll to the playing verse.
  const layoutRef = useRef<{
    cardY: number;
    segments: Record<string, { y: number; versesY: number }>;
    lines: Record<string, { segKey: string; y: number; height: number }>;
  }>({ cardY: 0, segments: {}, lines: {} });
  const viewportHRef = useRef(0);

  const handleLineLayout = useCallback((key: string, segKey: string, y: number, height: number) => {
    layoutRef.current.lines[key] = { segKey, y, height };
    requestAnimationFrame(() => tryScrollToPending());
  }, []);

  // Bring a verse to the middle of the screen when it is not fully visible.
  const scrollToVerse = (key: string, force = false, animated = true) => {
    const { cardY, segments, lines } = layoutRef.current;
    const line = lines[key];
    const seg = line ? segments[line.segKey] : undefined;
    const viewH = viewportHRef.current;
    if (!line || !seg || viewH <= 0) return false;
    const top = cardY + seg.y + seg.versesY + line.y;
    const bottom = top + line.height;
    const visibleTop = scrollOffsetRef.current;
    const visibleBottom = visibleTop + viewH;
    const margin = 16;
    if (!force && top >= visibleTop + margin && bottom <= visibleBottom - margin) return true;
    const target = Math.max(0, top - Math.max(margin, (viewH - line.height) / 2));
    scrollRef.current?.scrollTo({ y: target, animated });
    scrollOffsetRef.current = target;
    return true;
  };

  // Scroll to the remembered last recited verse once its layout is ready.
  const tryScrollToPending = () => {
    const key = pendingRestoreKeyRef.current;
    if (!key) return;
    // The scroll view can only move after it has measured its content.
    if (contentHeightRef.current > 0 && scrollToVerse(key, true, false)) {
      pendingRestoreKeyRef.current = null;
      restoreAttemptsRef.current = 0;
      setScrollOffset(scrollOffsetRef.current);
    } else {
      // Load more content until the remembered verse is rendered.
      const total = getSegmentVerses(segmentsRef.current).length;
      setVisibleVerseCount((prev) => Math.min(total, prev + VERSE_CHUNK_SIZE));
      if (restoreAttemptsRef.current < 60) {
        restoreAttemptsRef.current += 1;
        requestAnimationFrame(() => tryScrollToPending());
      }
    }
  };

  // Keep the playing verse on screen. Scroll when the playing verse changes.
  useEffect(() => {
    if (!playingKey) return;
    const id = requestAnimationFrame(() => scrollToVerse(playingKey));
    return () => cancelAnimationFrame(id);
  }, [playingKey]);

  const commitScroll = () => setScrollOffset(scrollOffsetRef.current);

  // Restore the saved state once persisted data has loaded. A remembered
  // last recited verse gets a background and scrolls into view.
  useEffect(() => {
    if (hydrated && !restoredRef.current) {
      restoredRef.current = true;
      if (lastPlayedKey) {
        setResumeHighlightKey(lastPlayedKey);
        pendingRestoreKeyRef.current = lastPlayedKey;
        requestAnimationFrame(() => tryScrollToPending());
      } else if (scrollOffset > 0) {
        scrollOffsetRef.current = scrollOffset;
        pendingRestoreYRef.current = scrollOffset;
        requestAnimationFrame(() => scrollRef.current?.scrollTo({ y: scrollOffset, animated: false }));
      }
    }
  }, [hydrated, scrollOffset, lastPlayedKey]);

  const handleContentSizeChange = (_w: number, h: number) => {
    contentHeightRef.current = h;
    if (pendingRestoreYRef.current !== null) {
      const y = pendingRestoreYRef.current;
      pendingRestoreYRef.current = null;
      scrollRef.current?.scrollTo({ y, animated: false });
    }
    tryScrollToPending();
  };

  // Save position when leaving the screen.
  useEffect(() => () => commitScroll(), []);

  const hizbThomns = useMemo(() => getThomnsForHizb(hizb), [hizb]);
  const selectedThomn = useMemo(
    () => hizbThomns.find((t) => t.posInHizb === thomnPos) || hizbThomns[0],
    [hizbThomns, thomnPos],
  );
  const hizbRobos = useMemo(() => getRobosForHizb(hizb), [hizb]);
  const selectedRobo = useMemo(
    () => hizbRobos.find((r) => r.posInHizb === roboPos) || hizbRobos[0],
    [hizbRobos, roboPos],
  );

  const resetScroll = () => {
    scrollOffsetRef.current = 0;
    scrollRef.current?.scrollTo({ y: 0, animated: false });
    setScrollOffset(0);
  };

  const applySync = (sync: ReturnType<typeof syncSelectionForVerse>, selectedMode: ReaderMode) => {
    interruptedRef.current = null;
    setLastPlayedKey(null);
    setResumeHighlightKey(null);
    pendingRestoreKeyRef.current = null;
    setRestartVisible(false);
    setReaderSelection({ ...sync, mode: selectedMode });
    resetScroll();
  };

  const segments = useMemo<TextSegment[]>(() => {
    if (mode === 'hizb') {
      const item = hizbItems.find((x) => x.id === hizb);
      return item ? getRangeSegments(item) : [];
    }
    if (mode === 'robo') {
      return selectedRobo ? getRangeSegments(selectedRobo) : [];
    }
    if (mode === 'thomn') {
      return selectedThomn ? getRangeSegments(selectedThomn) : [];
    }
    return getWarshSurahSegments(surah);
  }, [mode, surah, hizb, selectedRobo, selectedThomn]);

  const selectionEntries = useMemo(
    () => buildQueueEntries(reciterSubfolder, getSegmentVerses(segments)),
    [reciterSubfolder, segments],
  );
  selectionEntriesRef.current = selectionEntries;
  segmentsRef.current = segments;

  const totalVerseCount = useMemo(() => getSegmentVerses(segments).length, [segments]);
  const segmentVerseStarts = useMemo(() => {
    let acc = 0;
    return segments.map((seg) => {
      const start = acc;
      acc += seg.text.split('\n').length;
      return start;
    });
  }, [segments]);
  const verseIndexByKey = useMemo(() => {
    const map = new Map<string, number>();
    let idx = 0;
    for (const seg of segments) {
      seg.text.split('\n').forEach((line, lineIndex) => {
        const parsed = splitVerseLine(line);
        const aya = parsed.aya ?? seg.firstAya + lineIndex;
        map.set(`${seg.surahNumber}:${aya}`, idx);
        idx += 1;
      });
    }
    return map;
  }, [segments]);

  // Start with a small chunk when the reading content changes.
  useEffect(() => {
    setVisibleVerseCount(VERSE_CHUNK_SIZE);
  }, [segments]);

  // Make sure a remembered last recited verse is included in the first render.
  useEffect(() => {
    if (!hydrated || restoredRef.current) return;
    if (lastPlayedKey) {
      const idx = verseIndexByKey.get(lastPlayedKey);
      if (idx !== undefined) {
        setVisibleVerseCount((prev) => Math.max(prev, idx + 1));
      }
    }
  }, [hydrated, lastPlayedKey, verseIndexByKey]);

  // Play or pause the audio of all verses in the current selection.
  // After a verse tap, continue the selection after that verse.
  const playSelection = useCallback(() => {
    if (playingAll && player.playing) {
      player.pause();
      queueRef.current = null;
      setPlayingKey(null);
      setPlayingAll(false);
      setPlayingProgress(0);
      return;
    }
    setResumeHighlightKey(null);
    pendingRestoreKeyRef.current = null;
    if (interruptedRef.current) {
      const { entries, nextIndex } = interruptedRef.current;
      interruptedRef.current = null;
      setRestartVisible(false);
      if (entries.length === 0) return;
      const startIndex = nextIndex < entries.length ? nextIndex : 0;
      queueRef.current = { entries, index: startIndex };
      const entry = entries[startIndex];
      setLastPlayedKey(entry.key);
      setPlayingKey(entry.key);
      setPlayingAll(true);
      setPlayingProgress(entry.fileIndex / entry.fileCount);
      player.replace({ uri: entry.url });
      player.play();
      return;
    }
    const entries = buildQueueEntries(reciterSubfolder, getSegmentVerses(segments));
    if (entries.length === 0) return;
    queueRef.current = { entries, index: 0 };
    setLastPlayedKey(entries[0].key);
    setPlayingKey(entries[0].key);
    setPlayingAll(true);
    setPlayingProgress(0);
    player.replace({ uri: entries[0].url });
    player.play();
  }, [playingAll, player, reciterSubfolder, segments, setLastPlayedKey]);

  // Start the whole selection again from its first verse.
  const playFromStart = useCallback(() => {
    interruptedRef.current = null;
    setResumeHighlightKey(null);
    pendingRestoreKeyRef.current = null;
    setRestartVisible(false);
    const entries = buildQueueEntries(reciterSubfolder, getSegmentVerses(segments));
    if (entries.length === 0) return;
    queueRef.current = { entries, index: 0 };
    setLastPlayedKey(entries[0].key);
    setPlayingKey(entries[0].key);
    setPlayingAll(true);
    setPlayingProgress(0);
    player.replace({ uri: entries[0].url });
    player.play();
  }, [player, reciterSubfolder, segments, setLastPlayedKey]);

  const { width: winWidth, height: winHeight } = useWindowDimensions();
  const BUTTON_SIZE = 42;
  const GROUP_GAP = 8;
  const [btnPos] = useState(() => new Animated.ValueXY({ x: 12, y: 110 }));
  const btnPosRef = useRef({ x: 12, y: 110 });
  const btnStartRef = useRef({ x: 12, y: 110 });
  const winRef = useRef({ w: winWidth, h: winHeight });
  winRef.current = { w: winWidth, h: winHeight };
  const groupWidthRef = useRef(BUTTON_SIZE);
  groupWidthRef.current = restartVisible ? BUTTON_SIZE * 2 + GROUP_GAP : BUTTON_SIZE;
  const playSelectionRef = useRef(playSelection);
  playSelectionRef.current = playSelection;

  // Keep the floating buttons inside the screen: below the header and above the bottom edge.
  const clampBtn = (x: number, y: number) => {
    const minY = 110;
    const maxX = Math.max(8, winRef.current.w - groupWidthRef.current - 8);
    const maxY = Math.max(minY, winRef.current.h - BUTTON_SIZE - 24);
    return { x: Math.min(Math.max(8, x), maxX), y: Math.min(Math.max(minY, y), maxY) };
  };

  // Move the buttons left when the restart button appears near the right edge.
  useEffect(() => {
    if (!restartVisible) return;
    const next = clampBtn(btnPosRef.current.x, btnPosRef.current.y);
    if (next.x !== btnPosRef.current.x || next.y !== btnPosRef.current.y) {
      btnPosRef.current = next;
      btnPos.setValue(next);
    }
  }, [restartVisible, btnPos]);

  // Drag the floating button with one finger. A tap (no move) plays or pauses.
  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        btnStartRef.current = btnPosRef.current;
      },
      onPanResponderMove: (_, gesture) => {
        const next = clampBtn(btnStartRef.current.x + gesture.dx, btnStartRef.current.y + gesture.dy);
        btnPosRef.current = next;
        btnPos.setValue(next);
      },
      onPanResponderRelease: (_, gesture) => {
        if (Math.abs(gesture.dx) < 4 && Math.abs(gesture.dy) < 4) {
          btnPosRef.current = btnStartRef.current;
          btnPos.setValue(btnStartRef.current);
          playSelectionRef.current();
          return;
        }
        const next = clampBtn(btnStartRef.current.x + gesture.dx, btnStartRef.current.y + gesture.dy);
        btnPosRef.current = next;
        btnPos.setValue(next);
      },
      onPanResponderTerminate: () => {
        btnPos.setValue(btnPosRef.current);
      },
    }),
  ).current;

  const handleTouchStart = (e: NativeSyntheticEvent<NativeTouchEvent>) => {
    const distance = getPinchDistance(e.nativeEvent.touches);
    if (distance) {
      initialDistanceRef.current = distance;
      initialFontSizeRef.current = fontSize;
      setScrollEnabled(false);
    }
  };

  const handleTouchMove = (e: NativeSyntheticEvent<NativeTouchEvent>) => {
    const distance = getPinchDistance(e.nativeEvent.touches);
    if (distance && initialDistanceRef.current) {
      const scale = distance / initialDistanceRef.current;
      const next = Math.min(MAX_FONT, Math.max(MIN_FONT, Math.round(initialFontSizeRef.current * scale)));
      setFontSize(next);
    }
  };

  const handleTouchEnd = (e: NativeSyntheticEvent<NativeTouchEvent>) => {
    if (!e.nativeEvent.touches || e.nativeEvent.touches.length < 2) {
      initialDistanceRef.current = null;
      setScrollEnabled(true);
    }
  };

  const onSelectSurah = (name: string) => {
    applySync(syncSelectionForSurah(name), 'surah');
    setPicker(null);
  };

  const onSelectRange = (item: RangeItem, selectedMode: Exclude<ReaderMode, 'surah'>) => {
    applySync(syncSelectionForRange(item), selectedMode);
    setPicker(null);
  };

  const renderPicker = () => {
    if (!picker) return null;

    return (
      <Modal visible transparent animationType="fade" onRequestClose={() => setPicker(null)}>
        <View style={styles.modalRoot}>
          <Pressable style={styles.modalBackdrop} onPress={() => setPicker(null)} />
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Pressable onPress={() => setPicker(null)} style={styles.closeBtn}>
                <Text style={styles.closeBtnText}>إغلاق</Text>
              </Pressable>
              <Text style={styles.modalTitle}>
                {picker === 'surah'
                  ? 'اختر السورة'
                  : picker === 'hizb'
                    ? 'اختر الحزب'
                    : picker === 'robo'
                      ? `اختر الربع (الحزب ${hizb})`
                      : `اختر الثمن (الحزب ${hizb})`}
              </Text>
            </View>

            {picker === 'surah' ? (
              <FlatList
                data={surahs}
                keyExtractor={(item) => item}
                style={styles.list}
                contentContainerStyle={{ paddingBottom: 12 }}
                initialNumToRender={30}
                renderItem={({ item, index }) => {
                  const selected = item === surah;
                  return (
                    <Pressable
                      style={[styles.surahRow, selected && styles.surahRowActive]}
                      onPress={() => onSelectSurah(item)}
                    >
                      <Text style={styles.surahIndex}>{index + 1}</Text>
                      <Text style={[styles.surahRowText, selected && styles.surahRowTextActive]}>{item}</Text>
                    </Pressable>
                  );
                }}
              />
            ) : (
              (() => {
                const isThomn = picker === 'thomn';
                const isRobo = picker === 'robo';
                const items: RangeItem[] = isThomn
                  ? hizbThomns
                  : isRobo
                    ? hizbRobos
                    : hizbItems;
                return (
                  <FlatList
                    data={items}
                    keyExtractor={(item) =>
                      String(isThomn || isRobo ? `${item.hizb}-${item.posInHizb}` : item.id)
                    }
                    style={styles.list}
                    contentContainerStyle={{ paddingBottom: 12 }}
                    initialNumToRender={20}
                    renderItem={({ item }) => {
                      const selected = isThomn
                        ? item.posInHizb === thomnPos && item.hizb === hizb
                        : isRobo
                          ? item.posInHizb === roboPos && item.hizb === hizb
                          : item.id === hizb;
                      const label = isThomn
                        ? `الثمن ${item.posInHizb}${item.nameAr ? ` - ${item.nameAr}` : ''}`
                        : isRobo
                          ? `${item.nameAr ?? `الربع ${item.posInHizb}`}`
                          : `الحزب ${item.id}`;
                      return (
                        <Pressable
                          style={[styles.partRow, selected && styles.partRowActive]}
                          onPress={() =>
                            onSelectRange(item, isThomn ? 'thomn' : isRobo ? 'robo' : 'hizb')
                          }
                        >
                          <Text style={[styles.partRowTitle, selected && styles.partRowTitleActive]}>{label}</Text>
                          <Text style={styles.partRowPreview} numberOfLines={2}>
                            {item.preview}
                          </Text>
                          {item.start && item.end ? (
                            <Text style={styles.rangeMeta} numberOfLines={1}>
                              من {item.start.sura}:{item.start.aya} إلى {item.end.sura}:{item.end.aya}
                            </Text>
                          ) : null}
                        </Pressable>
                      );
                    }}
                  />
                );
              })()
            )}
          </View>
        </View>
      </Modal>
    );
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      {/* Header: back button + 4 selector buttons in one row, all sharing one style */}
      <View style={headerStyles.bar}>
        <Pressable
          style={[styles.headerBtn, mode === 'hizb' && styles.headerBtnActive]}
          onPress={() => setPicker('hizb')}
        >
          <Text style={[styles.selectorLabel, mode === 'hizb' && styles.selectorLabelActive]}>الحزب</Text>
          <Text style={[styles.selectorValue, mode === 'hizb' && styles.selectorValueActive]} numberOfLines={1}>
            {hizb}
          </Text>
        </Pressable>
        <Pressable
          style={[styles.headerBtn, mode === 'robo' && styles.headerBtnActive]}
          onPress={() => setPicker('robo')}
        >
          <Text style={[styles.selectorLabel, mode === 'robo' && styles.selectorLabelActive]}>الربع</Text>
          <Text style={[styles.selectorValue, mode === 'robo' && styles.selectorValueActive]} numberOfLines={1}>
            {roboPos}
          </Text>
        </Pressable>
        <Pressable
          style={[styles.headerBtn, mode === 'thomn' && styles.headerBtnActive]}
          onPress={() => setPicker('thomn')}
        >
          <Text style={[styles.selectorLabel, mode === 'thomn' && styles.selectorLabelActive]}>الثمن</Text>
          <Text style={[styles.selectorValue, mode === 'thomn' && styles.selectorValueActive]} numberOfLines={1}>
            {thomnPos}
          </Text>
        </Pressable>
        <Pressable
          style={[styles.headerBtn, mode === 'surah' && styles.headerBtnActive]}
          onPress={() => setPicker('surah')}
        >
          <Text style={[styles.selectorLabel, mode === 'surah' && styles.selectorLabelActive]}>سورة</Text>
          <Text style={[styles.selectorValue, mode === 'surah' && styles.selectorValueActive]} numberOfLines={1}>
            {surah}
          </Text>
        </Pressable>
        <BackButton onPress={() => navigation.goBack()} />
      </View>

      {/* Small floating buttons under the header buttons on the left.
          Play all selected text: tap to play or pause, drag to move.
          The restart button appears beside it after a verse tap while playing. */}
      <Animated.View
        style={[styles.playAllGroup, { transform: btnPos.getTranslateTransform() }]}
        pointerEvents="box-none"
      >
        <Animated.View
          style={[styles.playAllBtn, playingAll && styles.playAllBtnActive]}
          {...panResponder.panHandlers}
          accessible
          accessibilityRole="button"
          accessibilityLabel={playingAll ? 'إيقاف تشغيل النص' : 'تشغيل النص المحدد'}
          onAccessibilityTap={playSelection}
        >
          {playingAll ? (
            <View style={styles.pauseIcon}>
              <View style={styles.pauseBar} />
              <View style={styles.pauseBar} />
            </View>
          ) : (
            <View style={styles.playIcon} />
          )}
        </Animated.View>
        {restartVisible ? (
          <Pressable
            style={styles.restartBtn}
            onPress={playFromStart}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel="إعادة التشغيل من البداية"
          >
            <Text style={styles.restartIcon}>↻</Text>
          </Pressable>
        ) : null}
      </Animated.View>

      <ScrollView
        ref={scrollRef}
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        scrollEnabled={scrollEnabled}
        onLayout={(e) => {
          viewportHRef.current = e.nativeEvent.layout.height;
        }}
        onContentSizeChange={handleContentSizeChange}
        onScroll={(e) => {
          scrollOffsetRef.current = e.nativeEvent.contentOffset.y;
          const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
          if (contentOffset.y + layoutMeasurement.height >= contentSize.height - 240) {
            setVisibleVerseCount((prev) => Math.min(totalVerseCount, prev + VERSE_CHUNK_SIZE));
          }
        }}
        onScrollEndDrag={commitScroll}
        onMomentumScrollEnd={commitScroll}
      >
        <View
          style={styles.textCard}
          onLayout={(e) => {
            layoutRef.current.cardY = e.nativeEvent.layout.y;
          }}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onTouchCancel={handleTouchEnd}
        >
          <Text style={styles.zoomHint}>قرّب إصبعين للتكبير / التصغير</Text>
          {segments.map((seg, index) => {
            const segKey = `${seg.surahNumber}-${seg.firstAya}-${index}`;
            const segStart = segmentVerseStarts[index] ?? 0;
            if (segStart >= visibleVerseCount) return null;
            return (
            <View
              key={segKey}
              style={styles.segment}
              onLayout={(e) => {
                layoutRef.current.segments[segKey] = {
                  ...(layoutRef.current.segments[segKey] ?? { versesY: 0 }),
                  y: e.nativeEvent.layout.y,
                };
              }}
            >
              {index > 0 ? <View style={styles.separator} /> : null}
              {index > 0 ? (
                <Text
                  style={[
                    styles.segmentSurahTitle,
                    {
                      fontSize,
                      lineHeight: Math.round(fontSize * 2),
                      fontFamily: quranFontFamily,
                    },
                  ]}
                >
                  سُورَةُ {seg.surahName}
                </Text>
              ) : null}
              {index > 0 && seg.showBasmala ? (
                <Text
                  style={[
                    styles.segmentBasmala,
                    {
                      fontSize,
                      lineHeight: Math.round(fontSize * 2),
                      fontFamily: quranFontFamily,
                    },
                  ]}
                >
                  {BASMALAH}
                </Text>
              ) : null}
              <View
                style={styles.verses}
                onLayout={(e) => {
                  layoutRef.current.segments[segKey] = {
                    ...(layoutRef.current.segments[segKey] ?? { y: 0 }),
                    versesY: e.nativeEvent.layout.y,
                  };
                }}
              >
                {seg.text.split('\n').map((line, lineIndex) => {
                if (segStart + lineIndex >= visibleVerseCount) return null;
                const parsed = splitVerseLine(line);
                const aya = parsed.aya ?? seg.firstAya + lineIndex;
                                const verseKey = `${seg.surahNumber}:${aya}`;
                const isPlaying = playingKey === verseKey;
                return (
                  <VerseLine
                    key={`${seg.surahNumber}-${aya}-${lineIndex}`}
                    text={parsed.text}
                    marker={parsed.marker}
                    surahNumber={seg.surahNumber}
                    aya={aya}
                    segKey={segKey}
                    fontSize={fontSize}
                    fontFamily={quranFontFamily}
                    isPlaying={isPlaying}
                    isLastPlayed={lastPlayedKey === verseKey}
                    isResumeHighlighted={resumeHighlightKey === verseKey}
                    progress={isPlaying ? playingProgress : 0}
                    onPressMarker={playVerse}
                    onLineLayout={handleLineLayout}
                  />
                );
                })}
              </View>
            </View>
            );
          })}
          {visibleVerseCount < totalVerseCount ? (
            <View style={{ paddingVertical: 16, alignItems: 'center' }}>
              <ActivityIndicator size="small" color="#1F6F4A" />
            </View>
          ) : null}
        </View>
      </ScrollView>

      {renderPicker()}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#FBFDFB', ...FIXED_LAYOUT_STYLE },
  headerBtn: {
    flex: 1,
    height: 54,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D7E5DB',
    borderRadius: 12,
    paddingHorizontal: 2,
    paddingVertical: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerBtnActive: {
    borderWidth: 2,
    borderColor: '#1F6F4A',
    backgroundColor: '#EEF8F2',
  },
  selectorLabel: {
    fontSize: 12,
    color: '#6E8B7D',
    fontFamily: 'Cairo_600SemiBold',
    lineHeight: 15,
  },
  selectorLabelActive: {
    color: '#1F6F4A',
  },
  selectorValue: {
    fontSize: 15,
    color: '#1F3D2B',
    fontFamily: 'Cairo_700Bold',
    lineHeight: 20,
    textAlign: 'center',
    writingDirection: 'rtl',
  },
  selectorValueActive: {
    color: '#145738',
  },
  playAllGroup: {
    position: 'absolute',
    top: 0,
    left: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    zIndex: 10,
  },
  playAllBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#1F6F4A',
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
  },
  playAllBtnActive: {
    backgroundColor: '#C2410C',
  },
  restartBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#1F6F4A',
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
  },
  restartIcon: {
    color: '#FFFFFF',
    fontSize: 24,
    lineHeight: 28,
    fontWeight: '700',
  },
  playIcon: {
    width: 0,
    height: 0,
    borderTopWidth: 8,
    borderBottomWidth: 8,
    borderLeftWidth: 12,
    borderTopColor: 'transparent',
    borderBottomColor: 'transparent',
    borderLeftColor: '#FFFFFF',
    marginLeft: 3,
  },
  pauseIcon: {
    flexDirection: 'row',
    gap: 4,
  },
  pauseBar: {
    width: 4,
    height: 15,
    borderRadius: 1,
    backgroundColor: '#FFFFFF',
  },
  scroll: { flex: 1 },
  content: {
    flexGrow: 1,
    paddingHorizontal: 14,
    paddingTop: 14,
    paddingBottom: 16,
    gap: 12,
  },
  textCard: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#E6EFE9',
    paddingHorizontal: 18,
    paddingVertical: 20,
    gap: 14,
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 1,
  },
  zoomHint: {
    fontSize: 11,
    color: '#9AB3A5',
    textAlign: 'center',
    fontFamily: 'Cairo_400Regular',
    writingDirection: 'rtl',
  },
  segment: {
    gap: 8,
    paddingVertical: 6,
  },
  verses: {},
  verseLine: {
    position: 'relative',
    borderRadius: 6,
    paddingHorizontal: 4,
    marginHorizontal: -4,
  },
  verseLinePlaying: {
    backgroundColor: '#E5E7EB',
  },
  verseLineResume: {
    backgroundColor: '#FEF3C7',
  },
  highlightColor: {
    color: '#C2410C',
  },
  separator: {
    height: 1,
    backgroundColor: '#B7D3C3',
    marginVertical: 6,
  },
  segmentSurahTitle: {
    color: '#1F5F43',
    textAlign: 'center',
    writingDirection: 'rtl',
  },
  segmentBasmala: {
    color: '#3B6A52',
    textAlign: 'center',
    writingDirection: 'rtl',
  },
  quranText: {
    fontSize: 24,
    lineHeight: 48,
    color: '#1E2D25',
    textAlign: 'right',
    fontFamily: 'Cairo_400Regular',
    writingDirection: 'rtl',
  },
  verseMarker: {
    color: '#1F6F4A',
    fontFamily: 'Cairo_700Bold',
  },
  verseMarkerLastPlayed: {
    textDecorationLine: 'underline',
    textDecorationColor: '#1F6F4A',
  },
  modalRoot: {
    flex: 1,
    justifyContent: 'flex-end',
    ...FIXED_LAYOUT_STYLE,
  },
  modalBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.35)',
  },
  modalCard: {
    maxHeight: '82%',
    backgroundColor: '#FBFDFB',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingTop: 10,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: '#E3ECE7',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    paddingHorizontal: 4,
    borderBottomWidth: 1,
    borderBottomColor: '#E8EFEA',
    marginBottom: 6,
  },
  modalTitle: {
    fontSize: 20,
    color: '#1F3D2B',
    fontFamily: 'Cairo_700Bold',
  },
  closeBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: '#EEF6F1',
    borderRadius: 10,
  },
  closeBtnText: {
    color: '#1F5F43',
    fontFamily: 'Cairo_700Bold',
    fontSize: 13,
  },
  list: { flexGrow: 0 },
  surahRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#EEF3EF',
    gap: 12,
  },
  surahRowActive: {
    backgroundColor: '#EEF8F2',
    borderRadius: 10,
  },
  surahIndex: {
    width: 34,
    textAlign: 'center',
    color: '#7A9488',
    fontFamily: 'Cairo_700Bold',
    fontSize: 14,
  },
  surahRowText: {
    flex: 1,
    fontSize: 24,
    color: '#1E2D25',
    fontFamily: 'Cairo_500Medium',
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  surahRowTextActive: {
    color: '#1F6F4A',
    fontFamily: 'Cairo_700Bold',
  },
  partRow: {
    paddingVertical: 14,
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#EEF3EF',
    gap: 6,
  },
  partRowActive: {
    backgroundColor: '#EEF8F2',
    borderRadius: 10,
  },
  partRowTitle: {
    fontSize: 22,
    color: '#1E2D25',
    fontFamily: 'Cairo_700Bold',
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  partRowTitleActive: {
    color: '#1F6F4A',
  },
  partRowPreview: {
    fontSize: 18,
    lineHeight: 32,
    color: '#557565',
    fontFamily: 'Cairo_400Regular',
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  rangeMeta: {
    fontSize: 11,
    color: '#7A9488',
    fontFamily: 'Cairo_400Regular',
    textAlign: 'right',
    writingDirection: 'rtl',
  },
});
