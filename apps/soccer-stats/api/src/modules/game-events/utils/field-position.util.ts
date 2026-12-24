/**
 * Sentinel position stored on events that put a player on the field when the
 * team has position tracking disabled. On-field status is derived elsewhere
 * (e.g. LineupService.getGameRoster) from `position != null`, so an on-field
 * player still needs a non-null position even though no real position code
 * applies. Must match the frontend's FIELD_SENTINEL_POSITION
 * (lineup-panel/types.ts), which uses this same convention for pre-game and
 * halftime field placements.
 */
export const NON_TRACKED_FIELD_POSITION = 'FIELD';
