import { definePreset } from '@primeuix/themes'
import Aura from '@primeuix/themes/aura'

/*
 * Thème CLU « Glass » : Aura + émeraude, avec des rayons plus généreux,
 * des boutons en capsule et des ombres plus douces (esprit macOS Tahoe /
 * iOS). Les matériaux translucides (flou, reflets) sont dans
 * assets/style/glass.css.
 */
const SHADOW_MENU = '0 2px 6px rgba(15, 23, 42, 0.06), 0 18px 44px -12px rgba(15, 23, 42, 0.26)'
const SHADOW_SHEET = '0 4px 14px rgba(15, 23, 42, 0.08), 0 32px 80px -18px rgba(15, 23, 42, 0.36)'

export const customTheme = definePreset(Aura, {
  primitive: {
    borderRadius: {
      none: '0',
      xs: '3px',
      sm: '6px',
      md: '9px',
      lg: '12px',
      xl: '18px',
    },
  },

  semantic: {
    primary: {
      50: '{emerald.50}',
      100: '{emerald.100}',
      200: '{emerald.200}',
      300: '{emerald.300}',
      400: '{emerald.400}',
      500: '{emerald.500}',
      600: '{emerald.600}',
      700: '{emerald.700}',
      800: '{emerald.800}',
      900: '{emerald.900}',
      950: '{emerald.950}',
    },

    list: {
      padding: '0.3rem',
      option: {
        borderRadius: '7px',
      },
    },

    navigation: {
      item: {
        borderRadius: '7px',
      },
    },

    overlay: {
      select: {
        borderRadius: '14px',
        shadow: SHADOW_MENU,
      },
      popover: {
        borderRadius: '16px',
        padding: '0.5rem',
        shadow: SHADOW_MENU,
      },
      modal: {
        borderRadius: '22px',
        padding: '1.35rem',
        shadow: SHADOW_SHEET,
      },
      navigation: {
        shadow: SHADOW_MENU,
      },
    },

    colorScheme: {
      light: {
        mask: {
          background: 'rgba(15, 23, 42, 0.24)',
        },
      },
      dark: {
        mask: {
          background: 'rgba(0, 0, 0, 0.52)',
        },
      },
    },
  },

  components: {
    button: {
      root: {
        borderRadius: '999px',
      },
    },
    togglebutton: {
      root: {
        borderRadius: '999px',
      },
      content: {
        borderRadius: '999px',
      },
    },
    selectbutton: {
      root: {
        borderRadius: '999px',
      },
    },
    popover: {
      root: {
        gutter: '8px',
      },
    },
    toast: {
      root: {
        borderRadius: '16px',
      },
    },
  },
})

