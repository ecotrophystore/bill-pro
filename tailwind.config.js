/** @type {import('tailwindcss').Config} */
export default {
  // Bill Pro has one (light) theme. Without this, the Mac's dark mode switched
  // on stray `dark:` styles and turned parts of pages grey and unreadable.
  darkMode: 'class',
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        surface: {
          DEFAULT: '#F3E9DD',
          hover: '#EADCCB',
        },
        // Pipeline board: cards sit on "paper", columns are a slightly deeper "well" of the sand surface
        paper: '#FBF7F1',
        well: '#EDE3D6',
        ink: '#1F2E2D',
        primary: {
          DEFAULT: '#006766',
          dark: '#004D40',
          light: '#CFE6E3',
        },
        secondary: '#607C7B',
        tertiary: '#894C2D',
        success: '#2E7D32',
        // Agent workspace: the dark control-room panel and its status lights
        night: { DEFAULT: '#141C1D', raised: '#1E2829', text: '#DCE7E5', soft: '#C7D5D3', muted: '#9FB3B1' },
        signal: { live: '#5FD3C6', wait: '#F5B547', stuck: '#F07A6A' },
        warning: {
          DEFAULT: '#F59E0B',
          light: '#FDE7C2',
          dark: '#92400E',
        },
        error: {
          DEFAULT: '#D32F2F',
          light: '#F8D3D3',
          dark: '#8E1C1C',
        },
        shadow: {
          light: '#FFFFFF',
          dark: '#D1C4B2',
          darker: '#E2D9CD'
        }
      },
      fontFamily: {
        sans: ['Manrope', 'sans-serif'],
      },
      borderRadius: {
        input: '8px',
        card: '16px',
        btn: '24px',
      },
      boxShadow: {
        'neo-raised': '6px 6px 12px #D1C4B2, -6px -6px 12px #FFFFFF',
        'neo-hover': '8px 8px 16px #D1C4B2, -8px -8px 16px #FFFFFF',
        'neo-pressed': 'inset 4px 4px 8px #D1C4B2, inset -4px -4px 8px #FFFFFF',
        'neo-inset': 'inset 4px 4px 8px #d1c4b2, inset -4px -4px 8px #ffffff',
        'neo-surface': '2px 2px 5px #D1C4B2, -2px -2px 5px #FFFFFF',
        // Flat card lift: hairline ring + two soft depths (warm-tinted)
        card: '0 0 0 1px rgba(96,72,48,0.08), 0 1px 2px -1px rgba(96,72,48,0.08), 0 2px 4px rgba(96,72,48,0.04)',
        'card-hover': '0 0 0 1px rgba(0,103,102,0.25), 0 2px 4px -1px rgba(96,72,48,0.10), 0 6px 12px rgba(96,72,48,0.06)',
        panel: '-12px 0 32px rgba(60,44,28,0.12), 0 0 0 1px rgba(96,72,48,0.08)',
      }
    },
  },
  plugins: [],
}
