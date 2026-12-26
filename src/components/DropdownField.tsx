import React, { useState } from 'react';
import { View, Text, Pressable, Modal, FlatList, StyleSheet } from 'react-native';

type Props = {
  label: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
  width?: number;
  compact?: boolean;
};

export function DropdownField({ label, value, options, onChange, width = 100, compact = false }: Props) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        style={[styles.field, { width, height: compact ? 42 : 46 }]}
      >
        <Text style={styles.chevron}>▾</Text>
        <View style={styles.textWrap}>
          <Text style={styles.label} numberOfLines={1}>{label}</Text>
          <Text style={styles.value} numberOfLines={1}>{value}</Text>
        </View>
      </Pressable>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)}>
          <View style={styles.sheet}>
            <Text style={styles.sheetTitle}>{label}</Text>
            <FlatList
              data={options}
              keyExtractor={(item) => item}
              style={{ maxHeight: 360 }}
              renderItem={({ item }) => {
                const selected = item === value;
                return (
                  <Pressable
                    onPress={() => {
                      onChange(item);
                      setOpen(false);
                    }}
                    style={[styles.option, selected && styles.optionSelected]}
                  >
                    <Text style={[styles.optionText, selected && styles.optionTextSelected]}>{item}</Text>
                  </Pressable>
                );
              }}
            />
          </View>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  field: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D7E5DB',
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
  },
  chevron: { color: '#5A7A68', fontSize: 12 },
  textWrap: { flex: 1, alignItems: 'flex-end', paddingRight: 2 },
  label: { color: '#6B8A78', fontSize: 9, fontFamily: 'Cairo_400Regular' },
  value: { color: '#1F3D2B', fontSize: 11, fontFamily: 'Cairo_600SemiBold' },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.25)',
    justifyContent: 'center',
    padding: 24,
  },
  sheet: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E6EFE9',
  },
  sheetTitle: {
    fontSize: 18,
    color: '#183B2A',
    textAlign: 'center',
    marginBottom: 12,
    fontFamily: 'Cairo_700Bold',
  },
  option: { paddingVertical: 12, paddingHorizontal: 10, borderRadius: 10 },
  optionSelected: { backgroundColor: '#EEF6F1' },
  optionText: { fontSize: 16, color: '#1F3D2B', textAlign: 'right', fontFamily: 'Cairo_400Regular' },
  optionTextSelected: { color: '#1F6F4A', fontFamily: 'Cairo_700Bold' },
});
