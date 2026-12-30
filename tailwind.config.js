/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ['selector', '[data-theme="dark"]'],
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
          // Stitch Material 3 tonal container ladder
          'sc-lowest': 'rgb(var(--morph-sc-lowest) / <alpha-value>)',
          'sc-low': 'rgb(var(--morph-sc-low) / <alpha-value>)',
          sc: 'rgb(var(--morph-sc) / <alpha-value>)',
          'sc-high': 'rgb(var(--morph-sc-high) / <alpha-value>)',
          'sc-highest': 'rgb(var(--morph-sc-highest) / <alpha-value>)',
        },
        outline: {
          DEFAULT: 'rgb(var(--morph-outline) / <alpha-value>)',
          variant: 'rgb(var(--morph-outline-variant) / <alpha-value>)',
        },
        ink: {
          DEFAULT: 'rgb(var(--morph-text) / <alpha-value>)',
          muted: 'rgb(var(--morph-muted) / <alpha-value>)',
          subtle: 'rgb(var(--morph-subtle) / <alpha-value>)',
        },
        primary: {
          DEFAULT: 'rgb(var(--morph-primary) / <alpha-value>)',
          hover: 'rgb(var(--morph-primary-hover) / <alpha-value>)',
          container: 'rgb(var(--morph-primary-container) / <alpha-value>)',
          'on-container': 'rgb(var(--morph-on-primary-container) / <alpha-value>)',
        },
        figma: {
          blue: '#2563eb',
          blueHover: '#1d4ed8',
          violet: '#8b5cf6',
          red: '#ef4444',
          green: '#10b981',
        },
        accent: {
          DEFAULT: 'rgb(var(--morph-primary) / <alpha-value>)',
          hover: 'rgb(var(--morph-primary-hover) / <alpha-value>)',
          soft: 'rgb(var(--morph-primary-container) / 0.22)',
        },
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'ui-sans-serif', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
    },
  },
  plugins: [],
};
