import { useState, useCallback, memo, useEffect, useMemo } from 'react';
import { useMutation } from '@apollo/client/react';

import { CreatePlayerModal } from '@garage/soccer-stats/ui-components';
import {
  RosterPlayer as GqlRosterPlayer,
  GameStatus,
} from '@garage/soccer-stats/graphql-codegen';

import { useLineup, RosterPlayer } from '../../hooks/use-lineup';
import {
  Formation,
  FormationPosition,
  getFormationsForTeamSize,
  getDefaultFormation,
  ALL_FORMATIONS,
} from '../../constants/positions';
import { FieldLineup } from '../presentation/field-lineup.presentation';
import { LineupBench } from '../presentation/lineup-bench.presentation';
import { OnFieldCardGrid } from '../presentation/on-field-card-grid.presentation';
import {
  CREATE_USER,
  ADD_PLAYER_TO_TEAM,
} from '../../services/users-graphql.service';
import { GET_TEAM_BY_ID } from '../../services/teams-graphql.service';
import { usePlayTime } from '../../hooks/use-play-time';

interface GameLineupTabProps {
  gameTeamId: string;
  gameId: string;
  teamId: string;
  teamName: string;
  teamColor?: string;
  isManaged: boolean;
  playersPerTeam: number;
  gameStatus?: GameStatus;
  currentPeriod?: string;
  currentPeriodSeconds?: number;
  onFormationChange?: (
    formation: string,
    periodSecond?: number,
  ) => Promise<void>;
  /**
   * Called when a field player is clicked during an in-progress game.
   * Used to trigger the inline substitution panel with this player pre-selected.
   */
  onFieldPlayerClickForSub?: (player: GqlRosterPlayer) => void;

  /**
   * When true, a bench player is selected in the substitution panel.
   * Field player clicks should complete the substitution instead of opening modal.
   */
  hasBenchSelectionActive?: boolean;

  /**
   * Set of game event IDs for players who are queued for substitution.
   * Used to show visual indicators on field players.
   */
  queuedPlayerIds?: Set<string>;

  /**
   * Game event ID of the currently selected field player (field-first flow).
   * Used to show a visual indicator on the field for the player being replaced.
   */
  selectedFieldPlayerId?: string | null;

  /**
   * Called when an empty position is clicked while bench selection is active in the sub panel.
   * Routes the position to the sub panel for the fill-empty-position flow.
   */
  onEmptyPositionClickForSub?: (position: string) => void;

  /**
   * Called when an empty position is clicked and lineup panel has a player selected.
   * Used to complete the player-first assignment flow.
   */
  onEmptyPositionClick?: (position: string) => void;

  /**
   * Called when a field player is clicked during lineup setup phase (SCHEDULED/HALFTIME).
   * Routes to the lineup panel for swap/position-change flows.
   */
  onFieldPlayerClickForLineup?: (player: GqlRosterPlayer) => void;

  /** Hide the bench/roster section (when LineupPanel provides it instead) */
  hideBench?: boolean;

  /**
   * Effective stats features for this team. Controls whether the full
   * positional field is shown or a simplified on-field/bench list.
   */
  statsFeatures?: { trackPositions: boolean; trackSubstitutions: boolean };

  /**
   * Called when user taps "Add to Field" in the On Field header during lineup
   * setup in substitution-only mode. Triggers the lineup panel to place the
   * currently selected player onto the field.
   */
  onAddToFieldClick?: () => void;

  /** Game events, used to compute live play time for the on-field card grid. */
  gameEvents?: Array<{
    id: string;
    playerId?: string | null;
    externalPlayerName?: string | null;
    eventType: { category: string; name?: string };
    period: string;
    periodSecond: number;
    childEvents?: Array<{
      playerId?: string | null;
      externalPlayerName?: string | null;
      eventType: { name: string };
    }>;
  }>;

  /**
   * A second on-field player clicked in the card grid while a field player
   * is already selected there (selectedFieldPlayerId is set). Completes a
   * position swap.
   */
  onFieldPlayerClickForSwap?: (player: GqlRosterPlayer) => void;
}

type ModalMode =
  | { type: 'closed' }
  | { type: 'assign-position'; position: FormationPosition }
  | {
      type: 'player-options';
      player: GqlRosterPlayer;
      position?: FormationPosition;
    }
  | { type: 'add-external'; target: 'lineup' | 'bench'; position?: string }
  | {
      type: 'substitute';
      playerOut: GqlRosterPlayer;
      position?: FormationPosition;
    }
  | { type: 'create-player'; position: FormationPosition }
  | {
      type: 'reassign-positions';
      newFormation: Formation;
      playersToReassign: Array<{
        player: GqlRosterPlayer;
        oldPosition: string;
      }>;
    };

// Helper to count position occurrences in a formation
function getPositionCounts(formation: Formation): Map<string, number> {
  const counts = new Map<string, number>();
  for (const pos of formation.positions) {
    counts.set(pos.position, (counts.get(pos.position) || 0) + 1);
  }
  return counts;
}

// Find players who need reassignment when changing formations
function findPlayersNeedingReassignment(
  currentPlayers: GqlRosterPlayer[],
  oldFormation: Formation,
  newFormation: Formation,
): Array<{ player: GqlRosterPlayer; oldPosition: string }> {
  const newPositionCounts = getPositionCounts(newFormation);
  const playersToReassign: Array<{
    player: GqlRosterPlayer;
    oldPosition: string;
  }> = [];

  // Group current players by their position
  const playersByPosition = new Map<string, GqlRosterPlayer[]>();
  for (const player of currentPlayers) {
    if (player.position) {
      const existing = playersByPosition.get(player.position) || [];
      existing.push(player);
      playersByPosition.set(player.position, existing);
    }
  }

  // Check each position group
  for (const [position, players] of playersByPosition) {
    const availableSlots = newPositionCounts.get(position) || 0;
    // If we have more players than slots, some need reassignment
    if (players.length > availableSlots) {
      // Keep the first N players (they fit), reassign the rest
      const playersToMove = players.slice(availableSlots);
      for (const player of playersToMove) {
        playersToReassign.push({ player, oldPosition: position });
      }
    }
  }

  return playersToReassign;
}

