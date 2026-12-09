import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.salihkrhans.pixeldragracer',
  appName: 'Pixel Drag Racer',
  webDir: 'dist',
  server: {
    // Use HTTP scheme so LAN/Hotspot WebSocket (ws://192.168.x.x:3001/ws) works without Mixed Content blocks
    androidScheme: 'http',
    cleartext: true,
  },
  android: {
    allowMixedContent: true,
    backgroundColor: '#0a0c10',
  },
};

export default config;
