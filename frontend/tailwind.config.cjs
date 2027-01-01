// Every colour comes from src/look/tokens.css. A class like bg-acc/20 mixes the token with nothing, so it works in all three themes.
const token = (name) => `color-mix(in srgb, var(--${name}) calc(<alpha-value> * 100%), transparent)`;
const round = (px) => `calc(${px}px * var(--round))`;

module.exports = {
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ...Object.fromEntries(['side', 'main', 'raise', 'hover', 'pick', 'ink', 'soft', 'acc', 'on', 'alert', 'good', 'warn', 'mind', 'knob'].map((name) => [name, token(name)])),
        line: 'var(--line)',
      },
      fontFamily: { sans: 'var(--ui)', show: 'var(--show)', mono: 'var(--mono)' },
      fontSize: { xs: ['13px', '1.45'], sm: ['14px', '1.5'], base: ['15px', '1.55'], lg: ['17px', '1.5'], xl: ['20px', '1.35'], '2xl': ['24px', '1.3'] },
      borderRadius: { DEFAULT: round(6), sm: round(4), md: round(8), lg: round(10), xl: round(14), '2xl': round(16), '3xl': round(22) },
      boxShadow: { lg: 'var(--shade)', xl: 'var(--shade)', '2xl': 'var(--shade)' },
      transitionTimingFunction: { spring: 'var(--spring)', out: 'var(--out)' },
    },
  },
  plugins: [require('@tailwindcss/typography')],
};
