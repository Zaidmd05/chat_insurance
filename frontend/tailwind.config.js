export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["Aptos", "ui-sans-serif", "system-ui", "sans-serif"],
      },
      colors: {
        ink: "#13272a",
        fern: "#0d5c63",
        rust: "#b9472f",
        paper: "#fbf8f0",
        line: "#d8d2c3",
      },
    },
  },
  plugins: [],
};
