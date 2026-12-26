// The UI is authored with LTR flex layout and explicit RTL text
// (`writingDirection: 'rtl'`). Applied on every screen root (and modal root)
// so the current layout stays identical regardless of device system language,
// including on the first launch before native I18nManager settings take effect.
export const FIXED_LAYOUT_STYLE = { direction: 'ltr' } as const;
