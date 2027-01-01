import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, Pressable, ScrollView, StyleSheet, Modal, FlatList } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { RootStackParamList } from '../navigation/RootNavigator';
import { BackButton, headerStyles } from '../components/BackButton';
import { QURAN_FONT_FAMILY } from '../theme/fonts';
import { FIXED_LAYOUT_STYLE } from '../theme/layout';
import { useSettings } from '../theme/settings';
import {
  FALLBACK_RECITERS,
  fetchReciters,
  formatReciter,
  getAyahAudioUrls,
  isWarshReciter,
  type Reciter,
} from '../utils/recitations';
import { useAudioPlayer } from 'expo-audio';
import { applyPlaybackAudioMode } from '../utils/audioMode';

const ADHAN_ASSET = require('../../assets/sounds/adhan.mp3');
const ADHAN_FAJR_ASSET = require('../../assets/sounds/adhan_fajr.mp3');
const ADHAN_DURATIONS = { fajr: 177, other: 124 } as const;

function formatClock(totalSec: number): string {
  const sec = Math.max(0, Math.ceil(totalSec));
  const min = Math.floor(sec / 60);
  return `${min}:${String(sec % 60).padStart(2, '0')}`;
}


type Props = NativeStackScreenProps<RootStackParamList, 'Settings'>;

type PreviewQueue = { entries: { url: string }[]; index: number };

