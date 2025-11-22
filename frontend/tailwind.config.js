/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,jsx,ts,tsx}"
  ],
  theme: {
    extend: {
      colors: {
        'bg-deep': '#020617',
        'bg-card': '#020617',
        'bg-card-soft': '#0b1120',
        'accent': '#38bdf8'
      },
      boxShadow: {
        'card': '0 24px 60px rgba(15,23,42,0.85)'
      },
      borderRadius: {
        '2xl': '1rem'
      }
    }
  },
  plugins: []
}
