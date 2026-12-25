// Vite reads these; TypeScript only needs to know that they exist.
declare module '*.css'
interface ImportMeta {
  readonly env: { readonly PROD: boolean }
}
