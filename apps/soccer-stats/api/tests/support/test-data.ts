import type { StatsApi } from './api-under-test';

type Database = StatsApi['pool'];

async function insert(
  pool: Database,
  table: string,
  row: Record<string, unknown>,
): Promise<string> {
  const columns = Object.keys(row).map((column) => `"${column}"`);
  const values = columns.map((_, index) => `$${index + 1}`);
  const { rows } = await pool.query(
    `INSERT INTO ${table} (${columns}) VALUES (${values}) RETURNING id`,
    Object.values(row),
  );
  return rows[0].id;
}

/** Returns the user's id. Sign in with `tokenFor(clerkId)`. */
export const addUser = (pool: Database, clerkId: string) =>
  insert(pool, 'users', { clerkId, firstName: clerkId, lastName: 'Test' });

export const addTeam = (pool: Database, name: string) =>
  insert(pool, 'teams', { name });

/** Returns the membership's id. */
export async function addMember(
  pool: Database,
  teamId: string,
  userId: string,
  { role, isActive = true }: { role?: string; isActive?: boolean },
): Promise<string> {
  const id = await insert(pool, 'team_members', { teamId, userId, isActive });
  if (role) await insert(pool, 'team_member_roles', { teamMemberId: id, role });
  return id;
}

export async function addGame(
  pool: Database,
  homeTeamId: string,
  awayTeamId: string,
): Promise<string> {
  const formats = await pool.query('SELECT id FROM game_formats LIMIT 1');
  const gameFormatId = formats.rows[0].id;
  const gameId = await insert(pool, 'games', { gameFormatId });
  const teams = { home: homeTeamId, away: awayTeamId };
  for (const [teamType, teamId] of Object.entries(teams)) {
    await insert(pool, 'game_teams', { gameId, teamId, teamType });
  }
  return gameId;
}
