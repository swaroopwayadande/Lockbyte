/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Plus Jakarta Sans', 'Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      colors: {
        base: 'rgb(var(--lb-base) / <alpha-value>)',
        sidebar: 'rgb(var(--lb-sidebar) / <alpha-value>)',
        panel: 'rgb(var(--lb-panel) / <alpha-value>)',
        panel2: 'rgb(var(--lb-panel2) / <alpha-value>)',
        line: 'rgb(var(--lb-line) / <alpha-value>)',
        muted: 'rgb(var(--lb-muted) / <alpha-value>)',
        accent: {
          DEFAULT: 'rgb(var(--lb-accent) / <alpha-value>)',
          soft: 'rgb(var(--lb-accent-soft) / <alpha-value>)',
        },
      },
      boxShadow: {
        card: '0 1px 2px rgba(18, 32, 26, .04), 0 12px 30px -22px rgba(18, 32, 26, .22)',
        soft: '0 2px 8px rgba(18, 32, 26, .06)',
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
