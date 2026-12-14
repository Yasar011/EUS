/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      borderRadius: { tag: '0px' },
      colors: {
        ink: '#3f3f3f',
        cream: '#f5f1e8',
        paper: '#faf8f3',
        studio: '#dfdfdd',
        sand: '#cebb8f',
        ochre: '#a07a02',
        tape: '#cebb8f',
        rule: '#d6d5d5',
      },
      fontFamily: {
        sans: ['Muli', 'Mulish', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        serif: ['"Cormorant Garamond"', 'Georgia', 'serif'],
      },
    },
  },
  plugins: [],
};
