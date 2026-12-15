/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      borderRadius: { tag: '0px' },
      colors: {
        ink: '#3f3f3f',
        brand: '#f9c405',
        cream: '#ffffff',
        sitecream: '#f5f1e8',
        paper: '#ffffff',
        studio: '#dfdfdd',
        sand: '#cebb8f',
        ochre: '#a07a02',
        tape: '#cebb8f',
        rule: '#e4e3e1',
        line: '#d6d5d5',
      },
      fontFamily: {
        sans: ['Jost', 'Futura', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        serif: ['"Bodoni Moda"', 'Didot', 'Georgia', 'serif'],
      },
    },
  },
  plugins: [],
};
