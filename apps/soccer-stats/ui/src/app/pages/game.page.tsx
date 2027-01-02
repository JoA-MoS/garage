import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useParams, useNavigate, useLocation, Navigate } from 'react-router';
import {
  useQuery,
  useMutation,
  useLazyQuery,
  useApolloClient,
} from '@apollo/client/react';
import { gql, type ObservableQuery } from '@apollo/client';

import {
  CascadeDeleteModal,
  ConflictResolutionModal,
  EventCard,
  type EventType as EventCardType,
  type ChildEventData,
  UI_DEFAULT_STATS_FEATURES,
} from '@garage/soccer-stats/ui-components';
import {
  GameStatus,
  StatsFeatures,
  RosterPlayer as GqlRosterPlayer,
  GameEventChangedDocument,
  GameEventAction,
  GameUpdatedDocument,
  GameTeamUpdatedDocument,
  type GetGameByIdQuery,
} from '@garage/soccer-stats/graphql-codegen';
import { fromPeriodSecond, toPeriodSecond } from '@garage/soccer-stats/utils';

import { useSession } from '../auth/session';
import {
  GET_GAME_BY_ID,
  UPDATE_GAME,
  UPDATE_GAME_TEAM,
  DELETE_GOAL,
  DELETE_SUBSTITUTION,
  DELETE_POSITION_SWAP,
  DELETE_STARTER_ENTRY,
  GET_PLAYER_STATS,
  GET_DEPENDENT_EVENTS,
  DELETE_EVENT_WITH_CASCADE,
  RESOLVE_EVENT_CONFLICT,
  RECORD_FORMATION_CHANGE,
  REOPEN_GAME,
} from '../services/games-graphql.service';
import { GameLineupTab } from '../components/smart/game-lineup-tab.smart';
import { GoalModal, EditGoalData } from '../components/smart/goal-modal.smart';
import { ManualGoalModal } from '../components/smart/manual-goal-modal.smart';
import {
  SubstitutionPanel,
  type PanelState,
} from '../components/smart/substitution-panel';
import { LineupPanel } from '../components/smart/lineup-panel';
import { GameStats } from '../components/smart/game-stats.smart';
import { GameSummaryPresentation } from '../components/presentation/game-summary.presentation';
import {
  PlayerNameDisplayProvider,
  type PlayerNameDisplayConfig,
} from '../context/player-name-display.context';
import { useSyncedGameTime } from '../hooks/use-synced-game-time';
import { useResyncOnWake } from '../hooks/use-resync-on-wake';
import {
  mergePendingEvents,
  useTeamRoster,
} from '../hooks/use-live-game-state';
import {
  GameOutboxProvider,
  useGameOutbox,
  usePendingGamePatch,
  usePendingTeamEvents,
} from '../outbox/game-outbox-context';
import { buildGoalAction } from '../outbox/goal-action';
import { applyGamePatch, type GameClockAction } from '../outbox/game-patches';
import { buildGameClockAction } from '../outbox/game-clock-action';
import { rememberViewedGame } from '../outbox/live-game-resume';
import { FilmTab } from '../film/film-tab';
import { SyncStatus } from '../components/smart/sync-status.smart';
import { pruneDeletedGameEvents } from '../services/game-event-cache';
import {
  areGameEventNotificationsEnabled,
  enableGameEventNotifications,
  disableGameEventNotifications,
  getNotificationPermission,
  notifyGameEvent,
} from '../pwa/game-event-notifications';
import {
  compareMatchEventsLatestFirst,
  linkEvents,
} from '../utils/match-events';

import { computeScore, GameHeader, StickyScoreBar } from './game';

/** Events the server can delete. The rest (e.g. a half's start) show no button. */
const DELETABLE_EVENT_TYPES: readonly EventCardType[] = [
  'goal',
  'substitution',
  'position_swap',
  'starter_entry',
];

// Fragment for writing GameEvent to cache
// Must include all fields that GET_GAME_BY_ID query expects for proper cache merging
const GameEventFragmentDoc = gql`
  fragment GameEventFragment on GameEvent {
    id
    createdAt
    parentEventId
    periodSecond
    position
    formation
    playerId
    externalPlayerName
    externalPlayerNumber
    period
    player {
      id
      firstName
      lastName
      email
    }
    eventType {
      id
      name
      category
    }
    childEvents {
      id
      playerId
      externalPlayerName
      externalPlayerNumber
      position
      player {
        id
        firstName
        lastName
      }
      eventType {
        id
        name
      }
    }
  }
`;

/**
 * Game page - displays a single game with lineup, stats, and event tracking
 */
type TabType = 'lineup' | 'stats' | 'events';

export const GamePage = () => {
  const { gameId } = useParams<{ gameId: string }>();
  if (!gameId) {
    return <Navigate to="/games" replace />;
  }
  // The outbox provider sits above the page body so the body can read the
  // pending (not yet confirmed) events of this game.
  return (
    <GameOutboxProvider gameId={gameId}>
      <GamePageContent />
    </GameOutboxProvider>
  );
};

