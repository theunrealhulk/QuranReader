import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, ScrollView, StyleSheet, Switch, Modal, FlatList } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { RootStackParamList } from '../navigation/RootNavigator';
import { BackButton, headerStyles } from '../components/BackButton';
import { quranFonts, quranFontMap } from '../theme/fonts';
import { FIXED_LAYOUT_STYLE } from '../theme/layout';
import { useSettings } from '../theme/settings';
import {
  FALLBACK_RECITERS,
  fetchReciters,
  formatReciter,
  isWarshReciter,
  type Reciter,
} from '../utils/recitations';

type Props = NativeStackScreenProps<RootStackParamList, 'Settings'>;

const QUALITIES = ['منخفضة', 'متوسطة', 'عالية'];

function SelectRow({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: { label: string; value: string }[];
  onChange: (v: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const selectedLabel = options.find((o) => o.value === value)?.label ?? value;
  return (
    <View style={styles.row}>
      <Pressable style={styles.select} onPress={() => setOpen((v) => !v)}>
        <Text style={styles.chev}>▾</Text>
        <Text style={styles.selectValue} numberOfLines={1}>{selectedLabel}</Text>
      </Pressable>
      <Text style={styles.rowLabel}>{label}</Text>
      {open ? (
        <View style={styles.optionsInline}>
          {options.map((opt) => (
            <Pressable
              key={opt.value}
              style={[styles.optionChip, opt.value === value && styles.optionChipActive]}
              onPress={() => {
                onChange(opt.value);
                setOpen(false);
              }}
            >
              <Text style={[styles.optionChipText, opt.value === value && styles.optionChipTextActive]}>
                {opt.label}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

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
                return (
                  <Pressable
                    style={[styles.reciterRow, active && styles.reciterRowActive]}
                    onPress={() => {
                      onChange(item.subfolder);
                      setOpen(false);
                    }}
                  >
                    <Text style={[styles.reciterText, active && styles.reciterTextActive]}>
                      {formatReciter(item)}
                    </Text>
                  </Pressable>
                );
              }}
            />
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

export function SettingsScreen({ navigation }: Props) {
  const { quranFontKey, setQuranFontKey, reciterSubfolder, setReciterSubfolder } = useSettings();
  const [reciters, setReciters] = useState<Reciter[]>(FALLBACK_RECITERS);
  const [quality, setQuality] = useState('عالية');
  const [autoPlay, setAutoPlay] = useState(true);
  const previewFontFamily = quranFontMap[quranFontKey];

  // Read the reciter list from everyayah.com; keep only Warsh reciters.
  useEffect(() => {
    let alive = true;
    fetchReciters()
      .then((list) => {
        const warsh = list.filter((r) => isWarshReciter(r.subfolder));
        if (alive && warsh.length > 0) setReciters(warsh);
      })
      .catch(() => {});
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
          <Text style={styles.rowLabel}>نوع خط العرض</Text>
          <View style={styles.optionsInline}>
            {quranFonts.map((f) => {
              const selected = f.key === quranFontKey;
              return (
                <Pressable
                  key={f.key}
                  style={[styles.optionChip, selected && styles.optionChipActive]}
                  onPress={() => setQuranFontKey(f.key)}
                >
                  <Text style={[styles.optionChipText, selected && styles.optionChipTextActive]}>
                    {f.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <View style={styles.previewBox}>
            <Text style={styles.previewLabel}>معاينة الخط</Text>
            <Text style={[styles.previewText, { fontFamily: previewFontFamily }]}>
              بِسْمِ اِ۬للَّهِ اِ۬لرَّحْمَٰنِ اِ۬لرَّحِيمِ
            </Text>
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>النطاقات المحفوظة</Text>
          <Text style={styles.sectionDesc}>احفظ مواضع القراءة للعودة إليها بسرعة</Text>

          <View style={styles.rangeItem}>
            <Pressable style={styles.openBtn}><Text style={styles.openBtnText}>فتح</Text></Pressable>
            <View style={styles.rangeText}>
              <Text style={styles.rangeTitle}>ورد يومي</Text>
              <Text style={styles.rangeSub}>سورة البقرة • صفحة ٥</Text>
            </View>
          </View>

          <View style={styles.rangeItem}>
            <Pressable style={styles.openBtn}><Text style={styles.openBtnText}>فتح</Text></Pressable>
            <View style={styles.rangeText}>
              <Text style={styles.rangeTitle}>حفظ المراجعة</Text>
              <Text style={styles.rangeSub}>سورة الكهف • صفحة ٢٩٣</Text>
            </View>
          </View>

          <Pressable style={styles.addRange}>
            <Text style={styles.addRangeText}>+ إضافة نطاق جديد</Text>
          </Pressable>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>مصدر صوت القارئ</Text>
          <ReciterSelect
            value={reciterSubfolder}
            reciters={reciters}
            onChange={setReciterSubfolder}
          />
          <View style={styles.divider} />
          <SelectRow
            label="جودة الصوت"
            value={quality}
            options={QUALITIES.map((q) => ({ label: q, value: q }))}
            onChange={setQuality}
          />
          <View style={styles.divider} />
          <View style={styles.toggleRow}>
            <Switch
              value={autoPlay}
              onValueChange={setAutoPlay}
              trackColor={{ false: '#D5DFD9', true: '#1F6F4A' }}
              thumbColor="#FFFFFF"
            />
            <Text style={styles.rowLabel}>التشغيل التلقائي</Text>
          </View>
        </View>

        <Pressable style={styles.saveBtn} onPress={() => navigation.goBack()}>
          <Text style={styles.saveBtnText}>حفظ الإعدادات</Text>
        </Pressable>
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
  optionsInline: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 },
  optionChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#F6FAF8',
    borderWidth: 1,
    borderColor: '#E3ECE7',
  },
  optionChipActive: { backgroundColor: '#EAF4EE', borderColor: '#1F6F4A' },
  optionChipText: { fontSize: 12, color: '#5A7A68', fontFamily: 'Cairo_400Regular' },
  optionChipTextActive: { color: '#1F6F4A', fontFamily: 'Cairo_700Bold' },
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
  divider: { height: 1, backgroundColor: '#E8EFEA' },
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
  toggleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  saveBtn: {
    marginTop: 4,
    height: 52,
    backgroundColor: '#1F6F4A',
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  saveBtnText: { color: '#FFFFFF', fontSize: 18, fontFamily: 'Cairo_700Bold' },
});
