/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_B2B_API_URL?: string
  readonly VITE_COMING_SOON?: string
  readonly VITE_ENABLE_TACTILE_CART?: string
  readonly VITE_ENABLE_THE_RAIL?: string
  readonly VITE_ENABLE_SHOP_THE_LOOK?: string
  readonly VITE_ENABLE_CUSTOM_CURSOR?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
