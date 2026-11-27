/** @type {import('tailwindcss').Config} */
export default {
  content: ['./src/**/*.{ts,tsx,html}', './popup.html'],
  theme: {
    extend: {
      colors: {
        surface: {
          DEFAULT: 'rgb(var(--morph-panel) / <alpha-value>)',
          elevated: 'rgb(var(--morph-bg) / <alpha-value>)',
          input: 'rgb(var(--morph-input) / <alpha-value>)',
          hover: 'rgb(var(--morph-hover) / <alpha-value>)',
          border: 'rgb(var(--morph-border) / <alpha-value>)',
        },
        ink: {
          DEFAULT: 'rgb(var(--morph-text) / <alpha-value>)',
          muted: 'rgb(var(--morph-muted) / <alpha-value>)',
          subtle: 'rgb(var(--morph-subtle) / <alpha-value>)',
        },
        figma: {
          blue: '#0d99ff',
          blueHover: '#007be5',
          violet: '#9747ff',
          red: '#f24822',
          green: '#14ae5c',
        },
        accent: {
          DEFAULT: '#0d99ff',
          hover: '#007be5',
          soft: 'rgba(13, 153, 255, 0.16)',
        },
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
    },
  },
  plugins: [],
};
