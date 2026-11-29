// Metro config of the Expo app (kept in prj/, copied to mobile/ by prj:sync).
//
// The board of user_draft (components/user_draft/custom/fields/Layout.tsx) plays with the Web's
// own pure puzzle modules (../lib/puzzle: layout format, placement rules, simulation) and reads
// its texts from ../messages, so both apps play the same game. Metro only bundles files under the
// project root unless told otherwise, so those two folders are added here.
/* eslint-disable @typescript-eslint/no-require-imports */
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
config.watchFolders = [
  ...(config.watchFolders ?? []),
  path.resolve(__dirname, '../lib/puzzle'),
  path.resolve(__dirname, '../messages'),
];

module.exports = config;
