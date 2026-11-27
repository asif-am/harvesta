import type { CapacitorConfig } from '@capacitor/cli';

const httpScheme = process.env.CAPACITOR_HTTP_SCHEME === 'http' ? 'http' : 'https';

const config: CapacitorConfig = {
  appId: 'in.harvesta.app',
  appName: 'Harvesta',
  webDir: 'dist',
  server: {
    androidScheme: httpScheme,
  },
  android: {
    allowMixedContent: httpScheme === 'http',
  },
};

export default config;
