import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { useAdhan } from '../theme/adhan';
import { formatTimeLeft, nextPrayer, nextPrayerIndex } from '../utils/prayerTimes';

export function PrayerTimes() {
  const { times, now, failed, toggles, togglePrayer, retry } = useAdhan();
  const items = times ?? [];
  const displayItems = items.length > 0 ? items : [];
  const empty = displayItems.length === 0;
  const next = times ? nextPrayerIndex(times, now) : -1;
  const activeIndex = next;

  // Fall back to empty placeholders while loading.
  const shown = empty
    ? Array.from({ length: 5 }, (_, i) => ({
        name: ['الفجر', 'الظهر', 'العصر', 'المغرب', 'العشاء'][i],
        time: '--:--',
        minutes: null,
      }))
    : displayItems;

  return (
    <View style={styles.container} accessibilityLabel="مواقيت الصلاة">
      <View style={styles.row}>
        {shown.map((item, index) => {
          const enabled = toggles[item.name] !== false;
          const highlighted = index === activeIndex;
          return (
            <Pressable
              key={item.name}
              onPress={() => togglePrayer(item.name)}
              style={[styles.card, highlighted && styles.cardActive]}
              accessibilityRole="togglebutton"
              accessibilityState={{ checked: enabled }}
              accessibilityLabel={`${item.name} ${item.time} ${enabled ? 'الأذان مفعل' : 'الأذان معطل'}`}
            >
              {enabled ? <Text style={styles.speaker}>🔊</Text> : null}
              <Text style={[styles.name, highlighted && styles.textActive]}>{item.name}</Text>
              <Text style={[styles.time, highlighted && styles.textActive]}>{item.time}</Text>
            </Pressable>
          );
        })}
      </View>
      {failed ? (
        <Pressable onPress={retry} accessibilityRole="button">
          <Text style={styles.remaining}>تعذر تحميل المواقيت، اضغط لإعادة المحاولة</Text>
        </Pressable>
      ) : times ? (
        <Text style={styles.remaining}>
          {(() => {
            const n = nextPrayer(times, now);
            if (!n || times[n.index].minutes === null) return '';
            return formatTimeLeft(times[n.index].name, n.minutesLeft);
          })()}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { width: '100%', maxWidth: 344, alignItems: 'center', gap: 8 },
  row: { width: '100%', flexDirection: 'row', alignItems: 'stretch', gap: 4 },
  card: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: '#1F6F4A',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 24,
    paddingBottom: 8,
    gap: 2,
  },
  cardActive: { backgroundColor: '#1F6F4A', borderColor: '#1F6F4A' },
  speaker: { position: 'absolute', top: 1, right: 2, fontSize: 22, lineHeight: 24 },
  name: { fontSize: 18, lineHeight: 26, color: '#1F6F4A', fontFamily: 'Cairo_600SemiBold', writingDirection: 'rtl', textAlign: 'center' },
  time: { fontSize: 24, lineHeight: 31, color: '#183B2A', fontFamily: 'Cairo_700Bold' },
  textActive: { color: '#F6FAF7' },
  remaining: { fontSize: 20, lineHeight: 31, color: '#1F6F4A', fontFamily: 'Cairo_600SemiBold', writingDirection: 'rtl', textAlign: 'center' },
});