const GamePageContent = () => {
  const { gameId } = useParams<{ gameId: string }>();
  const { recordAction } = useGameOutbox();
  const navigate = useNavigate();
  const location = useLocation();

  // Derive active tab from URL path (e.g., /games/:gameId/lineup -> 'lineup')
  const activeTab = useMemo<TabType>(() => {
    const pathParts = location.pathname.split('/');
    const tabFromUrl = pathParts[pathParts.length - 1];
    if (
      tabFromUrl === 'lineup' ||
      tabFromUrl === 'stats' ||
      tabFromUrl === 'events'
    ) {
      return tabFromUrl;
    }
    return 'lineup';
  }, [location.pathname]);

  // Navigate to tab (replaces setActiveTab)
  const setActiveTab = useCallback(
    (tab: TabType) => {
      navigate(`/games/${gameId}/${tab}`);
    },
    [navigate, gameId],
  );
  const [activeTeam, setActiveTeam] = useState<'home' | 'away'>('home');
  const [showEndGameConfirm, setShowEndGameConfirm] = useState(false);
  const [goalModalTeam, setGoalModalTeam] = useState<'home' | 'away' | null>(
    null,
  );
  const [editGoalData, setEditGoalData] = useState<{
    team: 'home' | 'away';
    goal: EditGoalData;
  } | null>(null);
  const [showGameMenu, setShowGameMenu] = useState(false);
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [clearEventsOnReset, setClearEventsOnReset] = useState(false);
  const [showReopenConfirm, setShowReopenConfirm] = useState(false);
  const [showManualGoalModal, setShowManualGoalModal] = useState(false);
  const [gameEventNotificationsEnabled, setGameEventNotificationsEnabled] =
    useState(
      () =>
        areGameEventNotificationsEnabled() &&
        getNotificationPermission() === 'granted',
    );
  const [notificationPermission, setNotificationPermission] = useState(() =>
    getNotificationPermission(),
  );

  // Action error state - displayed as dismissible banner
  const [actionError, setActionError] = useState<string | null>(null);

  // Field player selection for substitution panel
  // When a player is selected (e.g., from tapping on field), the panel opens with them pre-selected
  const [selectedFieldPlayerForSub, setSelectedFieldPlayerForSub] =
    useState<GqlRosterPlayer | null>(null);

  // Bench selection from panel - when set, field player clicks complete the substitution
  const [panelBenchSelection, setPanelBenchSelection] =
    useState<GqlRosterPlayer | null>(null);

  // Field player clicked while bench selection is active (for completing bench-first subs)
  const [fieldPlayerToReplaceForPanel, setFieldPlayerToReplaceForPanel] =
    useState<GqlRosterPlayer | null>(null);

  // Field player clicked (from the on-field card grid) to initiate a field-first swap
  const [fieldPlayerForSwap, setFieldPlayerForSwap] =
    useState<GqlRosterPlayer | null>(null);

  // Queued player IDs from substitution panel - used to show indicators on field
  const [queuedPlayerIds, setQueuedPlayerIds] = useState<Set<string>>(
    new Set(),
  );

  // Selected field player ID from substitution panel - used to show selection indicator
  const [selectedFieldPlayerId, setSelectedFieldPlayerId] = useState<
    string | null
  >(null);

  // Empty position for sub panel - when bench player is selected and empty position is clicked
  const [emptyPositionForSub, setEmptyPositionForSub] = useState<string | null>(
    null,
  );

  // Substitution panel visual state - used to size the scroll padding
  const [subPanelState, setSubPanelState] = useState<PanelState>('collapsed');

  // Lineup panel state
  const [selectedPositionForLineup, setSelectedPositionForLineup] = useState<
    string | null
  >(null);
  const [lineupQueuedPositions, setLineupQueuedPositions] = useState<
    Set<string>
  >(new Set());
  const [lineupSelectedPosition, setLineupSelectedPosition] = useState<
    string | null
  >(null);
  const [selectedFieldPlayerForLineup, setSelectedFieldPlayerForLineup] =
    useState<GqlRosterPlayer | null>(null);
  // True while lineup panel has a bench/roster player selected (player-first flow)
  const [lineupPanelHasPlayerSelected, setLineupPanelHasPlayerSelected] =
    useState(false);
  // Trigger for lineup panel to execute "Add to Field" from the top-panel button
  const [addToFieldForLineup, setAddToFieldForLineup] = useState<
    boolean | null
  >(null);
  // Same trigger during active play, routed to the substitution panel so the
  // add is queued alongside any other pending changes
  const [addToFieldForSub, setAddToFieldForSub] = useState<boolean | null>(
    null,
  );
  // On-field count the substitution panel projects once its queued changes
  // are applied - gates the "Add to Field" card so queued adds can't exceed
  // the format's on-field limit
  const [projectedOnFieldCount, setProjectedOnFieldCount] = useState<
    number | null
  >(null);

  // Reset the projected count when the active team changes so stale gating
  // from the previous team is not carried over to the newly selected team
  useEffect(() => {
    setProjectedOnFieldCount(null);
  }, [activeTeam]);

  // Cascade delete state
  const [deleteTarget, setDeleteTarget] = useState<{
    id: string;
    eventType: EventCardType;
  } | null>(null);
  const [cascadeModalData, setCascadeModalData] = useState<{
    dependentEvents: Array<{
      id: string;
      eventType: string;
      period?: string | null;
      periodSecond: number;
      playerName?: string | null;
      description?: string | null;
    }>;
    warningMessage?: string | null;
  } | null>(null);

  // Conflict resolution state
  const [conflictData, setConflictData] = useState<{
    conflictId: string;
    eventType: string;
    period?: string | null;
    periodSecond: number;
    conflictingEvents: Array<{
      eventId: string;
      playerName: string;
      playerId?: string | null;
      recordedByUserName: string;
    }>;
  } | null>(null);

  // Track if we've set the initial tab based on game status (for completed games)
  const initialTabSetRef = useRef(false);
  // Track previous game status to detect completion
  const prevGameStatusRef = useRef<GameStatus | null>(null);

  const apolloClient = useApolloClient();

  // For mutations that delete lineup events: refetch each queued query, and
  // after the game refetch drop cached events the server no longer has. The
  // GameTeam.events merge policy only adds, so without this a deleted event
  // (or the partner a substitution/swap delete removes unannounced) would
  // keep its player on the derived field.
  const refetchAndPruneDeletedEvents = useCallback(
    (observableQuery: ObservableQuery) =>
      observableQuery.refetch().then((result) => {
        if (observableQuery.queryName === 'GetGameById') {
          pruneDeletedGameEvents(
            apolloClient.cache,
            (result.data as GetGameByIdQuery | undefined)?.game,
          );
        }
        return result;
      }),
    [apolloClient],
  );

  // Reconcile the cache with the server when the tab/device wakes from
  // sleep - subscriptions can silently miss events while asleep.
  useResyncOnWake();

  const {
    data: currentData,
    previousData,
    loading,
    error,
    subscribeToMore,
  } = useQuery(GET_GAME_BY_ID, {
    variables: { id: gameId! },
    skip: !gameId,
    // Prevent loading state from becoming true during cache updates or background refetches
    // Only show loading on initial fetch, not when cache is modified by subscriptions
    notifyOnNetworkStatusChange: false,
  });
  // Apollo 4 clears `data` when a refetch fails (e.g. offline when the app
  // returns to the foreground); keep showing the last good result.
  const data = currentData ?? previousData;

  // The game with queued status/clock changes (start, halftime, pause...)
  // applied, so the clock and status react the moment the coach taps.
  const pendingGamePatch = usePendingGamePatch();
  const liveGame = useMemo(
    () => applyGamePatch(data?.game, pendingGamePatch),
    [data?.game, pendingGamePatch],
  );

  // Remember the game being viewed, so reopening the app mid-game returns
  // here instead of the dashboard (ResumeLiveGameOnLaunch). Refreshed when
  // the app is backgrounded - the moment a coach typically closes it.
  const { userId: viewerId } = useSession();
  const liveStatus = liveGame?.status;
  useEffect(() => {
    if (!viewerId || !gameId || !liveStatus) return;
    const remember = () =>
      rememberViewedGame({
        userId: viewerId,
        gameId,
        inProgress: [
          GameStatus.FirstHalf,
          GameStatus.Halftime,
          GameStatus.SecondHalf,
          GameStatus.InProgress,
        ].includes(liveStatus as GameStatus),
      });
    remember();
    const onHidden = () => {
      if (document.visibilityState === 'hidden') remember();
    };
    document.addEventListener('visibilitychange', onHidden);
    return () => document.removeEventListener('visibilitychange', onHidden);
  }, [viewerId, gameId, liveStatus]);

  // Server-synced game time - keeps multiple clients in sync
  const syncedTime = useSyncedGameTime(
    liveGame
      ? {
          currentPeriod: liveGame.currentPeriod,
          currentPeriodSecond: liveGame.currentPeriodSecond,
          serverTimestamp: liveGame.serverTimestamp,
          pausedAt: liveGame.pausedAt,
        }
      : null,
  );

  // Debug: Log when loading spinner is displayed (for E2E testing)
  // Only logs in development/test environments to avoid polluting production console
  useEffect(() => {
    if (import.meta.env.DEV && loading && !data) {
      console.log(
        '[Game Page Loading Spinner] Displayed - loading state is true',
      );
    }
  }, [loading, data]);

  // Auto-switch to stats tab for completed games:
  // 1. When opening a completed game, default to stats tab
  // 2. When a game becomes completed during the session, auto-switch to stats
  useEffect(() => {
    const gameStatus = liveGame?.status;
    if (!gameStatus) return;

    // Case 1: Initial load of a completed game - set to stats tab
    if (!initialTabSetRef.current && gameStatus === GameStatus.Completed) {
      setActiveTab('stats');
      initialTabSetRef.current = true;
    }

    // Case 2: Game just became completed (status changed during session)
    if (
      prevGameStatusRef.current !== null &&
      prevGameStatusRef.current !== GameStatus.Completed &&
      gameStatus === GameStatus.Completed
    ) {
      setActiveTab('stats');
    }

    // Update previous status ref
    prevGameStatusRef.current = gameStatus;
  }, [liveGame?.status]);

  // Note: We don't use refetchQueries for updateGame.
  // Game status is updated via GameUpdated subscription (handleGameStateChanged).
  // Timing events (PERIOD_START, etc.) are now published by GamesService via
  // GameEventChanged subscription, enabling real-time updates for all viewers.
  const [updateGame, { loading: updatingGame }] = useMutation(UPDATE_GAME);
  // Reopening deletes the final whistle and everyone coming off with it
  const [reopenGame, { loading: reopeningGame }] = useMutation(REOPEN_GAME, {
    onQueryUpdated: refetchAndPruneDeletedEvents,
    refetchQueries: [{ query: GET_GAME_BY_ID, variables: { id: gameId } }],
  });

  const [deleteGoal, { loading: deletingGoal }] = useMutation(DELETE_GOAL, {
    onQueryUpdated: refetchAndPruneDeletedEvents,
    refetchQueries: () => {
      const queries: Array<{
        query: typeof GET_GAME_BY_ID | typeof GET_PLAYER_STATS;
        variables: object;
      }> = [{ query: GET_GAME_BY_ID, variables: { id: gameId } }];
      // Refetch stats for both teams since we don't know which team the goal belonged to
      const game = data?.game;
      const homeTeam = game?.teams?.find((gt) => gt.teamType === 'home');
      const awayTeam = game?.teams?.find((gt) => gt.teamType === 'away');
      if (homeTeam) {
        queries.push({
          query: GET_PLAYER_STATS,
          variables: { input: { teamId: homeTeam.team.id, gameId } },
        });
      }
      if (awayTeam) {
        queries.push({
          query: GET_PLAYER_STATS,
          variables: { input: { teamId: awayTeam.team.id, gameId } },
        });
      }
      return queries;
    },
  });

  const [deleteSubstitution, { loading: deletingSubstitution }] = useMutation(
    DELETE_SUBSTITUTION,
    {
      onQueryUpdated: refetchAndPruneDeletedEvents,
      refetchQueries: () => {
        const queries: Array<{
          query: typeof GET_GAME_BY_ID | typeof GET_PLAYER_STATS;
          variables: object;
        }> = [{ query: GET_GAME_BY_ID, variables: { id: gameId } }];
        const game = data?.game;
        const homeTeam = game?.teams?.find((gt) => gt.teamType === 'home');
        const awayTeam = game?.teams?.find((gt) => gt.teamType === 'away');
        if (homeTeam) {
          queries.push({
            query: GET_PLAYER_STATS,
            variables: { input: { teamId: homeTeam.team.id, gameId } },
          });
        }
        if (awayTeam) {
          queries.push({
            query: GET_PLAYER_STATS,
            variables: { input: { teamId: awayTeam.team.id, gameId } },
          });
        }
        return queries;
      },
    },
  );

  const [deletePositionSwap, { loading: deletingPositionSwap }] = useMutation(
    DELETE_POSITION_SWAP,
    {
      onQueryUpdated: refetchAndPruneDeletedEvents,
      refetchQueries: () => [
        { query: GET_GAME_BY_ID, variables: { id: gameId } },
      ],
    },
  );

  const [deleteStarterEntry, { loading: deletingStarterEntry }] = useMutation(
    DELETE_STARTER_ENTRY,
    {
      onQueryUpdated: refetchAndPruneDeletedEvents,
      refetchQueries: () => {
        const queries: Array<{
          query: typeof GET_GAME_BY_ID | typeof GET_PLAYER_STATS;
          variables: object;
        }> = [{ query: GET_GAME_BY_ID, variables: { id: gameId } }];
        const game = data?.game;
        const homeTeam = game?.teams?.find((gt) => gt.teamType === 'home');
        const awayTeam = game?.teams?.find((gt) => gt.teamType === 'away');
        if (homeTeam) {
          queries.push({
            query: GET_PLAYER_STATS,
            variables: { input: { teamId: homeTeam.team.id, gameId } },
          });
        }
        if (awayTeam) {
          queries.push({
            query: GET_PLAYER_STATS,
            variables: { input: { teamId: awayTeam.team.id, gameId } },
          });
        }
        return queries;
      },
    },
  );

  // Cascade delete queries and mutations
  const [checkDependentEvents, { loading: checkingDependents }] = useLazyQuery(
    GET_DEPENDENT_EVENTS,
    {
      fetchPolicy: 'network-only',
    },
  );

  const [deleteWithCascade, { loading: deletingWithCascade }] = useMutation(
    DELETE_EVENT_WITH_CASCADE,
    {
      onQueryUpdated: refetchAndPruneDeletedEvents,
      refetchQueries: () => {
        const queries: Array<{
          query: typeof GET_GAME_BY_ID | typeof GET_PLAYER_STATS;
          variables: object;
        }> = [{ query: GET_GAME_BY_ID, variables: { id: gameId } }];
        const game = data?.game;
        const homeTeam = game?.teams?.find((gt) => gt.teamType === 'home');
        const awayTeam = game?.teams?.find((gt) => gt.teamType === 'away');
        if (homeTeam) {
          queries.push({
            query: GET_PLAYER_STATS,
            variables: { input: { teamId: homeTeam.team.id, gameId } },
          });
        }
        if (awayTeam) {
          queries.push({
            query: GET_PLAYER_STATS,
            variables: { input: { teamId: awayTeam.team.id, gameId } },
          });
        }
        return queries;
      },
    },
  );

  const [resolveConflict, { loading: resolvingConflict }] = useMutation(
    RESOLVE_EVENT_CONFLICT,
    {
      refetchQueries: [{ query: GET_GAME_BY_ID, variables: { id: gameId } }],
    },
  );

  // Update per-team settings (formation, stats tracking level)
  const [updateGameTeam, { loading: updatingGameTeam }] = useMutation(
    UPDATE_GAME_TEAM,
    {
      refetchQueries: [{ query: GET_GAME_BY_ID, variables: { id: gameId } }],
    },
  );

  // Record formation change event
  // Note: No refetchQueries - the event is handled by GameEventChanged subscription
  const [recordFormationChange] = useMutation(RECORD_FORMATION_CHANGE);

  // Note: startPeriod and endPeriod mutations are NOT used here.
  // The backend's updateGame automatically handles period events via createTimingEventsForStatusChange.

  // Memoize team lookups to prevent unnecessary recalculations
  const homeTeamData = useMemo(
    () => data?.game?.teams?.find((gt) => gt.teamType === 'home'),
    [data?.game?.teams],
  );
  const awayTeamData = useMemo(
    () => data?.game?.teams?.find((gt) => gt.teamType === 'away'),
    [data?.game?.teams],
  );

  // Events the outbox has recorded but the server hasn't confirmed yet.
  const homePending = usePendingTeamEvents(homeTeamData?.id);
  const awayPending = usePendingTeamEvents(awayTeamData?.id);

  // Confirmed + pending events: what the score, lineup and timeline show.
  // Pending events have the same shape (and IDs) as the confirmed ones.
  const homeEvents = useMemo(
    () =>
      mergePendingEvents(homeTeamData?.events, homePending) as NonNullable<
        typeof homeTeamData
      >['events'],
    [homeTeamData, homePending],
  );
  const awayEvents = useMemo(
    () =>
      mergePendingEvents(awayTeamData?.events, awayPending) as NonNullable<
        typeof awayTeamData
      >['events'],
    [awayTeamData, awayPending],
  );

  // Events not yet confirmed by the server can't be edited or deleted
  // there, so the timeline offers no actions on them until they sync.
  const pendingEventIds = useMemo(
    () => new Set([...homePending, ...awayPending].map((e) => e.id)),
    [homePending, awayPending],
  );

  // Memoize scores to prevent recalculation on every render
  const homeScore = useMemo(() => computeScore(homeEvents), [homeEvents]);
  const awayScore = useMemo(() => computeScore(awayEvents), [awayEvents]);

  // On-field and bench players are derived from the game's events, so lineup
  // changes show up as soon as their events reach the cache - no roster query.
  // position != null = on field, position == null = bench
  const homeRoster = useTeamRoster(homeTeamData, homePending);
  const awayRoster = useTeamRoster(awayTeamData, awayPending);
  const homeRosterPlayers = homeRoster?.players;
  const awayRosterPlayers = awayRoster?.players;

  const homeOnField = useMemo(
    () => homeRosterPlayers?.filter((p) => p.position != null) ?? [],
    [homeRosterPlayers],
  );
  const homeBench = useMemo(
    () => homeRosterPlayers?.filter((p) => p.position == null) ?? [],
    [homeRosterPlayers],
  );
  const awayOnField = useMemo(
    () => awayRosterPlayers?.filter((p) => p.position != null) ?? [],
    [awayRosterPlayers],
  );
  const awayBench = useMemo(
    () => awayRosterPlayers?.filter((p) => p.position == null) ?? [],
    [awayRosterPlayers],
  );

  // Track highlighted event IDs for new-event animations
  const [highlightedEventIds, setHighlightedEventIds] = useState<Set<string>>(
    new Set(),
  );
  const isEventHighlighted = useCallback(
    (eventId: string) => highlightedEventIds.has(eventId),
    [highlightedEventIds],
  );

  // Track score highlights for animations
  const [highlightedScore, setHighlightedScore] = useState<
    'home' | 'away' | null
  >(null);

  // Track previous scores to detect changes and trigger animations
  // Using refs to avoid triggering useEffect on initialization
  const prevHomeScoreRef = useRef(homeScore);
  const prevAwayScoreRef = useRef(awayScore);

  // Debounce game refetches for stats-affecting events (the roster itself is
  // derived from cached events; this is for server-computed player stats)
  const rosterRefetchTimerRef = useRef<
    ReturnType<typeof setTimeout> | undefined
  >(undefined);

  // Refetch the game for players[].stats (isOnField, play time, ...), which
  // only the server computes
  const refreshPlayerStatsSoon = useCallback(() => {
    clearTimeout(rosterRefetchTimerRef.current);
    rosterRefetchTimerRef.current = setTimeout(() => {
      if (!gameId) return;
      apolloClient
        .query({
          query: GET_GAME_BY_ID,
          variables: { id: gameId },
          fetchPolicy: 'network-only',
        })
        .catch((err) => {
          console.warn('[GamePage] Player stats refresh failed:', err);
        });
    }, 150);
  }, [apolloClient, gameId]);

  // Trigger score animation when score actually changes (not on subscription message)
  // This ensures animation is synchronized with the displayed score update
  useEffect(() => {
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    if (homeScore > prevHomeScoreRef.current) {
      setHighlightedScore('home');
      timeoutId = setTimeout(() => setHighlightedScore(null), 1000);
    }
    prevHomeScoreRef.current = homeScore;
    return () => {
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, [homeScore]);

  useEffect(() => {
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    if (awayScore > prevAwayScoreRef.current) {
      setHighlightedScore('away');
      timeoutId = setTimeout(() => setHighlightedScore(null), 1000);
    }
    prevAwayScoreRef.current = awayScore;
    return () => {
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, [awayScore]);

  // Clean up debounce timer on unmount
  useEffect(() => {
    return () => {
      clearTimeout(rosterRefetchTimerRef.current);
    };
  }, []);

  // Subscribe to real-time game events
  // Update Apollo cache directly instead of refetching to prevent flickering
  const handleEventCreated = useCallback(
    (event: {
      id: string;
      gameTeamId: string;
      parentEventId?: string | null;
      period?: string | null;
      periodSecond: number;
      position?: string | null;
      playerId?: string | null;
      externalPlayerName?: string | null;
      externalPlayerNumber?: string | null;
      player?: {
        id: string;
        firstName?: string | null;
        lastName?: string | null;
        email?: string | null;
      } | null;
      formation?: string | null;
      eventType: { id: string; name: string; category: string };
      childEvents?: Array<{
        id: string;
        period?: string | null;
        periodSecond: number;
        playerId?: string | null;
        externalPlayerName?: string | null;
        externalPlayerNumber?: string | null;
        position?: string | null;
        player?: { id: string; firstName: string; lastName: string } | null;
        eventType: { id: string; name: string; category: string };
      }>;
    }) => {
      // Update cache by adding the new event to the appropriate gameTeam
      apolloClient.cache.modify({
        id: apolloClient.cache.identify({
          __typename: 'GameTeam',
          id: event.gameTeamId,
        }),
        fields: {
          events(existingEvents = [], { readField }) {
            // Check if event already exists to prevent duplicates
            const eventExists = existingEvents.some(
              (ref: { __ref: string }) => readField('id', ref) === event.id,
            );
            if (eventExists) return existingEvents;

            // Create a new cache reference for the event
            const newEventRef = apolloClient.cache.writeFragment({
              data: {
                __typename: 'GameEvent',
                id: event.id,
                createdAt: new Date().toISOString(),
                // Write every field GameEventFragmentDoc selects: a missing
                // one leaves cached queries incomplete, and Apollo refetches
                // them (the lineup flickered behind a spinner).
                parentEventId: event.parentEventId ?? null,
                period: event.period ?? null,
                periodSecond: event.periodSecond,
                position: event.position ?? null,
                formation: event.formation ?? null,
                playerId: event.playerId,
                externalPlayerName: event.externalPlayerName,
                externalPlayerNumber: event.externalPlayerNumber,
                player: event.player
                  ? {
                      __typename: 'User',
                      id: event.player.id,
                      firstName: event.player.firstName,
                      lastName: event.player.lastName,
                      email: event.player.email ?? null,
                    }
                  : null,
                eventType: {
                  __typename: 'EventType',
                  ...event.eventType,
                },
                childEvents: (event.childEvents || []).map((child) => ({
                  __typename: 'GameEvent',
                  id: child.id,
                  playerId: child.playerId,
                  externalPlayerName: child.externalPlayerName,
                  externalPlayerNumber: child.externalPlayerNumber,
                  position: child.position ?? null,
                  player: child.player
                    ? {
                        __typename: 'User',
                        id: child.player.id,
                        firstName: child.player.firstName,
                        lastName: child.player.lastName,
                      }
                    : null,
                  eventType: {
                    __typename: 'EventType',
                    ...child.eventType,
                  },
                })),
              },
              fragment: GameEventFragmentDoc,
            });

            return [...existingEvents, newEventRef];
          },
        },
      });

      // Debounced refetch for stats-affecting events
      // These events change player stats (play time, isOnField)
      // A single substitution generates 2 events (IN + OUT) within ms of each other,
      // so we debounce to collapse them into a single refetch
      const statsAffectingEvents = [
        'SUBSTITUTION_IN',
        'SUBSTITUTION_OUT',
        'PERIOD_START',
        'PERIOD_END',
      ];
      if (statsAffectingEvents.includes(event.eventType.name)) {
        refreshPlayerStatsSoon();
      }

      const eventTeam =
        event.gameTeamId === homeTeamData?.id
          ? homeTeamData
          : event.gameTeamId === awayTeamData?.id
            ? awayTeamData
            : null;
      if (eventTeam) {
        const teamType = eventTeam.teamType as 'home' | 'away';
        const notificationHomeScore =
          event.eventType.name === 'GOAL' && teamType === 'home'
            ? homeScore + 1
            : homeScore;
        const notificationAwayScore =
          event.eventType.name === 'GOAL' && teamType === 'away'
            ? awayScore + 1
            : awayScore;

        notifyGameEvent(event, {
          gameName: data?.game?.name || 'Game update',
          teamName: eventTeam.team.name,
          opponentName:
            teamType === 'home'
              ? awayTeamData?.team.name
              : homeTeamData?.team.name,
          teamType,
          homeScore: notificationHomeScore,
          awayScore: notificationAwayScore,
        });
      }

      // Note: Score highlight animations are now triggered by useEffect watching
      // homeScore/awayScore changes, ensuring animation is synchronized with
      // the displayed score update (not the subscription message timing).
    },
    [
      apolloClient,
      refreshPlayerStatsSoon,
      homeTeamData,
      awayTeamData,
      homeScore,
      awayScore,
      data?.game?.name,
    ],
  );

  const handleEventDeleted = useCallback(
    (deletedEventId: string) => {
      // Remove the event from cache by evicting it
      apolloClient.cache.evict({
        id: apolloClient.cache.identify({
          __typename: 'GameEvent',
          id: deletedEventId,
        }),
      });
      // Garbage collect any orphaned references
      apolloClient.cache.gc();
      refreshPlayerStatsSoon();
    },
    [apolloClient, refreshPlayerStatsSoon],
  );

  const handleConflictDetected = useCallback(
    (conflict: {
      conflictId: string;
      eventType: string;
      period?: string | null;
      periodSecond: number;
      conflictingEvents: Array<{
        eventId: string;
        playerName: string;
        playerId?: string | null;
        recordedByUserName: string;
      }>;
    }) => {
      // Show the conflict resolution modal
      // The conflicting events should already be in the cache from CREATED actions
      setConflictData(conflict);
    },
    [],
  );

  const handleToggleGameEventNotifications = useCallback(async () => {
    if (gameEventNotificationsEnabled) {
      disableGameEventNotifications();
      setGameEventNotificationsEnabled(false);
      setNotificationPermission(getNotificationPermission());
      return;
    }

    const permission = await enableGameEventNotifications();
    setNotificationPermission(permission);
    setGameEventNotificationsEnabled(permission === 'granted');

    if (permission === 'denied') {
      setActionError(
        'Notifications are blocked for this browser. Enable them in browser settings to receive game alerts.',
      );
    } else if (permission === 'unsupported') {
      setActionError('This browser does not support game event notifications.');
    }
  }, [gameEventNotificationsEnabled]);

  // Refs for subscription callbacks - keeps subscriptions stable across re-renders.
  // Without refs, every cache update creates new callback references, which would
  // tear down and re-establish the WebSocket subscriptions on every event.
  const handleEventCreatedRef = useRef(handleEventCreated);
  handleEventCreatedRef.current = handleEventCreated;
  const handleEventDeletedRef = useRef(handleEventDeleted);
  handleEventDeletedRef.current = handleEventDeleted;
  const handleConflictDetectedRef = useRef(handleConflictDetected);
  handleConflictDetectedRef.current = handleConflictDetected;

  // Subscribe to real-time game events via subscribeToMore
  // Tied to query lifecycle - auto-unsubscribes when query unmounts
  const hasGameData = !!data?.game;
  useEffect(() => {
    if (!hasGameData || !gameId) return;

    const unsubscribe = subscribeToMore({
      document: GameEventChangedDocument,
      variables: { gameId },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      updateQuery: (_prev: any, { subscriptionData }: any) => {
        const payload = subscriptionData.data?.gameEventChanged;
        if (!payload) return undefined;

        switch (payload.action) {
          case GameEventAction.Created:
            if (payload.event) {
              handleEventCreatedRef.current(payload.event);
              setHighlightedEventIds((ids) =>
                new Set(ids).add(payload.event!.id),
              );
              setTimeout(() => {
                setHighlightedEventIds((ids) => {
                  const newSet = new Set(ids);
                  newSet.delete(payload.event!.id);
                  return newSet;
                });
              }, 3000);
            }
            break;

          case GameEventAction.Updated:
            // Events updated in cache via normal Apollo normalization
            break;

          case GameEventAction.Deleted:
            if (payload.deletedEventId) {
              handleEventDeletedRef.current(payload.deletedEventId);
            }
            break;

          case GameEventAction.ConflictDetected:
            if (payload.conflict) {
              handleConflictDetectedRef.current(payload.conflict);
            }
            break;

          default:
            break;
        }

        // Return nothing: the handlers above have already updated the cache.
        // Returning prev would make Apollo write that older snapshot back,
        // which restores a deleted event.
        return undefined;
      },
    });

    return unsubscribe;
  }, [hasGameData, gameId, subscribeToMore]);

  // Subscribe to game state changes (start, pause, halftime, end) via subscribeToMore
  // Tied to query lifecycle - auto-unsubscribes when query unmounts
  useEffect(() => {
    if (!hasGameData || !gameId) return;

    const unsubscribe = subscribeToMore({
      document: GameUpdatedDocument,
      variables: { gameId },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      updateQuery: (prev: any, { subscriptionData }: any) => {
        const gameUpdate = subscriptionData.data?.gameUpdated;
        if (!gameUpdate || !prev.game) return prev;

        return {
          ...prev,
          game: {
            ...prev.game,
            status: gameUpdate.status,
            actualStart:
              (gameUpdate.actualStart as string) ?? prev.game.actualStart,
            firstHalfEnd:
              (gameUpdate.firstHalfEnd as string) ?? prev.game.firstHalfEnd,
            secondHalfStart:
              (gameUpdate.secondHalfStart as string) ??
              prev.game.secondHalfStart,
            actualEnd: (gameUpdate.actualEnd as string) ?? prev.game.actualEnd,
            pausedAt: (gameUpdate.pausedAt as string) ?? prev.game.pausedAt,
            currentPeriod: gameUpdate.currentPeriod ?? null,
            currentPeriodSecond:
              gameUpdate.currentPeriodSecond ?? prev.game.currentPeriodSecond,
            serverTimestamp:
              gameUpdate.serverTimestamp ?? prev.game.serverTimestamp,
            statsFeatures: gameUpdate.statsFeatures ?? prev.game.statsFeatures,
          },
        };
      },
    });

    return unsubscribe;
  }, [hasGameData, gameId, subscribeToMore]);

  // Subscribe to per-team stats feature changes
  useEffect(() => {
    if (!hasGameData || !gameId) return;

    const unsubscribe = subscribeToMore({
      document: GameTeamUpdatedDocument,
      variables: { gameId },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      updateQuery: (prev: any, { subscriptionData }: any) => {
        const gameTeamUpdate = subscriptionData.data?.gameTeamUpdated;
        if (!gameTeamUpdate || !prev.game) return prev;

        return {
          ...prev,
          game: {
            ...prev.game,
            teams: prev.game.teams?.map((gt: any) =>
              gt.id === gameTeamUpdate.id
                ? { ...gt, statsFeatures: gameTeamUpdate.statsFeatures }
                : gt,
            ),
          },
        };
      },
    });

    return unsubscribe;
  }, [hasGameData, gameId, subscribeToMore]);

  // Subscriptions are active when data is loaded (all subscribeToMore effects run)
  const isConnected = !!data?.game && !!gameId;

  const handleResolveConflict = useCallback(
    async (conflictId: string, selectedEventId: string, keepAll: boolean) => {
      try {
        await resolveConflict({
          variables: {
            conflictId,
            selectedEventId,
            keepAll,
          },
        });
        setConflictData(null);
      } catch (err) {
        console.error('Failed to resolve conflict:', err);
        setActionError(
          err instanceof Error ? err.message : 'Failed to resolve conflict',
        );
      }
    },
    [resolveConflict],
  );

  // Status/clock changes go through the outbox (see buildGameClockAction).
  const recordGameClockAction = (
    action: GameClockAction,
    updateGameInput: Record<string, unknown>,
  ) =>
    recordAction(
      buildGameClockAction(gameId!, action, updateGameInput, {
        periodSecond: syncedTime.periodSecond,
      }),
    );

  const handleStartFirstHalf = async () => {
    try {
      await recordGameClockAction('startFirstHalf', {
        status: GameStatus.FirstHalf,
      });
    } catch (err) {
      console.error('Failed to start first half:', err);
      setActionError(
        err instanceof Error ? err.message : 'Failed to start first half',
      );
    }
  };

  const handleEndFirstHalf = async () => {
    try {
      await recordGameClockAction('endFirstHalf', {
        status: GameStatus.Halftime,
        periodSecond: syncedTime.periodSecond,
      });
    } catch (err) {
      console.error('Failed to end first half:', err);
      setActionError(
        err instanceof Error ? err.message : 'Failed to end first half',
      );
    }
  };

  // The backend also auto-copies the first half lineup if
  // setSecondHalfLineup wasn't called.
  const handleStartSecondHalf = async () => {
    try {
      await recordGameClockAction('startSecondHalf', {
        status: GameStatus.SecondHalf,
      });
    } catch (err) {
      console.error('Failed to start second half:', err);
      setActionError(
        err instanceof Error ? err.message : 'Failed to start second half',
      );
    }
  };

  const handleEndGame = async () => {
    try {
      await recordGameClockAction('endGame', {
        status: GameStatus.Completed,
        periodSecond: syncedTime.periodSecond,
      });
      setShowEndGameConfirm(false);
    } catch (err) {
      console.error('Failed to end game:', err);
      setActionError(err instanceof Error ? err.message : 'Failed to end game');
    }
  };

  // Delete goal
  const handleDeleteGoal = async (gameEventId: string) => {
    try {
      await deleteGoal({
        variables: { gameEventId },
      });
    } catch (err) {
      console.error('Failed to delete goal:', err);
      setActionError(
        err instanceof Error ? err.message : 'Failed to delete goal',
      );
    }
  };

  // Delete substitution
  const handleDeleteSubstitution = async (gameEventId: string) => {
    try {
      await deleteSubstitution({
        variables: { gameEventId },
      });
    } catch (err) {
      console.error('Failed to delete substitution:', err);
      setActionError(
        err instanceof Error ? err.message : 'Failed to delete substitution',
      );
    }
  };

  // Delete position swap
  const handleDeletePositionSwap = async (gameEventId: string) => {
    try {
      await deletePositionSwap({
        variables: { gameEventId },
      });
    } catch (err) {
      console.error('Failed to delete position swap:', err);
      setActionError(
        err instanceof Error ? err.message : 'Failed to delete position swap',
      );
    }
  };

  // Delete starter entry
  const handleDeleteStarterEntry = async (gameEventId: string) => {
    try {
      await deleteStarterEntry({
        variables: { gameEventId },
      });
    } catch (err) {
      console.error('Failed to delete starter entry:', err);
      setActionError(
        err instanceof Error ? err.message : 'Failed to delete starter entry',
      );
    }
  };

  // Handle delete click - check for dependents first
  const handleDeleteClick = async (id: string, eventType: EventCardType) => {
    setDeleteTarget({ id, eventType });

    try {
      const result = await checkDependentEvents({
        variables: { gameEventId: id },
      });

      const dependents = result.data?.dependentEvents;
      if (dependents && dependents.count > 0) {
        // Show cascade delete modal
        setCascadeModalData({
          dependentEvents: dependents.dependentEvents,
          warningMessage: dependents.warningMessage,
        });
      } else {
        // No dependents, delete directly
        await performSimpleDelete(id, eventType);
        setDeleteTarget(null);
      }
    } catch (err) {
      console.error('Failed to check dependent events:', err);
      setActionError(
        err instanceof Error ? err.message : 'Failed to check dependent events',
      );
      setDeleteTarget(null);
    }
  };

  // Perform simple delete based on event type
  const performSimpleDelete = async (id: string, eventType: EventCardType) => {
    switch (eventType) {
      case 'goal':
        await handleDeleteGoal(id);
        break;
      case 'substitution':
        await handleDeleteSubstitution(id);
        break;
      case 'position_swap':
        await handleDeletePositionSwap(id);
        break;
      case 'starter_entry':
        await handleDeleteStarterEntry(id);
        break;
    }
  };

  // Confirm cascade delete
  const handleCascadeConfirm = async () => {
    if (!deleteTarget) return;

    try {
      await deleteWithCascade({
        variables: {
          gameEventId: deleteTarget.id,
          eventType: deleteTarget.eventType,
        },
      });
      setCascadeModalData(null);
      setDeleteTarget(null);
    } catch (err) {
      console.error('Failed to cascade delete:', err);
      setActionError(
        err instanceof Error ? err.message : 'Failed to delete event',
      );
    }
  };

  // Cancel cascade delete
  const handleCascadeCancel = () => {
    setCascadeModalData(null);
    setDeleteTarget(null);
  };

  // Pause/Resume game clock. Reads the live (patched) game, so a pause
  // that hasn't synced yet is resumed correctly by the next tap.
  const handleTogglePause = async () => {
    if (!liveGame) return;

    try {
      const paused = !!liveGame.pausedAt;
      await recordGameClockAction(paused ? 'resume' : 'pause', {
        pausedAt: paused ? null : new Date().toISOString(),
        // Places the stoppage in game time (STOPPAGE_START/END events).
        period: syncedTime.period,
        periodSecond: syncedTime.periodSecond,
      });
      setShowGameMenu(false);
    } catch (err) {
      console.error('Failed to toggle pause:', err);
      setActionError(
        err instanceof Error ? err.message : 'Failed to toggle pause',
      );
    }
  };

  // Reset game to scheduled state
  const handleResetGame = async () => {
    try {
      await updateGame({
        variables: {
          id: gameId!,
          updateGameInput: {
            resetGame: true,
            clearEvents: clearEventsOnReset,
          },
        },
        onQueryUpdated: refetchAndPruneDeletedEvents,
        refetchQueries: [{ query: GET_GAME_BY_ID, variables: { id: gameId } }],
      });
      setShowResetConfirm(false);
      setShowGameMenu(false);
      setClearEventsOnReset(false);
      // Note: Timer state is derived from server sync data
    } catch (err) {
      console.error('Failed to reset game:', err);
      setActionError(
        err instanceof Error ? err.message : 'Failed to reset game',
      );
    }
  };

  // Reopen completed game to add missed events
  const handleReopenGame = async () => {
    try {
      await reopenGame({
        variables: {
          id: gameId!,
        },
      });
      setShowReopenConfirm(false);
      setShowGameMenu(false);
    } catch (err) {
      console.error('Failed to reopen game:', err);
      setActionError(
        err instanceof Error ? err.message : 'Failed to reopen game',
      );
    }
  };

  // Change stats features for this game
  const handleStatsTrackingChange = async (features: StatsFeatures) => {
    try {
      await updateGame({
        variables: {
          id: gameId!,
          updateGameInput: {
            statsFeatures: features,
          },
        },
      });
      setShowGameMenu(false);
    } catch (err) {
      console.error('Failed to update stats tracking level:', err);
      setActionError(
        err instanceof Error ? err.message : 'Failed to update stats tracking',
      );
    }
  };

  // Determine current period - use server-synced time when available
  // Falls back to status-based calculation for games that haven't started
  const currentPeriod =
    syncedTime.period ??
    (liveGame?.status === GameStatus.SecondHalf
      ? '2'
      : liveGame?.status === GameStatus.Halftime
        ? '2' // At halftime, we're transitioning to period 2
        : '1');

  // Handle formation change for a team
  // Always creates a FORMATION_CHANGE event - pre-game uses period 1, second 0
  const handleFormationChange = useCallback(
    async (gameTeamId: string, formation: string, periodSecond?: number) => {
      try {
        // Always create a FORMATION_CHANGE event
        // Pre-game: period 1, second 0
        // Mid-game: current period and second
        await recordFormationChange({
          variables: {
            input: {
              gameTeamId,
              formation,
              period: periodSecond !== undefined ? currentPeriod : '1',
              periodSecond: periodSecond ?? 0,
            },
          },
        });
      } catch (err) {
        console.error('Failed to update formation:', err);
        setActionError(
          err instanceof Error ? err.message : 'Failed to update formation',
        );
        throw err; // Re-throw so calling code knows it failed
      }
    },
    [recordFormationChange, currentPeriod],
  );

  // Handle field player click - routes to appropriate substitution flow
  const handleFieldPlayerClickForSub = useCallback(
    (player: GqlRosterPlayer) => {
      if (panelBenchSelection) {
        // Bench-first flow: complete the substitution
        setFieldPlayerToReplaceForPanel(player);
      } else {
        // Field-first flow: start new substitution with this player
        setSelectedFieldPlayerForSub(player);
      }
    },
    [panelBenchSelection],
  );

  // Change stats features for a specific team in this game
  const handleTeamStatsTrackingChange = async (
    team: 'home' | 'away',
    features: StatsFeatures | null,
  ) => {
    const gameTeamId = team === 'home' ? homeTeamData?.id : awayTeamData?.id;
    if (!gameTeamId) return;

    try {
      await updateGameTeam({
        variables: {
          gameTeamId,
          updateGameTeamInput: {
            statsFeatures: features,
          },
        },
      });
    } catch (err) {
      console.error('Failed to update team stats tracking level:', err);
      setActionError(
        err instanceof Error
          ? err.message
          : 'Failed to update team stats tracking',
      );
    }
  };

  // Get effective stats features for a team
  // Cascade: GameTeam.statsFeatures → Game.statsFeatures → default (all on)
  const getEffectiveStatsFeatures = useCallback(
    (team: 'home' | 'away'): StatsFeatures => {
      const game = data?.game;
      const gameTeam = team === 'home' ? homeTeamData : awayTeamData;

      // Priority: Per-team features > Game features > Default (all on)
      return (
        gameTeam?.statsFeatures ||
        game?.statsFeatures ||
        (UI_DEFAULT_STATS_FEATURES as StatsFeatures)
      );
    },
    [data?.game, homeTeamData, awayTeamData],
  );

  // Handle goal button click - skip modal when scorer tracking is disabled
  const handleGoalClick = async (team: 'home' | 'away') => {
    const game = data?.game;
    const effectiveFeatures = getEffectiveStatsFeatures(team);

    if (!effectiveFeatures.trackScorer) {
      // Skip modal - record goal directly without player attribution
      const gameTeam = game?.teams?.find((gt) => gt.teamType === team);
      if (!gameTeam || !game) return;

      try {
        // Recorded on this device first: the score updates at once and the
        // outbox sends it. Use server-synced time for consistent timing.
        await recordAction(
          buildGoalAction({
            gameTeamId: gameTeam.id,
            period: currentPeriod,
            periodSecond: syncedTime.periodSecond,
          }),
        );
      } catch (err) {
        console.error('Failed to record goal:', err);
        setActionError(
          err instanceof Error ? err.message : 'Failed to record goal',
        );
      }
    } else {
      // Open modal for FULL or SCORER_ONLY modes
      setGoalModalTeam(team);
    }
  };

  // Note: Game clock is now managed by useSyncedGameTime hook
  // which provides server-synchronized timing across all clients

  // Set scroll-padding-bottom on <main> so scrollIntoView and keyboard focus
  // account for the fixed substitution panel during active play.
  // Heights match substitution-panel.presentation.tsx: collapsed ~4rem, bench-view 40vh, expanded 60vh.
  const panelScrollPadding =
    subPanelState === 'expanded'
      ? '60vh'
      : subPanelState === 'bench-view'
        ? '40vh'
        : '4rem';
  const hasFixedPanel =
    liveGame?.status === GameStatus.FirstHalf ||
    liveGame?.status === GameStatus.SecondHalf ||
    liveGame?.status === GameStatus.InProgress;
  useEffect(() => {
    const main = document.querySelector('main');
    if (!main) return;
    main.style.scrollPaddingBottom = hasFixedPanel ? panelScrollPadding : '';
    return () => {
      main.style.scrollPaddingBottom = '';
    };
  }, [hasFixedPanel, panelScrollPadding]);

  // If the active tab is no longer visible (e.g. lineup hidden after disabling
  // substitutions), redirect to the first available tab so the content area
  // is never blank and no tab appears selected.
  // Must be declared before conditional returns to satisfy the rules of hooks.
  // getEffectiveStatsFeatures falls back to UI_DEFAULT_STATS_FEATURES so this
  // is safe to evaluate before game data has loaded.
  useEffect(() => {
    const showLineup =
      getEffectiveStatsFeatures('home').trackSubstitutions ||
      getEffectiveStatsFeatures('away').trackSubstitutions;
    const tabs = (['lineup', 'stats', 'events'] as const).filter(
      (tab) => tab !== 'lineup' || showLineup,
    );
    if (!tabs.includes(activeTab)) {
      navigate(`/games/${gameId}/${tabs[0]}`, { replace: true });
    }
  }, [activeTab, getEffectiveStatsFeatures, navigate, gameId]);

  if (!gameId) {
    return <Navigate to="/games" replace />;
  }

  if (loading && !data) {
    return (
      <div className="flex min-h-[400px] items-center justify-center">
        <div className="text-center">
          <div className="mx-auto h-12 w-12 animate-spin rounded-full border-b-2 border-blue-600"></div>
          <p className="mt-4 text-gray-600 dark:text-slate-400">
            Loading game...
          </p>
        </div>
      </div>
    );
  }

  // Only when there's nothing to show: a failed background refresh (e.g.
  // offline) must not replace cached data with an error screen.
  if (error && !data?.game) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 p-6 dark:border-red-800 dark:bg-red-950/40">
        <h2 className="mb-2 text-xl font-bold text-red-900 dark:text-red-100">
          Error loading game
        </h2>
        <p className="text-red-700 dark:text-red-300">{error.message}</p>
      </div>
    );
  }

  if (!data?.game) {
    return (
      <div className="rounded-lg border border-yellow-200 bg-yellow-50 p-6 dark:border-yellow-800 dark:bg-yellow-950/40">
        <h2 className="mb-2 text-xl font-bold text-yellow-900 dark:text-yellow-100">
          Game not found
        </h2>
        <p className="text-yellow-700 dark:text-yellow-300">
          The requested game could not be found.
        </p>
      </div>
    );
  }

  // Render from the game as it will be once queued changes apply.
  const game = liveGame ?? data.game;
  // Use memoized team data (with pending events merged in) instead of
  // recalculating
  const homeTeam = homeTeamData && { ...homeTeamData, events: homeEvents };
  const awayTeam = awayTeamData && { ...awayTeamData, events: awayEvents };

  // The active tab's team controls player-name display prefs (format,
  // jersey number visibility/position) for the lineup/substitution UI below.
  const activeTeamConfiguration = (activeTeam === 'home' ? homeTeam : awayTeam)
    ?.team.teamConfiguration;
  const activeTeamNameDisplayConfig: PlayerNameDisplayConfig | undefined =
    activeTeamConfiguration
      ? {
          format: activeTeamConfiguration.playerNameDisplayFormat,
          showJerseyNumber: activeTeamConfiguration.showJerseyNumber,
          jerseyNumberPosition: activeTeamConfiguration.jerseyNumberPosition,
        }
      : undefined;

  // Check if game is in active play (goals can be recorded)
  const isActivePlay =
    game.status === GameStatus.FirstHalf ||
    game.status === GameStatus.SecondHalf ||
    game.status === GameStatus.InProgress;

  // Check if game is in lineup setup phase (lineup panel should show)
  // SCHEDULED: initial lineup before game starts
  // HALFTIME: rearrange positions for second half, batch SUB_IN on period start
  const isLineupSetupPhase =
    game.status === GameStatus.Scheduled || game.status === GameStatus.Halftime;

  /**
   * Handler for the "Add to Field" card in the Lineup tab's On Field section,
   * or undefined to hide the card.
   *
   * Pre-game/halftime routes to the lineup panel (applied immediately or on
   * its own confirm); during active play it routes to the substitution panel
   * so the add is queued alongside any other pending changes. Only applies
   * in substitution-only mode - with position tracking on, players are added
   * by tapping an empty slot on the formation instead.
   */
  const getAddToFieldHandler = (
    onFieldCount: number,
    trackPositions: boolean,
  ): (() => void) | undefined => {
    if (trackPositions) return undefined;
    const maxOnField = game.format.playersPerTeam;

    if (isLineupSetupPhase) {
      return lineupPanelHasPlayerSelected && onFieldCount < maxOnField
        ? () => setAddToFieldForLineup(true)
        : undefined;
    }

    if (isActivePlay) {
      // Use the substitution panel's projected count (raw on-field adjusted
      // for its queued adds/removals) so queued adds can't exceed the limit.
      // Falls back to the raw count until the panel reports one.
      const effectiveCount = projectedOnFieldCount ?? onFieldCount;
      return panelBenchSelection !== null && effectiveCount < maxOnField
        ? () => setAddToFieldForSub(true)
        : undefined;
    }

    return undefined;
  };

  // Effective features per team (used for both tab visibility and GameLineupTab)
  const homeEffectiveFeatures = getEffectiveStatsFeatures('home');
  const awayEffectiveFeatures = getEffectiveStatsFeatures('away');

  // Show lineup tab if at least one team tracks substitutions
  const showLineupTab =
    homeEffectiveFeatures.trackSubstitutions ||
    awayEffectiveFeatures.trackSubstitutions;

  const visibleTabs = (['lineup', 'stats', 'events'] as const).filter(
    (tab) => tab !== 'lineup' || showLineupTab,
  );

  // Get current game time in minutes and seconds for goal recording
  // During HALFTIME, use the end-of-first-half time (half of total duration)
  const halftimeDurationMinutes = Math.floor(
    (game.format?.durationMinutes || 60) / 2,
  );
  const halftimeDurationSeconds = halftimeDurationMinutes * 60;

  // Current period seconds - use server-synced time
  // The hook handles ticking locally between server updates
  const currentPeriodSeconds = syncedTime.periodSecond;

  // Derive total elapsed seconds from synced time for components that need it
  // Period 1: elapsedSeconds = periodSecond
  // Period 2: elapsedSeconds = halfDuration + periodSecond
  const elapsedSeconds =
    syncedTime.period === '2'
      ? halftimeDurationSeconds + syncedTime.periodSecond
      : syncedTime.periodSecond;

  // Compute compact half indicator for sticky header
  const halfIndicator =
    game.status === GameStatus.FirstHalf ||
    game.status === GameStatus.InProgress
      ? '1H'
      : game.status === GameStatus.SecondHalf
        ? '2H'
        : game.status === GameStatus.Halftime
          ? 'HT'
          : game.status === GameStatus.Completed
            ? 'FT'
            : '';

  return (
    <PlayerNameDisplayProvider config={activeTeamNameDisplayConfig}>
      <div
        className="mx-auto max-w-6xl space-y-6"
        style={{ paddingBottom: isActivePlay ? panelScrollPadding : undefined }}
      >
        {/* Action Error Banner */}
        {actionError && (
          <div className="flex items-center justify-between rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-red-700 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300">
            <span>
              <span className="font-medium">Error:</span> {actionError}
            </span>
            <button
              onClick={() => setActionError(null)}
              className="ml-4 text-red-500 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300"
              aria-label="Dismiss error"
            >
              <svg
                className="h-5 w-5"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M6 18L18 6M6 6l12 12"
                />
              </svg>
            </button>
          </div>
        )}

        {/* Game Header */}
        <GameHeader
          gameName={game.name || 'Game Details'}
          status={game.status}
          gameFormatName={game.format.name}
          durationMinutes={game.format.durationMinutes}
          statsFeatures={
            game.statsFeatures || (UI_DEFAULT_STATS_FEATURES as StatsFeatures)
          }
          isPaused={!!game.pausedAt}
          isConnected={isConnected}
          gameEventNotificationsEnabled={gameEventNotificationsEnabled}
          notificationPermission={notificationPermission}
          showGameMenu={showGameMenu}
          showResetConfirm={showResetConfirm}
          clearEventsOnReset={clearEventsOnReset}
          updatingGame={updatingGame}
          onToggleMenu={() => setShowGameMenu(!showGameMenu)}
          onCloseMenu={() => setShowGameMenu(false)}
          onTogglePause={handleTogglePause}
          onToggleGameEventNotifications={handleToggleGameEventNotifications}
          onStatsTrackingChange={handleStatsTrackingChange}
          onShowResetConfirm={setShowResetConfirm}
          onClearEventsChange={setClearEventsOnReset}
          onResetGame={handleResetGame}
          // Reopen game (for completed games)
          showReopenConfirm={showReopenConfirm}
          reopeningGame={reopeningGame}
          onShowReopenConfirm={setShowReopenConfirm}
          onReopenGame={handleReopenGame}
          // Per-team stats tracking
          homeTeamName={homeTeam?.team.name}
          awayTeamName={awayTeam?.team.name}
          homeTeamStatsFeatures={homeTeamData?.statsFeatures}
          awayTeamStatsFeatures={awayTeamData?.statsFeatures}
          onTeamStatsTrackingChange={handleTeamStatsTrackingChange}
          updatingTeamStats={updatingGameTeam}
        />

        <StickyScoreBar
          status={game.status}
          elapsedSeconds={elapsedSeconds}
          isPaused={!!game.pausedAt}
          durationMinutes={game.format.durationMinutes}
          halfIndicator={halfIndicator}
          firstHalfEnd={game.firstHalfEnd}
          actualStart={game.actualStart}
          actualEnd={game.actualEnd}
          secondHalfStart={game.secondHalfStart}
          homeTeamName={homeTeam?.team.name || 'Home Team'}
          awayTeamName={awayTeam?.team.name || 'Away Team'}
          homeScore={homeScore}
          awayScore={awayScore}
          highlightedScore={highlightedScore}
          venue={game.venue}
          scheduledStart={game.scheduledStart}
          isActivePlay={isActivePlay}
          recordingGoal={false}
          updatingGame={updatingGame}
          showEndGameConfirm={showEndGameConfirm}
          onStartFirstHalf={handleStartFirstHalf}
          onEndFirstHalf={handleEndFirstHalf}
          onStartSecondHalf={handleStartSecondHalf}
          onEndGame={handleEndGame}
          onShowEndGameConfirm={setShowEndGameConfirm}
          onGoalClick={handleGoalClick}
        />

        <SyncStatus />

        {/* Main Tabs */}
        <div className="rounded-lg bg-white shadow dark:bg-slate-900">
          {/* Tab Navigation */}
          <div className="border-b border-gray-200 dark:border-slate-700">
            <nav className="-mb-px flex">
              {visibleTabs.map((tab) => (
                <button
                  key={tab}
                  onClick={() => setActiveTab(tab)}
                  className={`border-b-2 px-6 py-3 text-sm font-medium transition-colors ${
                    activeTab === tab
                      ? 'border-blue-500 text-blue-600 dark:text-blue-400'
                      : 'border-transparent text-gray-500 hover:border-gray-300 hover:text-gray-700 dark:text-slate-400 dark:hover:border-slate-600 dark:hover:text-slate-300'
                  }`}
                  type="button"
                >
                  {tab.charAt(0).toUpperCase() + tab.slice(1)}
                </button>
              ))}
              <FilmTab
                gameId={game.id}
                teamIds={(game.teams ?? []).map(({ team }) => team.id)}
              />
            </nav>
          </div>

          {/* Tab Content */}
          <div className="p-4 sm:p-6">
            {/* Lineup Tab */}
            {activeTab === 'lineup' && showLineupTab && (
              <div className="space-y-4">
                {/* Team Selector */}
                <div className="flex justify-center gap-2">
                  <button
                    onClick={() => setActiveTeam('home')}
                    className={`rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
                      activeTeam === 'home'
                        ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300'
                        : 'bg-gray-100 text-gray-600 hover:bg-gray-200 dark:bg-slate-800 dark:text-slate-400 dark:hover:bg-slate-600'
                    }`}
                    type="button"
                  >
                    {homeTeam?.team.name || 'Home'}
                  </button>
                  <button
                    onClick={() => setActiveTeam('away')}
                    className={`rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
                      activeTeam === 'away'
                        ? 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300'
                        : 'bg-gray-100 text-gray-600 hover:bg-gray-200 dark:bg-slate-800 dark:text-slate-400 dark:hover:bg-slate-600'
                    }`}
                    type="button"
                  >
                    {awayTeam?.team.name || 'Away'}
                  </button>
                </div>

                {/* Lineup Content */}
                {activeTeam === 'home' && homeTeam && (
                  <GameLineupTab
                    gameTeamId={homeTeam.id}
                    gameId={gameId}
                    teamId={homeTeam.team.id}
                    teamName={homeTeam.team.name}
                    teamColor={homeTeam.team.homePrimaryColor || '#3B82F6'}
                    isManaged={homeTeam.team.isManaged}
                    playersPerTeam={game.format.playersPerTeam}
                    gameStatus={game.status}
                    currentPeriod={currentPeriod}
                    currentPeriodSeconds={currentPeriodSeconds}
                    onFormationChange={(formation, periodSecs) =>
                      handleFormationChange(homeTeam.id, formation, periodSecs)
                    }
                    onFieldPlayerClickForSub={handleFieldPlayerClickForSub}
                    hasBenchSelectionActive={panelBenchSelection !== null}
                    onEmptyPositionClickForSub={
                      isActivePlay ? setEmptyPositionForSub : undefined
                    }
                    queuedPlayerIds={queuedPlayerIds}
                    selectedFieldPlayerId={selectedFieldPlayerId}
                    onEmptyPositionClick={
                      isLineupSetupPhase
                        ? setSelectedPositionForLineup
                        : undefined
                    }
                    onFieldPlayerClickForLineup={
                      isLineupSetupPhase
                        ? setSelectedFieldPlayerForLineup
                        : undefined
                    }
                    hideBench={isLineupSetupPhase || isActivePlay}
                    statsFeatures={homeEffectiveFeatures}
                    onAddToFieldClick={getAddToFieldHandler(
                      homeOnField.length,
                      homeEffectiveFeatures.trackPositions,
                    )}
                    gameEvents={
                      homeTeam.events?.map((e) => ({
                        id: e.id,
                        playerId: e.playerId,
                        externalPlayerName: e.externalPlayerName,
                        eventType: e.eventType,
                        period: e.period ?? '1',
                        periodSecond: e.periodSecond,
                        childEvents: e.childEvents?.map((ce) => ({
                          playerId: ce.playerId,
                          externalPlayerName: ce.externalPlayerName,
                          eventType: ce.eventType,
                        })),
                      })) ?? []
                    }
                    onFieldPlayerClickForSwap={setFieldPlayerForSwap}
                  />
                )}
                {activeTeam === 'away' && awayTeam && (
                  <GameLineupTab
                    gameTeamId={awayTeam.id}
                    gameId={gameId}
                    teamId={awayTeam.team.id}
                    teamName={awayTeam.team.name}
                    teamColor={awayTeam.team.homePrimaryColor || '#EF4444'}
                    isManaged={awayTeam.team.isManaged}
                    playersPerTeam={game.format.playersPerTeam}
                    gameStatus={game.status}
                    currentPeriod={currentPeriod}
                    currentPeriodSeconds={currentPeriodSeconds}
                    onFormationChange={(formation, periodSecs) =>
                      handleFormationChange(awayTeam.id, formation, periodSecs)
                    }
                    onFieldPlayerClickForSub={handleFieldPlayerClickForSub}
                    hasBenchSelectionActive={panelBenchSelection !== null}
                    onEmptyPositionClickForSub={
                      isActivePlay ? setEmptyPositionForSub : undefined
                    }
                    queuedPlayerIds={queuedPlayerIds}
                    selectedFieldPlayerId={selectedFieldPlayerId}
                    onEmptyPositionClick={
                      isLineupSetupPhase
                        ? setSelectedPositionForLineup
                        : undefined
                    }
                    onFieldPlayerClickForLineup={
                      isLineupSetupPhase
                        ? setSelectedFieldPlayerForLineup
                        : undefined
                    }
                    hideBench={isLineupSetupPhase || isActivePlay}
                    statsFeatures={awayEffectiveFeatures}
                    onAddToFieldClick={getAddToFieldHandler(
                      awayOnField.length,
                      awayEffectiveFeatures.trackPositions,
                    )}
                    gameEvents={
                      awayTeam.events?.map((e) => ({
                        id: e.id,
                        playerId: e.playerId,
                        externalPlayerName: e.externalPlayerName,
                        eventType: e.eventType,
                        period: e.period ?? '1',
                        periodSecond: e.periodSecond,
                        childEvents: e.childEvents?.map((ce) => ({
                          playerId: ce.playerId,
                          externalPlayerName: ce.externalPlayerName,
                          eventType: ce.eventType,
                        })),
                      })) ?? []
                    }
                    onFieldPlayerClickForSwap={setFieldPlayerForSwap}
                  />
                )}
              </div>
            )}

            {/* Stats Tab - Game Summary and Playing Time */}
            {activeTab === 'stats' && (
              <div className="space-y-6">
                {/* Game Summary - shown for completed games */}
                {game.status === GameStatus.Completed &&
                  homeTeam &&
                  awayTeam && (
                    <GameSummaryPresentation
                      homeTeam={{
                        id: homeTeam.id,
                        teamType: 'home',
                        team: {
                          id: homeTeam.team.id,
                          name: homeTeam.team.name,
                          homePrimaryColor: homeTeam.team.homePrimaryColor,
                        },
                        events: homeTeam.events?.map((e) => ({
                          id: e.id,
                          createdAt: e.createdAt,
                          period: e.period,
                          periodSecond: e.periodSecond,
                          playerId: e.playerId,
                          externalPlayerName: e.externalPlayerName,
                          externalPlayerNumber: e.externalPlayerNumber,
                          player: e.player,
                          eventType: e.eventType,
                          childEvents: e.childEvents,
                        })),
                      }}
                      awayTeam={{
                        id: awayTeam.id,
                        teamType: 'away',
                        team: {
                          id: awayTeam.team.id,
                          name: awayTeam.team.name,
                          homePrimaryColor: awayTeam.team.homePrimaryColor,
                        },
                        events: awayTeam.events?.map((e) => ({
                          id: e.id,
                          createdAt: e.createdAt,
                          period: e.period,
                          periodSecond: e.periodSecond,
                          playerId: e.playerId,
                          externalPlayerName: e.externalPlayerName,
                          externalPlayerNumber: e.externalPlayerNumber,
                          player: e.player,
                          eventType: e.eventType,
                          childEvents: e.childEvents,
                        })),
                      }}
                    />
                  )}

                {/* Player Statistics Section */}
                <div className="space-y-4">
                  <h3 className="text-lg font-semibold text-gray-900 dark:text-slate-100">
                    Player Statistics
                  </h3>

                  {/* Team Selector */}
                  <div className="flex justify-center gap-2">
                    <button
                      onClick={() => setActiveTeam('home')}
                      className={`rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
                        activeTeam === 'home'
                          ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300'
                          : 'bg-gray-100 text-gray-600 hover:bg-gray-200 dark:bg-slate-800 dark:text-slate-400 dark:hover:bg-slate-600'
                      }`}
                      type="button"
                    >
                      {homeTeam?.team.name || 'Home'}
                    </button>
                    <button
                      onClick={() => setActiveTeam('away')}
                      className={`rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
                        activeTeam === 'away'
                          ? 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300'
                          : 'bg-gray-100 text-gray-600 hover:bg-gray-200 dark:bg-slate-800 dark:text-slate-400 dark:hover:bg-slate-600'
                      }`}
                      type="button"
                    >
                      {awayTeam?.team.name || 'Away'}
                    </button>
                  </div>

                  {/* Stats Content - Now using GameStats component */}
                  {activeTeam === 'home' && homeTeam && (
                    <GameStats
                      teamName={homeTeam.team.name}
                      teamColor={homeTeam.team.homePrimaryColor || '#3B82F6'}
                      players={homeTeam.players || []}
                      elapsedSeconds={
                        isActivePlay ? syncedTime.periodSecond : undefined
                      }
                      isLoading={loading && !data}
                    />
                  )}
                  {activeTeam === 'away' && awayTeam && (
                    <GameStats
                      teamName={awayTeam.team.name}
                      teamColor={awayTeam.team.homePrimaryColor || '#EF4444'}
                      players={awayTeam.players || []}
                      elapsedSeconds={
                        isActivePlay ? syncedTime.periodSecond : undefined
                      }
                      isLoading={loading && !data}
                    />
                  )}
                </div>
              </div>
            )}

            {/* Events Tab */}
            {activeTab === 'events' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-semibold text-gray-900 dark:text-slate-100">
                    Match Events
                  </h3>
                  <button
                    type="button"
                    onClick={() => setShowManualGoalModal(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-green-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-green-700"
                  >
                    <svg
                      className="h-4 w-4"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M12 4v16m8-8H4"
                      />
                    </svg>
                    Add Goal
                  </button>
                </div>
                {(() => {
                  // Player info type for resolved names
                  type PlayerInfo = {
                    firstName?: string | null;
                    lastName?: string | null;
                    email?: string | null;
                  };

                  // Define event types for the timeline
                  type MatchEvent = {
                    id: string;
                    createdAt: string;
                    eventType:
                      | 'goal'
                      | 'substitution'
                      | 'position_swap'
                      | 'starter_entry'
                      | 'formation_change'
                      | 'game_start'
                      | 'period_start'
                      | 'period_end'
                      | 'game_end';
                    periodSecond: number;
                    teamType: string;
                    teamName: string;
                    teamColor: string;
                    // Timing event-specific
                    period?: string | null;
                    // Goal-specific
                    playerId?: string | null;
                    externalPlayerName?: string | null;
                    externalPlayerNumber?: string | null;
                    player?: PlayerInfo | null;
                    assist?: {
                      playerId?: string | null;
                      externalPlayerName?: string | null;
                      externalPlayerNumber?: string | null;
                      player?: PlayerInfo | null;
                    } | null;
                    // Substitution-specific
                    playerOut?: {
                      playerId?: string | null;
                      externalPlayerName?: string | null;
                      externalPlayerNumber?: string | null;
                      player?: PlayerInfo | null;
                    };
                    playerIn?: {
                      playerId?: string | null;
                      externalPlayerName?: string | null;
                      externalPlayerNumber?: string | null;
                      player?: PlayerInfo | null;
                    };
                    // Position swap-specific
                    swapPlayer1?: {
                      playerId?: string | null;
                      externalPlayerName?: string | null;
                      externalPlayerNumber?: string | null;
                      position?: string | null;
                      player?: PlayerInfo | null;
                    };
                    swapPlayer2?: {
                      playerId?: string | null;
                      externalPlayerName?: string | null;
                      externalPlayerNumber?: string | null;
                      position?: string | null;
                      player?: PlayerInfo | null;
                    };
                    // Formation change-specific
                    newFormation?: string | null;
                    // Period event child events (players entering/exiting)
                    childEvents?: ChildEventData[];
                  };

                  const matchEvents: MatchEvent[] = [];

                  // Helper to process events for a team
                  const processTeamEvents = (
                    gameTeam: typeof homeTeam,
                    teamType: 'home' | 'away',
                    defaultColor: string,
                  ) => {
                    if (!gameTeam?.events) return;

                    // Track child events of period events (should not be shown separately)
                    const periodChildEventIds = new Set<string>();

                    // First pass: collect all child event IDs from period and game end events
                    gameTeam.events.forEach((event) => {
                      if (
                        (event.eventType?.name === 'PERIOD_START' ||
                          event.eventType?.name === 'PERIOD_END') &&
                        event.childEvents
                      ) {
                        event.childEvents.forEach((child) => {
                          periodChildEventIds.add(child.id);
                        });
                      }
                    });

                    const eventsOfType = (name: string) =>
                      (gameTeam.events ?? []).filter(
                        (e) =>
                          e.eventType?.name === name &&
                          !periodChildEventIds.has(e.id),
                      );
                    const assistByGoal = linkEvents(
                      eventsOfType('GOAL'),
                      eventsOfType('ASSIST'),
                    );
                    const subInBySubOut = linkEvents(
                      eventsOfType('SUBSTITUTION_OUT'),
                      eventsOfType('SUBSTITUTION_IN'),
                    );
                    const pairedSubInIds = new Set(
                      [...subInBySubOut.values()].map((e) => e.id),
                    );
                    const swaps = eventsOfType('POSITION_SWAP');
                    const secondSwapByFirst = linkEvents(swaps, swaps);
                    const secondSwapIds = new Set(
                      [...secondSwapByFirst.values()].map((e) => e.id),
                    );

                    gameTeam.events.forEach((event) => {
                      // Skip events that are children of period events
                      if (periodChildEventIds.has(event.id)) {
                        return;
                      }
                      // Process GOAL events
                      if (event.eventType?.name === 'GOAL') {
                        const assistEvent = assistByGoal.get(event.id);
                        matchEvents.push({
                          id: event.id,
                          createdAt: event.createdAt,
                          eventType: 'goal',
                          period: event.period,
                          periodSecond: event.periodSecond,
                          teamType,
                          teamName: gameTeam.team.name,
                          teamColor:
                            gameTeam.team.homePrimaryColor || defaultColor,
                          playerId: event.playerId,
                          externalPlayerName: event.externalPlayerName,
                          externalPlayerNumber: event.externalPlayerNumber,
                          player: event.player,
                          assist: assistEvent
                            ? {
                                playerId: assistEvent.playerId,
                                externalPlayerName:
                                  assistEvent.externalPlayerName,
                                externalPlayerNumber:
                                  assistEvent.externalPlayerNumber,
                                player: assistEvent.player,
                              }
                            : null,
                        });
                      }

                      // Process SUBSTITUTION_OUT events, with the SUBSTITUTION_IN they brought on
                      if (event.eventType?.name === 'SUBSTITUTION_OUT') {
                        const subInEvent = subInBySubOut.get(event.id);

                        matchEvents.push({
                          id: event.id,
                          createdAt: event.createdAt,
                          eventType: 'substitution',
                          period: event.period,
                          periodSecond: event.periodSecond,
                          teamType,
                          teamName: gameTeam.team.name,
                          teamColor:
                            gameTeam.team.homePrimaryColor || defaultColor,
                          playerOut: {
                            playerId: event.playerId,
                            externalPlayerName: event.externalPlayerName,
                            externalPlayerNumber: event.externalPlayerNumber,
                            player: event.player,
                          },
                          playerIn: subInEvent
                            ? {
                                playerId: subInEvent.playerId,
                                externalPlayerName:
                                  subInEvent.externalPlayerName,
                                externalPlayerNumber:
                                  subInEvent.externalPlayerNumber,
                                player: subInEvent.player,
                              }
                            : undefined,
                        });
                      }

                      // Process POSITION_SWAP events (each swap is recorded as a pair)
                      if (
                        event.eventType?.name === 'POSITION_SWAP' &&
                        !secondSwapIds.has(event.id)
                      ) {
                        const pairedSwap = secondSwapByFirst.get(event.id);

                        matchEvents.push({
                          id: event.id,
                          createdAt: event.createdAt,
                          eventType: 'position_swap',
                          period: event.period,
                          periodSecond: event.periodSecond,
                          teamType,
                          teamName: gameTeam.team.name,
                          teamColor:
                            gameTeam.team.homePrimaryColor || defaultColor,
                          swapPlayer1: {
                            playerId: event.playerId,
                            externalPlayerName: event.externalPlayerName,
                            externalPlayerNumber: event.externalPlayerNumber,
                            position: event.position,
                            player: event.player,
                          },
                          swapPlayer2: pairedSwap
                            ? {
                                playerId: pairedSwap.playerId,
                                externalPlayerName:
                                  pairedSwap.externalPlayerName,
                                externalPlayerNumber:
                                  pairedSwap.externalPlayerNumber,
                                position: pairedSwap.position,
                                player: pairedSwap.player,
                              }
                            : undefined,
                        });
                      }

                      // Process SUBSTITUTION_IN events with nobody going off: starters at
                      // second 0, or a player added to an empty spot during play
                      if (
                        event.eventType?.name === 'SUBSTITUTION_IN' &&
                        !pairedSubInIds.has(event.id)
                      ) {
                        matchEvents.push({
                          id: event.id,
                          createdAt: event.createdAt,
                          eventType:
                            event.periodSecond === 0
                              ? 'starter_entry'
                              : 'substitution',
                          period: event.period,
                          periodSecond: event.periodSecond,
                          teamType,
                          teamName: gameTeam.team.name,
                          teamColor:
                            gameTeam.team.homePrimaryColor || defaultColor,
                          playerIn: {
                            playerId: event.playerId,
                            externalPlayerName: event.externalPlayerName,
                            externalPlayerNumber: event.externalPlayerNumber,
                            player: event.player,
                          },
                        });
                      }

                      // Process FORMATION_CHANGE events
                      if (event.eventType?.name === 'FORMATION_CHANGE') {
                        matchEvents.push({
                          id: event.id,
                          createdAt: event.createdAt,
                          eventType: 'formation_change',
                          period: event.period,
                          periodSecond: event.periodSecond,
                          teamType,
                          teamName: gameTeam.team.name,
                          teamColor:
                            gameTeam.team.homePrimaryColor || defaultColor,
                          newFormation: event.formation,
                        });
                      }

                      // Note: GAME_START events are not displayed - PERIOD_START period 1 serves as the game start indicator

                      // Helper to build child event data from childEvents array
                      const buildChildEvents = (
                        children: typeof event.childEvents,
                      ): ChildEventData[] => {
                        if (!children) return [];
                        return children.map((child) => ({
                          id: child.id,
                          playerName:
                            child.externalPlayerName ||
                            (child.externalPlayerNumber
                              ? `#${child.externalPlayerNumber}`
                              : null) ||
                            (child.player
                              ? `${child.player.firstName || ''} ${child.player.lastName || ''}`.trim() ||
                                'Unknown'
                              : 'Unknown'),
                          position: (child as { position?: string }).position,
                        }));
                      };

                      // Process PERIOD_START events (show all - period 1 implies game started)
                      if (event.eventType?.name === 'PERIOD_START') {
                        matchEvents.push({
                          id: event.id,
                          createdAt: event.createdAt,
                          eventType: 'period_start',
                          periodSecond: event.periodSecond,
                          teamType,
                          teamName: gameTeam.team.name,
                          teamColor:
                            gameTeam.team.homePrimaryColor || defaultColor,
                          period: event.period,
                          childEvents: buildChildEvents(event.childEvents),
                        });
                      }

                      // Process PERIOD_END events
                      // For final period (determined by format.numberOfPeriods), this serves as the "game end" indicator
                      // (similar to how PERIOD_START period=1 serves as "game start")
                      if (event.eventType?.name === 'PERIOD_END') {
                        // Check if this is the final period using numberOfPeriods from game format
                        const numberOfPeriods =
                          game.format?.numberOfPeriods ?? 2;
                        const isFinalPeriod =
                          event.period === String(numberOfPeriods);
                        matchEvents.push({
                          id: event.id,
                          createdAt: event.createdAt,
                          // Use 'game_end' type for final period to show "Full Time" label
                          eventType: isFinalPeriod ? 'game_end' : 'period_end',
                          periodSecond: event.periodSecond,
                          teamType,
                          teamName: gameTeam.team.name,
                          teamColor:
                            gameTeam.team.homePrimaryColor || defaultColor,
                          period: event.period,
                          childEvents: buildChildEvents(event.childEvents),
                        });
                      }
                    });
                  };

                  // Process both teams
                  processTeamEvents(homeTeam, 'home', '#3B82F6');
                  processTeamEvents(awayTeam, 'away', '#EF4444');

                  matchEvents.sort(compareMatchEventsLatestFirst);

                  // Helper to get player name from event data or team roster
                  const getPlayerName = (
                    playerId?: string | null,
                    externalName?: string | null,
                    externalNumber?: string | null,
                    player?: PlayerInfo | null,
                    team?: typeof homeTeam,
                  ) => {
                    // Priority 1: External player name (for unmanaged teams)
                    if (externalName) return externalName;
                    // Priority 2: External player number
                    if (externalNumber) return `#${externalNumber}`;
                    // Priority 3: Player data from event relation (most reliable)
                    if (player) {
                      const name = `${player.firstName || ''} ${
                        player.lastName || ''
                      }`.trim();
                      return name || player.email || 'Unknown';
                    }
                    // Priority 4: Fallback to game players lookup
                    if (playerId && team?.players) {
                      const gamePlayer = team.players.find(
                        (p) => p.playerId === playerId,
                      );
                      if (gamePlayer?.playerName) {
                        return gamePlayer.playerName;
                      }
                    }
                    return 'Unknown';
                  };

                  if (matchEvents.length === 0) {
                    return (
                      <div className="py-8 text-center text-gray-500 dark:text-slate-400">
                        <p>No events recorded yet</p>
                      </div>
                    );
                  }

                  // Helper to check if deleting based on event type
                  const isDeletingEvent = (
                    eventId: string,
                    _eventType: EventCardType,
                  ) => {
                    // If this event is the target of cascade delete
                    if (deleteTarget?.id === eventId) {
                      return (
                        deletingWithCascade ||
                        deletingGoal ||
                        deletingSubstitution ||
                        deletingPositionSwap ||
                        deletingStarterEntry
                      );
                    }
                    return false;
                  };

                  // Helper to check if checking dependents for this event
                  const isCheckingEvent = (eventId: string) => {
                    return deleteTarget?.id === eventId && checkingDependents;
                  };

                  return (
                    <div className="space-y-3">
                      {matchEvents.map((event) => {
                        const team =
                          event.teamType === 'home' ? homeTeam : awayTeam;

                        // Resolve player names based on event type
                        const scorerName =
                          event.eventType === 'goal'
                            ? getPlayerName(
                                event.playerId,
                                event.externalPlayerName,
                                event.externalPlayerNumber,
                                event.player,
                                team,
                              )
                            : undefined;

                        const assisterName =
                          event.eventType === 'goal' && event.assist
                            ? getPlayerName(
                                event.assist.playerId,
                                event.assist.externalPlayerName,
                                null,
                                event.assist.player,
                                team,
                              )
                            : null;

                        const playerInName = event.playerIn
                          ? getPlayerName(
                              event.playerIn.playerId,
                              event.playerIn.externalPlayerName,
                              event.playerIn.externalPlayerNumber,
                              event.playerIn.player,
                              team,
                            )
                          : undefined;

                        const playerOutName = event.playerOut
                          ? getPlayerName(
                              event.playerOut.playerId,
                              event.playerOut.externalPlayerName,
                              event.playerOut.externalPlayerNumber,
                              event.playerOut.player,
                              team,
                            )
                          : undefined;

                        const player1Name =
                          event.eventType === 'position_swap'
                            ? getPlayerName(
                                event.swapPlayer1?.playerId,
                                event.swapPlayer1?.externalPlayerName,
                                event.swapPlayer1?.externalPlayerNumber,
                                event.swapPlayer1?.player,
                                team,
                              )
                            : undefined;

                        const player2Name =
                          event.eventType === 'position_swap'
                            ? getPlayerName(
                                event.swapPlayer2?.playerId,
                                event.swapPlayer2?.externalPlayerName,
                                event.swapPlayer2?.externalPlayerNumber,
                                event.swapPlayer2?.player,
                                team,
                              )
                            : undefined;

                        return (
                          <EventCard
                            key={event.id}
                            id={event.id}
                            eventType={event.eventType}
                            periodSecond={event.periodSecond}
                            teamName={event.teamName}
                            teamColor={event.teamColor}
                            scorerName={scorerName}
                            assisterName={assisterName}
                            playerInName={playerInName}
                            playerOutName={playerOutName}
                            player1Name={player1Name}
                            player1Position={event.swapPlayer1?.position}
                            player2Name={player2Name}
                            player2Position={event.swapPlayer2?.position}
                            newFormation={event.newFormation}
                            period={event.period}
                            childEvents={event.childEvents}
                            onDeleteClick={
                              DELETABLE_EVENT_TYPES.includes(event.eventType) &&
                              !pendingEventIds.has(event.id)
                                ? handleDeleteClick
                                : undefined
                            }
                            onEdit={
                              event.eventType === 'goal' &&
                              !pendingEventIds.has(event.id)
                                ? () =>
                                    setEditGoalData({
                                      team: event.teamType as 'home' | 'away',
                                      goal: {
                                        id: event.id,
                                        period: event.period || '1',
                                        periodSecond: event.periodSecond,
                                        playerId: event.playerId,
                                        externalPlayerName:
                                          event.externalPlayerName,
                                        externalPlayerNumber:
                                          event.externalPlayerNumber,
                                        assist: event.assist
                                          ? {
                                              playerId: event.assist.playerId,
                                              externalPlayerName:
                                                event.assist.externalPlayerName,
                                              externalPlayerNumber:
                                                event.assist
                                                  .externalPlayerNumber,
                                            }
                                          : null,
                                      },
                                    })
                                : undefined
                            }
                            isDeleting={isDeletingEvent(
                              event.id,
                              event.eventType,
                            )}
                            isCheckingDependents={isCheckingEvent(event.id)}
                            isHighlighted={isEventHighlighted(event.id)}
                          />
                        );
                      })}
                    </div>
                  );
                })()}
              </div>
            )}
          </div>
        </div>

        {/* Goal Modal - New Goal */}
        {goalModalTeam && (
          <GoalModal
            gameTeamId={goalModalTeam === 'home' ? homeTeam!.id : awayTeam!.id}
            gameId={gameId!}
            teamId={
              goalModalTeam === 'home' ? homeTeam!.team.id : awayTeam!.team.id
            }
            teamName={
              goalModalTeam === 'home'
                ? homeTeam!.team.name
                : awayTeam!.team.name
            }
            teamColor={
              goalModalTeam === 'home'
                ? homeTeam!.team.homePrimaryColor || '#3B82F6'
                : awayTeam!.team.homePrimaryColor || '#EF4444'
            }
            onField={goalModalTeam === 'home' ? homeOnField : awayOnField}
            bench={goalModalTeam === 'home' ? homeBench : awayBench}
            period={currentPeriod}
            periodSecond={currentPeriodSeconds}
            onClose={() => setGoalModalTeam(null)}
            statsFeatures={getEffectiveStatsFeatures(goalModalTeam)}
          />
        )}

        {/* Goal Modal - Edit Goal */}
        {editGoalData && (
          <GoalModal
            gameTeamId={
              editGoalData.team === 'home' ? homeTeam!.id : awayTeam!.id
            }
            gameId={gameId!}
            teamId={
              editGoalData.team === 'home'
                ? homeTeam!.team.id
                : awayTeam!.team.id
            }
            teamName={
              editGoalData.team === 'home'
                ? homeTeam!.team.name
                : awayTeam!.team.name
            }
            teamColor={
              editGoalData.team === 'home'
                ? homeTeam!.team.homePrimaryColor || '#3B82F6'
                : awayTeam!.team.homePrimaryColor || '#EF4444'
            }
            onField={editGoalData.team === 'home' ? homeOnField : awayOnField}
            bench={editGoalData.team === 'home' ? homeBench : awayBench}
            period={editGoalData.goal.period}
            periodSecond={editGoalData.goal.periodSecond}
            onClose={() => setEditGoalData(null)}
            editGoal={editGoalData.goal}
            statsFeatures={getEffectiveStatsFeatures(editGoalData.team)}
          />
        )}

        {/* Manual Goal Modal - Add missed goals at any time */}
        {showManualGoalModal && homeTeam && awayTeam && (
          <ManualGoalModal
            gameId={gameId!}
            homeTeam={{
              gameTeamId: homeTeam.id,
              teamId: homeTeam.team.id,
              teamName: homeTeam.team.name,
              teamColor: homeTeam.team.homePrimaryColor || '#3B82F6',
              teamType: 'home',
              onField: homeOnField,
              bench: homeBench,
              statsFeatures: getEffectiveStatsFeatures('home'),
            }}
            awayTeam={{
              gameTeamId: awayTeam.id,
              teamId: awayTeam.team.id,
              teamName: awayTeam.team.name,
              teamColor: awayTeam.team.homePrimaryColor || '#EF4444',
              teamType: 'away',
              onField: awayOnField,
              bench: awayBench,
              statsFeatures: getEffectiveStatsFeatures('away'),
            }}
            onClose={() => setShowManualGoalModal(false)}
          />
        )}

        {/* Lineup Panel - rendered via portal to sit outside <main> in the flex layout */}
        {isLineupSetupPhase &&
          homeTeam &&
          awayTeam &&
          document.getElementById('panel-portal') &&
          createPortal(
            <LineupPanel
              key={activeTeam}
              gameId={gameId!}
              gameTeamId={activeTeam === 'home' ? homeTeam.id : awayTeam.id}
              gameStatus={
                game.status === GameStatus.Scheduled ? 'SCHEDULED' : 'HALFTIME'
              }
              teamName={
                activeTeam === 'home' ? homeTeam.team.name : awayTeam.team.name
              }
              teamColor={
                activeTeam === 'home'
                  ? homeTeam.team.homePrimaryColor || '#3B82F6'
                  : awayTeam.team.homePrimaryColor || '#EF4444'
              }
              playersPerTeam={game?.format?.playersPerTeam || 5}
              trackPositions={
                activeTeam === 'home'
                  ? homeEffectiveFeatures.trackPositions
                  : awayEffectiveFeatures.trackPositions
              }
              formation={
                (activeTeam === 'home'
                  ? homeTeam.formation
                  : awayTeam.formation) ?? null
              }
              onField={activeTeam === 'home' ? homeOnField : awayOnField}
              bench={activeTeam === 'home' ? homeBench : awayBench}
              firstHalfLineup={
                game.status === GameStatus.Halftime
                  ? activeTeam === 'home'
                    ? homeOnField
                    : awayOnField
                  : undefined
              }
              gameEvents={
                (activeTeam === 'home'
                  ? homeTeam.events
                  : awayTeam.events
                )?.map((e) => ({
                  id: e.id,
                  playerId: e.playerId,
                  externalPlayerName: e.externalPlayerName,
                  eventType: e.eventType,
                  period: e.period ?? '1',
                  periodSecond: e.periodSecond,
                  childEvents: e.childEvents?.map((ce) => ({
                    playerId: ce.playerId,
                    externalPlayerName: ce.externalPlayerName,
                    eventType: ce.eventType,
                  })),
                })) ?? []
              }
              externalPositionSelection={selectedPositionForLineup}
              onExternalPositionHandled={() =>
                setSelectedPositionForLineup(null)
              }
              externalFieldPlayerSelection={selectedFieldPlayerForLineup}
              onExternalFieldPlayerHandled={() =>
                setSelectedFieldPlayerForLineup(null)
              }
              onQueuedPositionsChange={setLineupQueuedPositions}
              onSelectedPositionChange={setLineupSelectedPosition}
              onPlayerSelectionChange={setLineupPanelHasPlayerSelected}
              onSelectedFieldPlayerIdChange={setSelectedFieldPlayerId}
              onQueuedPlayerIdsChange={setQueuedPlayerIds}
              externalAddToField={addToFieldForLineup}
              onExternalAddToFieldHandled={() => setAddToFieldForLineup(null)}
            />,
            document.getElementById('panel-portal')!,
          )}

        {/* Inline Substitution Panel - show during active play only */}
        {isActivePlay && homeTeam && awayTeam && (
          <SubstitutionPanel
            key={activeTeam}
            gameTeamId={activeTeam === 'home' ? homeTeam.id : awayTeam.id}
            gameId={gameId!}
            teamName={
              activeTeam === 'home' ? homeTeam.team.name : awayTeam.team.name
            }
            teamColor={
              activeTeam === 'home'
                ? homeTeam.team.homePrimaryColor || '#3B82F6'
                : awayTeam.team.homePrimaryColor || '#EF4444'
            }
            onField={activeTeam === 'home' ? homeOnField : awayOnField}
            bench={activeTeam === 'home' ? homeBench : awayBench}
            period={currentPeriod}
            periodSecond={currentPeriodSeconds}
            executeImmediately={false}
            trackPositions={
              (activeTeam === 'home'
                ? homeEffectiveFeatures
                : awayEffectiveFeatures
              ).trackPositions
            }
            gameEvents={
              (activeTeam === 'home' ? homeTeam.events : awayTeam.events)?.map(
                (e) => ({
                  id: e.id,
                  playerId: e.playerId,
                  externalPlayerName: e.externalPlayerName,
                  eventType: e.eventType,
                  period: e.period ?? '1',
                  periodSecond: e.periodSecond,
                  childEvents: e.childEvents?.map((ce) => ({
                    playerId: ce.playerId,
                    externalPlayerName: ce.externalPlayerName,
                    eventType: ce.eventType,
                  })),
                }),
              ) ?? []
            }
            externalFieldPlayerSelection={selectedFieldPlayerForSub}
            onExternalSelectionHandled={() =>
              setSelectedFieldPlayerForSub(null)
            }
            onBenchSelectionChange={setPanelBenchSelection}
            externalFieldPlayerToReplace={fieldPlayerToReplaceForPanel}
            onExternalFieldPlayerToReplaceHandled={() =>
              setFieldPlayerToReplaceForPanel(null)
            }
            externalFieldPlayerForSwap={fieldPlayerForSwap}
            onExternalFieldPlayerForSwapHandled={() =>
              setFieldPlayerForSwap(null)
            }
            externalEmptyPosition={emptyPositionForSub}
            onExternalEmptyPositionHandled={() => setEmptyPositionForSub(null)}
            onPanelStateChange={setSubPanelState}
            onQueuedPlayerIdsChange={setQueuedPlayerIds}
            onSelectedFieldPlayerChange={setSelectedFieldPlayerId}
            externalAddToField={addToFieldForSub}
            onExternalAddToFieldHandled={() => setAddToFieldForSub(null)}
            onProjectedOnFieldCountChange={setProjectedOnFieldCount}
          />
        )}

        {/* Cascade Delete Modal */}
        {cascadeModalData && deleteTarget && (
          <CascadeDeleteModal
            isOpen={true}
            eventType={deleteTarget.eventType}
            dependentEvents={cascadeModalData.dependentEvents}
            warningMessage={cascadeModalData.warningMessage}
            isDeleting={deletingWithCascade}
            onConfirm={handleCascadeConfirm}
            onCancel={handleCascadeCancel}
          />
        )}

        {/* Conflict Resolution Modal */}
        <ConflictResolutionModal
          isOpen={conflictData !== null}
          conflictId={conflictData?.conflictId || ''}
          eventType={conflictData?.eventType || ''}
          period={conflictData?.period}
          periodSecond={conflictData?.periodSecond || 0}
          conflictingEvents={conflictData?.conflictingEvents || []}
          isResolving={resolvingConflict}
          onResolve={handleResolveConflict}
          onClose={() => setConflictData(null)}
        />
      </div>
    </PlayerNameDisplayProvider>
  );
};
