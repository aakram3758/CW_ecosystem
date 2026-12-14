import type { ConfigContext, ExpoConfig } from 'expo/config';

// `google-services.json` (Firebase, for Android push) stays out of the public repo: EAS builds get it from the
// GOOGLE_SERVICES_JSON file variable, and a local build reads it from this folder. Everything else is app.json.
export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: config.name!,
  slug: config.slug!,
  android: { ...config.android, googleServicesFile: process.env.GOOGLE_SERVICES_JSON ?? './google-services.json' },
});
