import React from 'react';
import { Pressable, Text, ViewStyle, StyleSheet } from 'react-native';

type Variant = 'primary' | 'secondary' | 'danger' | 'orange' | 'blue';

type Props = {
  label: string;
  onPress?: () => void;
  variant?: Variant;
  style?: ViewStyle;
  fontSize?: number;
};

export function AppButton({ label, onPress, variant = 'primary', style, fontSize = 20 }: Props) {
  const v = stylesByVariant[variant];
  const raised = variant === 'primary' || variant === 'orange' || variant === 'blue';
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: v.bg, borderColor: v.border },
        raised ? styles.primaryShadow : null,
        pressed ? { opacity: 0.8 } : null,
        style,
      ]}
    >
      <Text style={[styles.label, { color: v.text, fontFamily: v.font, fontSize }]}>{label}</Text>
    </Pressable>
  );
}

const stylesByVariant: Record<Variant, { bg: string; border: string; text: string; font: string }> = {
  primary: { bg: '#1F6F4A', border: '#1F6F4A', text: '#FFFFFF', font: 'Cairo_700Bold' },
  secondary: { bg: '#FFFFFF', border: '#CFE0D6', text: '#1F6F4A', font: 'Cairo_600SemiBold' },
  danger: { bg: '#F3F7F5', border: '#E8DCDC', text: '#8A5A5A', font: 'Cairo_500Medium' },
  orange: { bg: '#E07B2A', border: '#E07B2A', text: '#FFFFFF', font: 'Cairo_700Bold' },
  blue: { bg: '#2F6FB5', border: '#2F6FB5', text: '#FFFFFF', font: 'Cairo_700Bold' },
};

const styles = StyleSheet.create({
  button: {
    width: 300,
    height: 56,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryShadow: {
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  label: {
    fontSize: 20,
    writingDirection: 'rtl',
    textAlign: 'center',
  },
});
