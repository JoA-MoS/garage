import { useState, useCallback, useEffect, useRef } from 'react';
import { useQuery, useMutation } from '@apollo/client/react';
import { useParams } from 'react-router';

import {
  GameFormat,
  StatsFeatures,
} from '@garage/soccer-stats/graphql-codegen';
import {
  UI_DEFAULT_STATS_FEATURES,
  type UIStatsFeatures,
} from '@garage/soccer-stats/ui-components';

import {
  DEFAULT_PLAYER_NAME_DISPLAY_CONFIG,
  type PlayerNameDisplayConfig,
} from '../../context/player-name-display.context';
import {
  GET_TEAM_BY_ID,
  UPDATE_TEAM,
  UPDATE_TEAM_CONFIGURATION,
  TeamResponse,
  UpdateTeamResponse,
  UpdateTeamConfigurationResponse,
  GET_TEAMS,
} from '../../services/teams-graphql.service';
import { GET_GAME_FORMATS } from '../../services/games-graphql.service';
import {
  CREATE_TEAM_CALENDAR_SOURCE,
  CreateTeamCalendarSourceResponse,
  SYNC_TEAM_CALENDAR_SOURCE,
  SyncTeamCalendarSourceResponse,
  TEAM_CALENDAR_SOURCES,
  TeamCalendarSourcesResponse,
  inferCalendarProvider,
} from '../../services/calendar-sync-graphql.service';
import { TeamSettingsPresentation } from '../presentation/team-settings.presentation';
import { UICreateTeamInput, UIPosition } from '../types/ui.types';

import { useTeamConfigurationManager } from './team-configuration-manager.smart';

