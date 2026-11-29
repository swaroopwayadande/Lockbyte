/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      colors: {
        base: '#090d14',
        sidebar: '#0c121c',
        panel: '#101925',
        panel2: '#131e2c',
        line: '#1e2b3c',
        muted: '#8293a8',
        accent: {
          DEFAULT: '#38bdf8',
          soft: '#0c4a6e',
        },
        danger: '#f87171',
        warn: '#fbbf24',
        ok: '#34d399',
      },
      boxShadow: {
        card: '0 1px 2px rgba(0,0,0,.35), 0 8px 24px -16px rgba(0,0,0,.6)',
      },
      keyframes: {
        'fade-in': { from: { opacity: '0', transform: 'translateY(4px)' }, to: { opacity: '1', transform: 'none' } },
        'slide-up': { from: { opacity: '0', transform: 'translateY(12px)' }, to: { opacity: '1', transform: 'none' } },
        shimmer: { '100%': { transform: 'translateX(100%)' } },
      },
      animation: {
        'fade-in': 'fade-in .2s ease-out',
        'slide-up': 'slide-up .25s ease-out',
      },
    },
  },
  plugins: [],
};
