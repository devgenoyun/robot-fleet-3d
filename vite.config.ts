import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// GitHub Pages 는 /<리포 이름>/ 아래에서 서빙된다
export default defineConfig({
  base: process.env.PAGES_BASE ?? '/',
  plugins: [react()],
})
