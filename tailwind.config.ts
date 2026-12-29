import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: { DEFAULT: "#09090B", soft: "#18181B" },
        paper: "#FAFAFA",
        line: "#E5E7EB",
        muted: "#71717A",
        accent: { DEFAULT: "#2563EB", soft: "#EFF6FF", hover: "#1D4ED8" },
      },
      fontFamily: {
        sans: ["var(--font-sans)", "ui-sans-serif", "system-ui", "-apple-system", "Segoe UI", "Arial", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "SFMono-Regular", "Menlo", "Consolas", "monospace"],
      },
      letterSpacing: {
        tightest: "-0.03em",
      },
      boxShadow: {
        pop: "0 12px 32px -16px rgba(9, 9, 11, 0.24)",
      },
    },
  },
  plugins: [],
};

export default config;
