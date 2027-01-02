// Every migration, oldest first. Add each new one here: webpack bundles only
// what is imported.
import { InitialSchema1798523358924 } from './1798523358924-InitialSchema';
import { SettingsVersion1798550000000 } from './1798550000000-SettingsVersion';
import { AskAgain1798800000000 } from './1798800000000-AskAgain';
import { StepPictures1798900000000 } from './1798900000000-StepPictures';
import { Venues1799000000000 } from './1799000000000-Venues';

export const migrations = [
  InitialSchema1798523358924,
  SettingsVersion1798550000000,
  AskAgain1798800000000,
  StepPictures1798900000000,
  Venues1799000000000,
];
