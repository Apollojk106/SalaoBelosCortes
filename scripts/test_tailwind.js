const tailwindcss = require('tailwindcss');
const postcss = require('postcss');
const fs = require('fs');

const config = {
  content: [],
  safelist: [
    "lg:col-span-5",
    "lg:col-span-6",
    "lg:col-span-7",
    "object-[50%_20%]",
    "object-[50%_22%]",
    "rotate-180",
    "h-[380px]",
    "h-[420px]",
  ],
  theme: {
    extend: {}
  },
  plugins: [],
};

const css = `@tailwind base; @tailwind components; @tailwind utilities;`;

postcss([tailwindcss(config)])
  .process(css, { from: undefined })
  .then(result => {
    console.log('object-[50%_20%]:', result.css.includes('object-[50%_20%]'));
    console.log('h-[380px]:', result.css.includes('h-[380px]'));
    console.log('lg:col-span-6:', result.css.includes('lg:col-span-6'));
    const matches = result.css.match(/object-\[[^\]]+\]/g);
    console.log('object matches:', matches);
    const matches2 = result.css.match(/h-\[[^\]]+\]/g);
    console.log('h matches:', matches2);
  });
