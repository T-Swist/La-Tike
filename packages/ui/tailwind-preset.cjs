/**
 * Tailwind preset shared by apps/web and apps/portal. Import
 * "@latike/ui/styles/tokens.css" once in each app's global CSS, then add this
 * file to `presets` and "../../packages/ui/src/**\/*.{ts,tsx}" to `content`.
 */
const token = (name) => `rgb(var(--lt-${name}) / <alpha-value>)`;

/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        primary: {
          DEFAULT: token('primary'),
          light: token('primary-light'),
          dark: token('primary-dark'),
          foreground: token('primary-foreground'),
          text: token('primary-text'),
        },
        navy: {
          DEFAULT: token('navy'),
          foreground: token('navy-foreground'),
        },
        background: token('background'),
        surface: token('surface'),
        card: token('card'),
        foreground: {
          DEFAULT: token('foreground'),
          secondary: token('foreground-secondary'),
          muted: token('foreground-muted'),
        },
        border: token('border'),
        input: token('input'),
        success: token('success'),
        error: token('error'),
        warning: token('warning'),
        info: token('info'),
      },
      fontFamily: {
        // Set by next/font in each app (Space Grotesk for display, Inter for body).
        display: ['var(--font-display)', 'system-ui', 'sans-serif'],
        sans: ['var(--font-body)', 'system-ui', 'sans-serif'],
      },
      borderRadius: {
        card: '0.75rem',
      },
    },
  },
};
