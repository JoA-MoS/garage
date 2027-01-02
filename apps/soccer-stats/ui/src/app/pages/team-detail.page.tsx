import { useParams } from 'react-router';

// import { TeamDetailSmart } from '../components/smart/team-detail.smart';

/**
 * Team detail page - View team information and statistics
 */
export const TeamDetailPage = () => {
  const { teamId } = useParams<{ teamId: string }>();

  if (!teamId) {
    return (
      <div className="mx-auto max-w-4xl p-6">
        <div className="rounded-md border border-red-200 bg-red-50 p-4 dark:border-red-800 dark:bg-red-950/40">
          <p className="text-red-800 dark:text-red-200">
            Error: No team ID provided
          </p>
        </div>
      </div>
    );
  }

  // return <TeamDetailSmart teamId={teamId} />;
};