export const TeamSettingsSmart = () => {
  const { teamId } = useParams<{ teamId: string }>();
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [calendarSuccessMessage, setCalendarSuccessMessage] =
    useState<string>();
  const [calendarErrorMessage, setCalendarErrorMessage] = useState<string>();
  const [statsFeatures, setStatsFeatures] = useState<UIStatsFeatures>(
    UI_DEFAULT_STATS_FEATURES,
  );
  const [playerNameDisplay, setPlayerNameDisplay] =
    useState<PlayerNameDisplayConfig>(DEFAULT_PLAYER_NAME_DISPLAY_CONFIG);

  // Team configuration manager
  const {
    gameFormats,
    availableFormations,
    selectedGameFormat,
    selectedFormation,
    positions,
    selectGameFormat,
    selectFormation,
    updatePosition,
    addPosition,
    removePosition,
  } = useTeamConfigurationManager();

  // Fetch existing team data
  const {
    data: teamData,
    loading: fetchLoading,
    error: fetchError,
  } = useQuery<TeamResponse>(GET_TEAM_BY_ID, {
    variables: { id: teamId },
  });

  // Fetch real game formats from backend (with actual UUIDs)
  const { data: gameFormatsData } = useQuery<{ gameFormats: GameFormat[] }>(
    GET_GAME_FORMATS,
  );

  const {
    data: calendarSourcesData,
    loading: calendarSourcesLoading,
    error: calendarSourcesError,
  } = useQuery<TeamCalendarSourcesResponse>(TEAM_CALENDAR_SOURCES, {
    variables: { teamId },
    skip: !teamId,
  });

  const [createCalendarSource, { loading: creatingCalendarSource }] =
    useMutation<CreateTeamCalendarSourceResponse>(CREATE_TEAM_CALENDAR_SOURCE, {
      refetchQueries: [
        { query: TEAM_CALENDAR_SOURCES, variables: { teamId } },
        { query: GET_TEAM_BY_ID, variables: { id: teamId } },
      ],
    });

  const [syncCalendarSource, { loading: syncingCalendarSource }] =
    useMutation<SyncTeamCalendarSourceResponse>(SYNC_TEAM_CALENDAR_SOURCE, {
      refetchQueries: [
        { query: TEAM_CALENDAR_SOURCES, variables: { teamId } },
        { query: GET_TEAM_BY_ID, variables: { id: teamId } },
      ],
    });

  // Update team mutation
  const [updateTeam, { loading: updateLoading, error: updateError }] =
    useMutation<UpdateTeamResponse>(UPDATE_TEAM, {
      refetchQueries: [{ query: GET_TEAMS }],
    });

  // Update team configuration mutation
  const [
    updateTeamConfiguration,
    { loading: configLoading, error: configError },
  ] = useMutation<UpdateTeamConfigurationResponse>(UPDATE_TEAM_CONFIGURATION, {
    refetchQueries: [{ query: GET_TEAM_BY_ID, variables: { id: teamId } }],
  });

  // Initialize the form from team data once per team. Later updates (the
  // background refresh after a cached render, or refetches after saving)
  // must not reset edits in progress; after a save the form already shows
  // the saved values.
  const initializedTeamId = useRef<string | null>(null);
  useEffect(() => {
    if (teamData?.team && initializedTeamId.current !== teamData.team.id) {
      initializedTeamId.current = teamData.team.id;
      const team = teamData.team;
      const config = team.teamConfiguration;

      // Initialize stats features from team configuration.
      // Destructure to avoid spreading Apollo's __typename into component state,
      // which would later be sent as an invalid field in StatsFeaturesInput mutations.
      if (config?.statsFeatures) {
        const {
          trackGoals,
          trackScorer,
          trackAssists,
          trackSubstitutions,
          trackPositions,
        } = config.statsFeatures;
        setStatsFeatures({
          trackGoals,
          trackScorer,
          trackAssists,
          trackSubstitutions,
          trackPositions,
        });
      }

      // Initialize player name display preferences from team configuration
      if (config) {
        setPlayerNameDisplay({
          format: config.playerNameDisplayFormat,
          showJerseyNumber: config.showJerseyNumber,
          jerseyNumberPosition: config.jerseyNumberPosition,
        });
      }

      // Initialize game format from configuration
      // Use format name (e.g., '9v9') as the local ID for formation filtering
      if (config?.defaultGameFormat?.name) {
        selectGameFormat(config.defaultGameFormat.name);
      }

      // Initialize formation from configuration
      if (config?.defaultFormation) {
        selectFormation(config.defaultFormation);
      }
    }
  }, [teamData, selectGameFormat, selectFormation]);

  const handleSaveSettings = useCallback(
    async (settingsData: {
      basicInfo: UICreateTeamInput;
      gameFormat?: string;
      formation?: string;
      statsFeatures: UIStatsFeatures;
      playerNameDisplay: PlayerNameDisplayConfig;
      positions: Array<{
        id: string;
        name: string;
        abbreviation: string;
        x: number;
        y: number;
      }>;
    }) => {
      try {
        // Map UI data to service format
        const serviceTeamData = settingsData.basicInfo;

        // Add configuration data for team update
        const updateData = {
          ...serviceTeamData,
          gameFormat: settingsData.gameFormat,
          formation: settingsData.formation,
          customPositions: settingsData.positions.map((pos) => ({
            id: pos.id,
            name: pos.name,
            abbreviation: pos.abbreviation,
            x: pos.x,
            y: pos.y,
          })),
        };

        // Update team basic info
        await updateTeam({
          variables: {
            id: teamId,
            updateTeamInput: updateData,
          },
        });

        // Update team configuration (stats tracking, formation, etc.)
        // Map UI format ID (e.g., '9v9') to real backend UUID
        let backendGameFormatId: string | undefined;
        if (settingsData.gameFormat && gameFormatsData?.gameFormats) {
          const backendFormat = gameFormatsData.gameFormats.find(
            (f: GameFormat) => f.name === settingsData.gameFormat,
          );
          backendGameFormatId = backendFormat?.id;
        }

        await updateTeamConfiguration({
          variables: {
            teamId,
            input: {
              // Destructure to send only boolean fields — strips Apollo's __typename
              // which would cause GraphQL to reject the StatsFeaturesInput payload.
              statsFeatures: (({
                trackGoals,
                trackScorer,
                trackAssists,
                trackSubstitutions,
                trackPositions,
              }) => ({
                trackGoals,
                trackScorer,
                trackAssists,
                trackSubstitutions,
                trackPositions,
              }))(settingsData.statsFeatures) as StatsFeatures,
              defaultFormation: settingsData.formation || undefined,
              defaultGameFormatId: backendGameFormatId,
              playerNameDisplayFormat: settingsData.playerNameDisplay.format,
              showJerseyNumber: settingsData.playerNameDisplay.showJerseyNumber,
              jerseyNumberPosition:
                settingsData.playerNameDisplay.jerseyNumberPosition,
            },
          },
        });

        // Show success feedback
        setSaveSuccess(true);
        setTimeout(() => setSaveSuccess(false), 3000);

        console.log('Team settings saved successfully:', updateData);
      } catch (err) {
        console.error('Error saving team settings:', err);
      }
    },
    [teamId, updateTeam, updateTeamConfiguration, gameFormatsData],
  );

  const handleCreateCalendarSource = useCallback(
    async (feedUrl: string) => {
      if (!teamId) return;

      setCalendarErrorMessage(undefined);
      setCalendarSuccessMessage(undefined);

      const provider = inferCalendarProvider(feedUrl);

      try {
        await createCalendarSource({
          variables: {
            input: {
              teamId,
              provider,
              feedUrl,
              enabled: true,
            },
          },
        });
        setCalendarSuccessMessage('Calendar feed connected.');
      } catch (err) {
        setCalendarErrorMessage(
          err instanceof Error
            ? err.message
            : 'Failed to connect calendar feed',
        );
      }
    },
    [createCalendarSource, teamId],
  );

  const handleSyncCalendarSource = useCallback(
    async (sourceId: string) => {
      if (!teamId) return;

      setCalendarErrorMessage(undefined);
      setCalendarSuccessMessage(undefined);

      try {
        const result = await syncCalendarSource({
          variables: { teamId, sourceId },
        });
        const syncResult = result.data?.syncTeamCalendarSource;
        if (syncResult) {
          const summary = [
            `${syncResult.created} created`,
            `${syncResult.updated} updated`,
            `${syncResult.skipped} skipped`,
          ].join(', ');
          setCalendarSuccessMessage(`Calendar sync complete: ${summary}.`);
          if (syncResult.errors.length > 0) {
            setCalendarErrorMessage(syncResult.errors.join('\n'));
          }
        } else {
          setCalendarSuccessMessage('Calendar sync complete.');
        }
      } catch (err) {
        setCalendarErrorMessage(
          err instanceof Error ? err.message : 'Failed to sync calendar feed',
        );
      }
    },
    [syncCalendarSource, teamId],
  );

  // Show loading state for fetching
  if (fetchLoading && !teamData) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-700 dark:bg-slate-900">
        <div className="animate-pulse space-y-4">
          <div className="h-8 rounded bg-slate-200 dark:bg-slate-700"></div>
          <div className="h-4 rounded bg-slate-200 dark:bg-slate-700"></div>
          <div className="h-4 w-2/3 rounded bg-slate-200 dark:bg-slate-700"></div>
        </div>
      </div>
    );
  }

  // Show error state
  if (fetchError || !teamData?.team) {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 p-5 dark:border-red-800 dark:bg-red-950/40">
        <p className="font-medium text-red-800 dark:text-red-200">
          {fetchError?.message || 'Team not found'}
        </p>
      </div>
    );
  }

  const team = teamData.team;

  // Wrapper functions to match presentation component expectations
  const handleAddPosition = () => {
    const newPosition: UIPosition = {
      id: `pos-${Date.now()}`,
      name: 'New Position',
      abbreviation: 'NP',
      x: 50,
      y: 50,
    };
    addPosition(newPosition);
  };

  // Combine loading and error states
  const isLoading = updateLoading || configLoading;
  const errorMessage = updateError?.message || configError?.message;

  return (
    <TeamSettingsPresentation
      team={team as any} // TODO: Fix type when migrating to new architecture
      selectedGameFormat={selectedGameFormat}
      selectedFormation={selectedFormation}
      statsFeatures={statsFeatures}
      playerNameDisplay={playerNameDisplay}
      gameFormats={gameFormats}
      formations={availableFormations}
      positions={positions}
      calendarSources={calendarSourcesData?.teamCalendarSources ?? []}
      calendarSourcesLoading={calendarSourcesLoading && !calendarSourcesData}
      calendarSourcesError={calendarSourcesError?.message}
      creatingCalendarSource={creatingCalendarSource}
      syncingCalendarSource={syncingCalendarSource}
      calendarSuccessMessage={calendarSuccessMessage}
      calendarErrorMessage={calendarErrorMessage}
      onCreateCalendarSource={handleCreateCalendarSource}
      onSyncCalendarSource={handleSyncCalendarSource}
      onSaveSettings={handleSaveSettings}
      onGameFormatSelect={selectGameFormat}
      onFormationSelect={selectFormation}
      onStatsFeaturesChange={setStatsFeatures}
      onPlayerNameDisplayChange={setPlayerNameDisplay}
      onPositionUpdate={updatePosition}
      onAddPosition={handleAddPosition}
      onRemovePosition={removePosition}
      loading={isLoading}
      error={errorMessage}
      saveSuccess={saveSuccess}
    />
  );
};
