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
    presets: {
      VaButton: {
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
};

// The compiler's generated Vuestic module augmentation imports this type back.
const vuesticConfig: typeof config = defineVuesticConfig(config);
export default vuesticConfig;
