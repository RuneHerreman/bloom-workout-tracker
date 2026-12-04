/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  test: {
    // Unit tests live next to the code; e2e/ is Playwright's (npm run e2e).
    include: ['src/**/*.test.{ts,tsx}'],
  },
})
