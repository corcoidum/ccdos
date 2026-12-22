import { resolve } from "node:path";
import { defineConfig } from "vite";

// 공개 사이트(index.html)와 소유자 전용 오피스(office.html, ADR-0014)를 서로 다른 entry로 묶는다.
// 오피스 코드는 공개 첫 화면 번들에 들어가지 않는다.
export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, "index.html"),
        office: resolve(__dirname, "office.html"),
      },
    },
  },
});
