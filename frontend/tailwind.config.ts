import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/lib/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          50: "#f0fdf4",
          100: "#dcfce7",
          200: "#bbf7d0",
          300: "#86efac",
          400: "#4ade80",
          500: "#22c55e",
          600: "#16a34a",
          700: "#15803d",
          800: "#166534",
          900: "#14532d",
          950: "#052e16",
        },
        avalanche: {
          red: "#E84142",
          dark: "#1A1A24",
          gray: "#313145",
        },
        // Semantic Claim Status Colors
        status: {
          none: {
            bg: "#f1f5f9",
            text: "#475569",
            border: "#cbd5e1",
          },
          submitted: {
            bg: "#eff6ff",
            text: "#1d4ed8",
            border: "#bfdbfe",
          },
          review: {
            bg: "#fffbeb",
            text: "#b45309",
            border: "#fde68a",
          },
          approved: {
            bg: "#ecfdf5",
            text: "#047857",
            border: "#a7f3d0",
          },
          rejected: {
            bg: "#fff1f2",
            text: "#be123c",
            border: "#fecdd3",
          },
          escalated: {
            bg: "#faf5ff",
            text: "#7e22ce",
            border: "#e9d5ff",
          },
        },
        // Semantic Fraud Risk Colors
        risk: {
          low: {
            bg: "#ecfdf5",
            text: "#047857",
            border: "#a7f3d0",
          },
          medium: {
            bg: "#fffbeb",
            text: "#b45309",
            border: "#fde68a",
          },
          high: {
            bg: "#fff7ed",
            text: "#c2410c",
            border: "#fed7aa",
          },
          critical: {
            bg: "#fef2f2",
            text: "#b91c1c",
            border: "#fecaca",
          },
        },
      },
      fontFamily: {
        sans: ["var(--font-inter)", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "monospace"],
        urdu: ["var(--font-nastaliq)", "Noto Nastaliq Urdu", "Arial", "sans-serif"],
      },
      borderRadius: {
        lg: "0.5rem",
        md: "0.375rem",
        sm: "0.25rem",
      },
    },
  },
  plugins: [],
};

export default config;
