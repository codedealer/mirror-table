import { defineVuesticConfig } from 'vuestic-ui';

const config = {
  colors: {
    currentPresetName: 'dark',
    presets: {
      dark: {
        'primary': '#FA45AB',
        'secondary': '#2DE8FA',
        'tertiary': '#7a8491',
        'primary-dark': '#AD1F70',
        'secondary-dark': '#28A2AD',
        'danger-dark': '#6f160e',
      },
    },
  },
  components: {
    // Match the canvas window stack in assets/styles.scss.
    VaModal: { zIndex: 170 },
    // A bare button must not fall back to Vuestic's bright primary fill.
    VaButton: { preset: 'primary' },
    presets: {
      VaButton: {
        primary: {
          color: 'primary-dark',
          backgroundOpacity: 1,
          hoverBehavior: 'mask',
          hoverOpacity: 0.15,
          pressedBehavior: 'mask',
          pressedOpacity: 0.13,
        },
        // Dashboard Sign Out: tinted surface, not a solid teal fill.
        secondary: {
          color: 'secondary-dark',
          backgroundOpacity: 0.1,
          hoverBehavior: 'opacity',
          hoverOpacity: 0.07,
          pressedBehavior: 'opacity',
          pressedOpacity: 0.13,
        },
        outlined: {
          backgroundOpacity: 0,
          borderColor: 'primary',
          hoverMaskColor: 'primary',
          pressedMaskColor: 'primary',
          pressedOpacity: 0.3,
        },
      },
    },
  },
} as const;

// The compiler's generated Vuestic module augmentation imports this type back.
const vuesticConfig: typeof config = defineVuesticConfig(config);
export default vuesticConfig;