export const GameLineupTab = memo(function GameLineupTab({
  gameTeamId,
  gameId,
  teamId,
  teamName,
  teamColor = '#3B82F6',
  isManaged,
  playersPerTeam,
  gameStatus,
  currentPeriod = '1',
  currentPeriodSeconds = 0,
  onFormationChange,
  onFieldPlayerClickForSub,
  hasBenchSelectionActive = false,
  queuedPlayerIds = new Set(),
  selectedFieldPlayerId = null,
  onEmptyPositionClickForSub,
  onEmptyPositionClick,
  onFieldPlayerClickForLineup,
  hideBench = false,
  statsFeatures,
  onAddToFieldClick,
  gameEvents = [],
  onFieldPlayerClickForSwap,
}: GameLineupTabProps) {
  const trackPositions = statsFeatures?.trackPositions ?? true;
  const formations = getFormationsForTeamSize(playersPerTeam);
  const [selectedFormation, setSelectedFormation] = useState<Formation>(() =>
    getDefaultFormation(playersPerTeam),
  );
  const [modalMode, setModalMode] = useState<ModalMode>({ type: 'closed' });
  const [externalName, setExternalName] = useState('');
  const [externalNumber, setExternalNumber] = useState('');

  const [substitutionPeriod, setSubstitutionPeriod] = useState('1');
  const [substitutionPeriodSeconds, setSubstitutionPeriodSeconds] = useState(0);
  const [savingFormation, setSavingFormation] = useState(false);

  // Mutations for creating new players
  const [createUser, { loading: creatingUser }] = useMutation(CREATE_USER);
  const [addPlayerToTeam, { loading: addingToTeam }] = useMutation(
    ADD_PLAYER_TO_TEAM,
    {
      refetchQueries: [{ query: GET_TEAM_BY_ID, variables: { id: teamId } }],
      awaitRefetchQueries: true,
    },
  );

  const {
    onField,
    bench,
    availableRoster,
    teamRoster,
    loading,
    mutating,
    error,
    addPlayerToGameRoster,
    removeFromLineup,
    updatePosition,
    substitutePlayer,
    recordPositionChange,
    bringPlayerOntoField,
    refetchRoster,
    formation: savedFormation,
  } = useLineup({ gameTeamId, gameId });

  // Helper to get jersey number for a player (from roster for managed players, or externalPlayerNumber)
  const getJerseyNumber = useCallback(
    (player: GqlRosterPlayer): string => {
      // For external players, use externalPlayerNumber
      if (player.externalPlayerNumber) {
        return player.externalPlayerNumber;
      }
      // For managed roster players, look up jersey number from roster
      if (player.playerId && teamRoster) {
        const rosterPlayer = teamRoster.find(
          (rp) => rp.oduserId === player.playerId,
        );
        if (rosterPlayer?.jerseyNumber) {
          return rosterPlayer.jerseyNumber;
        }
      }
      return '?';
    },
    [teamRoster],
  );

  // Sync local formation state with backend formation
  useEffect(() => {
    if (savedFormation) {
      const found = ALL_FORMATIONS.find(
        (f: Formation) => f.code === savedFormation,
      );
      if (found) {
        setSelectedFormation(found);
      }
    }
  }, [savedFormation]);

  // State for tracking position reassignments
  const [reassignments, setReassignments] = useState<Map<string, string>>(
    new Map(),
  );

  // Execute the actual formation change (called directly or after reassignment)
  const executeFormationChange = useCallback(
    async (formation: Formation) => {
      const isGameActive =
        gameStatus === GameStatus.InProgress ||
        gameStatus === GameStatus.FirstHalf ||
        gameStatus === GameStatus.Halftime ||
        gameStatus === GameStatus.SecondHalf;

      if (onFormationChange) {
        setSavingFormation(true);
        try {
          if (isGameActive) {
            // Mid-game: record formation change event with current period seconds
            await onFormationChange(formation.code, currentPeriodSeconds);
          } else {
            // Pre-game: just update formation without event
            await onFormationChange(formation.code);
          }
          setSelectedFormation(formation);
        } catch (err) {
          console.error('Failed to update formation:', err);
        } finally {
          setSavingFormation(false);
        }
      } else {
        // No handler - just update local state
        setSelectedFormation(formation);
      }
    },
    [gameStatus, currentPeriodSeconds, onFormationChange],
  );

  // Handle formation selection change
  const handleFormationSelect = useCallback(
    async (formation: Formation) => {
      // Check if any players need reassignment
      const playersToReassign = findPlayersNeedingReassignment(
        onField,
        selectedFormation,
        formation,
      );

      if (playersToReassign.length > 0) {
        // Show reassignment modal
        setReassignments(new Map());
        setModalMode({
          type: 'reassign-positions',
          newFormation: formation,
          playersToReassign,
        });
        return;
      }

      // No reassignment needed - proceed with formation change
      await executeFormationChange(formation);
    },
    [onField, selectedFormation, executeFormationChange],
  );

  // Handle confirming position reassignments
  const handleConfirmReassignments = useCallback(async () => {
    if (modalMode.type !== 'reassign-positions') return;

    const { newFormation, playersToReassign } = modalMode;

    // Verify all players have been assigned - check each player has an entry
    const allAssigned = playersToReassign.every(({ player }) =>
      reassignments.has(player.gameEventId),
    );
    if (!allAssigned) {
      return; // Not all players assigned yet
    }

    setSavingFormation(true);
    try {
      // Update each player's position
      const isGameActive =
        gameStatus === GameStatus.InProgress ||
        gameStatus === GameStatus.FirstHalf ||
        gameStatus === GameStatus.Halftime ||
        gameStatus === GameStatus.SecondHalf;

      for (const { player } of playersToReassign) {
        const newPosition = reassignments.get(player.gameEventId);
        if (newPosition) {
          if (isGameActive) {
            // Use recordPositionChange for proper position-time tracking
            await recordPositionChange({
              playerEventId: player.gameEventId,
              newPosition,
              period: currentPeriod,
              periodSecond: currentPeriodSeconds,
              reason: 'FORMATION_CHANGE',
            });
          } else {
            // Game not started - just update position without time tracking
            await updatePosition(player.gameEventId, newPosition);
          }
        }
      }

      // Now change the formation
      await executeFormationChange(newFormation);
      setModalMode({ type: 'closed' });
      setReassignments(new Map());
    } catch (err) {
      console.error('Failed to reassign positions:', err);
    } finally {
      setSavingFormation(false);
    }
  }, [
    modalMode,
    reassignments,
    updatePosition,
    recordPositionChange,
    executeFormationChange,
    gameStatus,
    currentPeriod,
    currentPeriodSeconds,
  ]);

  // Check if game is in active play (including halftime for substitutions)
  const isActivePlay =
    gameStatus === GameStatus.FirstHalf ||
    gameStatus === GameStatus.SecondHalf ||
    gameStatus === GameStatus.Halftime ||
    gameStatus === GameStatus.InProgress;

  // Which phase of the game determines the default Lineup-tab view.
  type GamePhase = 'pregame' | 'live' | 'halftime' | 'fulltime';
  const phase: GamePhase =
    gameStatus === GameStatus.Halftime
      ? 'halftime'
      : gameStatus === GameStatus.Completed ||
          gameStatus === GameStatus.Cancelled
        ? 'fulltime'
        : gameStatus === GameStatus.FirstHalf ||
            gameStatus === GameStatus.SecondHalf ||
            gameStatus === GameStatus.InProgress
          ? 'live'
          : 'pregame';

  const defaultViewMode: 'field' | 'card' = phase === 'live' ? 'card' : 'field';
  const [viewModeOverride, setViewModeOverride] = useState<
    'field' | 'card' | null
  >(null);
  const viewMode = viewModeOverride ?? defaultViewMode;

  // Reset any manual override whenever the game moves to a new phase.
  useEffect(() => {
    setViewModeOverride(null);
  }, [phase]);

  // Handle position click on field
  const handlePositionClick = useCallback(
    (position: FormationPosition, assignedPlayer?: GqlRosterPlayer) => {
      if (assignedPlayer) {
        // Priority 1: If bench selection is active, complete the substitution
        if (hasBenchSelectionActive && onFieldPlayerClickForSub) {
          onFieldPlayerClickForSub(assignedPlayer);
          return;
        }

        // Priority 2: During lineup setup, route to lineup panel
        if (onFieldPlayerClickForLineup) {
          onFieldPlayerClickForLineup(assignedPlayer);
          return;
        }

        // Priority 3: During active play, trigger the inline substitution panel
        if (isActivePlay && onFieldPlayerClickForSub && bench.length > 0) {
          onFieldPlayerClickForSub(assignedPlayer);
          return;
        }

        // Otherwise, show the player options modal
        setModalMode({
          type: 'player-options',
          player: assignedPlayer,
          position,
        });
      } else {
        // Priority 1: During live play, always route empty-position clicks to
        // the substitution panel — whether or not a bench player is already
        // selected. With a bench player selected, this completes "bring
        // player onto field" immediately (existing behavior). With no bench
        // player selected yet, the panel's own handling opens it instead of
        // falling through to the pregame "assign player to position" modal,
        // which doesn't make sense mid-game.
        if (onEmptyPositionClickForSub) {
          onEmptyPositionClickForSub(position.position);
          return;
        }
        // Priority 2: If lineup panel callback is provided, route empty position clicks there
        if (onEmptyPositionClick) {
          onEmptyPositionClick(position.position);
          return;
        }
        setModalMode({ type: 'assign-position', position });
      }
    },
    [
      isActivePlay,
      hasBenchSelectionActive,
      onEmptyPositionClick,
      onEmptyPositionClickForSub,
      onFieldPlayerClickForSub,
      onFieldPlayerClickForLineup,
      bench.length,
    ],
  );

  // Simplified click handler for the player-list view (no position context)
  const handleOnFieldPlayerClick = useCallback(
    (player: GqlRosterPlayer) => {
      if (hasBenchSelectionActive && onFieldPlayerClickForSub) {
        onFieldPlayerClickForSub(player);
        return;
      }
      if (onFieldPlayerClickForLineup) {
        onFieldPlayerClickForLineup(player);
        return;
      }
      if (isActivePlay && onFieldPlayerClickForSub && bench.length > 0) {
        onFieldPlayerClickForSub(player);
      }
    },
    [
      isActivePlay,
      hasBenchSelectionActive,
      onFieldPlayerClickForSub,
      onFieldPlayerClickForLineup,
      bench.length,
    ],
  );

  // Card grid's on-field click handler: routes similarly to
  // handleOnFieldPlayerClick, but checks for an in-progress field-first
  // swap selection first (the card grid is the only place a second
  // on-field tap can complete a swap, since it's the only trackPositions
  // on-field view with per-player click targets that stays mounted during
  // live play).
  //
  // This intentionally does NOT delegate to handleOnFieldPlayerClick: that
  // function's final branch requires `bench.length > 0` (correct for its
  // other caller below, the trackPositions:false OnFieldCardGrid, where an
  // empty bench means there's no one to substitute in). The live-play card
  // grid has no such requirement — a field-first swap only needs two
  // on-field players, so gating the first tap on bench size makes swaps
  // unreachable for a squad with an empty bench. The logic is duplicated
  // here (minus the bench gate) rather than relaxing
  // handleOnFieldPlayerClick's gate, to avoid changing trackPositions:false
  // behavior.
  const handleOnFieldCardClick = useCallback(
    (player: GqlRosterPlayer) => {
      if (
        selectedFieldPlayerId &&
        selectedFieldPlayerId !== player.gameEventId &&
        onFieldPlayerClickForSwap
      ) {
        onFieldPlayerClickForSwap(player);
        return;
      }
      if (hasBenchSelectionActive && onFieldPlayerClickForSub) {
        onFieldPlayerClickForSub(player);
        return;
      }
      if (onFieldPlayerClickForLineup) {
        onFieldPlayerClickForLineup(player);
        return;
      }
      if (isActivePlay && onFieldPlayerClickForSub) {
        onFieldPlayerClickForSub(player);
      }
    },
    [
      selectedFieldPlayerId,
      onFieldPlayerClickForSwap,
      hasBenchSelectionActive,
      onFieldPlayerClickForSub,
      onFieldPlayerClickForLineup,
      isActivePlay,
    ],
  );

  // Assign roster player to a position
  const handleAssignRosterPlayer = useCallback(
    async (player: RosterPlayer, position: string) => {
      try {
        await addPlayerToGameRoster({
          playerId: player.oduserId,
          position,
        });
        setModalMode({ type: 'closed' });
      } catch (err) {
        console.error('Failed to add player to lineup:', err);
      }
    },
    [addPlayerToGameRoster],
  );

  // Assign bench player to a position (move from bench to lineup)
  const handleAssignBenchPlayerToPosition = useCallback(
    async (player: GqlRosterPlayer, position: string) => {
      const isGameActive =
        gameStatus === GameStatus.InProgress ||
        gameStatus === GameStatus.FirstHalf ||
        gameStatus === GameStatus.Halftime ||
        gameStatus === GameStatus.SecondHalf;

      try {
        if (isGameActive) {
          // During game: use bringPlayerOntoField which creates SUBSTITUTION_IN
          // without trying to remove the existing event (which may be SUBSTITUTION_OUT)
          const mutationInput = {
            playerId: player.playerId || undefined,
            externalPlayerName: player.externalPlayerName || undefined,
            externalPlayerNumber: player.externalPlayerNumber || undefined,
            position,
            period: currentPeriod,
            periodSecond: currentPeriodSeconds,
          };
          await bringPlayerOntoField(mutationInput);
        } else {
          // Pre-game: remove from bench, then add to lineup
          await removeFromLineup(player.gameEventId);

          if (player.playerId) {
            await addPlayerToGameRoster({
              playerId: player.playerId,
              position,
            });
          } else {
            await addPlayerToGameRoster({
              externalPlayerName: player.externalPlayerName || undefined,
              externalPlayerNumber: player.externalPlayerNumber || undefined,
              position,
            });
          }
        }
        setModalMode({ type: 'closed' });
      } catch (err) {
        console.error('Failed to move bench player to lineup:', err);
      }
    },
    [
      gameStatus,
      currentPeriod,
      currentPeriodSeconds,
      bringPlayerOntoField,
      addPlayerToGameRoster,
      removeFromLineup,
    ],
  );

  // Add external player
  const handleAddExternalPlayer = useCallback(
    async (target: 'lineup' | 'bench', position?: string) => {
      if (!externalName.trim()) return;

      try {
        // With position = starter, without = bench
        await addPlayerToGameRoster({
          externalPlayerName: externalName.trim(),
          externalPlayerNumber: externalNumber.trim() || undefined,
          position: target === 'lineup' ? position : undefined,
        });
        setExternalName('');
        setExternalNumber('');
        setModalMode({ type: 'closed' });
      } catch (err) {
        console.error('Failed to add external player:', err);
      }
    },
    [externalName, externalNumber, addPlayerToGameRoster],
  );

  // Add roster player to bench
  const handleAddToBench = useCallback(
    async (player: RosterPlayer) => {
      try {
        // No position = bench player
        await addPlayerToGameRoster({ playerId: player.oduserId });
      } catch (err) {
        console.error('Failed to add player to bench:', err);
      }
    },
    [addPlayerToGameRoster],
  );

  // Remove player from lineup/bench
  const handleRemovePlayer = useCallback(
    async (gameEventId: string) => {
      try {
        await removeFromLineup(gameEventId);
        setModalMode({ type: 'closed' });
      } catch (err) {
        console.error('Failed to remove player:', err);
      }
    },
    [removeFromLineup],
  );

  // Move bench player to position
  const handleBenchPlayerClick = useCallback((player: GqlRosterPlayer) => {
    setModalMode({ type: 'player-options', player });
  }, []);

  // Handle substitution
  const handleSubstitute = useCallback(
    async (playerOut: GqlRosterPlayer, benchPlayer: GqlRosterPlayer) => {
      try {
        await substitutePlayer({
          playerOutEventId: playerOut.gameEventId,
          playerInId: benchPlayer.playerId || undefined,
          externalPlayerInName: benchPlayer.externalPlayerName || undefined,
          externalPlayerInNumber: benchPlayer.externalPlayerNumber || undefined,
          period: substitutionPeriod,
          periodSecond: substitutionPeriodSeconds,
        });
        setModalMode({ type: 'closed' });
        setSubstitutionPeriod('1');
        setSubstitutionPeriodSeconds(0);
      } catch (err) {
        console.error('Failed to substitute player:', err);
      }
    },
    [substitutePlayer, substitutionPeriod, substitutionPeriodSeconds],
  );

  // Create new player, add to team roster, then add to lineup
  const handleCreatePlayerAndAddToLineup = useCallback(
    async (
      playerData: {
        firstName: string;
        lastName: string;
        email?: string;
        phone?: string;
        dateOfBirth?: string;
        jerseyNumber: string;
        primaryPosition: string;
      },
      position: string,
    ) => {
      try {
        // Step 1: Create the user
        const userResult = await createUser({
          variables: {
            createUserInput: {
              firstName: playerData.firstName,
              lastName: playerData.lastName,
              email: playerData.email || undefined,
              phone: playerData.phone || undefined,
              dateOfBirth: playerData.dateOfBirth || undefined,
            },
          },
        });

        const newUserId = userResult.data?.createUser?.id;
        if (!newUserId) {
          throw new Error('Failed to create user');
        }

        // Step 2: Add user to team roster
        await addPlayerToTeam({
          variables: {
            addPlayerToTeamInput: {
              teamId: teamId,
              playerId: newUserId,
              jerseyNumber: playerData.jerseyNumber,
              primaryPosition: playerData.primaryPosition,
            },
          },
        });

        // Step 3: Add player to lineup at the selected position
        await addPlayerToGameRoster({
          playerId: newUserId,
          position,
        });

        // Refetch lineup data to get the new player
        await refetchRoster();

        setModalMode({ type: 'closed' });
      } catch (err) {
        console.error('Failed to create player and add to lineup:', err);
        throw err;
      }
    },
    [createUser, addPlayerToTeam, teamId, addPlayerToGameRoster, refetchRoster],
  );

  const onFieldPlayerIds = useMemo(
    () =>
      onField
        .map((p) => p.playerId || p.externalPlayerName || '')
        .filter((id) => id !== ''),
    [onField],
  );
  const playTimeByPlayer = usePlayTime(onFieldPlayerIds, gameEvents, {
    period: currentPeriod,
    periodSecond: currentPeriodSeconds,
  });

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-500 border-t-transparent" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-lg bg-red-50 p-4 text-red-700 dark:bg-red-950/40 dark:text-red-300">
        Error loading lineup: {error.message}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header — formation selector only shown when tracking positions */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-semibold">{teamName} Lineup</h3>
        {trackPositions && (
          <div className="flex items-center gap-2">
            <div className="flex gap-1 rounded-lg bg-gray-100 p-1 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setViewModeOverride('field')}
                aria-pressed={viewMode === 'field'}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${viewMode === 'field' ? 'bg-white text-gray-900 shadow-sm dark:bg-slate-900 dark:text-slate-100' : 'text-gray-600 hover:text-gray-900 dark:text-slate-400 dark:hover:text-slate-100'}`}
              >
                Field view
              </button>
              <button
                type="button"
                onClick={() => setViewModeOverride('card')}
                aria-pressed={viewMode === 'card'}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${viewMode === 'card' ? 'bg-white text-gray-900 shadow-sm dark:bg-slate-900 dark:text-slate-100' : 'text-gray-600 hover:text-gray-900 dark:text-slate-400 dark:hover:text-slate-100'}`}
              >
                Card view
              </button>
            </div>
            <label
              htmlFor="formation-select"
              className="text-sm text-gray-600 dark:text-slate-400"
            >
              Formation:
            </label>
            <select
              id="formation-select"
              value={selectedFormation.code}
              onChange={(e) => {
                const formation = formations.find(
                  (f) => f.code === e.target.value,
                );
                if (formation) handleFormationSelect(formation);
              }}
              disabled={savingFormation || mutating}
              className="rounded border border-gray-300 px-2 py-1 text-sm disabled:opacity-50 dark:border-slate-600"
            >
              {formations.map((f) => (
                <option key={f.code} value={f.code}>
                  {f.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {trackPositions ? (
        viewMode === 'field' ? (
          /* Full field visualization with position slots */
          <div id="field-lineup" className="mx-auto max-w-sm">
            <FieldLineup
              formation={selectedFormation}
              lineup={onField}
              onPositionClick={handlePositionClick}
              teamColor={teamColor}
              disabled={mutating}
              highlightClickableAssigned={hasBenchSelectionActive}
              queuedPlayerIds={queuedPlayerIds}
              selectedFieldPlayerId={selectedFieldPlayerId}
            />
          </div>
        ) : (
          /* Live-play card view — player-for-player, no position slots */
          <OnFieldCardGrid
            onFieldPlayers={onField}
            playTimeByPlayer={playTimeByPlayer}
            queuedPlayerIds={queuedPlayerIds}
            selectedFieldPlayerId={selectedFieldPlayerId}
            disabled={mutating}
            onFieldPlayerClick={handleOnFieldCardClick}
          />
        )
      ) : (
        /* Simplified on-field grid when position tracking is off — same
           card grid as the live-play Card view above, minus position
           labels/swap routing (meaningless without tracked positions). */
        <OnFieldCardGrid
          onFieldPlayers={onField}
          playTimeByPlayer={playTimeByPlayer}
          queuedPlayerIds={queuedPlayerIds}
          selectedFieldPlayerId={selectedFieldPlayerId}
          disabled={mutating}
          onFieldPlayerClick={handleOnFieldPlayerClick}
          getJerseyNumber={getJerseyNumber}
          onAddToFieldClick={onAddToFieldClick}
        />
      )}

      {/* Bench and available roster - hidden when LineupPanel provides these */}
      {!hideBench && (
        <LineupBench
          bench={bench}
          availableRoster={availableRoster}
          onBenchPlayerClick={handleBenchPlayerClick}
          onRosterPlayerClick={handleAddToBench}
          onAddExternalPlayer={() =>
            setModalMode({ type: 'add-external', target: 'bench' })
          }
          teamColor={teamColor}
          isManaged={isManaged}
          disabled={mutating}
        />
      )}

      {/* Modal for player assignment/options */}
      {modalMode.type !== 'closed' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[80vh] w-full max-w-md overflow-y-auto rounded-lg bg-white p-4 shadow-xl dark:bg-slate-900">
            {/* Assign position modal */}
            {modalMode.type === 'assign-position' && (
              <>
                <h4 className="mb-4 text-lg font-semibold">
                  Assign Player to {modalMode.position.position}
                </h4>

                {/* Bench players - these are the players marked available for the game */}
                {bench.length > 0 && (
                  <div className="mb-4">
                    <p className="mb-2 text-sm font-medium text-gray-700 dark:text-slate-300">
                      Available for Game:
                    </p>
                    <div className="flex max-h-48 flex-wrap gap-2 overflow-y-auto">
                      {bench.map((player) => (
                        <button
                          key={player.gameEventId}
                          onClick={() =>
                            handleAssignBenchPlayerToPosition(
                              player,
                              modalMode.position.position,
                            )
                          }
                          className="flex items-center gap-1 rounded-full px-3 py-1 text-sm hover:opacity-80"
                          style={{
                            backgroundColor: teamColor,
                            color: 'white',
                          }}
                          type="button"
                        >
                          #{getJerseyNumber(player)}{' '}
                          {player.externalPlayerName ||
                            player.playerName ||
                            'Unknown'}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Roster selection for managed teams - add directly to position */}
                {isManaged && (
                  <div className="mb-4">
                    <p className="mb-2 text-sm font-medium text-gray-700 dark:text-slate-300">
                      {bench.length > 0
                        ? 'Or add from roster:'
                        : 'Team Roster:'}
                    </p>
                    <p className="mb-2 text-xs text-gray-500 dark:text-slate-400">
                      Tip: Add players to bench first to mark them as available
                      for this game
                    </p>
                    {availableRoster.length > 0 ? (
                      <div className="flex max-h-48 flex-wrap gap-2 overflow-y-auto">
                        {availableRoster.map((player) => (
                          <button
                            key={player.id}
                            onClick={() =>
                              handleAssignRosterPlayer(
                                player,
                                modalMode.position.position,
                              )
                            }
                            className="rounded-full bg-gray-100 px-3 py-1 text-sm hover:bg-gray-200 dark:bg-slate-800 dark:hover:bg-slate-600"
                            type="button"
                          >
                            #{player.jerseyNumber || '?'}{' '}
                            {player.firstName ||
                              player.lastName ||
                              player.email}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <p className="text-sm italic text-gray-500 dark:text-slate-400">
                        No available roster players.
                      </p>
                    )}
                    {/* Add New Player button */}
                    <button
                      onClick={() =>
                        setModalMode({
                          type: 'create-player',
                          position: modalMode.position,
                        })
                      }
                      className="mt-3 flex w-full items-center justify-center gap-2 rounded border-2 border-dashed border-gray-300 px-4 py-2 text-sm text-gray-600 hover:border-gray-400 hover:text-gray-700 dark:border-slate-600 dark:text-slate-400 dark:hover:border-slate-500 dark:hover:text-slate-300"
                      type="button"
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
                          strokeWidth="2"
                          d="M12 6v6m0 0v6m0-6h6m-6 0H6"
                        />
                      </svg>
                      Add New Player to Roster
                    </button>
                  </div>
                )}

                {/* External player input - always available */}
                <div className="mb-4 space-y-2">
                  <p className="text-sm font-medium text-gray-700 dark:text-slate-300">
                    {isManaged ? 'Or add external player:' : 'Add player:'}
                  </p>
                  <input
                    type="text"
                    placeholder="Player name"
                    value={externalName}
                    onChange={(e) => setExternalName(e.target.value)}
                    className="w-full rounded border px-3 py-2"
                  />
                  <input
                    type="text"
                    placeholder="Jersey number (optional)"
                    value={externalNumber}
                    onChange={(e) => setExternalNumber(e.target.value)}
                    className="w-full rounded border px-3 py-2"
                  />
                  <button
                    onClick={() =>
                      handleAddExternalPlayer(
                        'lineup',
                        modalMode.position.position,
                      )
                    }
                    disabled={!externalName.trim() || mutating}
                    className="w-full rounded bg-blue-500 px-4 py-2 text-white hover:bg-blue-600 disabled:opacity-50"
                    type="button"
                  >
                    {mutating ? 'Adding...' : 'Add Player'}
                  </button>
                </div>

                <button
                  onClick={() => setModalMode({ type: 'closed' })}
                  className="w-full rounded border px-4 py-2 text-gray-600 hover:bg-gray-50 dark:text-slate-400 dark:hover:bg-slate-800"
                  type="button"
                >
                  Cancel
                </button>
              </>
            )}

            {/* Player options modal */}
            {modalMode.type === 'player-options' && (
              <>
                <h4 className="mb-4 text-lg font-semibold">
                  {modalMode.player.externalPlayerName ||
                    modalMode.player.playerName ||
                    'Player'}
                </h4>

                <div className="space-y-2">
                  {/* Show substitute option if player is on field and there are bench players */}
                  {/* Player is on field if they have a position (position != null) */}
                  {modalMode.player.position != null && bench.length > 0 && (
                    <button
                      onClick={() =>
                        setModalMode({
                          type: 'substitute',
                          playerOut: modalMode.player,
                          position: modalMode.position,
                        })
                      }
                      className="w-full rounded border border-blue-300 px-4 py-2 text-blue-600 hover:bg-blue-50 dark:border-blue-700 dark:text-blue-400 dark:hover:bg-blue-900/40"
                      type="button"
                    >
                      Substitute Player
                    </button>
                  )}

                  <button
                    onClick={() =>
                      handleRemovePlayer(modalMode.player.gameEventId)
                    }
                    className="w-full rounded border border-red-300 px-4 py-2 text-red-600 hover:bg-red-50 dark:border-red-700 dark:text-red-400 dark:hover:bg-red-900/40"
                    type="button"
                  >
                    Remove from Lineup
                  </button>

                  <button
                    onClick={() => setModalMode({ type: 'closed' })}
                    className="w-full rounded border px-4 py-2 text-gray-600 hover:bg-gray-50 dark:text-slate-400 dark:hover:bg-slate-800"
                    type="button"
                  >
                    Cancel
                  </button>
                </div>
              </>
            )}

            {/* Substitute player modal */}
            {modalMode.type === 'substitute' && (
              <>
                <h4 className="mb-4 text-lg font-semibold">
                  Substitute for{' '}
                  {modalMode.playerOut.externalPlayerName ||
                    modalMode.playerOut.playerName ||
                    'Player'}
                </h4>

                <div className="mb-4 space-y-2">
                  <div>
                    <label
                      htmlFor="sub-period"
                      className="mb-1 block text-sm font-medium text-gray-700 dark:text-slate-300"
                    >
                      Period
                    </label>
                    <select
                      id="sub-period"
                      value={substitutionPeriod}
                      onChange={(e) => setSubstitutionPeriod(e.target.value)}
                      className="w-full rounded border px-3 py-2"
                    >
                      <option value="1">1st Half</option>
                      <option value="2">2nd Half</option>
                      <option value="OT1">Overtime 1</option>
                      <option value="OT2">Overtime 2</option>
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="sub-minute"
                      className="mb-1 block text-sm font-medium text-gray-700 dark:text-slate-300"
                    >
                      Minute (in period)
                    </label>
                    <input
                      id="sub-minute"
                      type="number"
                      min="0"
                      max="60"
                      value={Math.floor(substitutionPeriodSeconds / 60)}
                      onChange={(e) => {
                        const minutes = parseInt(e.target.value, 10) || 0;
                        const currentSeconds = substitutionPeriodSeconds % 60;
                        setSubstitutionPeriodSeconds(
                          minutes * 60 + currentSeconds,
                        );
                      }}
                      className="w-full rounded border px-3 py-2"
                      placeholder="0"
                    />
                  </div>
                </div>

                <div className="mb-4">
                  <p className="mb-2 text-sm font-medium text-gray-700 dark:text-slate-300">
                    Select substitute:
                  </p>
                  <div className="max-h-48 space-y-2 overflow-y-auto">
                    {bench.map((player) => (
                      <button
                        key={player.gameEventId}
                        onClick={() =>
                          handleSubstitute(modalMode.playerOut, player)
                        }
                        disabled={mutating}
                        className="flex w-full items-center gap-2 rounded border px-3 py-2 text-left hover:bg-gray-50 disabled:opacity-50 dark:hover:bg-slate-800"
                        type="button"
                      >
                        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-gray-200 text-sm dark:bg-slate-700">
                          {getJerseyNumber(player) !== '?'
                            ? getJerseyNumber(player)
                            : 'B'}
                        </span>
                        <span>
                          {player.externalPlayerName ||
                            player.playerName ||
                            'Unknown Player'}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  onClick={() => setModalMode({ type: 'closed' })}
                  className="w-full rounded border px-4 py-2 text-gray-600 hover:bg-gray-50 dark:text-slate-400 dark:hover:bg-slate-800"
                  type="button"
                >
                  Cancel
                </button>
              </>
            )}

            {/* Reassign positions modal */}
            {modalMode.type === 'reassign-positions' && (
              <>
                <h4 className="mb-4 text-lg font-semibold">
                  Reassign Players for {modalMode.newFormation.name}
                </h4>

                <p className="mb-4 text-sm text-gray-600 dark:text-slate-400">
                  The following players need new positions in the{' '}
                  {modalMode.newFormation.name} formation:
                </p>

                <div className="mb-4 space-y-3">
                  {modalMode.playersToReassign.map(
                    ({ player, oldPosition }) => {
                      const jerseyNum = getJerseyNumber(player);
                      const playerName =
                        player.externalPlayerName ||
                        player.playerName ||
                        (jerseyNum !== '?' ? `#${jerseyNum}` : 'Unknown');
                      const selectedPosition = reassignments.get(
                        player.gameEventId,
                      );

                      // Get IDs of players being reassigned (to exclude from "staying" players)
                      const reassigningPlayerIds = new Set(
                        modalMode.playersToReassign.map(
                          (p) => p.player.gameEventId,
                        ),
                      );

                      // Count positions occupied by players staying in place (not being reassigned)
                      const occupiedByStaying = new Map<string, number>();
                      for (const p of onField) {
                        if (
                          p.position &&
                          !reassigningPlayerIds.has(p.gameEventId)
                        ) {
                          occupiedByStaying.set(
                            p.position,
                            (occupiedByStaying.get(p.position) || 0) + 1,
                          );
                        }
                      }

                      // Count positions selected by OTHER reassigning players (not this one)
                      const selectedByOthers = new Map<string, number>();
                      for (const [eventId, pos] of reassignments) {
                        if (eventId !== player.gameEventId) {
                          selectedByOthers.set(
                            pos,
                            (selectedByOthers.get(pos) || 0) + 1,
                          );
                        }
                      }

                      // Count total slots per position in new formation
                      const totalSlots = getPositionCounts(
                        modalMode.newFormation,
                      );

                      // Filter to positions with available slots
                      const availablePositions =
                        modalMode.newFormation.positions.filter((pos) => {
                          const total = totalSlots.get(pos.position) || 0;
                          const occupied =
                            occupiedByStaying.get(pos.position) || 0;
                          const selected =
                            selectedByOthers.get(pos.position) || 0;
                          const available = total - occupied - selected;
                          // Show if this is the player's current selection OR there are available slots
                          return (
                            selectedPosition === pos.position || available > 0
                          );
                        });

                      // Deduplicate positions (same position may appear multiple times in formation)
                      const uniquePositions = availablePositions.filter(
                        (pos, index, self) =>
                          self.findIndex((p) => p.position === pos.position) ===
                          index,
                      );

                      // Group positions by category for better UX
                      const positionsByCategory = uniquePositions.reduce(
                        (acc, pos) => {
                          const category = pos.position.includes('B')
                            ? 'Defense'
                            : pos.position.includes('M')
                              ? 'Midfield'
                              : pos.position.includes('W') ||
                                  pos.position.includes('ST') ||
                                  pos.position.includes('CF')
                                ? 'Attack'
                                : 'Other';
                          if (!acc[category]) acc[category] = [];
                          acc[category].push(pos);
                          return acc;
                        },
                        {} as Record<string, FormationPosition[]>,
                      );

                      return (
                        <div
                          key={player.gameEventId}
                          className="rounded-lg border bg-gray-50 p-3 dark:bg-slate-950"
                        >
                          <div className="mb-2 flex items-center justify-between">
                            <span className="font-medium">{playerName}</span>
                            <span className="text-sm text-gray-500 dark:text-slate-400">
                              was: {oldPosition}
                            </span>
                          </div>
                          <select
                            value={selectedPosition || ''}
                            onChange={(e) => {
                              const newMap = new Map(reassignments);
                              if (e.target.value) {
                                newMap.set(player.gameEventId, e.target.value);
                              } else {
                                newMap.delete(player.gameEventId);
                              }
                              setReassignments(newMap);
                            }}
                            className="w-full rounded border border-gray-300 px-3 py-2 text-sm dark:border-slate-600"
                          >
                            <option value="">Select new position...</option>
                            {Object.entries(positionsByCategory).map(
                              ([category, positions]) => (
                                <optgroup key={category} label={category}>
                                  {positions.map((pos, idx) => (
                                    <option
                                      key={`${pos.position}-${idx}`}
                                      value={pos.position}
                                    >
                                      {pos.position}
                                    </option>
                                  ))}
                                </optgroup>
                              ),
                            )}
                          </select>
                        </div>
                      );
                    },
                  )}
                </div>

                <div className="space-y-2">
                  <button
                    onClick={handleConfirmReassignments}
                    disabled={
                      savingFormation ||
                      reassignments.size !== modalMode.playersToReassign.length
                    }
                    className="w-full rounded bg-blue-500 px-4 py-2 text-white hover:bg-blue-600 disabled:opacity-50"
                    type="button"
                  >
                    {savingFormation
                      ? 'Saving...'
                      : `Confirm (${reassignments.size}/${modalMode.playersToReassign.length} assigned)`}
                  </button>
                  <button
                    onClick={() => {
                      setModalMode({ type: 'closed' });
                      setReassignments(new Map());
                    }}
                    className="w-full rounded border px-4 py-2 text-gray-600 hover:bg-gray-50 dark:text-slate-400 dark:hover:bg-slate-800"
                    type="button"
                  >
                    Cancel
                  </button>
                </div>
              </>
            )}

            {/* Add external player modal */}
            {modalMode.type === 'add-external' && (
              <>
                <h4 className="mb-4 text-lg font-semibold">
                  Add {modalMode.target === 'bench' ? 'to Bench' : 'to Lineup'}
                </h4>

                <div className="space-y-2">
                  <input
                    type="text"
                    placeholder="Player name"
                    value={externalName}
                    onChange={(e) => setExternalName(e.target.value)}
                    className="w-full rounded border px-3 py-2"
                  />
                  <input
                    type="text"
                    placeholder="Jersey number (optional)"
                    value={externalNumber}
                    onChange={(e) => setExternalNumber(e.target.value)}
                    className="w-full rounded border px-3 py-2"
                  />
                  <button
                    onClick={() =>
                      handleAddExternalPlayer(
                        modalMode.target,
                        modalMode.position,
                      )
                    }
                    disabled={!externalName.trim()}
                    className="w-full rounded bg-blue-500 px-4 py-2 text-white hover:bg-blue-600 disabled:opacity-50"
                    type="button"
                  >
                    Add Player
                  </button>
                  <button
                    onClick={() => setModalMode({ type: 'closed' })}
                    className="w-full rounded border px-4 py-2 text-gray-600 hover:bg-gray-50 dark:text-slate-400 dark:hover:bg-slate-800"
                    type="button"
                  >
                    Cancel
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Create Player Modal - rendered outside the main modal container */}
      {modalMode.type === 'create-player' && (
        <CreatePlayerModal
          onClose={() => setModalMode({ type: 'closed' })}
          onSubmit={(playerData) =>
            handleCreatePlayerAndAddToLineup(
              playerData,
              modalMode.position.position,
            )
          }
          loading={creatingUser || addingToTeam || mutating}
          teamColor={teamColor}
        />
      )}
    </div>
  );
});

export default GameLineupTab;
