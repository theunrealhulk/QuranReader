import React from 'react';
import { Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';

// Shared header geometry so the back button sits in the exact same position
// on Settings as on the Reader screen (screen 2).
export const headerStyles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 6,
    paddingVertical: 8,
    backgroundColor: '#F6FAF7',
    borderBottomWidth: 1,
    borderBottomColor: '#E3ECE7',
  },
  backBtn: {
    flex: 0,
    width: 40,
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
  backIcon: {
    fontSize: 24,
    color: '#1F3D2B',
    marginTop: -2,
  },
});

type Props = {
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
};

export function BackButton({ onPress, style }: Props) {
  return (
    <Pressable onPress={onPress} style={[headerStyles.backBtn, style]} hitSlop={8}>
      <Text style={headerStyles.backIcon}>→</Text>
    </Pressable>
  );
}
