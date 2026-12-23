import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        // YORU backgrounds
        "yoru-bg": "#0a0a0f",
        "yoru-surface": "#13131a",
        // YORU pink accents
        "yoru-pink": "#e91e8c",
        "yoru-pink-light": "#ff6bb5",
        // YORU violet accents
        "yoru-violet": "#7c3aed",
        "yoru-violet-light": "#a78bfa",
      },
      backgroundColor: {
        DEFAULT: "#0a0a0f",
      },
    },
  },
  plugins: [],
};
export default config;
