// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    // public/scan/v1 is grotendeels kant en klaar van anderen (zie LICENTIES.md daar).
    ignores: ['dist/*', 'public/scan/v1/*'],
  },
]);
