/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./App.{js,jsx,ts,tsx}", "./src/**/*.{js,jsx,ts,tsx}"],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#F6FAF7',
          100: '#EEF6F1',
          200: '#DCEFE5',
          500: '#1F6F4A',
          700: '#1F3D2B',
          900: '#183B2A',
        },
        muted: '#6B8A78',
        danger: '#8A5A5A',
      },
      fontFamily: {
        cairo: ['Cairo_400Regular'],
        'cairo-medium': ['Cairo_500Medium'],
        'cairo-semibold': ['Cairo_600SemiBold'],
        'cairo-bold': ['Cairo_700Bold'],
      },
    },
  },
  plugins: [],
};
