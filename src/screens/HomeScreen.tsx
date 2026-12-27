import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { RootStackParamList } from '../navigation/RootNavigator';
import { AppButton } from '../components/AppButton';
import { QiblaCompass } from '../components/QiblaCompass';
import { FIXED_LAYOUT_STYLE } from '../theme/layout';
import { useSettings, type ReaderTrack } from '../theme/settings';
import { getCalendarDates, type CalendarDate } from '../utils/dates';

type Props = NativeStackScreenProps<RootStackParamList, 'Home'>;

function CalendarCard({ day, month }: Pick<CalendarDate, 'day' | 'month'>) {
  return (
    <View style={styles.dateCard}>
      <Text style={styles.dateDay}>{day}</Text>
      <Text style={styles.dateMonth}>{month}</Text>
    </View>
  );
}

export function HomeScreen({ navigation }: Props) {
  const { setActiveTrack } = useSettings();
  const [today, setToday] = useState(() => new Date());

  // Refresh the dates when a new day starts.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      const now = new Date();
      const nextDay = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      timer = setTimeout(() => {
        setToday(new Date());
        schedule();
      }, nextDay.getTime() - now.getTime() + 1000);
    };
    schedule();
    return () => clearTimeout(timer);
  }, []);

  const { gregorian, hijri } = getCalendarDates(today);

  // Open the reader on the track of the button; each track keeps its own position.
  const openReader = (track: ReaderTrack) => {
    setActiveTrack(track);
    navigation.navigate('Reader');
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.decorTop} />
      <View style={styles.decorBottom} />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <QiblaCompass />

        <View style={styles.dateRow}>
          <View style={styles.dateColumn}>
            <CalendarCard day={gregorian.day} month={gregorian.month} />
            <Text style={styles.dateYear}>{gregorian.year}</Text>
          </View>
          <View style={styles.logo}>
            <Text style={styles.logoGlyph}>ق</Text>
          </View>
          <View style={styles.dateColumn}>
            <CalendarCard day={hijri.day} month={hijri.month} />
            <Text style={styles.dateYear}>{hijri.year}</Text>
          </View>
        </View>

        <View style={styles.titleBlock}>
          <Text style={styles.title}>قارئ القرآن</Text>
          <Text style={styles.subtitle}>قراءة مريحة ومتدبرة</Text>
        </View>

        <View style={styles.buttons}>
          <AppButton label="إبدأ القراءة" variant="primary" onPress={() => openReader('main')} />
          <View style={styles.trackRow}>
            <AppButton
              label="التلاوة اليومية"
              variant="orange"
              fontSize={15}
              style={styles.trackButton}
              onPress={() => openReader('daily')}
            />
            <AppButton
              label="تلاوة الحفظ"
              variant="blue"
              fontSize={15}
              style={styles.trackButton}
              onPress={() => openReader('hifz')}
            />
          </View>
          <AppButton label="الإعدادات" variant="secondary" onPress={() => navigation.navigate('Settings')} />
          <AppButton label="خروج" variant="danger" onPress={() => { /* Exit: on Android can use BackHandler; placeholder for now */ }} />
        </View>

        <Text style={styles.version}>الإصدار 1.0</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: '#F6FAF7',
    ...FIXED_LAYOUT_STYLE,
  },
  scroll: {
    flex: 1,
  },
  decorTop: {
    position: 'absolute',
    width: 260,
    height: 260,
    borderRadius: 130,
    backgroundColor: '#DCEFE5',
    top: -60,
    right: -60,
    opacity: 0.7,
  },
  decorBottom: {
    position: 'absolute',
    width: 180,
    height: 180,
    borderRadius: 90,
    backgroundColor: '#E6F2EA',
    bottom: 40,
    left: -50,
    opacity: 0.9,
  },
  content: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    paddingVertical: 16,
    gap: 16,
  },
  dateRow: {
    width: '100%',
    maxWidth: 328,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  dateColumn: {
    alignItems: 'center',
    gap: 6,
  },
  dateCard: {
    width: 96,
    height: 96,
    borderRadius: 28,
    borderWidth: 2,
    borderColor: '#1F6F4A',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    gap: 2,
  },
  dateDay: {
    fontSize: 32,
    lineHeight: 38,
    color: '#183B2A',
    fontFamily: 'Cairo_700Bold',
  },
  dateMonth: {
    fontSize: 15,
    lineHeight: 20,
    color: '#1F6F4A',
    fontFamily: 'Cairo_600SemiBold',
    writingDirection: 'rtl',
    textAlign: 'center',
  },
  dateYear: {
    fontSize: 14,
    lineHeight: 20,
    color: '#183B2A',
    fontFamily: 'Cairo_600SemiBold',
  },
  logo: {
    width: 96,
    height: 96,
    borderRadius: 28,
    backgroundColor: '#1F6F4A',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
  logoGlyph: {
    fontSize: 44,
    color: '#F6FAF7',
    fontFamily: 'Cairo_700Bold',
    marginTop: -4,
  },
  titleBlock: {
    alignItems: 'center',
    gap: 8,
  },
  title: {
    fontSize: 36,
    color: '#183B2A',
    fontFamily: 'Cairo_700Bold',
    writingDirection: 'rtl',
  },
  subtitle: {
    fontSize: 15,
    color: '#6B8A78',
    fontFamily: 'Cairo_400Regular',
    writingDirection: 'rtl',
  },
  buttons: {
    marginTop: 12,
    gap: 12,
    alignItems: 'center',
  },
  trackRow: {
    width: 300,
    flexDirection: 'row',
    gap: 12,
  },
  trackButton: {
    width: 144,
  },
  version: {
    marginTop: 4,
    fontSize: 12,
    color: '#9AB3A5',
    fontFamily: 'Cairo_400Regular',
  },
});