function ReciterSelect({
  value,
  reciters,
  onChange,
}: {
  value: string;
  reciters: Reciter[];
  onChange: (subfolder: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const player = useAudioPlayer(undefined, { updateInterval: 100 });
  const queueRef = useRef<PreviewQueue | null>(null);
  const [previewing, setPreviewing] = useState<string | null>(null);
  const [previewPlaying, setPreviewPlaying] = useState(false);

  useEffect(() => {
    applyPlaybackAudioMode().catch(() => {});
    return () => {
      try {
        player.pause();
      } catch {
        // Ignore cleanup errors.
      }
      queueRef.current = null;
    };
  }, [player]);

  useEffect(() => {
    const sub = player.addListener('playbackStatusUpdate', (status) => {
      const queue = queueRef.current;
      if (!queue) return;
      if (status.error) {
        queueRef.current = null;
        setPreviewing(null);
        setPreviewPlaying(false);
        return;
      }
      if (!status.didJustFinish) return;
      if (queue.index + 1 < queue.entries.length) {
        queue.index += 1;
        player.replace({ uri: queue.entries[queue.index].url });
        player.play();
        setPreviewPlaying(true);
      } else {
        queueRef.current = null;
        setPreviewing(null);
        setPreviewPlaying(false);
      }
    });
    return () => sub.remove();
  }, [player]);

  const togglePreview = useCallback((subfolder: string) => {
    if (previewing === subfolder && previewPlaying) {
      player.pause();
      queueRef.current = null;
      setPreviewing(null);
      setPreviewPlaying(false);
      return;
    }
    player.pause();
    const entries: { url: string }[] = [];
    for (let aya = 1; aya <= 4; aya++) {
      const urls = getAyahAudioUrls(subfolder, 112, aya);
      urls.forEach((url) => entries.push({ url }));
    }
    if (entries.length === 0) return;
    queueRef.current = { entries, index: 0 };
    setPreviewing(subfolder);
    setPreviewPlaying(true);
    player.replace({ uri: entries[0].url });
    player.play();
  }, [player, previewing]);

  const selected = reciters.find((r) => r.subfolder === value);
  const selectedLabel = selected ? formatReciter(selected) : value;
  return (
    <View style={styles.row}>
      <Pressable style={styles.select} onPress={() => setOpen(true)}>
        <Text style={styles.chev}>▾</Text>
        <Text style={styles.selectValue} numberOfLines={1}>{selectedLabel}</Text>
      </Pressable>
      <Text style={styles.rowLabel}>القارئ</Text>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setOpen(false)}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>اختر القارئ</Text>
            <FlatList
              data={reciters}
              keyExtractor={(item) => item.subfolder}
              style={styles.modalList}
              initialNumToRender={20}
              renderItem={({ item }) => {
                const active = item.subfolder === value;
                const isPreviewing = previewing === item.subfolder && previewPlaying;
                return (
                  <View style={[styles.reciterRow, active && styles.reciterRowActive, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }]}>
                    <Pressable
                      onPress={() => togglePreview(item.subfolder)}
                      hitSlop={8}
                      style={styles.previewBtn}
                    >
                      <Text style={styles.previewBtnText}>{isPreviewing ? '❚❚' : '🔊'}</Text>
                    </Pressable>
                    <Pressable
                      style={{ flex: 1, alignItems: 'flex-end' }}
                      onPress={() => {
                        onChange(item.subfolder);
                        setOpen(false);
                      }}
                    >
                      <Text style={[styles.reciterText, active && styles.reciterTextActive]}>
                        {formatReciter(item)}
                      </Text>
                    </Pressable>
                  </View>
                );
              }}
            />
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

function AdhanTest() {
  const player = useAudioPlayer(undefined, { updateInterval: 100 });
  const [playing, setPlaying] = useState<'fajr' | 'other' | null>(null);
  const [remaining, setRemaining] = useState<number>(ADHAN_DURATIONS.other);
  const playingRef = useRef(playing);

  useEffect(() => {
    playingRef.current = playing;
  }, [playing]);

  useEffect(() => {
    applyPlaybackAudioMode().catch(() => {});
    const sub = player.addListener('playbackStatusUpdate', (status) => {
      if (status.didJustFinish) {
        setPlaying(null);
        setRemaining(ADHAN_DURATIONS.other);
        return;
      }
      if (!playingRef.current) return;
      const fallback = ADHAN_DURATIONS[playingRef.current];
      const total =
        typeof status.duration === 'number' && status.duration > 0 ? status.duration : fallback;
      const current = typeof status.currentTime === 'number' ? status.currentTime : 0;
      setRemaining(Math.max(0, total - current));
    });
    return () => sub.remove();
  }, [player]);

  const play = (kind: 'fajr' | 'other') => {
    if (playing === kind) {

      try { player.pause(); } catch { }
      setPlaying(null);
      setRemaining(ADHAN_DURATIONS.other);
      return;
    }
    try { player.pause(); } catch { }
    setPlaying(kind);
    setRemaining(ADHAN_DURATIONS[kind]);
    const asset = kind === 'fajr' ? ADHAN_FAJR_ASSET : ADHAN_ASSET;
    Promise.resolve(player.replace(asset))
      .then(() => player.play())
      .catch(() => setPlaying(null));
  };

  const label = (kind: 'fajr' | 'other', name: string) => {
    const active = playing === kind;
    const time = formatClock(active ? remaining : ADHAN_DURATIONS[kind]);
    return active ? `❚❚ إيقاف · ${time}` : `🔊 ${name} · ${time}`;
  };

  return (
    <View style={{ gap: 8 }}>
      <Pressable style={styles.adhanTestBtn} onPress={() => play('fajr')}>
        <Text style={styles.adhanTestBtnText}>{label('fajr', 'تجربة أذان الفجر')}</Text>
      </Pressable>
      <Pressable style={styles.adhanTestBtn} onPress={() => play('other')}>
        <Text style={styles.adhanTestBtnText}>{label('other', 'تجربة أذان الصلوات')}</Text>
      </Pressable>
    </View>
  );
}

export function SettingsScreen({ navigation }: Props) {
  const { reciterSubfolder, setReciterSubfolder } = useSettings();
  const [reciters, setReciters] = useState<Reciter[]>(FALLBACK_RECITERS);

  // Read the reciter list from everyayah.com; keep only Warsh reciters.
  useEffect(() => {
    let alive = true;
    fetchReciters()
      .then((list) => {
        const warsh = list.filter((r) => isWarshReciter(r.subfolder));
        if (alive && warsh.length > 0) setReciters(warsh);
      })
      .catch(() => { });
    return () => {
      alive = false;
    };
  }, []);

  // If the saved reciter is not a Warsh one, switch to the first Warsh reciter.
  useEffect(() => {
    if (reciters.length > 0 && !isWarshReciter(reciterSubfolder)) {
      setReciterSubfolder(reciters[0].subfolder);
    }
  }, [reciters, reciterSubfolder, setReciterSubfolder]);

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={[headerStyles.bar, { justifyContent: 'space-between' }]}>
        <View style={{ width: 40 }} />
        <Text style={styles.headerTitle}>الإعدادات</Text>
        <BackButton onPress={() => navigation.goBack()} />
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>نوع الخط</Text>
          <View style={styles.previewBox}>
            <Text style={styles.previewLabel}>Amiri Regular</Text>
            <Text style={[styles.previewText, { fontFamily: QURAN_FONT_FAMILY }]}>
              بِسْمِ اِ۬للَّهِ اِ۬لرَّحْمَٰنِ اِ۬لرَّحِيمِ
            </Text>
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>مصدر صوت القارئ</Text>
          <ReciterSelect
            value={reciterSubfolder}
            reciters={reciters}
            onChange={setReciterSubfolder}
          />
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>تجربة الأذان</Text>
          <AdhanTest />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F7FAF8', ...FIXED_LAYOUT_STYLE },
  headerTitle: {
    fontSize: 22,
    color: '#183B2A',
    fontFamily: 'Cairo_700Bold',
  },
  scroll: { flex: 1 },
  content: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 32, gap: 14 },
  section: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E5EEEA',
    padding: 16,
    gap: 12,
  },
  sectionTitle: {
    fontSize: 15,
    color: '#183B2A',
    fontFamily: 'Cairo_700Bold',
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  sectionDesc: {
    fontSize: 12,
    color: '#6F8A7D',
    fontFamily: 'Cairo_400Regular',
    textAlign: 'right',
    writingDirection: 'rtl',
    marginTop: -4,
  },
  row: { gap: 8 },
  rowLabel: {
    fontSize: 14,
    color: '#223A2F',
    fontFamily: 'Cairo_500Medium',
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  select: {
    alignSelf: 'flex-start',
    minWidth: 180,
    maxWidth: 260,
    height: 36,
    backgroundColor: '#F6FAF8',
    borderWidth: 1,
    borderColor: '#D7E5DB',
    borderRadius: 10,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  selectValue: {
    fontSize: 13,
    color: '#1F3D2B',
    fontFamily: 'Cairo_500Medium',
    flexShrink: 1,
    textAlign: 'right',
  },
  chev: { fontSize: 14, color: '#5A7A68' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.25)',
    justifyContent: 'center',
    padding: 24,
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E6EFE9',
  },
  modalTitle: {
    fontSize: 18,
    color: '#183B2A',
    textAlign: 'center',
    marginBottom: 12,
    fontFamily: 'Cairo_700Bold',
  },
  modalList: { maxHeight: 400 },
  reciterRow: {
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 10,
  },
  reciterRowActive: { backgroundColor: '#EEF6F1' },
  reciterText: {
    fontSize: 15,
    color: '#223A2F',
    fontFamily: 'Cairo_400Regular',
  },
  reciterTextActive: { color: '#1F6F4A', fontFamily: 'Cairo_700Bold' },
  previewBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: '#EAF4EE',
  },
  previewBtnText: { color: '#1F6F4A', fontSize: 14, fontFamily: 'Cairo_700Bold' },
  adhanTestBtn: {
    minHeight: 46,
    borderRadius: 10,
    backgroundColor: '#EAF4EE',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  adhanTestBtnText: {
    color: '#1F6F4A',
    fontSize: 15,
    fontFamily: 'Cairo_700Bold',
    textAlign: 'center',
    writingDirection: 'rtl',
  },
  previewBox: {
    marginTop: 4,
    backgroundColor: '#F8FBF9',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E6EFE9',
    paddingVertical: 16,
    paddingHorizontal: 14,
    gap: 10,
  },
  previewLabel: {
    fontSize: 12,
    color: '#7A9488',
    fontFamily: 'Cairo_400Regular',
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  previewText: {
    fontSize: 34,
    lineHeight: 64,
    color: '#1E2D25',
    textAlign: 'center',
    writingDirection: 'rtl',
  },
  rangeItem: {
    backgroundColor: '#F8FBF9',
    borderRadius: 12,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  openBtn: {
    backgroundColor: '#EAF4EE',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 8,
  },
  openBtnText: { color: '#1F6F4A', fontFamily: 'Cairo_500Medium', fontSize: 12 },
  rangeText: { alignItems: 'flex-end', gap: 2, flex: 1, marginLeft: 10 },
  rangeTitle: { fontSize: 14, color: '#223A2F', fontFamily: 'Cairo_500Medium' },
  rangeSub: { fontSize: 11, color: '#7A9488', fontFamily: 'Cairo_400Regular' },
  addRange: {
    height: 40,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#BFD6C9',
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
  },
  addRangeText: { color: '#1F6F4A', fontFamily: 'Cairo_500Medium', fontSize: 13 },
  previewBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: '#EAF4EE',
    alignItems: 'center',
  },
  previewBtnText: { color: '#1F6F4A', fontSize: 14, fontFamily: 'Cairo_700Bold' },
});
