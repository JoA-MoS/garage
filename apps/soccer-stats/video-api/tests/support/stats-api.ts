/**
 * The stats API's own test helpers, so that film access is tested against the
 * real thing. A target that uses them needs `soccer-stats-api:build` first.
 */
/* eslint-disable @nx/enforce-module-boundaries -- no library holds these */
export {
  startStatsApi,
  type StatsApi,
} from '../../../api/tests/support/api-under-test';
export { normalize } from '../../../api/tests/support/served-schema';
export { startFakeSignIn } from '../../../api/tests/support/fake-sign-in';
export {
  addGame,
  addMember,
  addTeam,
  addUser,
} from '../../../api/tests/support/test-data';
