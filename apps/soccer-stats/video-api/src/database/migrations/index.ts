// Every migration, oldest first. Add each new one here: webpack bundles only
// what is imported.
import { InitialSchema1798523358924 } from './1798523358924-InitialSchema';
import { SettingsVersion1798550000000 } from './1798550000000-SettingsVersion';
import { AskAgain1798800000000 } from './1798800000000-AskAgain';

export const migrations = [
  InitialSchema1798523358924,
  SettingsVersion1798550000000,
  AskAgain1798800000000,
];
