/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: { extend: {
    colors: { leaf: { DEFAULT: '#166534', dark: '#14532d' }, secondary: '#DCFCE7', page: '#F8FAF8', wash: '#F3F7F3', line: '#E0E8E0', ink: '#17251B', muted: '#68756B' },
    boxShadow: { soft: '0 2px 10px rgba(25, 55, 32, 0.045)' },
    fontFamily: { sans: ['Inter', 'Noto Sans Devanagari', 'sans-serif'] },
  } },
  plugins: [],
};
