# Quran Reader (Expo + React Native + TypeScript + NativeWind)

Mobile Quran reader app (Arabic UI) based on the Figma design.

## Screens
- **Home**: Start reading, settings, exit
- **Reader**: Back button + Surah/Juz/Hizb/Thomn dropdowns (same header row, RTL order) and Quran text area
- **Settings**: Font type/size, saved ranges, reciter/audio source options

## Stack
- Expo SDK 58 (React Native)
- TypeScript
- NativeWind (Tailwind CSS for RN)
- React Navigation (native stack)
- Cairo Google Font (Arabic-friendly)

## Run
```bash
npm install
npx expo start
```

Then open on Android/iOS simulator or Expo Go (SDK 58).

## Notes
- Quran text is currently sample/demo content (Al-Fatiha sample + placeholder for other surahs). Hook `src/data/quran.ts` to your full Quran dataset/source (e.g. local JSON/assets derived from `quran-warsh-word`).
- Local `.ttf` font files in this folder can be used later via `expo-font` if you prefer bundled fonts over Google Fonts.
