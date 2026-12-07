/** When true, every route shows the coming-soon page (set via VITE_COMING_SOON). */
export const isComingSoonEnabled = import.meta.env.VITE_COMING_SOON === 'true'

/** Premium fly-to-bag add-to-cart animation (cards + PDP). */
export const isTactileCartEnabled = import.meta.env.VITE_ENABLE_TACTILE_CART === 'true'

/** Homepage “The Rail” hangers section. */
export const isTheRailEnabled = import.meta.env.VITE_ENABLE_THE_RAIL === 'true'

/** Homepage “Shop the Look” section. */
export const isShopTheLookEnabled = import.meta.env.VITE_ENABLE_SHOP_THE_LOOK === 'true'

/** Desktop custom mouse pointer (replaces system arrow). On unless set to false. */
export const isCustomCursorEnabled = import.meta.env.VITE_ENABLE_CUSTOM_CURSOR !== 'false'
