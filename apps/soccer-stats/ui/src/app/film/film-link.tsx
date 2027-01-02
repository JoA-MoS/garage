import { useQuery } from '@apollo/client/react';
import { Link } from 'react-router';

import { FilmMembershipsQuery } from './film-operations';
import { staffTeams } from './staff';

/** Beside the tabs of a game, for the staff of its teams. Loaded apart. */
export default function FilmLink({
  gameId,
  teamIds,
}: {
  gameId: string;
  teamIds: string[];
}) {
  const { data } = useQuery(FilmMembershipsQuery);
  if (!staffTeams(data?.myTeamMemberships ?? [], teamIds).length) return null;
  return (
    <Link
      to={`/games/${gameId}/film`}
      className="border-b-2 border-transparent px-6 py-3 text-sm font-medium text-gray-500 transition-colors hover:border-gray-300 hover:text-gray-700 dark:text-slate-400 dark:hover:border-slate-600 dark:hover:text-slate-300"
    >
      Film
    </Link>
  );
}
