import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#fff8f1',
          100: '#feecdc',
          200: '#fcd9bd',
          500: '#ea580c',
          600: '#c2410c',
          700: '#9a3412',
          900: '#431407',
        },
      },
    },
  },
  plugins: [],
};

export default config;
