/* eslint-disable */
import { TypedDocumentNode as DocumentNode } from '@graphql-typed-document-node/core';
export type Maybe<T> = T | null;
export type InputMaybe<T> = T | null | undefined;
export type Exact<T extends { [key: string]: unknown }> = {
  [K in keyof T]: T[K];
};
export type MakeOptional<T, K extends keyof T> = Omit<T, K> & {
  [SubKey in K]?: Maybe<T[SubKey]>;
};
export type MakeMaybe<T, K extends keyof T> = Omit<T, K> & {
  [SubKey in K]: Maybe<T[SubKey]>;
};
export type MakeEmpty<
  T extends { [key: string]: unknown },
  K extends keyof T,
> = { [_ in K]?: never };
export type Incremental<T> =
  | T
  | {
      [P in keyof T]?: P extends ' $fragmentName' | '__typename' ? T[P] : never;
    };
/** All built-in and custom scalars, mapped to their actual values */
export type Scalars = {
  ID: { input: string; output: string };
  String: { input: string; output: string };
  Boolean: { input: boolean; output: boolean };
  Int: { input: number; output: number };
  Float: { input: number; output: number };
  /** A date-time string at UTC, such as 2019-12-03T09:54:33Z, compliant with the date-time format. */
  DateTime: { input: any; output: any };
  /** Any JSON value */
  JSON: { input: any; output: any };
};

export type AddPlayerToTeamInput = {
  jerseyNumber?: InputMaybe<Scalars['String']['input']>;
  playerId: Scalars['ID']['input'];
  primaryPosition?: InputMaybe<Scalars['String']['input']>;
  teamId: Scalars['ID']['input'];
};

export type AddToGameRosterInput = {
  /** External player name (for opponents) */
  externalPlayerName?: InputMaybe<Scalars['String']['input']>;
  /** External player jersey number */
  externalPlayerNumber?: InputMaybe<Scalars['String']['input']>;
  gameTeamId: Scalars['ID']['input'];
  /** Player ID for managed roster player */
  playerId?: InputMaybe<Scalars['ID']['input']>;
  /** Position if player is a planned starter (e.g., "CM", "ST", "GK"). Omit for bench players. */
  position?: InputMaybe<Scalars['String']['input']>;
};

export type BatchLineupChangesInput = {
  /** Client-generated idempotency key. A retry with the same actionId returns the original result without creating new events. */
  actionId?: InputMaybe<Scalars['ID']['input']>;
  gameTeamId: Scalars['ID']['input'];
  /** Client wall-clock time the change was confirmed */
  occurredAt?: InputMaybe<Scalars['DateTime']['input']>;
  /** Period identifier (e.g., "1", "2", "OT1") */
  period: Scalars['String']['input'];
  /** Seconds elapsed within the period (0-5999) */
  periodSecond?: Scalars['Int']['input'];
  /** List of substitutions to process (processed first) */
  substitutions?: Array<BatchSubstitutionInput>;
  /** List of position swaps to process (processed after substitutions) */
  swaps?: Array<BatchSwapInput>;
};

export type BatchSubstitutionInput = {
  /** External player name if substituting in an opponent player */
  externalPlayerInName?: InputMaybe<Scalars['String']['input']>;
  /** External player number if substituting in an opponent player */
  externalPlayerInNumber?: InputMaybe<Scalars['String']['input']>;
  /** Player ID if substituting in a managed roster player */
  playerInId?: InputMaybe<Scalars['ID']['input']>;
  /** The GameEvent ID of the player being substituted out */
  playerOutEventId: Scalars['ID']['input'];
  /** Client-chosen ID for the SUBSTITUTION_IN event. Swaps in the same batch can reference it by eventId. */
  subInEventId?: InputMaybe<Scalars['ID']['input']>;
  /** Client-chosen ID for the SUBSTITUTION_OUT event */
  subOutEventId?: InputMaybe<Scalars['ID']['input']>;
};

export type BatchSwapInput = {
  /** First player reference (will get player2 position). Use eventId for on-field players, or substitutionIndex to reference an incoming player from a queued substitution. */
  player1: BatchSwapPlayerRef;
  /** Second player reference (will get player1 position). Use eventId for on-field players, or substitutionIndex to reference an incoming player from a queued substitution. */
  player2: BatchSwapPlayerRef;
  /** Client-chosen ID for the first POSITION_SWAP event */
  swap1EventId?: InputMaybe<Scalars['ID']['input']>;
  /** Client-chosen ID for the second POSITION_SWAP event (child of the first) */
  swap2EventId?: InputMaybe<Scalars['ID']['input']>;
};

export type BatchSwapPlayerRef = {
  /** The GameEvent ID for an on-field player */
  eventId?: InputMaybe<Scalars['ID']['input']>;
  /** Index of a substitution in the batch (0-based) to reference the incoming player */
  substitutionIndex?: InputMaybe<Scalars['Int']['input']>;
};

export type BringPlayerOntoFieldInput = {
  /** Client-generated idempotency key. A retry with the same actionId returns the original result without creating new events. */
  actionId?: InputMaybe<Scalars['ID']['input']>;
  /** Client-chosen ID for the SUBSTITUTION_IN event */
  eventId?: InputMaybe<Scalars['ID']['input']>;
  /** External player name (for opponents) */
  externalPlayerName?: InputMaybe<Scalars['String']['input']>;
  /** External player jersey number */
  externalPlayerNumber?: InputMaybe<Scalars['String']['input']>;
  gameTeamId: Scalars['ID']['input'];
  /** Optional notes about the substitution */
  notes?: InputMaybe<Scalars['String']['input']>;
  /** Client wall-clock time the player was brought on */
  occurredAt?: InputMaybe<Scalars['DateTime']['input']>;
  /** Period identifier (e.g., "1", "2", "OT1") */
  period: Scalars['String']['input'];
  /** Seconds elapsed within the period (0-5999) */
  periodSecond?: Scalars['Int']['input'];
  /** Player ID for managed roster player */
  playerId?: InputMaybe<Scalars['ID']['input']>;
  /** Position for the player (e.g., "CM", "ST", "GK") */
  position: Scalars['String']['input'];
  /** Reason for bringing the player on (e.g., LATE_ARRIVAL) */
  reason?: InputMaybe<SubstitutionReason>;
};

/** External calendar provider used as a team schedule source */
export enum CalendarProvider {
  Playmetrics = 'PLAYMETRICS',
  Sportsengine = 'SPORTSENGINE',
}

export type CalendarSource = {
  __typename?: 'CalendarSource';
  calendarName?: Maybe<Scalars['String']['output']>;
  createdAt: Scalars['DateTime']['output'];
  enabled: Scalars['Boolean']['output'];
  externalGameMappings?: Maybe<Array<ExternalGameMapping>>;
  feedUrl: Scalars['String']['output'];
  id: Scalars['ID']['output'];
  lastSyncError?: Maybe<Scalars['String']['output']>;
  lastSyncStatus: CalendarSyncStatus;
  lastSyncedAt?: Maybe<Scalars['DateTime']['output']>;
  provider: CalendarProvider;
  team: Team;
  teamId: Scalars['ID']['output'];
  updatedAt: Scalars['DateTime']['output'];
};

export type CalendarSyncResultType = {
  __typename?: 'CalendarSyncResultType';
  created: Scalars['Int']['output'];
  errors: Array<Scalars['String']['output']>;
  skipped: Scalars['Int']['output'];
  sourceId: Scalars['ID']['output'];
  updated: Scalars['Int']['output'];
};

/** Most recent sync result for a team calendar source */
export enum CalendarSyncStatus {
  Error = 'ERROR',
  NeverSynced = 'NEVER_SYNCED',
  Success = 'SUCCESS',
}

export type ConflictInfo = {
  __typename?: 'ConflictInfo';
  conflictId: Scalars['ID']['output'];
  conflictingEvents: Array<ConflictingEvent>;
  eventType: Scalars['String']['output'];
  /** Period identifier */
  period?: Maybe<Scalars['String']['output']>;
  /** Seconds elapsed within the period */
  periodSecond: Scalars['Int']['output'];
};

export type ConflictingEvent = {
  __typename?: 'ConflictingEvent';
  eventId: Scalars['ID']['output'];
  playerId?: Maybe<Scalars['ID']['output']>;
  playerName: Scalars['String']['output'];
  recordedByUserName: Scalars['String']['output'];
};

export type CreateCalendarSourceInput = {
  enabled?: InputMaybe<Scalars['Boolean']['input']>;
  feedUrl: Scalars['String']['input'];
  provider?: CalendarProvider;
  teamId: Scalars['ID']['input'];
};

export type CreateGameFormatInput = {
  allowsSubstitutions?: Scalars['Boolean']['input'];
  description?: InputMaybe<Scalars['String']['input']>;
  displayName: Scalars['String']['input'];
  durationMinutes?: Scalars['Int']['input'];
  maxSubstitutions?: InputMaybe<Scalars['Int']['input']>;
  minPlayers?: InputMaybe<Scalars['Int']['input']>;
  name: Scalars['String']['input'];
  playersPerTeam: Scalars['Int']['input'];
};

export type CreateGameInput = {
  awayTeamId: Scalars['ID']['input'];
  duration?: Scalars['Int']['input'];
  gameFormatId: Scalars['ID']['input'];
  homeTeamId: Scalars['ID']['input'];
};

export type CreateTeamInput = {
  awayPrimaryColor?: InputMaybe<Scalars['String']['input']>;
  awaySecondaryColor?: InputMaybe<Scalars['String']['input']>;
  colors?: InputMaybe<Scalars['String']['input']>;
  customPositions?: InputMaybe<Array<TeamPositionInput>>;
  description?: InputMaybe<Scalars['String']['input']>;
  formation?: InputMaybe<Scalars['String']['input']>;
  gameFormat?: InputMaybe<Scalars['String']['input']>;
  homePrimaryColor?: InputMaybe<Scalars['String']['input']>;
  homeSecondaryColor?: InputMaybe<Scalars['String']['input']>;
  logo?: InputMaybe<Scalars['String']['input']>;
  logoUrl?: InputMaybe<Scalars['String']['input']>;
  name: Scalars['String']['input'];
  shortName?: InputMaybe<Scalars['String']['input']>;
};

export type CreateUserInput = {
  clerkId?: InputMaybe<Scalars['String']['input']>;
  dateOfBirth?: InputMaybe<Scalars['DateTime']['input']>;
  email?: InputMaybe<Scalars['String']['input']>;
  firstName: Scalars['String']['input'];
  lastName: Scalars['String']['input'];
  passwordHash?: InputMaybe<Scalars['String']['input']>;
  phone?: InputMaybe<Scalars['String']['input']>;
};

export type CreatedVideo = {
  __typename?: 'CreatedVideo';
  /** Where to send each file with tus, in the order of the files. Valid for 24 hours; then a video that is not complete is removed. */
  uploadUrls: Array<Scalars['String']['output']>;
  video: Video;
};

export type DependentEvent = {
  __typename?: 'DependentEvent';
  description?: Maybe<Scalars['String']['output']>;
  eventType: Scalars['String']['output'];
  id: Scalars['ID']['output'];
  /** Period identifier */
  period?: Maybe<Scalars['String']['output']>;
  /** Seconds elapsed within the period */
  periodSecond: Scalars['Int']['output'];
  playerName?: Maybe<Scalars['String']['output']>;
};

export type DependentEventsResult = {
  __typename?: 'DependentEventsResult';
  canDelete: Scalars['Boolean']['output'];
  count: Scalars['Int']['output'];
  dependentEvents: Array<DependentEvent>;
  warningMessage?: Maybe<Scalars['String']['output']>;
};

export type EndPeriodInput = {
  /** The game team ID */
  gameTeamId: Scalars['ID']['input'];
  /** Period identifier to end (e.g., "1", "2", "OT1") */
  period: Scalars['String']['input'];
  /** Seconds elapsed within the period at end time */
  periodSecond?: InputMaybe<Scalars['Int']['input']>;
};

export type EventType = {
  __typename?: 'EventType';
  allowsParent: Scalars['Boolean']['output'];
  category: Scalars['String']['output'];
  createdAt: Scalars['DateTime']['output'];
  description?: Maybe<Scalars['String']['output']>;
  gameEvents: Array<GameEvent>;
  id: Scalars['ID']['output'];
  name: Scalars['String']['output'];
  requiresPosition: Scalars['Boolean']['output'];
  updatedAt: Scalars['DateTime']['output'];
};

export type ExternalGameMapping = {
  __typename?: 'ExternalGameMapping';
  calendarSource: CalendarSource;
  calendarSourceId: Scalars['ID']['output'];
  createdAt: Scalars['DateTime']['output'];
  externalCreatedAt?: Maybe<Scalars['DateTime']['output']>;
  externalLastModified?: Maybe<Scalars['DateTime']['output']>;
  externalSequence?: Maybe<Scalars['Float']['output']>;
  externalUid: Scalars['String']['output'];
  game: Game;
  gameId: Scalars['ID']['output'];
  id: Scalars['ID']['output'];
  updatedAt: Scalars['DateTime']['output'];
};

export type Game = {
  __typename?: 'Game';
  actualEnd?: Maybe<Scalars['DateTime']['output']>;
  actualStart?: Maybe<Scalars['DateTime']['output']>;
  createdAt: Scalars['DateTime']['output'];
  /** Current period of the game (null if not started or at halftime) */
  currentPeriod?: Maybe<Scalars['String']['output']>;
  /** Seconds elapsed in the current period */
  currentPeriodSecond: Scalars['Int']['output'];
  /** Override for game duration in minutes (null = use game format default) */
  durationMinutes?: Maybe<Scalars['Float']['output']>;
  /** Effective game duration in minutes (game override or format default) */
  effectiveDuration: Scalars['Float']['output'];
  events?: Maybe<Array<GameEvent>>;
  firstHalfEnd?: Maybe<Scalars['DateTime']['output']>;
  format: GameFormat;
  gameFormatId: Scalars['ID']['output'];
  id: Scalars['ID']['output'];
  name?: Maybe<Scalars['String']['output']>;
  notes?: Maybe<Scalars['String']['output']>;
  /** When the game clock was paused (null = not paused) */
  pausedAt?: Maybe<Scalars['DateTime']['output']>;
  scheduledStart?: Maybe<Scalars['DateTime']['output']>;
  secondHalfStart?: Maybe<Scalars['DateTime']['output']>;
  /** Unix timestamp (ms) when response was generated - for client time sync */
  serverTimestamp: Scalars['Float']['output'];
  /** Stats feature overrides for this game (null = use team default) */
  statsFeatures?: Maybe<StatsFeatures>;
  status: GameStatus;
  teams?: Maybe<Array<GameTeam>>;
  updatedAt: Scalars['DateTime']['output'];
  venue?: Maybe<Scalars['String']['output']>;
  /** The film of the caller's own team, the latest first. Empty for whoever is not on a team's staff. Null, with an error, if that can't be told. */
  videos?: Maybe<Array<Video>>;
  weatherConditions?: Maybe<Scalars['String']['output']>;
};

export type GameEvent = {
  __typename?: 'GameEvent';
  childEvents: Array<GameEvent>;
  conflictId?: Maybe<Scalars['ID']['output']>;
  createdAt: Scalars['DateTime']['output'];
  description?: Maybe<Scalars['String']['output']>;
  eventType: EventType;
  eventTypeId: Scalars['ID']['output'];
  externalPlayerName?: Maybe<Scalars['String']['output']>;
  externalPlayerNumber?: Maybe<Scalars['String']['output']>;
  /** Team formation code for FORMATION_CHANGE events (e.g., "4-3-3") */
  formation?: Maybe<Scalars['String']['output']>;
  game: Game;
  gameId: Scalars['ID']['output'];
  gameTeam: GameTeam;
  gameTeamId: Scalars['ID']['output'];
  id: Scalars['ID']['output'];
  occurredAt?: Maybe<Scalars['DateTime']['output']>;
  parentEvent?: Maybe<GameEvent>;
  parentEventId?: Maybe<Scalars['ID']['output']>;
  period?: Maybe<Scalars['String']['output']>;
  periodSecond: Scalars['Int']['output'];
  player?: Maybe<User>;
  playerId?: Maybe<Scalars['ID']['output']>;
  position?: Maybe<Scalars['String']['output']>;
  recordedByUser: User;
  recordedByUserId: Scalars['ID']['output'];
  updatedAt: Scalars['DateTime']['output'];
};

/** The type of action that occurred on a game event */
export enum GameEventAction {
  ConflictDetected = 'CONFLICT_DETECTED',
  Created = 'CREATED',
  Deleted = 'DELETED',
  DuplicateDetected = 'DUPLICATE_DETECTED',
  Updated = 'UPDATED',
}

export type GameEventSubscriptionPayload = {
  __typename?: 'GameEventSubscriptionPayload';
  action: GameEventAction;
  conflict?: Maybe<ConflictInfo>;
  deletedEventId?: Maybe<Scalars['ID']['output']>;
  event?: Maybe<GameEvent>;
  gameId: Scalars['ID']['output'];
};

export type GameFormat = {
  __typename?: 'GameFormat';
  allowsSubstitutions: Scalars['Boolean']['output'];
  createdAt: Scalars['DateTime']['output'];
  description?: Maybe<Scalars['String']['output']>;
  durationMinutes: Scalars['Int']['output'];
  games: Array<Game>;
  id: Scalars['ID']['output'];
  maxSubstitutions?: Maybe<Scalars['Int']['output']>;
  name: Scalars['String']['output'];
  numberOfPeriods: Scalars['Int']['output'];
  periodDurationMinutes: Scalars['Int']['output'];
  playersPerTeam: Scalars['Int']['output'];
  teamConfigurations: Array<TeamConfiguration>;
  updatedAt: Scalars['DateTime']['output'];
};

export type GameLineup = {
  __typename?: 'GameLineup';
  bench: Array<LineupPlayer>;
  currentOnField: Array<LineupPlayer>;
  formation?: Maybe<Scalars['String']['output']>;
  gameRoster: Array<LineupPlayer>;
  gameTeamId: Scalars['ID']['output'];
  previousPeriodLineup?: Maybe<Array<LineupPlayer>>;
  starters: Array<LineupPlayer>;
};

export type GameRoster = {
  __typename?: 'GameRoster';
  formation?: Maybe<Scalars['String']['output']>;
  gameTeamId: Scalars['ID']['output'];
  players: Array<RosterPlayer>;
  previousPeriodLineup?: Maybe<Array<RosterPlayer>>;
};

export type GameStatsSummary = {
  __typename?: 'GameStatsSummary';
  gameDate?: Maybe<Scalars['DateTime']['output']>;
  gameId: Scalars['ID']['output'];
  gameName?: Maybe<Scalars['String']['output']>;
  gameStatus: Scalars['String']['output'];
  gameTeamId: Scalars['ID']['output'];
  opponentName?: Maybe<Scalars['String']['output']>;
  opponentScore?: Maybe<Scalars['Int']['output']>;
  playerStats: Array<PlayerGameStatsRow>;
  result: Scalars['String']['output'];
  teamScore?: Maybe<Scalars['Int']['output']>;
  totalAssists: Scalars['Int']['output'];
  totalGoals: Scalars['Int']['output'];
};

/** The status of a game */
export enum GameStatus {
  Cancelled = 'CANCELLED',
  Completed = 'COMPLETED',
  FirstHalf = 'FIRST_HALF',
  Halftime = 'HALFTIME',
  InProgress = 'IN_PROGRESS',
  Scheduled = 'SCHEDULED',
  SecondHalf = 'SECOND_HALF',
}

export type GameTeam = {
  __typename?: 'GameTeam';
  createdAt: Scalars['DateTime']['output'];
  events?: Maybe<Array<GameEvent>>;
  finalScore: Scalars['Int']['output'];
  formation?: Maybe<Scalars['String']['output']>;
  game: Game;
  gameId: Scalars['ID']['output'];
  id: Scalars['ID']['output'];
  /**
   * Player statistics for this team in this game
   * @deprecated Use players.stats for nested structure
   */
  playerStats: Array<PlayerFullStats>;
  /** Players in the game roster for this team */
  players: Array<LineupPlayer>;
  /** Stats feature overrides for this team in this game (null = use game or team default) */
  statsFeatures?: Maybe<StatsFeatures>;
  tacticalNotes?: Maybe<Scalars['String']['output']>;
  team: Team;
  teamId: Scalars['ID']['output'];
  teamType: Scalars['String']['output'];
  updatedAt: Scalars['DateTime']['output'];
};

/** Where the jersey number is placed relative to a player name */
export enum JerseyNumberPosition {
  After = 'AFTER',
  Before = 'BEFORE',
}

/** Controls visibility of last name to other users */
export enum LastNameVisibility {
  Public = 'PUBLIC',
  TeamOnly = 'TEAM_ONLY',
}

export type LineupPlayer = {
  __typename?: 'LineupPlayer';
  externalPlayerName?: Maybe<Scalars['String']['output']>;
  externalPlayerNumber?: Maybe<Scalars['String']['output']>;
  firstName?: Maybe<Scalars['String']['output']>;
  gameEventId: Scalars['ID']['output'];
  isOnField: Scalars['Boolean']['output'];
  lastName?: Maybe<Scalars['String']['output']>;
  playerId?: Maybe<Scalars['ID']['output']>;
  playerName?: Maybe<Scalars['String']['output']>;
  position?: Maybe<Scalars['String']['output']>;
  /** Player statistics for this game (only fetched when queried) */
  stats?: Maybe<PlayerGameStats>;
};

export type Mutation = {
  __typename?: 'Mutation';
  addCoachToTeam: TeamMember;
  /** Add a player to the game roster. Creates a GAME_ROSTER event. Without position = bench player (available to sub in). With position = planned starter. */
  addPlayerToGameRoster: GameEvent;
  addPlayerToTeam: Team;
  addRoleToMember: TeamMember;
  addTeamMember: TeamMember;
  answerQuestion: Run;
  /** For `field` and `groups`: takes that answer out of the video's settings and begins a new run, which asks for it again. See `Question.previous`. */
  askAgain: Run;
  /** Backfill ownership for teams created by the current user that do not have an owner. Returns the list of teams that were updated. */
  backfillMyTeamOwners: Array<Team>;
  /** Process multiple lineup changes (substitutions and swaps) in a single request */
  batchLineupChanges: Array<GameEvent>;
  /** Bring a player onto the field during a game (creates SUBSTITUTION_IN event). Used at halftime or when adding to an empty position mid-game. */
  bringPlayerOntoField: GameEvent;
  cancelRun: Run;
  createGame: Game;
  createGameFormat: GameFormat;
  createTeam: Team;
  /** Connect a team to an external calendar feed, such as PlayMetrics ICS */
  createTeamCalendarSource: CalendarSource;
  createUnmanagedTeam: Team;
  createUser: User;
  createVideo: CreatedVideo;
  deleteEventWithCascade: Scalars['Boolean']['output'];
  deleteGoal: Scalars['Boolean']['output'];
  deletePositionSwap: Scalars['Boolean']['output'];
  deleteStarterEntry: Scalars['Boolean']['output'];
  deleteSubstitution: Scalars['Boolean']['output'];
  /** Games keep the sizes they have */
  deleteVenue: Scalars['Boolean']['output'];
  /** Removes the film and everything made from it, for good */
  deleteVideo: Scalars['Boolean']['output'];
  /** End a period by creating PERIOD_END event and SUB_OUT events for all on-field players. Queries current lineup from database. SUB_OUT events are created as children of the PERIOD_END event. */
  endPeriod: PeriodResult;
  findOrCreateUnmanagedTeam: Team;
  promoteGuestCoach: TeamMember;
  /** Record a formation change event during a game */
  recordFormationChange: GameEvent;
  recordGoal: GameEvent;
  /** Record a position change event during a game for accurate position-time tracking */
  recordPositionChange: GameEvent;
  removeCoachFromTeam: Scalars['Boolean']['output'];
  removeFromLineup: Scalars['Boolean']['output'];
  removeGame: Scalars['Boolean']['output'];
  /** Remove a player from the field without replacement (injury, red card, etc.). Creates only a SUBSTITUTION_OUT event. */
  removePlayerFromField: GameEvent;
  removePlayerFromTeam: Team;
  removeRoleFromMember?: Maybe<TeamMember>;
  removeTeam: Scalars['Boolean']['output'];
  removeTeamMember: Scalars['Boolean']['output'];
  removeUser: Scalars['Boolean']['output'];
  /** Reopen a completed game to allow adding missed events. Deletes GAME_END and child events, sets status to SECOND_HALF. */
  reopenGame: Game;
  /** Begins a new run that makes this step anew, with the video's settings of now */
  rerunFrom: Run;
  resolveEventConflict: GameEvent;
  /** Replaces the whole document. Refused with SETTINGS_CHANGED if there is a newer version than the one it is based on. Runs keep their own copy. */
  saveSettings: VideoSettings;
  /** Refused with VENUE_NAME_TAKEN if another field of the team has this name. Games keep the sizes that they have. */
  saveVenue: Venue;
  seedGameFormats: Scalars['Boolean']['output'];
  /** Set the second half lineup during halftime. Subs everyone out and in with new positions. */
  setSecondHalfLineup: SecondHalfLineupResult;
  /** Start a period by creating PERIOD_START event and SUB_IN events for the lineup. SUB_IN events are created as children of the PERIOD_START event. */
  startPeriod: PeriodResult;
  /** Processes a video, with its team's shirt numbers of now */
  startRun: Run;
  substitutePlayer: Array<GameEvent>;
  swapPositions: Array<GameEvent>;
  /** Immediately import or update games from a connected team calendar feed */
  syncTeamCalendarSource: CalendarSyncResultType;
  /** Returns the new owner */
  transferTeamOwnership: TeamMember;
  updateGame: Game;
  /** Update game team settings (formation, stats tracking level) */
  updateGameTeam: GameTeam;
  updateGoal: GameEvent;
  updatePlayerPosition: GameEvent;
  updateTeam: Team;
  /** Update team configuration settings (defaults for stats tracking, formation, lineup) */
  updateTeamConfiguration: TeamConfiguration;
  updateUser: User;
  upgradeToManagedTeam: Team;
};

export type MutationAddCoachToTeamArgs = {
  coachTitle: Scalars['String']['input'];
  isGuest?: InputMaybe<Scalars['Boolean']['input']>;
  teamId: Scalars['ID']['input'];
  userId: Scalars['ID']['input'];
};

export type MutationAddPlayerToGameRosterArgs = {
  input: AddToGameRosterInput;
};

export type MutationAddPlayerToTeamArgs = {
  addPlayerToTeamInput: AddPlayerToTeamInput;
};

export type MutationAddRoleToMemberArgs = {
  membershipId: Scalars['ID']['input'];
  role: TeamRole;
};

export type MutationAddTeamMemberArgs = {
  role: TeamRole;
  teamId: Scalars['ID']['input'];
  userId: Scalars['ID']['input'];
};

export type MutationAnswerQuestionArgs = {
  answer: Scalars['JSON']['input'];
  id: Scalars['ID']['input'];
};

export type MutationAskAgainArgs = {
  runId: Scalars['ID']['input'];
  stepId: Scalars['ID']['input'];
};

export type MutationBatchLineupChangesArgs = {
  input: BatchLineupChangesInput;
};

export type MutationBringPlayerOntoFieldArgs = {
  input: BringPlayerOntoFieldInput;
};

export type MutationCancelRunArgs = {
  id: Scalars['ID']['input'];
};

export type MutationCreateGameArgs = {
  createGameInput: CreateGameInput;
};

export type MutationCreateGameFormatArgs = {
  input: CreateGameFormatInput;
};

export type MutationCreateTeamArgs = {
  createTeamInput: CreateTeamInput;
};

export type MutationCreateTeamCalendarSourceArgs = {
  input: CreateCalendarSourceInput;
};

export type MutationCreateUnmanagedTeamArgs = {
  name: Scalars['String']['input'];
  shortName?: InputMaybe<Scalars['String']['input']>;
};

export type MutationCreateUserArgs = {
  createUserInput: CreateUserInput;
};

export type MutationCreateVideoArgs = {
  files: Array<NewVideoFile>;
  gameId: Scalars['ID']['input'];
  teamId: Scalars['ID']['input'];
};

export type MutationDeleteEventWithCascadeArgs = {
  eventType: Scalars['String']['input'];
  gameEventId: Scalars['ID']['input'];
};

export type MutationDeleteGoalArgs = {
  gameEventId: Scalars['ID']['input'];
};

export type MutationDeletePositionSwapArgs = {
  gameEventId: Scalars['ID']['input'];
};

export type MutationDeleteStarterEntryArgs = {
  gameEventId: Scalars['ID']['input'];
};

export type MutationDeleteSubstitutionArgs = {
  gameEventId: Scalars['ID']['input'];
};

export type MutationDeleteVenueArgs = {
  id: Scalars['ID']['input'];
};

export type MutationDeleteVideoArgs = {
  id: Scalars['ID']['input'];
};

export type MutationEndPeriodArgs = {
  input: EndPeriodInput;
};

export type MutationFindOrCreateUnmanagedTeamArgs = {
  name: Scalars['String']['input'];
  shortName?: InputMaybe<Scalars['String']['input']>;
};

export type MutationPromoteGuestCoachArgs = {
  membershipId: Scalars['ID']['input'];
};

export type MutationRecordFormationChangeArgs = {
  input: RecordFormationChangeInput;
};

export type MutationRecordGoalArgs = {
  input: RecordGoalInput;
};

export type MutationRecordPositionChangeArgs = {
  input: RecordPositionChangeInput;
};

export type MutationRemoveCoachFromTeamArgs = {
  teamId: Scalars['ID']['input'];
  userId: Scalars['ID']['input'];
};

export type MutationRemoveFromLineupArgs = {
  gameEventId: Scalars['ID']['input'];
};

export type MutationRemoveGameArgs = {
  id: Scalars['ID']['input'];
};

export type MutationRemovePlayerFromFieldArgs = {
  input: RemovePlayerFromFieldInput;
};

export type MutationRemovePlayerFromTeamArgs = {
  playerId: Scalars['ID']['input'];
  teamId: Scalars['ID']['input'];
};

export type MutationRemoveRoleFromMemberArgs = {
  membershipId: Scalars['ID']['input'];
  role: TeamRole;
};

export type MutationRemoveTeamArgs = {
  id: Scalars['ID']['input'];
};

export type MutationRemoveTeamMemberArgs = {
  membershipId: Scalars['ID']['input'];
};

export type MutationRemoveUserArgs = {
  id: Scalars['ID']['input'];
};

export type MutationReopenGameArgs = {
  id: Scalars['ID']['input'];
};

export type MutationRerunFromArgs = {
  runId: Scalars['ID']['input'];
  stepId: Scalars['ID']['input'];
};

export type MutationResolveEventConflictArgs = {
  conflictId: Scalars['ID']['input'];
  keepAll?: InputMaybe<Scalars['Boolean']['input']>;
  selectedEventId: Scalars['ID']['input'];
};

export type MutationSaveSettingsArgs = {
  basedOn: Scalars['Int']['input'];
  document: Scalars['JSON']['input'];
  videoId: Scalars['ID']['input'];
};

export type MutationSaveVenueArgs = {
  id?: InputMaybe<Scalars['ID']['input']>;
  teamId: Scalars['ID']['input'];
  venue: VenueInput;
};

export type MutationSetSecondHalfLineupArgs = {
  input: SetSecondHalfLineupInput;
};

export type MutationStartPeriodArgs = {
  input: StartPeriodInput;
};

export type MutationStartRunArgs = {
  videoId: Scalars['ID']['input'];
};

export type MutationSubstitutePlayerArgs = {
  input: SubstitutePlayerInput;
};

export type MutationSwapPositionsArgs = {
  input: SwapPositionsInput;
};

export type MutationSyncTeamCalendarSourceArgs = {
  sourceId: Scalars['ID']['input'];
  teamId: Scalars['ID']['input'];
};

export type MutationTransferTeamOwnershipArgs = {
  newOwnerId: Scalars['ID']['input'];
  teamId: Scalars['ID']['input'];
};

export type MutationUpdateGameArgs = {
  id: Scalars['ID']['input'];
  updateGameInput: UpdateGameInput;
};

export type MutationUpdateGameTeamArgs = {
  gameTeamId: Scalars['ID']['input'];
  updateGameTeamInput: UpdateGameTeamInput;
};

export type MutationUpdateGoalArgs = {
  input: UpdateGoalInput;
};

export type MutationUpdatePlayerPositionArgs = {
  gameEventId: Scalars['ID']['input'];
  position?: InputMaybe<Scalars['String']['input']>;
};

export type MutationUpdateTeamArgs = {
  id: Scalars['ID']['input'];
  updateTeamInput: UpdateTeamInput;
};

export type MutationUpdateTeamConfigurationArgs = {
  input: UpdateTeamConfigurationInput;
  teamId: Scalars['ID']['input'];
};

export type MutationUpdateUserArgs = {
  id: Scalars['ID']['input'];
  updateUserInput: UpdateUserInput;
};

export type MutationUpgradeToManagedTeamArgs = {
  id: Scalars['ID']['input'];
  upgradeTeamInput: UpgradeTeamInput;
};

/** User-scoped data accessible via the `my` query */
export type MyData = {
  __typename?: 'MyData';
  /** Games currently in progress across all teams */
  liveGames: Array<Game>;
  /** Teams where the user is OWNER or MANAGER */
  managedTeams: Array<Team>;
  /** Teams where the user is OWNER */
  ownedTeams: Array<Team>;
  /** Recent completed games across all teams */
  recentGames: Array<Game>;
  /** All teams the user belongs to */
  teams: Array<Team>;
  /** Upcoming games across all teams (scheduled, not completed) */
  upcomingGames: Array<Game>;
  /** The authenticated user */
  user: User;
};

/** User-scoped data accessible via the `my` query */
export type MyDataRecentGamesArgs = {
  limit?: InputMaybe<Scalars['Int']['input']>;
};

/** User-scoped data accessible via the `my` query */
export type MyDataUpcomingGamesArgs = {
  limit?: InputMaybe<Scalars['Int']['input']>;
};

export type NewVideoFile = {
  /** mp4, mov or mkv */
  extension: Scalars['String']['input'];
  /** In bytes */
  size: Scalars['Float']['input'];
};

export type OnFieldSquadMetric = {
  __typename?: 'OnFieldSquadMetric';
  goalsAgainst: Scalars['Int']['output'];
  goalsFor: Scalars['Int']['output'];
  squad: Scalars['String']['output'];
};

export type PeriodLineupPlayerInput = {
  /** External player name (for opponents) */
  externalPlayerName?: InputMaybe<Scalars['String']['input']>;
  /** External player jersey number */
  externalPlayerNumber?: InputMaybe<Scalars['String']['input']>;
  /** Player ID for managed roster player */
  playerId?: InputMaybe<Scalars['ID']['input']>;
  /** Position for this period (e.g., "CM", "ST", "GK") */
  position: Scalars['String']['input'];
};

export type PeriodResult = {
  __typename?: 'PeriodResult';
  /** Period identifier (e.g., "1", "2", "OT1") */
  period: Scalars['String']['output'];
  /** The PERIOD_START or PERIOD_END event */
  periodEvent: GameEvent;
  /** Number of substitution events created */
  substitutionCount: Scalars['Int']['output'];
  /** Child substitution events (SUB_IN or SUB_OUT) */
  substitutionEvents: Array<GameEvent>;
};

export type PlayerCareerStats = {
  __typename?: 'PlayerCareerStats';
  gameHistory: Array<PlayerGameEntry>;
  playerId: Scalars['ID']['output'];
  playerName: Scalars['String']['output'];
  teamStats: Array<PlayerTeamStats>;
  totalAssists: Scalars['Int']['output'];
  totalGamesPlayed: Scalars['Int']['output'];
  totalGoals: Scalars['Int']['output'];
  totalPlayTimeSeconds: Scalars['Int']['output'];
  totalUnassistedGoals: Scalars['Int']['output'];
};

export type PlayerComboMetric = {
  __typename?: 'PlayerComboMetric';
  goals: Scalars['Int']['output'];
  player1: Scalars['String']['output'];
  player2: Scalars['String']['output'];
};

export type PlayerFullStats = {
  __typename?: 'PlayerFullStats';
  assists: Scalars['Int']['output'];
  currentPosition?: Maybe<Scalars['String']['output']>;
  externalPlayerName?: Maybe<Scalars['String']['output']>;
  externalPlayerNumber?: Maybe<Scalars['String']['output']>;
  gamesPlayed: Scalars['Int']['output'];
  goals: Scalars['Int']['output'];
  isOnField?: Maybe<Scalars['Boolean']['output']>;
  lastEntryGameSeconds?: Maybe<Scalars['Int']['output']>;
  playerId?: Maybe<Scalars['ID']['output']>;
  playerName?: Maybe<Scalars['String']['output']>;
  positionTimes: Array<PositionTime>;
  redCards?: Maybe<Scalars['Int']['output']>;
  saves?: Maybe<Scalars['Int']['output']>;
  totalMinutes: Scalars['Int']['output'];
  totalPlayTimeSeconds: Scalars['Int']['output'];
  totalSeconds: Scalars['Int']['output'];
  unassistedGoals: Scalars['Int']['output'];
  yellowCards?: Maybe<Scalars['Int']['output']>;
};

export type PlayerGameEntry = {
  __typename?: 'PlayerGameEntry';
  assists: Scalars['Int']['output'];
  gameDate?: Maybe<Scalars['String']['output']>;
  gameId: Scalars['ID']['output'];
  gameTeamId: Scalars['ID']['output'];
  goals: Scalars['Int']['output'];
  opponentName?: Maybe<Scalars['String']['output']>;
  opponentScore?: Maybe<Scalars['Int']['output']>;
  result: Scalars['String']['output'];
  teamId: Scalars['ID']['output'];
  teamName: Scalars['String']['output'];
  teamScore?: Maybe<Scalars['Int']['output']>;
  totalPlayTimeSeconds: Scalars['Int']['output'];
  unassistedGoals: Scalars['Int']['output'];
};

export type PlayerGameStats = {
  __typename?: 'PlayerGameStats';
  assists: Scalars['Int']['output'];
  currentPosition?: Maybe<Scalars['String']['output']>;
  goals: Scalars['Int']['output'];
  lastEntryPeriodSecond?: Maybe<Scalars['Int']['output']>;
  positionTimes: Array<PositionTime>;
  totalSeconds: Scalars['Int']['output'];
};

export type PlayerGameStatsRow = {
  __typename?: 'PlayerGameStatsRow';
  assists: Scalars['Int']['output'];
  externalPlayerName?: Maybe<Scalars['String']['output']>;
  externalPlayerNumber?: Maybe<Scalars['String']['output']>;
  gamesPlayed: Scalars['Int']['output'];
  goals: Scalars['Int']['output'];
  ownGoals: Scalars['Int']['output'];
  playerId?: Maybe<Scalars['ID']['output']>;
  playerName?: Maybe<Scalars['String']['output']>;
  redCards: Scalars['Int']['output'];
  totalMinutes: Scalars['Int']['output'];
  totalPlayTimeSeconds: Scalars['Int']['output'];
  totalSeconds: Scalars['Int']['output'];
  unassistedGoals: Scalars['Int']['output'];
  yellowCards: Scalars['Int']['output'];
};

/** Controls how a team's players are displayed (e.g. "First Last" vs "Last, First") */
export enum PlayerNameDisplayFormat {
  FirstinitialLast = 'FIRSTINITIAL_LAST',
  FirstinitialLastinitial = 'FIRSTINITIAL_LASTINITIAL',
  FirstLast = 'FIRST_LAST',
  FirstLastinitial = 'FIRST_LASTINITIAL',
  FirstName = 'FIRST_NAME',
  LastCommaFirst = 'LAST_COMMA_FIRST',
  LastName = 'LAST_NAME',
}

export type PlayerPositionStats = {
  __typename?: 'PlayerPositionStats';
  externalPlayerName?: Maybe<Scalars['String']['output']>;
  externalPlayerNumber?: Maybe<Scalars['String']['output']>;
  playerId?: Maybe<Scalars['ID']['output']>;
  playerName?: Maybe<Scalars['String']['output']>;
  positionTimes: Array<PositionTime>;
  totalMinutes: Scalars['Int']['output'];
  totalPlayTimeSeconds: Scalars['Int']['output'];
  totalSeconds: Scalars['Int']['output'];
};

export type PlayerStatsInput = {
  /** Optional: End date for date range filter (e.g., season end) */
  endDate?: InputMaybe<Scalars['DateTime']['input']>;
  /** Optional: Filter to a single game */
  gameId?: InputMaybe<Scalars['ID']['input']>;
  /** Optional: Start date for date range filter (e.g., season start) */
  startDate?: InputMaybe<Scalars['DateTime']['input']>;
  /** Required: Team ID to get player stats for */
  teamId: Scalars['ID']['input'];
};

export type PlayerTeamStats = {
  __typename?: 'PlayerTeamStats';
  assists: Scalars['Int']['output'];
  gamesPlayed: Scalars['Int']['output'];
  goals: Scalars['Int']['output'];
  teamId: Scalars['ID']['output'];
  teamName: Scalars['String']['output'];
  totalPlayTimeSeconds: Scalars['Int']['output'];
  unassistedGoals: Scalars['Int']['output'];
};

export type PositionTime = {
  __typename?: 'PositionTime';
  minutes: Scalars['Int']['output'];
  position: Scalars['String']['output'];
  seconds: Scalars['Int']['output'];
};

export type Query = {
  __typename?: 'Query';
  amITeamMember: Scalars['Boolean']['output'];
  coaches: Array<User>;
  coachesByName: Array<User>;
  coachesByRole: Array<User>;
  coachesByTeam: Array<User>;
  dependentEvents: DependentEventsResult;
  eventType?: Maybe<EventType>;
  eventTypeByName?: Maybe<EventType>;
  eventTypes: Array<EventType>;
  eventTypesByCategory: Array<EventType>;
  game: Game;
  gameEvent?: Maybe<GameEvent>;
  gameEvents: Array<GameEvent>;
  gameFormat: GameFormat;
  gameFormats: Array<GameFormat>;
  gameLineup: GameLineup;
  /** Get current game roster with player positions */
  gameRoster: GameRoster;
  /** Get stats for a specific team in a specific game, including per-player breakdown. */
  gameTeamStats: GameStatsSummary;
  games: Array<Game>;
  managedTeams: Array<Team>;
  /** Get data for the authenticated user. Returns null if not authenticated. */
  my?: Maybe<MyData>;
  myHighestRoleInTeam?: Maybe<TeamRole>;
  myMembershipInTeam?: Maybe<TeamMember>;
  myTeamMemberships: Array<TeamMember>;
  /** Get teams the current user has access to via team membership */
  myTeams: Array<Team>;
  playerCareerStats: PlayerCareerStats;
  playerPositionStats: Array<PlayerPositionStats>;
  playerStats: Array<PlayerFullStats>;
  players: Array<User>;
  playersByName: Array<User>;
  playersByPosition: Array<User>;
  playersByTeam: Array<User>;
  run: Run;
  team: Team;
  /** Calendar feeds connected to a team for schedule imports */
  teamCalendarSources: Array<CalendarSource>;
  teamMember?: Maybe<TeamMember>;
  teamMembers: Array<TeamMember>;
  /** Get comprehensive team statistics with player breakdown and game-by-game analysis. Supports optional date range filtering for season/period stats. */
  teamStats: TeamStatsResponse;
  teams: Array<Team>;
  teamsByManagedStatus: Array<Team>;
  teamsByName: Array<Team>;
  unmanagedTeams: Array<Team>;
  user: User;
  users: Array<User>;
  usersByName: Array<User>;
  usersByTeam: Array<User>;
  /** By name */
  venues: Array<Venue>;
  video: Video;
};

export type QueryAmITeamMemberArgs = {
  teamId: Scalars['ID']['input'];
};

export type QueryCoachesByNameArgs = {
  name: Scalars['String']['input'];
};

export type QueryCoachesByRoleArgs = {
  role: Scalars['String']['input'];
};

export type QueryCoachesByTeamArgs = {
  teamId: Scalars['ID']['input'];
};

export type QueryDependentEventsArgs = {
  gameEventId: Scalars['ID']['input'];
};

export type QueryEventTypeArgs = {
  id: Scalars['ID']['input'];
};

export type QueryEventTypeByNameArgs = {
  name: Scalars['String']['input'];
};

export type QueryEventTypesByCategoryArgs = {
  category: Scalars['String']['input'];
};

export type QueryGameArgs = {
  id: Scalars['ID']['input'];
};

export type QueryGameEventArgs = {
  id: Scalars['ID']['input'];
};

export type QueryGameEventsArgs = {
  gameTeamId: Scalars['ID']['input'];
};

export type QueryGameFormatArgs = {
  id: Scalars['ID']['input'];
};

export type QueryGameLineupArgs = {
  gameTeamId: Scalars['ID']['input'];
};

export type QueryGameRosterArgs = {
  gameTeamId: Scalars['ID']['input'];
};

export type QueryGameTeamStatsArgs = {
  gameTeamId: Scalars['ID']['input'];
};

export type QueryMyHighestRoleInTeamArgs = {
  teamId: Scalars['ID']['input'];
};

export type QueryMyMembershipInTeamArgs = {
  teamId: Scalars['ID']['input'];
};

export type QueryPlayerCareerStatsArgs = {
  playerId: Scalars['ID']['input'];
};

export type QueryPlayerPositionStatsArgs = {
  gameTeamId: Scalars['ID']['input'];
};

export type QueryPlayerStatsArgs = {
  input: PlayerStatsInput;
};

export type QueryPlayersByNameArgs = {
  name: Scalars['String']['input'];
};

export type QueryPlayersByPositionArgs = {
  position: Scalars['String']['input'];
};

export type QueryPlayersByTeamArgs = {
  teamId: Scalars['ID']['input'];
};

export type QueryRunArgs = {
  id: Scalars['ID']['input'];
};

export type QueryTeamArgs = {
  id: Scalars['ID']['input'];
};

export type QueryTeamCalendarSourcesArgs = {
  teamId: Scalars['ID']['input'];
};

export type QueryTeamMemberArgs = {
  id: Scalars['ID']['input'];
};

export type QueryTeamMembersArgs = {
  teamId: Scalars['ID']['input'];
};

export type QueryTeamStatsArgs = {
  input: TeamStatsInput;
};

export type QueryTeamsByManagedStatusArgs = {
  isManaged: Scalars['Boolean']['input'];
};

export type QueryTeamsByNameArgs = {
  name: Scalars['String']['input'];
};

export type QueryUserArgs = {
  id: Scalars['ID']['input'];
};

export type QueryUsersByNameArgs = {
  name: Scalars['String']['input'];
};

export type QueryUsersByTeamArgs = {
  teamId: Scalars['ID']['input'];
};

export type QueryVenuesArgs = {
  teamId: Scalars['ID']['input'];
};

export type QueryVideoArgs = {
  id: Scalars['ID']['input'];
};

/** Something a step asks the coach */
export type Question = {
  __typename?: 'Question';
  answer?: Maybe<Scalars['JSON']['output']>;
  answeredAt?: Maybe<Scalars['DateTime']['output']>;
  details: Scalars['JSON']['output'];
  id: Scalars['ID']['output'];
  /** Says what `details`, `proposed` and `answer` hold */
  kind: Scalars['String']['output'];
  message: Scalars['String']['output'];
  /** Links that work for at least four hours */
  pictures: Array<Scalars['String']['output']>;
  /** The earlier answer, if it is being asked again: that section of the settings, or for the groups `groups` and `groups_proposal` */
  previous?: Maybe<Scalars['JSON']['output']>;
  proposed?: Maybe<Scalars['JSON']['output']>;
};

export type RecordFormationChangeInput = {
  /** Client-generated idempotency key. A retry with the same actionId returns the original result without creating new events. */
  actionId?: InputMaybe<Scalars['ID']['input']>;
  /** Client-chosen ID for the FORMATION_CHANGE event */
  eventId?: InputMaybe<Scalars['ID']['input']>;
  /** Formation code (e.g., "4-3-3", "3-5-2") */
  formation: Scalars['String']['input'];
  gameTeamId: Scalars['ID']['input'];
  /** Client wall-clock time the formation change was confirmed */
  occurredAt?: InputMaybe<Scalars['DateTime']['input']>;
  /** Period identifier (e.g., "1", "2", "OT1") */
  period: Scalars['String']['input'];
  /** Seconds elapsed within the period (0-5999) */
  periodSecond?: Scalars['Int']['input'];
};

export type RecordGoalInput = {
  /** Client-generated idempotency key. A retry with the same actionId returns the original goal without recording it again. */
  actionId?: InputMaybe<Scalars['ID']['input']>;
  /** Client-chosen ID for the ASSIST event (child of the goal) */
  assistEventId?: InputMaybe<Scalars['ID']['input']>;
  /** Player ID for managed team assister */
  assisterId?: InputMaybe<Scalars['ID']['input']>;
  /** External player name for opponent assister */
  externalAssisterName?: InputMaybe<Scalars['String']['input']>;
  /** External player jersey number for assister */
  externalAssisterNumber?: InputMaybe<Scalars['String']['input']>;
  /** External player name for opponent scorer */
  externalScorerName?: InputMaybe<Scalars['String']['input']>;
  /** External player jersey number */
  externalScorerNumber?: InputMaybe<Scalars['String']['input']>;
  gameTeamId: Scalars['ID']['input'];
  /** Client-chosen ID for the GOAL event */
  goalEventId?: InputMaybe<Scalars['ID']['input']>;
  /** Client wall-clock time the goal was recorded */
  occurredAt?: InputMaybe<Scalars['DateTime']['input']>;
  /** Period identifier (e.g., "1", "2", "OT1") */
  period: Scalars['String']['input'];
  /** Seconds elapsed within the period (0-5999) */
  periodSecond?: Scalars['Int']['input'];
  /** Player ID for managed team scorer */
  scorerId?: InputMaybe<Scalars['ID']['input']>;
};

export type RecordPositionChangeInput = {
  /** Client-generated idempotency key. A retry with the same actionId returns the original result without creating new events. */
  actionId?: InputMaybe<Scalars['ID']['input']>;
  /** Client-chosen ID for the POSITION_CHANGE event */
  eventId?: InputMaybe<Scalars['ID']['input']>;
  /** The game team ID */
  gameTeamId: Scalars['ID']['input'];
  /** The new position code (e.g., "CM", "ST", "GK") */
  newPosition: Scalars['String']['input'];
  /** Client wall-clock time the position change was confirmed */
  occurredAt?: InputMaybe<Scalars['DateTime']['input']>;
  /** Period identifier (e.g., "1", "2", "OT1") */
  period: Scalars['String']['input'];
  /** Seconds elapsed within the period (0-5999) */
  periodSecond?: Scalars['Int']['input'];
  /** The GameEvent ID of the player entry (SUBSTITUTION_IN) */
  playerEventId: Scalars['ID']['input'];
  /** Reason for position change */
  reason?: InputMaybe<Scalars['String']['input']>;
};

export type RemovePlayerFromFieldInput = {
  /** Client-generated idempotency key. A retry with the same actionId returns the original result without creating new events. */
  actionId?: InputMaybe<Scalars['ID']['input']>;
  /** Client-chosen ID for the SUBSTITUTION_OUT event */
  eventId?: InputMaybe<Scalars['ID']['input']>;
  /** The game team ID */
  gameTeamId: Scalars['ID']['input'];
  /** Optional notes about the removal */
  notes?: InputMaybe<Scalars['String']['input']>;
  /** Client wall-clock time the player was removed */
  occurredAt?: InputMaybe<Scalars['DateTime']['input']>;
  /** Period identifier (e.g., "1", "2", "OT1") */
  period: Scalars['String']['input'];
  /** Seconds elapsed within the period (0-5999) */
  periodSecond?: Scalars['Int']['input'];
  /** The GameEvent ID of the player to remove (their current on-field event: SUBSTITUTION_IN) */
  playerEventId: Scalars['ID']['input'];
  /** Reason for removing the player (e.g., INJURY, RED_CARD) */
  reason?: InputMaybe<SubstitutionReason>;
};

export enum Resource {
  Cpu = 'cpu',
  Gpu = 'gpu',
}

export type RosterPlayer = {
  __typename?: 'RosterPlayer';
  externalPlayerName?: Maybe<Scalars['String']['output']>;
  externalPlayerNumber?: Maybe<Scalars['String']['output']>;
  firstName?: Maybe<Scalars['String']['output']>;
  gameEventId: Scalars['ID']['output'];
  lastName?: Maybe<Scalars['String']['output']>;
  playerId?: Maybe<Scalars['ID']['output']>;
  playerName?: Maybe<Scalars['String']['output']>;
  /** Position on field. null = on bench */
  position?: Maybe<Scalars['String']['output']>;
};

/** One pass of the pipeline over a video */
export type Run = {
  __typename?: 'Run';
  createdAt: Scalars['DateTime']['output'];
  finishedAt?: Maybe<Scalars['DateTime']['output']>;
  id: Scalars['ID']['output'];
  startedAt?: Maybe<Scalars['DateTime']['output']>;
  state: RunState;
  /** None until a worker has taken the run */
  steps: Array<RunStep>;
  videoId: Scalars['ID']['output'];
  /** Whether there is work, and no worker seen for a minute */
  waitingForWorker: Scalars['Boolean']['output'];
};

export enum RunState {
  Cancelled = 'CANCELLED',
  Done = 'DONE',
  Failed = 'FAILED',
  NeedsInput = 'NEEDS_INPUT',
  Queued = 'QUEUED',
  Running = 'RUNNING',
}

export type RunStep = {
  __typename?: 'RunStep';
  description: Scalars['String']['output'];
  /** Seconds that its last try took, once it has ended */
  duration?: Maybe<Scalars['Float']['output']>;
  error?: Maybe<Scalars['String']['output']>;
  /** Seconds that it should take, by how long it took for other films. Null if it has not run before, or the length of this film is not known yet. */
  expectedSeconds?: Maybe<Scalars['Float']['output']>;
  /** Of this step in this run */
  id: Scalars['ID']['output'];
  label: Scalars['String']['output'];
  /** Numbers about its result, by name */
  measurements?: Maybe<Scalars['JSON']['output']>;
  /** The stepId of each step it needs */
  needs: Array<Scalars['String']['output']>;
  /** Links to what it made for people to look at, once it has finished. They work for at least four hours. */
  pictures: Array<Scalars['String']['output']>;
  /** Null unless the step has reported some */
  progress?: Maybe<StepProgress>;
  /** The last one it asked. It needs an answer in NEEDS_INPUT. */
  question?: Maybe<Question>;
  resource: Resource;
  state: StepState;
  /** Of this step in every run, as in `needs` */
  stepId: Scalars['String']['output'];
  warnings: Array<Scalars['String']['output']>;
};

export type SecondHalfLineupPlayerInput = {
  /** External player name (for opponents) */
  externalPlayerName?: InputMaybe<Scalars['String']['input']>;
  /** External player jersey number */
  externalPlayerNumber?: InputMaybe<Scalars['String']['input']>;
  /** Player ID for managed roster player */
  playerId?: InputMaybe<Scalars['ID']['input']>;
  /** Position for second half (e.g., "CM", "ST", "GK") */
  position: Scalars['String']['input'];
};

export type SecondHalfLineupResult = {
  __typename?: 'SecondHalfLineupResult';
  /** All created events */
  events: Array<GameEvent>;
  /** Players subbed in for second half */
  substitutionsIn: Scalars['Int']['output'];
  /** Players subbed out from first half */
  substitutionsOut: Scalars['Int']['output'];
};

export type SetSecondHalfLineupInput = {
  gameTeamId: Scalars['ID']['input'];
  /** Players for second half lineup */
  lineup: Array<SecondHalfLineupPlayerInput>;
};

/** The source of team data - internal (user created) or external (imported) */
export enum SourceType {
  External = 'EXTERNAL',
  Internal = 'INTERNAL',
}

export type StartPeriodInput = {
  /** The game team ID */
  gameTeamId: Scalars['ID']['input'];
  /** Players to bring onto the field for this period */
  lineup: Array<PeriodLineupPlayerInput>;
  /** Period identifier (e.g., "1", "2", "OT1") */
  period: Scalars['String']['input'];
  /** Seconds elapsed within the period (defaults to 0 for period start) */
  periodSecond?: InputMaybe<Scalars['Int']['input']>;
};

export type StatsFeatures = {
  __typename?: 'StatsFeatures';
  /** Record who assisted each goal (requires trackScorer) */
  trackAssists: Scalars['Boolean']['output'];
  /** Record that a goal occurred */
  trackGoals: Scalars['Boolean']['output'];
  /** Record player positions during substitutions (requires trackSubstitutions) */
  trackPositions: Scalars['Boolean']['output'];
  /** Record who scored each goal (requires trackGoals) */
  trackScorer: Scalars['Boolean']['output'];
  /** Record player substitutions (in/out) for play time */
  trackSubstitutions: Scalars['Boolean']['output'];
};

export type StatsFeaturesInput = {
  /** Record who assisted each goal (requires trackScorer) */
  trackAssists: Scalars['Boolean']['input'];
  /** Record that a goal occurred */
  trackGoals: Scalars['Boolean']['input'];
  /** Record player positions during substitutions (requires trackSubstitutions) */
  trackPositions: Scalars['Boolean']['input'];
  /** Record who scored each goal (requires trackGoals) */
  trackScorer: Scalars['Boolean']['input'];
  /** Record player substitutions (in/out) for play time */
  trackSubstitutions: Scalars['Boolean']['input'];
};

export type StepProgress = {
  __typename?: 'StepProgress';
  done: Scalars['Float']['output'];
  note: Scalars['String']['output'];
  /** Null if not known */
  total?: Maybe<Scalars['Float']['output']>;
};

export enum StepState {
  Cancelled = 'CANCELLED',
  Done = 'DONE',
  Failed = 'FAILED',
  NeedsInput = 'NEEDS_INPUT',
  Ready = 'READY',
  Reused = 'REUSED',
  Running = 'RUNNING',
  Waiting = 'WAITING',
}

export type Subscription = {
  __typename?: 'Subscription';
  gameCreated: Game;
  gameEventChanged: GameEventSubscriptionPayload;
  /** Subscribe to game team updates (stats tracking level changes) */
  gameTeamUpdated: GameTeam;
  gameUpdated: Game;
  /** The run as it is now, and again after each change, at most about once a second */
  runUpdated: Run;
  teamCreated: Team;
  teamUpdated: Team;
  userCreated: User;
  userUpdated: User;
};

export type SubscriptionGameEventChangedArgs = {
  gameId: Scalars['ID']['input'];
};

export type SubscriptionGameTeamUpdatedArgs = {
  gameId: Scalars['ID']['input'];
};

export type SubscriptionGameUpdatedArgs = {
  gameId: Scalars['ID']['input'];
};

export type SubscriptionRunUpdatedArgs = {
  runId: Scalars['ID']['input'];
};

export type SubstitutePlayerInput = {
  /** Client-generated idempotency key. A retry with the same actionId returns the original result without creating new events. */
  actionId?: InputMaybe<Scalars['ID']['input']>;
  /** External player name if substituting in an opponent player */
  externalPlayerInName?: InputMaybe<Scalars['String']['input']>;
  /** External player number if substituting in an opponent player */
  externalPlayerInNumber?: InputMaybe<Scalars['String']['input']>;
  gameTeamId: Scalars['ID']['input'];
  /** Client wall-clock time the substitution was confirmed */
  occurredAt?: InputMaybe<Scalars['DateTime']['input']>;
  /** Period identifier (e.g., "1", "2", "OT1") */
  period: Scalars['String']['input'];
  /** Seconds elapsed within the period (0-5999) */
  periodSecond?: Scalars['Int']['input'];
  /** Player ID if substituting in a managed roster player */
  playerInId?: InputMaybe<Scalars['ID']['input']>;
  /** The GameEvent ID of the player being substituted out */
  playerOutEventId: Scalars['ID']['input'];
  /** Client-chosen ID for the SUBSTITUTION_IN event, so later queued actions can reference it before it syncs */
  subInEventId?: InputMaybe<Scalars['ID']['input']>;
  /** Client-chosen ID for the SUBSTITUTION_OUT event */
  subOutEventId?: InputMaybe<Scalars['ID']['input']>;
};

/** Reason for an unbalanced substitution (removing or adding a player without a paired event) */
export enum SubstitutionReason {
  Injury = 'INJURY',
  LateArrival = 'LATE_ARRIVAL',
  Other = 'OTHER',
  RedCard = 'RED_CARD',
  Tactical = 'TACTICAL',
}

export type SwapPositionsInput = {
  /** Client-generated idempotency key. A retry with the same actionId returns the original result without creating new events. */
  actionId?: InputMaybe<Scalars['ID']['input']>;
  gameTeamId: Scalars['ID']['input'];
  /** Client wall-clock time the change was confirmed */
  occurredAt?: InputMaybe<Scalars['DateTime']['input']>;
  /** Period identifier (e.g., "1", "2", "OT1") */
  period: Scalars['String']['input'];
  /** Seconds elapsed within the period (0-5999) */
  periodSecond?: Scalars['Int']['input'];
  /** The GameEvent ID of the first player (will get player2 position) */
  player1EventId: Scalars['ID']['input'];
  /** The GameEvent ID of the second player (will get player1 position) */
  player2EventId: Scalars['ID']['input'];
  /** Client-chosen ID for the first POSITION_SWAP event */
  swap1EventId?: InputMaybe<Scalars['ID']['input']>;
  /** Client-chosen ID for the second POSITION_SWAP event (child of the first) */
  swap2EventId?: InputMaybe<Scalars['ID']['input']>;
};

export type Team = {
  __typename?: 'Team';
  awayPrimaryColor?: Maybe<Scalars['String']['output']>;
  awaySecondaryColor?: Maybe<Scalars['String']['output']>;
  /** Team's coaching staff (COACH and GUEST_COACH roles) */
  coaches?: Maybe<Array<TeamMemberRole>>;
  createdAt: Scalars['DateTime']['output'];
  /** Clerk user ID of the team creator/owner */
  createdById?: Maybe<Scalars['String']['output']>;
  description?: Maybe<Scalars['String']['output']>;
  externalReference?: Maybe<Scalars['String']['output']>;
  games?: Maybe<Array<GameTeam>>;
  homePrimaryColor?: Maybe<Scalars['String']['output']>;
  homeSecondaryColor?: Maybe<Scalars['String']['output']>;
  id: Scalars['ID']['output'];
  isActive: Scalars['Boolean']['output'];
  isManaged: Scalars['Boolean']['output'];
  logoUrl?: Maybe<Scalars['String']['output']>;
  name: Scalars['String']['output'];
  /** The owner of the team (TeamMember with OWNER role) */
  owner?: Maybe<TeamMember>;
  /** Players on the team (users with PLAYER role) */
  players: Array<User>;
  playersWithJersey: Array<TeamPlayerWithJersey>;
  /** Team's player roster (PLAYER roles only) */
  roster: Array<TeamMemberRole>;
  shortName?: Maybe<Scalars['String']['output']>;
  sourceType: SourceType;
  teamConfiguration?: Maybe<TeamConfiguration>;
  teamMembers?: Maybe<Array<TeamMember>>;
  updatedAt: Scalars['DateTime']['output'];
};

export type TeamAggregateStats = {
  __typename?: 'TeamAggregateStats';
  draws: Scalars['Int']['output'];
  gamesPlayed: Scalars['Int']['output'];
  goalDifference: Scalars['Int']['output'];
  goalsAgainst: Scalars['Int']['output'];
  goalsFor: Scalars['Int']['output'];
  losses: Scalars['Int']['output'];
  topComboPlayers: Array<PlayerComboMetric>;
  topDefensiveSquad?: Maybe<Scalars['String']['output']>;
  topDefensiveSquadGoalsAgainst: Scalars['Int']['output'];
  topDefensiveSquads: Array<OnFieldSquadMetric>;
  topScoringSquad?: Maybe<Scalars['String']['output']>;
  topScoringSquadGoalsFor: Scalars['Int']['output'];
  topScoringSquads: Array<OnFieldSquadMetric>;
  totalAssists: Scalars['Int']['output'];
  totalRedCards: Scalars['Int']['output'];
  totalYellowCards: Scalars['Int']['output'];
  winRate: Scalars['Float']['output'];
  wins: Scalars['Int']['output'];
};

export type TeamConfiguration = {
  __typename?: 'TeamConfiguration';
  createdAt: Scalars['DateTime']['output'];
  defaultFormation: Scalars['String']['output'];
  defaultGameDuration: Scalars['Int']['output'];
  defaultGameFormat?: Maybe<GameFormat>;
  defaultGameFormatId?: Maybe<Scalars['ID']['output']>;
  defaultPlayerCount: Scalars['Int']['output'];
  id: Scalars['ID']['output'];
  jerseyNumberPosition: JerseyNumberPosition;
  /** How this team's players are displayed (e.g. game rosters, stats) */
  playerNameDisplayFormat: PlayerNameDisplayFormat;
  /** Whether to show jersey numbers alongside player names */
  showJerseyNumber: Scalars['Boolean']['output'];
  /** Default stats features for this team's games */
  statsFeatures: StatsFeatures;
  team: Team;
  teamId: Scalars['ID']['output'];
  updatedAt: Scalars['DateTime']['output'];
};

export type TeamMember = {
  __typename?: 'TeamMember';
  acceptedAt?: Maybe<Scalars['DateTime']['output']>;
  createdAt: Scalars['DateTime']['output'];
  id: Scalars['ID']['output'];
  invitedAt?: Maybe<Scalars['DateTime']['output']>;
  invitedBy?: Maybe<User>;
  invitedById?: Maybe<Scalars['ID']['output']>;
  isActive: Scalars['Boolean']['output'];
  joinedDate?: Maybe<Scalars['DateTime']['output']>;
  leftDate?: Maybe<Scalars['DateTime']['output']>;
  roles?: Maybe<Array<TeamMemberRole>>;
  team: Team;
  teamId: Scalars['ID']['output'];
  updatedAt: Scalars['DateTime']['output'];
  user: User;
  userId: Scalars['ID']['output'];
};

export type TeamMemberRole = {
  __typename?: 'TeamMemberRole';
  /** Coach title (COACH/GUEST_COACH role only) */
  coachTitle?: Maybe<Scalars['String']['output']>;
  createdAt: Scalars['DateTime']['output'];
  id: Scalars['ID']['output'];
  /** Jersey number (PLAYER role only) */
  jerseyNumber?: Maybe<Scalars['String']['output']>;
  /** Linked player user ID (GUARDIAN/FAN roles) */
  linkedPlayerId?: Maybe<Scalars['ID']['output']>;
  /** Primary position (PLAYER role only) */
  primaryPosition?: Maybe<Scalars['String']['output']>;
  role: TeamRole;
  teamMember: TeamMember;
  teamMemberId: Scalars['ID']['output'];
  updatedAt: Scalars['DateTime']['output'];
};

export type TeamPlayerWithJersey = {
  __typename?: 'TeamPlayerWithJersey';
  depthRank?: Maybe<Scalars['Int']['output']>;
  id: Scalars['ID']['output'];
  isActive: Scalars['Boolean']['output'];
  jersey: Scalars['Int']['output'];
  name: Scalars['String']['output'];
  position: Scalars['String']['output'];
};

export type TeamPositionInput = {
  abbreviation: Scalars['String']['input'];
  id: Scalars['String']['input'];
  name: Scalars['String']['input'];
  x: Scalars['Float']['input'];
  y: Scalars['Float']['input'];
};

/** Role of a user within a team */
export enum TeamRole {
  Coach = 'COACH',
  Fan = 'FAN',
  Guardian = 'GUARDIAN',
  GuestCoach = 'GUEST_COACH',
  Manager = 'MANAGER',
  Owner = 'OWNER',
  Player = 'PLAYER',
}

export type TeamStatsInput = {
  /** End date for filtering (inclusive) */
  endDate?: InputMaybe<Scalars['DateTime']['input']>;
  /** Start date for filtering (inclusive) */
  startDate?: InputMaybe<Scalars['DateTime']['input']>;
  /** Team ID to get stats for */
  teamId: Scalars['ID']['input'];
};

export type TeamStatsResponse = {
  __typename?: 'TeamStatsResponse';
  aggregateStats: TeamAggregateStats;
  gameBreakdown: Array<GameStatsSummary>;
  playerStats: Array<PlayerGameStatsRow>;
  teamId: Scalars['ID']['output'];
  teamName: Scalars['String']['output'];
};

export type UpdateGameInput = {
  /** Client-generated idempotency key. A retry with the same actionId returns the current game without applying the change again. */
  actionId?: InputMaybe<Scalars['ID']['input']>;
  actualEnd?: InputMaybe<Scalars['DateTime']['input']>;
  actualStart?: InputMaybe<Scalars['DateTime']['input']>;
  awayTeamId?: InputMaybe<Scalars['ID']['input']>;
  /** If true (with resetGame), also deletes all game events */
  clearEvents?: InputMaybe<Scalars['Boolean']['input']>;
  duration?: InputMaybe<Scalars['Int']['input']>;
  firstHalfEnd?: InputMaybe<Scalars['DateTime']['input']>;
  gameFormatId?: InputMaybe<Scalars['ID']['input']>;
  homeTeamId?: InputMaybe<Scalars['ID']['input']>;
  /** Client wall-clock time of the change. The game clock uses it, so a change that syncs late is still timed correctly. */
  occurredAt?: InputMaybe<Scalars['DateTime']['input']>;
  /** When the game clock was paused (null to unpause) */
  pausedAt?: InputMaybe<Scalars['DateTime']['input']>;
  /** Current period when pausing/resuming (e.g. "1", "2"), with periodSecond, to place the stoppage in game time */
  period?: InputMaybe<Scalars['String']['input']>;
  /** Period-relative seconds when status changes (used for timing events) */
  periodSecond?: InputMaybe<Scalars['Int']['input']>;
  /** If true, resets the game to SCHEDULED status and clears all timestamps */
  resetGame?: InputMaybe<Scalars['Boolean']['input']>;
  secondHalfStart?: InputMaybe<Scalars['DateTime']['input']>;
  /** Stats feature overrides for this game (null = use team default) */
  statsFeatures?: InputMaybe<StatsFeaturesInput>;
  status?: InputMaybe<GameStatus>;
};

export type UpdateGameTeamInput = {
  formation?: InputMaybe<Scalars['String']['input']>;
  /** Stats feature overrides for this team in this game (null = use game or team default) */
  statsFeatures?: InputMaybe<StatsFeaturesInput>;
  tacticalNotes?: InputMaybe<Scalars['String']['input']>;
};

export type UpdateGoalInput = {
  /** Player ID for managed team assister */
  assisterId?: InputMaybe<Scalars['ID']['input']>;
  /** Set to true to clear the assist */
  clearAssist?: InputMaybe<Scalars['Boolean']['input']>;
  /** External player name for opponent assister */
  externalAssisterName?: InputMaybe<Scalars['String']['input']>;
  /** External player jersey number for assister */
  externalAssisterNumber?: InputMaybe<Scalars['String']['input']>;
  /** External player name for opponent scorer */
  externalScorerName?: InputMaybe<Scalars['String']['input']>;
  /** External player jersey number */
  externalScorerNumber?: InputMaybe<Scalars['String']['input']>;
  /** The goal event ID to update */
  gameEventId: Scalars['ID']['input'];
  /** Period identifier (e.g., "1", "2", "OT1") */
  period?: InputMaybe<Scalars['String']['input']>;
  /** Seconds elapsed within the period (0-5999) */
  periodSecond?: InputMaybe<Scalars['Int']['input']>;
  /** Player ID for managed team scorer */
  scorerId?: InputMaybe<Scalars['ID']['input']>;
};

export type UpdateTeamConfigurationInput = {
  defaultFormation?: InputMaybe<Scalars['String']['input']>;
  defaultGameDuration?: InputMaybe<Scalars['Float']['input']>;
  defaultGameFormatId?: InputMaybe<Scalars['ID']['input']>;
  defaultPlayerCount?: InputMaybe<Scalars['Float']['input']>;
  jerseyNumberPosition?: InputMaybe<JerseyNumberPosition>;
  playerNameDisplayFormat?: InputMaybe<PlayerNameDisplayFormat>;
  showJerseyNumber?: InputMaybe<Scalars['Boolean']['input']>;
  /** Default stats features for this team's games */
  statsFeatures?: InputMaybe<StatsFeaturesInput>;
};

export type UpdateTeamInput = {
  awayPrimaryColor?: InputMaybe<Scalars['String']['input']>;
  awaySecondaryColor?: InputMaybe<Scalars['String']['input']>;
  colors?: InputMaybe<Scalars['String']['input']>;
  customPositions?: InputMaybe<Array<TeamPositionInput>>;
  description?: InputMaybe<Scalars['String']['input']>;
  formation?: InputMaybe<Scalars['String']['input']>;
  gameFormat?: InputMaybe<Scalars['String']['input']>;
  homePrimaryColor?: InputMaybe<Scalars['String']['input']>;
  homeSecondaryColor?: InputMaybe<Scalars['String']['input']>;
  logo?: InputMaybe<Scalars['String']['input']>;
  logoUrl?: InputMaybe<Scalars['String']['input']>;
  name?: InputMaybe<Scalars['String']['input']>;
  shortName?: InputMaybe<Scalars['String']['input']>;
};

export type UpdateUserInput = {
  clerkId?: InputMaybe<Scalars['String']['input']>;
  dateOfBirth?: InputMaybe<Scalars['DateTime']['input']>;
  email?: InputMaybe<Scalars['String']['input']>;
  firstName?: InputMaybe<Scalars['String']['input']>;
  lastName?: InputMaybe<Scalars['String']['input']>;
  passwordHash?: InputMaybe<Scalars['String']['input']>;
  phone?: InputMaybe<Scalars['String']['input']>;
};

export type UpgradeTeamInput = {
  awayPrimaryColor?: InputMaybe<Scalars['String']['input']>;
  awaySecondaryColor?: InputMaybe<Scalars['String']['input']>;
  colors?: InputMaybe<Scalars['String']['input']>;
  customPositions?: InputMaybe<Array<TeamPositionInput>>;
  description?: InputMaybe<Scalars['String']['input']>;
  formation?: InputMaybe<Scalars['String']['input']>;
  gameFormat?: InputMaybe<Scalars['String']['input']>;
  homePrimaryColor?: InputMaybe<Scalars['String']['input']>;
  homeSecondaryColor?: InputMaybe<Scalars['String']['input']>;
  logo?: InputMaybe<Scalars['String']['input']>;
  logoUrl?: InputMaybe<Scalars['String']['input']>;
  name?: InputMaybe<Scalars['String']['input']>;
  shortName?: InputMaybe<Scalars['String']['input']>;
  teamId: Scalars['ID']['input'];
};

export type User = {
  __typename?: 'User';
  clerkId?: Maybe<Scalars['String']['output']>;
  createdAt: Scalars['DateTime']['output'];
  dateOfBirth?: Maybe<Scalars['DateTime']['output']>;
  email?: Maybe<Scalars['String']['output']>;
  firstName: Scalars['String']['output'];
  id: Scalars['ID']['output'];
  isActive: Scalars['Boolean']['output'];
  lastName: Scalars['String']['output'];
  lastNameVisibility: LastNameVisibility;
  performedEvents: Array<GameEvent>;
  phone?: Maybe<Scalars['String']['output']>;
  recordedEvents: Array<GameEvent>;
  teamMemberships: Array<TeamMember>;
  teams: Array<Team>;
  updatedAt: Scalars['DateTime']['output'];
};

/** A field that a team plays on */
export type Venue = {
  __typename?: 'Venue';
  /** In metres, as `field.boxes` in the settings. Null for the usual ones. */
  boxes?: Maybe<Scalars['JSON']['output']>;
  id: Scalars['ID']['output'];
  lengthM: Scalars['Float']['output'];
  name: Scalars['String']['output'];
  /** As `field.snap_lines` */
  snapLines: Array<Scalars['String']['output']>;
  teamId: Scalars['ID']['output'];
  widthM: Scalars['Float']['output'];
};

export type VenueInput = {
  /** All six, or null */
  boxes?: InputMaybe<Scalars['JSON']['input']>;
  lengthM: Scalars['Float']['input'];
  /** Up to 80 characters */
  name: Scalars['String']['input'];
  snapLines: Array<Scalars['String']['input']>;
  widthM: Scalars['Float']['input'];
};

/** A game's film */
export type Video = {
  __typename?: 'Video';
  createdAt: Scalars['DateTime']['output'];
  /** In playing order */
  files: Array<VideoFile>;
  /** A link to all files as one film, once they are joined. It works for at least four hours. */
  film?: Maybe<Scalars['String']['output']>;
  gameId: Scalars['ID']['output'];
  id: Scalars['ID']['output'];
  ownerId: Scalars['ID']['output'];
  /** What Replay shows beside the film. Null until a run has prepared it. */
  replay?: Maybe<VideoReplay>;
  /** The latest first */
  runs: Array<Run>;
  settings: VideoSettings;
  state: VideoState;
  teamId: Scalars['ID']['output'];
};

export type VideoFile = {
  __typename?: 'VideoFile';
  /** In bytes */
  size: Scalars['Float']['output'];
  uploaded: Scalars['Boolean']['output'];
};

/** What Replay shows beside the film */
export type VideoReplay = {
  __typename?: 'VideoReplay';
  /** A link to what holds for the whole game. Like all links here, it works for at least four hours. */
  info: Scalars['String']['output'];
  /** Links to the tracking, 30 seconds each, in order */
  windows: Array<Scalars['String']['output']>;
};

/** What the coach has said about the game, as the pipeline reads it */
export type VideoSettings = {
  __typename?: 'VideoSettings';
  document: Scalars['JSON']['output'];
  /** Changes each time they are saved */
  version: Scalars['Int']['output'];
};

export enum VideoState {
  Ready = 'READY',
  Uploading = 'UPLOADING',
}

export type TeamGamesPageQueryVariables = Exact<{
  teamId: Scalars['ID']['input'];
}>;

export type TeamGamesPageQuery = {
  __typename?: 'Query';
  team: {
    __typename?: 'Team';
    id: string;
    name: string;
    shortName?: string | null;
    games?: Array<
      { __typename?: 'GameTeam' } & {
        ' $fragmentRefs'?: { GameCardFragment: GameCardFragment };
      }
    > | null;
  };
};

export type CreateGameModalQueryVariables = Exact<{ [key: string]: never }>;

export type CreateGameModalQuery = {
  __typename?: 'Query';
  teams: Array<
    { __typename?: 'Team' } & {
      ' $fragmentRefs'?: { OpponentTeamFragment: OpponentTeamFragment };
    }
  >;
  gameFormats: Array<
    { __typename?: 'GameFormat' } & {
      ' $fragmentRefs'?: { GameFormatSelectFragment: GameFormatSelectFragment };
    }
  >;
};

export type GetUsersForListQueryVariables = Exact<{ [key: string]: never }>;

export type GetUsersForListQuery = {
  __typename?: 'Query';
  users: Array<
    { __typename?: 'User' } & {
      ' $fragmentRefs'?: { UserCardFragment: UserCardFragment };
    }
  >;
};

export type GameCardFragment = {
  __typename?: 'GameTeam';
  id: string;
  teamType: string;
  finalScore: number;
  game: {
    __typename?: 'Game';
    id: string;
    name?: string | null;
    status: GameStatus;
    scheduledStart?: any | null;
    venue?: string | null;
    createdAt: any;
    format: {
      __typename?: 'GameFormat';
      id: string;
      name: string;
      playersPerTeam: number;
      durationMinutes: number;
    };
    teams?: Array<{
      __typename?: 'GameTeam';
      id: string;
      teamType: string;
      finalScore: number;
      team: {
        __typename?: 'Team';
        id: string;
        name: string;
        shortName?: string | null;
        homePrimaryColor?: string | null;
        homeSecondaryColor?: string | null;
      };
    }> | null;
  };
} & { ' $fragmentName'?: 'GameCardFragment' };

export type GameFormatSelectFragment = {
  __typename?: 'GameFormat';
  id: string;
  name: string;
  playersPerTeam: number;
  durationMinutes: number;
} & { ' $fragmentName'?: 'GameFormatSelectFragment' };

export type OpponentTeamFragment = {
  __typename?: 'Team';
  id: string;
  name: string;
  shortName?: string | null;
} & { ' $fragmentName'?: 'OpponentTeamFragment' };

export type PlayerCardDataFragment = {
  __typename?: 'User';
  id: string;
  firstName: string;
  lastName: string;
  email?: string | null;
  phone?: string | null;
  dateOfBirth?: any | null;
  isActive: boolean;
  teamMemberships: Array<{
    __typename?: 'TeamMember';
    id: string;
    isActive: boolean;
    team: { __typename?: 'Team'; id: string; name: string };
    roles?: Array<{
      __typename?: 'TeamMemberRole';
      id: string;
      role: TeamRole;
      jerseyNumber?: string | null;
      primaryPosition?: string | null;
    }> | null;
  }>;
} & { ' $fragmentName'?: 'PlayerCardDataFragment' };

export type DebugGetTeamsQueryVariables = Exact<{ [key: string]: never }>;

export type DebugGetTeamsQuery = {
  __typename?: 'Query';
  teams: Array<{
    __typename?: 'Team';
    id: string;
    name: string;
    shortName?: string | null;
    description?: string | null;
    homePrimaryColor?: string | null;
    homeSecondaryColor?: string | null;
    awayPrimaryColor?: string | null;
    awaySecondaryColor?: string | null;
    logoUrl?: string | null;
    isActive: boolean;
    isManaged: boolean;
    sourceType: SourceType;
    createdAt: any;
    updatedAt: any;
  }>;
};

export type GetMyTeamsForListQueryVariables = Exact<{ [key: string]: never }>;

export type GetMyTeamsForListQuery = {
  __typename?: 'Query';
  myTeams: Array<{
    __typename?: 'Team';
    id: string;
    name: string;
    shortName?: string | null;
    description?: string | null;
    homePrimaryColor?: string | null;
    homeSecondaryColor?: string | null;
    awayPrimaryColor?: string | null;
    awaySecondaryColor?: string | null;
    logoUrl?: string | null;
    isActive: boolean;
    isManaged: boolean;
    sourceType: SourceType;
    createdById?: string | null;
    createdAt: any;
    updatedAt: any;
  }>;
};

export type UserCardFragment = {
  __typename?: 'User';
  id: string;
  firstName: string;
  lastName: string;
  email?: string | null;
  phone?: string | null;
  isActive: boolean;
  teamMemberships: Array<{
    __typename?: 'TeamMember';
    id: string;
    isActive: boolean;
    team: {
      __typename?: 'Team';
      id: string;
      name: string;
      shortName?: string | null;
    };
    roles?: Array<{
      __typename?: 'TeamMemberRole';
      id: string;
      role: TeamRole;
      jerseyNumber?: string | null;
      primaryPosition?: string | null;
    }> | null;
  }>;
} & { ' $fragmentName'?: 'UserCardFragment' };

export type QuickCreateTeamMutationVariables = Exact<{
  input: CreateTeamInput;
}>;

export type QuickCreateTeamMutation = {
  __typename?: 'Mutation';
  createTeam: {
    __typename?: 'Team';
    id: string;
    name: string;
    homePrimaryColor?: string | null;
    homeSecondaryColor?: string | null;
    awayPrimaryColor?: string | null;
    awaySecondaryColor?: string | null;
    logoUrl?: string | null;
  };
};

export type GameEventFragmentFragment = {
  __typename?: 'GameEvent';
  id: string;
  createdAt: any;
  parentEventId?: string | null;
  periodSecond: number;
  position?: string | null;
  formation?: string | null;
  playerId?: string | null;
  externalPlayerName?: string | null;
  externalPlayerNumber?: string | null;
  period?: string | null;
  player?: {
    __typename?: 'User';
    id: string;
    firstName: string;
    lastName: string;
    email?: string | null;
  } | null;
  eventType: {
    __typename?: 'EventType';
    id: string;
    name: string;
    category: string;
  };
  childEvents: Array<{
    __typename?: 'GameEvent';
    id: string;
    playerId?: string | null;
    externalPlayerName?: string | null;
    externalPlayerNumber?: string | null;
    position?: string | null;
    player?: {
      __typename?: 'User';
      id: string;
      firstName: string;
      lastName: string;
    } | null;
    eventType: { __typename?: 'EventType'; id: string; name: string };
  }>;
} & { ' $fragmentName'?: 'GameEventFragmentFragment' };

export type GetAllPlayersQueryVariables = Exact<{ [key: string]: never }>;

export type GetAllPlayersQuery = {
  __typename?: 'Query';
  players: Array<{
    __typename?: 'User';
    id: string;
    firstName: string;
    lastName: string;
    email?: string | null;
  }>;
};

export type TeamCalendarSourcesQueryVariables = Exact<{
  teamId: Scalars['ID']['input'];
}>;

export type TeamCalendarSourcesQuery = {
  __typename?: 'Query';
  teamCalendarSources: Array<{
    __typename?: 'CalendarSource';
    id: string;
    teamId: string;
    provider: CalendarProvider;
    feedUrl: string;
    calendarName?: string | null;
    enabled: boolean;
    lastSyncedAt?: any | null;
    lastSyncStatus: CalendarSyncStatus;
    lastSyncError?: string | null;
    createdAt: any;
    updatedAt: any;
  }>;
};

export type CreateTeamCalendarSourceMutationVariables = Exact<{
  input: CreateCalendarSourceInput;
}>;

export type CreateTeamCalendarSourceMutation = {
  __typename?: 'Mutation';
  createTeamCalendarSource: {
    __typename?: 'CalendarSource';
    id: string;
    teamId: string;
    provider: CalendarProvider;
    feedUrl: string;
    calendarName?: string | null;
    enabled: boolean;
    lastSyncedAt?: any | null;
    lastSyncStatus: CalendarSyncStatus;
    lastSyncError?: string | null;
    createdAt: any;
    updatedAt: any;
  };
};

export type SyncTeamCalendarSourceMutationVariables = Exact<{
  teamId: Scalars['ID']['input'];
  sourceId: Scalars['ID']['input'];
}>;

export type SyncTeamCalendarSourceMutation = {
  __typename?: 'Mutation';
  syncTeamCalendarSource: {
    __typename?: 'CalendarSyncResultType';
    sourceId: string;
    created: number;
    updated: number;
    skipped: number;
    errors: Array<string>;
  };
};

export type GetGameFormatsQueryVariables = Exact<{ [key: string]: never }>;

export type GetGameFormatsQuery = {
  __typename?: 'Query';
  gameFormats: Array<{
    __typename?: 'GameFormat';
    id: string;
    name: string;
    playersPerTeam: number;
    durationMinutes: number;
    description?: string | null;
    allowsSubstitutions: boolean;
    maxSubstitutions?: number | null;
    createdAt: any;
    updatedAt: any;
  }>;
};

export type GetGamesQueryVariables = Exact<{ [key: string]: never }>;

export type GetGamesQuery = {
  __typename?: 'Query';
  games: Array<{
    __typename?: 'Game';
    id: string;
    name?: string | null;
    status: GameStatus;
    scheduledStart?: any | null;
    notes?: string | null;
    venue?: string | null;
    weatherConditions?: string | null;
    createdAt: any;
    updatedAt: any;
    format: {
      __typename?: 'GameFormat';
      id: string;
      name: string;
      playersPerTeam: number;
      durationMinutes: number;
    };
    teams?: Array<{
      __typename?: 'GameTeam';
      id: string;
      teamType: string;
      finalScore: number;
      formation?: string | null;
      team: {
        __typename?: 'Team';
        id: string;
        name: string;
        shortName?: string | null;
        homePrimaryColor?: string | null;
        homeSecondaryColor?: string | null;
      };
    }> | null;
  }>;
};

export type GetGameByIdQueryVariables = Exact<{
  id: Scalars['ID']['input'];
}>;

export type GetGameByIdQuery = {
  __typename?: 'Query';
  game: {
    __typename?: 'Game';
    id: string;
    name?: string | null;
    scheduledStart?: any | null;
    status: GameStatus;
    actualStart?: any | null;
    firstHalfEnd?: any | null;
    secondHalfStart?: any | null;
    actualEnd?: any | null;
    pausedAt?: any | null;
    notes?: string | null;
    venue?: string | null;
    weatherConditions?: string | null;
    currentPeriod?: string | null;
    currentPeriodSecond: number;
    serverTimestamp: number;
    createdAt: any;
    updatedAt: any;
    statsFeatures?: {
      __typename?: 'StatsFeatures';
      trackGoals: boolean;
      trackScorer: boolean;
      trackAssists: boolean;
      trackSubstitutions: boolean;
      trackPositions: boolean;
    } | null;
    format: {
      __typename?: 'GameFormat';
      id: string;
      name: string;
      playersPerTeam: number;
      durationMinutes: number;
      numberOfPeriods: number;
    };
    teams?: Array<{
      __typename?: 'GameTeam';
      id: string;
      teamType: string;
      finalScore: number;
      formation?: string | null;
      statsFeatures?: {
        __typename?: 'StatsFeatures';
        trackGoals: boolean;
        trackScorer: boolean;
        trackAssists: boolean;
        trackSubstitutions: boolean;
        trackPositions: boolean;
      } | null;
      team: {
        __typename?: 'Team';
        id: string;
        name: string;
        shortName?: string | null;
        homePrimaryColor?: string | null;
        homeSecondaryColor?: string | null;
        isManaged: boolean;
        teamConfiguration?: {
          __typename?: 'TeamConfiguration';
          id: string;
          defaultFormation: string;
          playerNameDisplayFormat: PlayerNameDisplayFormat;
          showJerseyNumber: boolean;
          jerseyNumberPosition: JerseyNumberPosition;
        } | null;
      };
      events?: Array<{
        __typename?: 'GameEvent';
        id: string;
        createdAt: any;
        parentEventId?: string | null;
        period?: string | null;
        periodSecond: number;
        position?: string | null;
        formation?: string | null;
        playerId?: string | null;
        externalPlayerName?: string | null;
        externalPlayerNumber?: string | null;
        player?: {
          __typename?: 'User';
          id: string;
          firstName: string;
          lastName: string;
          email?: string | null;
        } | null;
        eventType: {
          __typename?: 'EventType';
          id: string;
          name: string;
          category: string;
        };
        childEvents: Array<{
          __typename?: 'GameEvent';
          id: string;
          playerId?: string | null;
          externalPlayerName?: string | null;
          externalPlayerNumber?: string | null;
          position?: string | null;
          period?: string | null;
          periodSecond: number;
          player?: {
            __typename?: 'User';
            id: string;
            firstName: string;
            lastName: string;
          } | null;
          eventType: { __typename?: 'EventType'; id: string; name: string };
        }>;
      }> | null;
      players: Array<{
        __typename?: 'LineupPlayer';
        gameEventId: string;
        playerId?: string | null;
        playerName?: string | null;
        firstName?: string | null;
        lastName?: string | null;
        externalPlayerName?: string | null;
        externalPlayerNumber?: string | null;
        position?: string | null;
        isOnField: boolean;
        stats?: {
          __typename?: 'PlayerGameStats';
          totalSeconds: number;
          goals: number;
          assists: number;
          lastEntryPeriodSecond?: number | null;
          currentPosition?: string | null;
          positionTimes: Array<{
            __typename?: 'PositionTime';
            position: string;
            minutes: number;
            seconds: number;
          }>;
        } | null;
      }>;
    }> | null;
  };
};

export type CreateGameMutationVariables = Exact<{
  createGameInput: CreateGameInput;
}>;

export type CreateGameMutation = {
  __typename?: 'Mutation';
  createGame: {
    __typename?: 'Game';
    id: string;
    name?: string | null;
    scheduledStart?: any | null;
    notes?: string | null;
    venue?: string | null;
    weatherConditions?: string | null;
    createdAt: any;
    updatedAt: any;
  };
};

export type UpdateGameMutationVariables = Exact<{
  id: Scalars['ID']['input'];
  updateGameInput: UpdateGameInput;
}>;

export type UpdateGameMutation = {
  __typename?: 'Mutation';
  updateGame: {
    __typename?: 'Game';
    id: string;
    name?: string | null;
    scheduledStart?: any | null;
    status: GameStatus;
    actualStart?: any | null;
    firstHalfEnd?: any | null;
    secondHalfStart?: any | null;
    actualEnd?: any | null;
    notes?: string | null;
    venue?: string | null;
    weatherConditions?: string | null;
    createdAt: any;
    updatedAt: any;
    currentPeriod?: string | null;
    currentPeriodSecond: number;
    serverTimestamp: number;
    pausedAt?: any | null;
  };
};

export type RemoveGameMutationVariables = Exact<{
  id: Scalars['ID']['input'];
}>;

export type RemoveGameMutation = {
  __typename?: 'Mutation';
  removeGame: boolean;
};

export type ReopenGameMutationVariables = Exact<{
  id: Scalars['ID']['input'];
}>;

export type ReopenGameMutation = {
  __typename?: 'Mutation';
  reopenGame: {
    __typename?: 'Game';
    id: string;
    status: GameStatus;
    actualEnd?: any | null;
  };
};

export type UpdateGameTeamMutationVariables = Exact<{
  gameTeamId: Scalars['ID']['input'];
  updateGameTeamInput: UpdateGameTeamInput;
}>;

export type UpdateGameTeamMutation = {
  __typename?: 'Mutation';
  updateGameTeam: {
    __typename?: 'GameTeam';
    id: string;
    teamType: string;
    formation?: string | null;
    tacticalNotes?: string | null;
    statsFeatures?: {
      __typename?: 'StatsFeatures';
      trackGoals: boolean;
      trackScorer: boolean;
      trackAssists: boolean;
      trackSubstitutions: boolean;
      trackPositions: boolean;
    } | null;
    team: { __typename?: 'Team'; id: string; name: string };
  };
};

export type GetGameLineupQueryVariables = Exact<{
  gameTeamId: Scalars['ID']['input'];
}>;

export type GetGameLineupQuery = {
  __typename?: 'Query';
  gameLineup: {
    __typename?: 'GameLineup';
    gameTeamId: string;
    formation?: string | null;
    gameRoster: Array<{
      __typename?: 'LineupPlayer';
      gameEventId: string;
      playerId?: string | null;
      playerName?: string | null;
      firstName?: string | null;
      lastName?: string | null;
      externalPlayerName?: string | null;
      externalPlayerNumber?: string | null;
      position?: string | null;
      isOnField: boolean;
    }>;
    starters: Array<{
      __typename?: 'LineupPlayer';
      gameEventId: string;
      playerId?: string | null;
      playerName?: string | null;
      firstName?: string | null;
      lastName?: string | null;
      externalPlayerName?: string | null;
      externalPlayerNumber?: string | null;
      position?: string | null;
      isOnField: boolean;
    }>;
    bench: Array<{
      __typename?: 'LineupPlayer';
      gameEventId: string;
      playerId?: string | null;
      playerName?: string | null;
      firstName?: string | null;
      lastName?: string | null;
      externalPlayerName?: string | null;
      externalPlayerNumber?: string | null;
      position?: string | null;
      isOnField: boolean;
    }>;
    currentOnField: Array<{
      __typename?: 'LineupPlayer';
      gameEventId: string;
      playerId?: string | null;
      playerName?: string | null;
      firstName?: string | null;
      lastName?: string | null;
      externalPlayerName?: string | null;
      externalPlayerNumber?: string | null;
      position?: string | null;
      isOnField: boolean;
    }>;
  };
};

export type GetGameRosterQueryVariables = Exact<{
  gameTeamId: Scalars['ID']['input'];
}>;

export type GetGameRosterQuery = {
  __typename?: 'Query';
  gameRoster: {
    __typename?: 'GameRoster';
    gameTeamId: string;
    formation?: string | null;
    players: Array<{
      __typename?: 'RosterPlayer';
      gameEventId: string;
      playerId?: string | null;
      playerName?: string | null;
      firstName?: string | null;
      lastName?: string | null;
      externalPlayerName?: string | null;
      externalPlayerNumber?: string | null;
      position?: string | null;
    }>;
  };
};

export type GetEventTypesQueryVariables = Exact<{ [key: string]: never }>;

export type GetEventTypesQuery = {
  __typename?: 'Query';
  eventTypes: Array<{
    __typename?: 'EventType';
    id: string;
    name: string;
    category: string;
    description?: string | null;
    requiresPosition: boolean;
    allowsParent: boolean;
  }>;
};

export type LineupEventFragment = {
  __typename?: 'GameEvent';
  id: string;
  createdAt: any;
  parentEventId?: string | null;
  period?: string | null;
  periodSecond: number;
  position?: string | null;
  formation?: string | null;
  playerId?: string | null;
  externalPlayerName?: string | null;
  externalPlayerNumber?: string | null;
  player?: {
    __typename?: 'User';
    id: string;
    firstName: string;
    lastName: string;
    email?: string | null;
  } | null;
  eventType: {
    __typename?: 'EventType';
    id: string;
    name: string;
    category: string;
  };
  childEvents: Array<{
    __typename?: 'GameEvent';
    id: string;
    playerId?: string | null;
    externalPlayerName?: string | null;
    externalPlayerNumber?: string | null;
    position?: string | null;
    period?: string | null;
    periodSecond: number;
    player?: {
      __typename?: 'User';
      id: string;
      firstName: string;
      lastName: string;
    } | null;
    eventType: { __typename?: 'EventType'; id: string; name: string };
  }>;
} & { ' $fragmentName'?: 'LineupEventFragment' };

export type AddPlayerToGameRosterMutationVariables = Exact<{
  input: AddToGameRosterInput;
}>;

export type AddPlayerToGameRosterMutation = {
  __typename?: 'Mutation';
  addPlayerToGameRoster: {
    __typename?: 'GameEvent';
    id: string;
    period?: string | null;
    periodSecond: number;
    position?: string | null;
    playerId?: string | null;
    externalPlayerName?: string | null;
    externalPlayerNumber?: string | null;
    eventType: { __typename?: 'EventType'; id: string; name: string };
  } & { ' $fragmentRefs'?: { LineupEventFragment: LineupEventFragment } };
};

export type RemoveFromLineupMutationVariables = Exact<{
  gameEventId: Scalars['ID']['input'];
}>;

export type RemoveFromLineupMutation = {
  __typename?: 'Mutation';
  removeFromLineup: boolean;
};

export type UpdatePlayerPositionMutationVariables = Exact<{
  gameEventId: Scalars['ID']['input'];
  position?: InputMaybe<Scalars['String']['input']>;
}>;

export type UpdatePlayerPositionMutation = {
  __typename?: 'Mutation';
  updatePlayerPosition: {
    __typename?: 'GameEvent';
    id: string;
    position?: string | null;
  };
};

export type SubstitutePlayerMutationVariables = Exact<{
  input: SubstitutePlayerInput;
}>;

export type SubstitutePlayerMutation = {
  __typename?: 'Mutation';
  substitutePlayer: Array<
    {
      __typename?: 'GameEvent';
      id: string;
      period?: string | null;
      periodSecond: number;
      position?: string | null;
      playerId?: string | null;
      externalPlayerName?: string | null;
      externalPlayerNumber?: string | null;
      eventType: { __typename?: 'EventType'; id: string; name: string };
    } & { ' $fragmentRefs'?: { LineupEventFragment: LineupEventFragment } }
  >;
};

export type RecordFormationChangeMutationVariables = Exact<{
  input: RecordFormationChangeInput;
}>;

export type RecordFormationChangeMutation = {
  __typename?: 'Mutation';
  recordFormationChange: {
    __typename?: 'GameEvent';
    id: string;
    period?: string | null;
    periodSecond: number;
    eventType: { __typename?: 'EventType'; id: string; name: string };
  } & { ' $fragmentRefs'?: { LineupEventFragment: LineupEventFragment } };
};

export type RecordPositionChangeMutationVariables = Exact<{
  input: RecordPositionChangeInput;
}>;

export type RecordPositionChangeMutation = {
  __typename?: 'Mutation';
  recordPositionChange: {
    __typename?: 'GameEvent';
    id: string;
    period?: string | null;
    periodSecond: number;
    position?: string | null;
    eventType: { __typename?: 'EventType'; id: string; name: string };
  } & { ' $fragmentRefs'?: { LineupEventFragment: LineupEventFragment } };
};

export type RecordGoalMutationVariables = Exact<{
  input: RecordGoalInput;
}>;

export type RecordGoalMutation = {
  __typename?: 'Mutation';
  recordGoal: {
    __typename?: 'GameEvent';
    id: string;
    period?: string | null;
    periodSecond: number;
    playerId?: string | null;
    externalPlayerName?: string | null;
    externalPlayerNumber?: string | null;
    eventType: { __typename?: 'EventType'; id: string; name: string };
    childEvents: Array<{
      __typename?: 'GameEvent';
      id: string;
      playerId?: string | null;
      externalPlayerName?: string | null;
      externalPlayerNumber?: string | null;
      period?: string | null;
      periodSecond: number;
      eventType: { __typename?: 'EventType'; id: string; name: string };
    }>;
  } & { ' $fragmentRefs'?: { LineupEventFragment: LineupEventFragment } };
};

export type DeleteGoalMutationVariables = Exact<{
  gameEventId: Scalars['ID']['input'];
}>;

export type DeleteGoalMutation = {
  __typename?: 'Mutation';
  deleteGoal: boolean;
};

export type DeleteSubstitutionMutationVariables = Exact<{
  gameEventId: Scalars['ID']['input'];
}>;

export type DeleteSubstitutionMutation = {
  __typename?: 'Mutation';
  deleteSubstitution: boolean;
};

export type DeletePositionSwapMutationVariables = Exact<{
  gameEventId: Scalars['ID']['input'];
}>;

export type DeletePositionSwapMutation = {
  __typename?: 'Mutation';
  deletePositionSwap: boolean;
};

export type DeleteStarterEntryMutationVariables = Exact<{
  gameEventId: Scalars['ID']['input'];
}>;

export type DeleteStarterEntryMutation = {
  __typename?: 'Mutation';
  deleteStarterEntry: boolean;
};

export type GetDependentEventsQueryVariables = Exact<{
  gameEventId: Scalars['ID']['input'];
}>;

export type GetDependentEventsQuery = {
  __typename?: 'Query';
  dependentEvents: {
    __typename?: 'DependentEventsResult';
    count: number;
    canDelete: boolean;
    warningMessage?: string | null;
    dependentEvents: Array<{
      __typename?: 'DependentEvent';
      id: string;
      eventType: string;
      period?: string | null;
      periodSecond: number;
      playerName?: string | null;
      description?: string | null;
    }>;
  };
};

export type DeleteEventWithCascadeMutationVariables = Exact<{
  gameEventId: Scalars['ID']['input'];
  eventType: Scalars['String']['input'];
}>;

export type DeleteEventWithCascadeMutation = {
  __typename?: 'Mutation';
  deleteEventWithCascade: boolean;
};

export type ResolveEventConflictMutationVariables = Exact<{
  conflictId: Scalars['ID']['input'];
  selectedEventId: Scalars['ID']['input'];
  keepAll?: InputMaybe<Scalars['Boolean']['input']>;
}>;

export type ResolveEventConflictMutation = {
  __typename?: 'Mutation';
  resolveEventConflict: {
    __typename?: 'GameEvent';
    id: string;
    period?: string | null;
    periodSecond: number;
    playerId?: string | null;
    externalPlayerName?: string | null;
    externalPlayerNumber?: string | null;
    conflictId?: string | null;
    eventType: { __typename?: 'EventType'; id: string; name: string };
  };
};

export type UpdateGoalMutationVariables = Exact<{
  input: UpdateGoalInput;
}>;

export type UpdateGoalMutation = {
  __typename?: 'Mutation';
  updateGoal: {
    __typename?: 'GameEvent';
    id: string;
    period?: string | null;
    periodSecond: number;
    playerId?: string | null;
    externalPlayerName?: string | null;
    externalPlayerNumber?: string | null;
    eventType: { __typename?: 'EventType'; id: string; name: string };
    childEvents: Array<{
      __typename?: 'GameEvent';
      id: string;
      playerId?: string | null;
      externalPlayerName?: string | null;
      externalPlayerNumber?: string | null;
      period?: string | null;
      periodSecond: number;
      eventType: { __typename?: 'EventType'; id: string; name: string };
    }>;
  };
};

export type SwapPositionsMutationVariables = Exact<{
  input: SwapPositionsInput;
}>;

export type SwapPositionsMutation = {
  __typename?: 'Mutation';
  swapPositions: Array<
    {
      __typename?: 'GameEvent';
      id: string;
      period?: string | null;
      periodSecond: number;
      position?: string | null;
      playerId?: string | null;
      externalPlayerName?: string | null;
      externalPlayerNumber?: string | null;
      eventType: { __typename?: 'EventType'; id: string; name: string };
    } & { ' $fragmentRefs'?: { LineupEventFragment: LineupEventFragment } }
  >;
};

export type BatchLineupChangesMutationVariables = Exact<{
  input: BatchLineupChangesInput;
}>;

export type BatchLineupChangesMutation = {
  __typename?: 'Mutation';
  batchLineupChanges: Array<
    {
      __typename?: 'GameEvent';
      id: string;
      period?: string | null;
      periodSecond: number;
      position?: string | null;
      playerId?: string | null;
      externalPlayerName?: string | null;
      externalPlayerNumber?: string | null;
      eventType: { __typename?: 'EventType'; id: string; name: string };
    } & { ' $fragmentRefs'?: { LineupEventFragment: LineupEventFragment } }
  >;
};

export type GetPlayerPositionStatsQueryVariables = Exact<{
  gameTeamId: Scalars['ID']['input'];
}>;

export type GetPlayerPositionStatsQuery = {
  __typename?: 'Query';
  playerPositionStats: Array<{
    __typename?: 'PlayerPositionStats';
    playerId?: string | null;
    playerName?: string | null;
    externalPlayerName?: string | null;
    externalPlayerNumber?: string | null;
    totalMinutes: number;
    totalSeconds: number;
    totalPlayTimeSeconds: number;
    positionTimes: Array<{
      __typename?: 'PositionTime';
      position: string;
      minutes: number;
      seconds: number;
    }>;
  }>;
};

export type GetPlayerStatsQueryVariables = Exact<{
  input: PlayerStatsInput;
}>;

export type GetPlayerStatsQuery = {
  __typename?: 'Query';
  playerStats: Array<{
    __typename?: 'PlayerFullStats';
    playerId?: string | null;
    playerName?: string | null;
    externalPlayerName?: string | null;
    externalPlayerNumber?: string | null;
    totalMinutes: number;
    totalSeconds: number;
    totalPlayTimeSeconds: number;
    goals: number;
    unassistedGoals: number;
    assists: number;
    gamesPlayed: number;
    saves?: number | null;
    isOnField?: boolean | null;
    lastEntryGameSeconds?: number | null;
    positionTimes: Array<{
      __typename?: 'PositionTime';
      position: string;
      minutes: number;
      seconds: number;
    }>;
  }>;
};

export type GameEventChangedSubscriptionVariables = Exact<{
  gameId: Scalars['ID']['input'];
}>;

export type GameEventChangedSubscription = {
  __typename?: 'Subscription';
  gameEventChanged: {
    __typename?: 'GameEventSubscriptionPayload';
    action: GameEventAction;
    gameId: string;
    deletedEventId?: string | null;
    event?: {
      __typename?: 'GameEvent';
      id: string;
      gameTeamId: string;
      parentEventId?: string | null;
      period?: string | null;
      periodSecond: number;
      position?: string | null;
      formation?: string | null;
      playerId?: string | null;
      externalPlayerName?: string | null;
      externalPlayerNumber?: string | null;
      eventType: {
        __typename?: 'EventType';
        id: string;
        name: string;
        category: string;
      };
      player?: {
        __typename?: 'User';
        id: string;
        firstName: string;
        lastName: string;
        email?: string | null;
      } | null;
      recordedByUser: {
        __typename?: 'User';
        id: string;
        firstName: string;
        lastName: string;
      };
      childEvents: Array<{
        __typename?: 'GameEvent';
        id: string;
        period?: string | null;
        periodSecond: number;
        playerId?: string | null;
        externalPlayerName?: string | null;
        externalPlayerNumber?: string | null;
        position?: string | null;
        player?: {
          __typename?: 'User';
          id: string;
          firstName: string;
          lastName: string;
        } | null;
        eventType: {
          __typename?: 'EventType';
          id: string;
          name: string;
          category: string;
        };
      }>;
    } | null;
    conflict?: {
      __typename?: 'ConflictInfo';
      conflictId: string;
      eventType: string;
      period?: string | null;
      periodSecond: number;
      conflictingEvents: Array<{
        __typename?: 'ConflictingEvent';
        eventId: string;
        playerName: string;
        playerId?: string | null;
        recordedByUserName: string;
      }>;
    } | null;
  };
};

export type GameUpdatedSubscriptionVariables = Exact<{
  gameId: Scalars['ID']['input'];
}>;

export type GameUpdatedSubscription = {
  __typename?: 'Subscription';
  gameUpdated: {
    __typename?: 'Game';
    id: string;
    name?: string | null;
    status: GameStatus;
    actualStart?: any | null;
    firstHalfEnd?: any | null;
    secondHalfStart?: any | null;
    actualEnd?: any | null;
    pausedAt?: any | null;
    currentPeriod?: string | null;
    currentPeriodSecond: number;
    serverTimestamp: number;
    statsFeatures?: {
      __typename?: 'StatsFeatures';
      trackGoals: boolean;
      trackScorer: boolean;
      trackAssists: boolean;
      trackSubstitutions: boolean;
      trackPositions: boolean;
    } | null;
  };
};

export type GameTeamUpdatedSubscriptionVariables = Exact<{
  gameId: Scalars['ID']['input'];
}>;

export type GameTeamUpdatedSubscription = {
  __typename?: 'Subscription';
  gameTeamUpdated: {
    __typename?: 'GameTeam';
    id: string;
    gameId: string;
    teamType: string;
    statsFeatures?: {
      __typename?: 'StatsFeatures';
      trackGoals: boolean;
      trackScorer: boolean;
      trackAssists: boolean;
      trackSubstitutions: boolean;
      trackPositions: boolean;
    } | null;
  };
};

export type BringPlayerOntoFieldMutationVariables = Exact<{
  input: BringPlayerOntoFieldInput;
}>;

export type BringPlayerOntoFieldMutation = {
  __typename?: 'Mutation';
  bringPlayerOntoField: {
    __typename?: 'GameEvent';
    id: string;
    period?: string | null;
    periodSecond: number;
    position?: string | null;
    playerId?: string | null;
    externalPlayerName?: string | null;
    externalPlayerNumber?: string | null;
    eventType: { __typename?: 'EventType'; id: string; name: string };
  } & { ' $fragmentRefs'?: { LineupEventFragment: LineupEventFragment } };
};

export type RemovePlayerFromFieldMutationVariables = Exact<{
  input: RemovePlayerFromFieldInput;
}>;

export type RemovePlayerFromFieldMutation = {
  __typename?: 'Mutation';
  removePlayerFromField: {
    __typename?: 'GameEvent';
    id: string;
    period?: string | null;
    periodSecond: number;
    position?: string | null;
    playerId?: string | null;
    externalPlayerName?: string | null;
    eventType: { __typename?: 'EventType'; id: string; name: string };
  } & { ' $fragmentRefs'?: { LineupEventFragment: LineupEventFragment } };
};

export type SetSecondHalfLineupMutationVariables = Exact<{
  input: SetSecondHalfLineupInput;
}>;

export type SetSecondHalfLineupMutation = {
  __typename?: 'Mutation';
  setSecondHalfLineup: {
    __typename?: 'SecondHalfLineupResult';
    substitutionsOut: number;
    substitutionsIn: number;
    events: Array<
      {
        __typename?: 'GameEvent';
        id: string;
        period?: string | null;
        periodSecond: number;
        position?: string | null;
        playerId?: string | null;
        externalPlayerName?: string | null;
        externalPlayerNumber?: string | null;
        eventType: { __typename?: 'EventType'; id: string; name: string };
      } & { ' $fragmentRefs'?: { LineupEventFragment: LineupEventFragment } }
    >;
  };
};

export type StartPeriodMutationVariables = Exact<{
  input: StartPeriodInput;
}>;

export type StartPeriodMutation = {
  __typename?: 'Mutation';
  startPeriod: {
    __typename?: 'PeriodResult';
    period: string;
    substitutionCount: number;
    periodEvent: {
      __typename?: 'GameEvent';
      id: string;
      period?: string | null;
      periodSecond: number;
      eventType: { __typename?: 'EventType'; id: string; name: string };
      childEvents: Array<{
        __typename?: 'GameEvent';
        id: string;
        playerId?: string | null;
        externalPlayerName?: string | null;
        externalPlayerNumber?: string | null;
        position?: string | null;
        period?: string | null;
        periodSecond: number;
        eventType: { __typename?: 'EventType'; id: string; name: string };
      }>;
    } & { ' $fragmentRefs'?: { LineupEventFragment: LineupEventFragment } };
    substitutionEvents: Array<
      {
        __typename?: 'GameEvent';
        id: string;
        period?: string | null;
        periodSecond: number;
        position?: string | null;
        playerId?: string | null;
        externalPlayerName?: string | null;
        externalPlayerNumber?: string | null;
        eventType: { __typename?: 'EventType'; id: string; name: string };
      } & { ' $fragmentRefs'?: { LineupEventFragment: LineupEventFragment } }
    >;
  };
};

export type EndPeriodMutationVariables = Exact<{
  input: EndPeriodInput;
}>;

export type EndPeriodMutation = {
  __typename?: 'Mutation';
  endPeriod: {
    __typename?: 'PeriodResult';
    period: string;
    substitutionCount: number;
    periodEvent: {
      __typename?: 'GameEvent';
      id: string;
      period?: string | null;
      periodSecond: number;
      eventType: { __typename?: 'EventType'; id: string; name: string };
      childEvents: Array<{
        __typename?: 'GameEvent';
        id: string;
        playerId?: string | null;
        externalPlayerName?: string | null;
        externalPlayerNumber?: string | null;
        position?: string | null;
        period?: string | null;
        periodSecond: number;
        eventType: { __typename?: 'EventType'; id: string; name: string };
      }>;
    } & { ' $fragmentRefs'?: { LineupEventFragment: LineupEventFragment } };
    substitutionEvents: Array<
      {
        __typename?: 'GameEvent';
        id: string;
        period?: string | null;
        periodSecond: number;
        position?: string | null;
        playerId?: string | null;
        externalPlayerName?: string | null;
        externalPlayerNumber?: string | null;
        eventType: { __typename?: 'EventType'; id: string; name: string };
      } & { ' $fragmentRefs'?: { LineupEventFragment: LineupEventFragment } }
    >;
  };
};

export type GetMyDashboardQueryVariables = Exact<{
  upcomingLimit?: InputMaybe<Scalars['Int']['input']>;
  recentLimit?: InputMaybe<Scalars['Int']['input']>;
}>;

export type GetMyDashboardQuery = {
  __typename?: 'Query';
  my?: {
    __typename?: 'MyData';
    user: {
      __typename?: 'User';
      id: string;
      firstName: string;
      lastName: string;
      email?: string | null;
    };
    teams: Array<{
      __typename?: 'Team';
      id: string;
      name: string;
      shortName?: string | null;
      homePrimaryColor?: string | null;
      homeSecondaryColor?: string | null;
      isManaged: boolean;
    }>;
    ownedTeams: Array<{ __typename?: 'Team'; id: string; name: string }>;
    managedTeams: Array<{ __typename?: 'Team'; id: string; name: string }>;
    upcomingGames: Array<{
      __typename?: 'Game';
      id: string;
      name?: string | null;
      scheduledStart?: any | null;
      status: GameStatus;
      venue?: string | null;
      teams?: Array<{
        __typename?: 'GameTeam';
        id: string;
        teamType: string;
        team: {
          __typename?: 'Team';
          id: string;
          name: string;
          shortName?: string | null;
          homePrimaryColor?: string | null;
        };
      }> | null;
    }>;
    recentGames: Array<{
      __typename?: 'Game';
      id: string;
      name?: string | null;
      status: GameStatus;
      actualEnd?: any | null;
      teams?: Array<{
        __typename?: 'GameTeam';
        id: string;
        teamType: string;
        finalScore: number;
        team: {
          __typename?: 'Team';
          id: string;
          name: string;
          shortName?: string | null;
          homePrimaryColor?: string | null;
        };
      }> | null;
    }>;
    liveGames: Array<{
      __typename?: 'Game';
      id: string;
      name?: string | null;
      status: GameStatus;
      actualStart?: any | null;
      teams?: Array<{
        __typename?: 'GameTeam';
        id: string;
        teamType: string;
        finalScore: number;
        team: {
          __typename?: 'Team';
          id: string;
          name: string;
          shortName?: string | null;
          homePrimaryColor?: string | null;
        };
      }> | null;
    }>;
  } | null;
};

export type GetMyTeamsViewerQueryVariables = Exact<{ [key: string]: never }>;

export type GetMyTeamsViewerQuery = {
  __typename?: 'Query';
  my?: {
    __typename?: 'MyData';
    teams: Array<{
      __typename?: 'Team';
      id: string;
      name: string;
      shortName?: string | null;
      homePrimaryColor?: string | null;
      homeSecondaryColor?: string | null;
      isManaged: boolean;
    }>;
    ownedTeams: Array<{ __typename?: 'Team'; id: string; name: string }>;
  } | null;
};

export type GetMyLiveGamesQueryVariables = Exact<{ [key: string]: never }>;

export type GetMyLiveGamesQuery = {
  __typename?: 'Query';
  my?: {
    __typename?: 'MyData';
    liveGames: Array<{
      __typename?: 'Game';
      id: string;
      name?: string | null;
      status: GameStatus;
      actualStart?: any | null;
      pausedAt?: any | null;
      teams?: Array<{
        __typename?: 'GameTeam';
        id: string;
        teamType: string;
        finalScore: number;
        team: {
          __typename?: 'Team';
          id: string;
          name: string;
          shortName?: string | null;
          homePrimaryColor?: string | null;
        };
      }> | null;
    }>;
  } | null;
};

export type GetPlayerCareerStatsQueryVariables = Exact<{
  playerId: Scalars['ID']['input'];
}>;

export type GetPlayerCareerStatsQuery = {
  __typename?: 'Query';
  playerCareerStats: {
    __typename?: 'PlayerCareerStats';
    playerId: string;
    playerName: string;
    totalGamesPlayed: number;
    totalGoals: number;
    totalAssists: number;
    totalUnassistedGoals: number;
    totalPlayTimeSeconds: number;
    teamStats: Array<{
      __typename?: 'PlayerTeamStats';
      teamId: string;
      teamName: string;
      gamesPlayed: number;
      goals: number;
      assists: number;
      unassistedGoals: number;
      totalPlayTimeSeconds: number;
    }>;
    gameHistory: Array<{
      __typename?: 'PlayerGameEntry';
      gameId: string;
      gameTeamId: string;
      gameDate?: string | null;
      teamId: string;
      teamName: string;
      opponentName?: string | null;
      teamScore?: number | null;
      opponentScore?: number | null;
      result: string;
      goals: number;
      assists: number;
      unassistedGoals: number;
      totalPlayTimeSeconds: number;
    }>;
  };
};

export type GetTeamStatsQueryVariables = Exact<{
  input: TeamStatsInput;
}>;

export type GetTeamStatsQuery = {
  __typename?: 'Query';
  teamStats: {
    __typename?: 'TeamStatsResponse';
    teamId: string;
    teamName: string;
    aggregateStats: {
      __typename?: 'TeamAggregateStats';
      gamesPlayed: number;
      wins: number;
      draws: number;
      losses: number;
      winRate: number;
      goalsFor: number;
      goalsAgainst: number;
      goalDifference: number;
      totalAssists: number;
      topScoringSquad?: string | null;
      topScoringSquadGoalsFor: number;
      topDefensiveSquad?: string | null;
      topDefensiveSquadGoalsAgainst: number;
      topScoringSquads: Array<{
        __typename?: 'OnFieldSquadMetric';
        squad: string;
        goalsFor: number;
        goalsAgainst: number;
      }>;
      topDefensiveSquads: Array<{
        __typename?: 'OnFieldSquadMetric';
        squad: string;
        goalsFor: number;
        goalsAgainst: number;
      }>;
      topComboPlayers: Array<{
        __typename?: 'PlayerComboMetric';
        player1: string;
        player2: string;
        goals: number;
      }>;
    };
    playerStats: Array<{
      __typename?: 'PlayerGameStatsRow';
      playerId?: string | null;
      playerName?: string | null;
      externalPlayerName?: string | null;
      externalPlayerNumber?: string | null;
      goals: number;
      unassistedGoals: number;
      assists: number;
      ownGoals: number;
      totalMinutes: number;
      totalSeconds: number;
      totalPlayTimeSeconds: number;
      gamesPlayed: number;
    }>;
    gameBreakdown: Array<{
      __typename?: 'GameStatsSummary';
      gameId: string;
      gameTeamId: string;
      gameName?: string | null;
      gameDate?: any | null;
      gameStatus: string;
      opponentName?: string | null;
      teamScore?: number | null;
      opponentScore?: number | null;
      result: string;
      totalGoals: number;
      totalAssists: number;
      playerStats: Array<{
        __typename?: 'PlayerGameStatsRow';
        playerId?: string | null;
        playerName?: string | null;
        externalPlayerName?: string | null;
        externalPlayerNumber?: string | null;
        goals: number;
        unassistedGoals: number;
        assists: number;
        ownGoals: number;
        totalMinutes: number;
        totalSeconds: number;
        totalPlayTimeSeconds: number;
        gamesPlayed: number;
      }>;
    }>;
  };
};

export type GetGameTeamStatsQueryVariables = Exact<{
  gameTeamId: Scalars['ID']['input'];
}>;

export type GetGameTeamStatsQuery = {
  __typename?: 'Query';
  gameTeamStats: {
    __typename?: 'GameStatsSummary';
    gameId: string;
    gameTeamId: string;
    gameName?: string | null;
    gameDate?: any | null;
    gameStatus: string;
    opponentName?: string | null;
    teamScore?: number | null;
    opponentScore?: number | null;
    result: string;
    totalGoals: number;
    totalAssists: number;
    playerStats: Array<{
      __typename?: 'PlayerGameStatsRow';
      playerId?: string | null;
      playerName?: string | null;
      externalPlayerName?: string | null;
      externalPlayerNumber?: string | null;
      goals: number;
      unassistedGoals: number;
      assists: number;
      ownGoals: number;
      totalMinutes: number;
      totalSeconds: number;
      totalPlayTimeSeconds: number;
      gamesPlayed: number;
    }>;
  };
};

export type GetTeamsQueryVariables = Exact<{ [key: string]: never }>;

export type GetTeamsQuery = {
  __typename?: 'Query';
  teams: Array<{
    __typename?: 'Team';
    id: string;
    name: string;
    shortName?: string | null;
    description?: string | null;
    homePrimaryColor?: string | null;
    homeSecondaryColor?: string | null;
    awayPrimaryColor?: string | null;
    awaySecondaryColor?: string | null;
    logoUrl?: string | null;
    isActive: boolean;
    isManaged: boolean;
    sourceType: SourceType;
    createdAt: any;
    updatedAt: any;
  }>;
};

export type GetTeamByIdQueryVariables = Exact<{
  id: Scalars['ID']['input'];
}>;

export type GetTeamByIdQuery = {
  __typename?: 'Query';
  team: {
    __typename?: 'Team';
    id: string;
    name: string;
    shortName?: string | null;
    description?: string | null;
    homePrimaryColor?: string | null;
    homeSecondaryColor?: string | null;
    awayPrimaryColor?: string | null;
    awaySecondaryColor?: string | null;
    logoUrl?: string | null;
    isActive: boolean;
    isManaged: boolean;
    sourceType: SourceType;
    createdAt: any;
    updatedAt: any;
    owner?: {
      __typename?: 'TeamMember';
      id: string;
      user: {
        __typename?: 'User';
        id: string;
        firstName: string;
        lastName: string;
        email?: string | null;
      };
      roles?: Array<{ __typename?: 'TeamMemberRole'; role: TeamRole }> | null;
    } | null;
    playersWithJersey: Array<{
      __typename?: 'TeamPlayerWithJersey';
      id: string;
      name: string;
      position: string;
      jersey: number;
      depthRank?: number | null;
      isActive: boolean;
    }>;
    roster: Array<{
      __typename?: 'TeamMemberRole';
      id: string;
      role: TeamRole;
      jerseyNumber?: string | null;
      primaryPosition?: string | null;
      teamMember: {
        __typename?: 'TeamMember';
        id: string;
        isActive: boolean;
        joinedDate?: any | null;
        leftDate?: any | null;
        user: {
          __typename?: 'User';
          id: string;
          firstName: string;
          lastName: string;
          email?: string | null;
        };
      };
    }>;
    teamConfiguration?: {
      __typename?: 'TeamConfiguration';
      id: string;
      defaultFormation: string;
      defaultGameDuration: number;
      defaultPlayerCount: number;
      playerNameDisplayFormat: PlayerNameDisplayFormat;
      showJerseyNumber: boolean;
      jerseyNumberPosition: JerseyNumberPosition;
      statsFeatures: {
        __typename?: 'StatsFeatures';
        trackGoals: boolean;
        trackScorer: boolean;
        trackAssists: boolean;
        trackSubstitutions: boolean;
        trackPositions: boolean;
      };
      defaultGameFormat?: {
        __typename?: 'GameFormat';
        id: string;
        name: string;
        playersPerTeam: number;
        durationMinutes: number;
      } | null;
    } | null;
    games?: Array<{
      __typename?: 'GameTeam';
      id: string;
      teamType: string;
      finalScore: number;
      formation?: string | null;
      game: {
        __typename?: 'Game';
        id: string;
        name?: string | null;
        status: GameStatus;
        scheduledStart?: any | null;
        createdAt: any;
        teams?: Array<{
          __typename?: 'GameTeam';
          id: string;
          teamType: string;
          team: {
            __typename?: 'Team';
            id: string;
            name: string;
            shortName?: string | null;
          };
        }> | null;
      };
    }> | null;
  };
};

export type CreateTeamMutationVariables = Exact<{
  createTeamInput: CreateTeamInput;
}>;

export type CreateTeamMutation = {
  __typename?: 'Mutation';
  createTeam: {
    __typename?: 'Team';
    id: string;
    name: string;
    shortName?: string | null;
    description?: string | null;
    homePrimaryColor?: string | null;
    homeSecondaryColor?: string | null;
    awayPrimaryColor?: string | null;
    awaySecondaryColor?: string | null;
    logoUrl?: string | null;
    isActive: boolean;
    isManaged: boolean;
    sourceType: SourceType;
    createdById?: string | null;
    createdAt: any;
    updatedAt: any;
  };
};

export type UpdateTeamMutationVariables = Exact<{
  id: Scalars['ID']['input'];
  updateTeamInput: UpdateTeamInput;
}>;

export type UpdateTeamMutation = {
  __typename?: 'Mutation';
  updateTeam: {
    __typename?: 'Team';
    id: string;
    name: string;
    shortName?: string | null;
    description?: string | null;
    homePrimaryColor?: string | null;
    homeSecondaryColor?: string | null;
    awayPrimaryColor?: string | null;
    awaySecondaryColor?: string | null;
    logoUrl?: string | null;
    isActive: boolean;
    isManaged: boolean;
    createdAt: any;
    updatedAt: any;
  };
};

export type UpdateTeamConfigurationMutationVariables = Exact<{
  teamId: Scalars['ID']['input'];
  input: UpdateTeamConfigurationInput;
}>;

export type UpdateTeamConfigurationMutation = {
  __typename?: 'Mutation';
  updateTeamConfiguration: {
    __typename?: 'TeamConfiguration';
    id: string;
    teamId: string;
    defaultFormation: string;
    defaultGameDuration: number;
    defaultPlayerCount: number;
    playerNameDisplayFormat: PlayerNameDisplayFormat;
    showJerseyNumber: boolean;
    jerseyNumberPosition: JerseyNumberPosition;
    statsFeatures: {
      __typename?: 'StatsFeatures';
      trackGoals: boolean;
      trackScorer: boolean;
      trackAssists: boolean;
      trackSubstitutions: boolean;
      trackPositions: boolean;
    };
    defaultGameFormat?: {
      __typename?: 'GameFormat';
      id: string;
      name: string;
      playersPerTeam: number;
      durationMinutes: number;
    } | null;
  };
};

export type CreateUnmanagedTeamMutationVariables = Exact<{
  name: Scalars['String']['input'];
  shortName?: InputMaybe<Scalars['String']['input']>;
}>;

export type CreateUnmanagedTeamMutation = {
  __typename?: 'Mutation';
  createUnmanagedTeam: {
    __typename?: 'Team';
    id: string;
    name: string;
    shortName?: string | null;
    isManaged: boolean;
    sourceType: SourceType;
    createdAt: any;
    updatedAt: any;
  };
};

export type FindOrCreateUnmanagedTeamMutationVariables = Exact<{
  name: Scalars['String']['input'];
  shortName?: InputMaybe<Scalars['String']['input']>;
}>;

export type FindOrCreateUnmanagedTeamMutation = {
  __typename?: 'Mutation';
  findOrCreateUnmanagedTeam: {
    __typename?: 'Team';
    id: string;
    name: string;
    shortName?: string | null;
    isManaged: boolean;
    sourceType: SourceType;
    createdAt: any;
    updatedAt: any;
  };
};

export type GetManagedTeamsQueryVariables = Exact<{ [key: string]: never }>;

export type GetManagedTeamsQuery = {
  __typename?: 'Query';
  managedTeams: Array<{
    __typename?: 'Team';
    id: string;
    name: string;
    shortName?: string | null;
    homePrimaryColor?: string | null;
    homeSecondaryColor?: string | null;
    awayPrimaryColor?: string | null;
    awaySecondaryColor?: string | null;
    logoUrl?: string | null;
    isActive: boolean;
    isManaged: boolean;
    sourceType: SourceType;
    createdAt: any;
    updatedAt: any;
  }>;
};

export type GetUnmanagedTeamsQueryVariables = Exact<{ [key: string]: never }>;

export type GetUnmanagedTeamsQuery = {
  __typename?: 'Query';
  unmanagedTeams: Array<{
    __typename?: 'Team';
    id: string;
    name: string;
    shortName?: string | null;
    isManaged: boolean;
    sourceType: SourceType;
    createdAt: any;
    updatedAt: any;
  }>;
};

export type GetTeamsByManagedStatusQueryVariables = Exact<{
  isManaged: Scalars['Boolean']['input'];
}>;

export type GetTeamsByManagedStatusQuery = {
  __typename?: 'Query';
  teamsByManagedStatus: Array<{
    __typename?: 'Team';
    id: string;
    name: string;
    shortName?: string | null;
    homePrimaryColor?: string | null;
    homeSecondaryColor?: string | null;
    awayPrimaryColor?: string | null;
    awaySecondaryColor?: string | null;
    logoUrl?: string | null;
    isActive: boolean;
    isManaged: boolean;
    sourceType: SourceType;
    createdAt: any;
    updatedAt: any;
  }>;
};

export type GetMyTeamsQueryVariables = Exact<{ [key: string]: never }>;

export type GetMyTeamsQuery = {
  __typename?: 'Query';
  myTeams: Array<{
    __typename?: 'Team';
    id: string;
    name: string;
    shortName?: string | null;
    description?: string | null;
    homePrimaryColor?: string | null;
    homeSecondaryColor?: string | null;
    awayPrimaryColor?: string | null;
    awaySecondaryColor?: string | null;
    logoUrl?: string | null;
    isActive: boolean;
    isManaged: boolean;
    sourceType: SourceType;
    createdById?: string | null;
    createdAt: any;
    updatedAt: any;
  }>;
};

export type GetAllUsersQueryVariables = Exact<{ [key: string]: never }>;

export type GetAllUsersQuery = {
  __typename?: 'Query';
  users: Array<{
    __typename?: 'User';
    id: string;
    firstName: string;
    lastName: string;
    email?: string | null;
    dateOfBirth?: any | null;
    phone?: string | null;
    isActive: boolean;
    createdAt: any;
    updatedAt: any;
    teams: Array<{
      __typename?: 'Team';
      id: string;
      name: string;
      shortName?: string | null;
    }>;
    teamMemberships: Array<{
      __typename?: 'TeamMember';
      id: string;
      isActive: boolean;
      joinedDate?: any | null;
      leftDate?: any | null;
      team: {
        __typename?: 'Team';
        id: string;
        name: string;
        shortName?: string | null;
      };
      roles?: Array<{
        __typename?: 'TeamMemberRole';
        id: string;
        role: TeamRole;
        jerseyNumber?: string | null;
        primaryPosition?: string | null;
        coachTitle?: string | null;
      }> | null;
    }>;
  }>;
};

export type GetUsersByTeamQueryVariables = Exact<{
  teamId: Scalars['ID']['input'];
}>;

export type GetUsersByTeamQuery = {
  __typename?: 'Query';
  usersByTeam: Array<{
    __typename?: 'User';
    id: string;
    firstName: string;
    lastName: string;
    email?: string | null;
    phone?: string | null;
    isActive: boolean;
    teamMemberships: Array<{
      __typename?: 'TeamMember';
      id: string;
      isActive: boolean;
      joinedDate?: any | null;
      team: { __typename?: 'Team'; id: string };
      roles?: Array<{
        __typename?: 'TeamMemberRole';
        id: string;
        role: TeamRole;
        jerseyNumber?: string | null;
        primaryPosition?: string | null;
        coachTitle?: string | null;
      }> | null;
    }>;
  }>;
};

export type SearchUsersByNameQueryVariables = Exact<{
  name: Scalars['String']['input'];
}>;

export type SearchUsersByNameQuery = {
  __typename?: 'Query';
  usersByName: Array<{
    __typename?: 'User';
    id: string;
    firstName: string;
    lastName: string;
    email?: string | null;
    teamMemberships: Array<{
      __typename?: 'TeamMember';
      id: string;
      team: { __typename?: 'Team'; id: string; name: string };
      roles?: Array<{
        __typename?: 'TeamMemberRole';
        role: TeamRole;
        primaryPosition?: string | null;
        coachTitle?: string | null;
      }> | null;
    }>;
  }>;
};

export type GetUsersCompleteQueryVariables = Exact<{ [key: string]: never }>;

export type GetUsersCompleteQuery = {
  __typename?: 'Query';
  players: Array<{
    __typename?: 'User';
    id: string;
    firstName: string;
    lastName: string;
    email?: string | null;
    dateOfBirth?: any | null;
    phone?: string | null;
    isActive: boolean;
    createdAt: any;
    updatedAt: any;
    teams: Array<{
      __typename?: 'Team';
      id: string;
      name: string;
      shortName?: string | null;
    }>;
    teamMemberships: Array<{
      __typename?: 'TeamMember';
      id: string;
      isActive: boolean;
      joinedDate?: any | null;
      leftDate?: any | null;
      team: {
        __typename?: 'Team';
        id: string;
        name: string;
        shortName?: string | null;
      };
      roles?: Array<{
        __typename?: 'TeamMemberRole';
        id: string;
        role: TeamRole;
        jerseyNumber?: string | null;
        primaryPosition?: string | null;
      }> | null;
    }>;
  }>;
};

export type GetPlayersByTeamQueryVariables = Exact<{
  teamId: Scalars['ID']['input'];
}>;

export type GetPlayersByTeamQuery = {
  __typename?: 'Query';
  playersByTeam: Array<{
    __typename?: 'User';
    id: string;
    firstName: string;
    lastName: string;
    teamMemberships: Array<{
      __typename?: 'TeamMember';
      id: string;
      isActive: boolean;
      joinedDate?: any | null;
      roles?: Array<{
        __typename?: 'TeamMemberRole';
        id: string;
        role: TeamRole;
        jerseyNumber?: string | null;
        primaryPosition?: string | null;
      }> | null;
    }>;
  }>;
};

export type GetPlayersByPositionQueryVariables = Exact<{
  position: Scalars['String']['input'];
}>;

export type GetPlayersByPositionQuery = {
  __typename?: 'Query';
  playersByPosition: Array<{
    __typename?: 'User';
    id: string;
    firstName: string;
    lastName: string;
    teamMemberships: Array<{
      __typename?: 'TeamMember';
      id: string;
      roles?: Array<{
        __typename?: 'TeamMemberRole';
        id: string;
        role: TeamRole;
        jerseyNumber?: string | null;
      }> | null;
      team: { __typename?: 'Team'; name: string };
    }>;
  }>;
};

export type SearchPlayersByNameQueryVariables = Exact<{
  name: Scalars['String']['input'];
}>;

export type SearchPlayersByNameQuery = {
  __typename?: 'Query';
  playersByName: Array<{
    __typename?: 'User';
    id: string;
    firstName: string;
    lastName: string;
    teamMemberships: Array<{
      __typename?: 'TeamMember';
      team: { __typename?: 'Team'; name: string };
      roles?: Array<{
        __typename?: 'TeamMemberRole';
        role: TeamRole;
        primaryPosition?: string | null;
        jerseyNumber?: string | null;
      }> | null;
    }>;
  }>;
};

export type GetCoachesQueryVariables = Exact<{ [key: string]: never }>;

export type GetCoachesQuery = {
  __typename?: 'Query';
  coaches: Array<{
    __typename?: 'User';
    id: string;
    firstName: string;
    lastName: string;
    email?: string | null;
    dateOfBirth?: any | null;
    phone?: string | null;
    isActive: boolean;
    createdAt: any;
    updatedAt: any;
    teams: Array<{
      __typename?: 'Team';
      id: string;
      name: string;
      shortName?: string | null;
    }>;
    teamMemberships: Array<{
      __typename?: 'TeamMember';
      id: string;
      isActive: boolean;
      joinedDate?: any | null;
      leftDate?: any | null;
      team: {
        __typename?: 'Team';
        id: string;
        name: string;
        shortName?: string | null;
      };
      roles?: Array<{
        __typename?: 'TeamMemberRole';
        id: string;
        role: TeamRole;
        coachTitle?: string | null;
      }> | null;
    }>;
  }>;
};

export type GetCoachesByTeamQueryVariables = Exact<{
  teamId: Scalars['ID']['input'];
}>;

export type GetCoachesByTeamQuery = {
  __typename?: 'Query';
  coachesByTeam: Array<{
    __typename?: 'User';
    id: string;
    firstName: string;
    lastName: string;
    teamMemberships: Array<{
      __typename?: 'TeamMember';
      id: string;
      isActive: boolean;
      joinedDate?: any | null;
      roles?: Array<{
        __typename?: 'TeamMemberRole';
        id: string;
        role: TeamRole;
        coachTitle?: string | null;
      }> | null;
    }>;
  }>;
};

export type GetCoachesByRoleQueryVariables = Exact<{
  role: Scalars['String']['input'];
}>;

export type GetCoachesByRoleQuery = {
  __typename?: 'Query';
  coachesByRole: Array<{
    __typename?: 'User';
    id: string;
    firstName: string;
    lastName: string;
    teamMemberships: Array<{
      __typename?: 'TeamMember';
      id: string;
      joinedDate?: any | null;
      team: { __typename?: 'Team'; name: string };
      roles?: Array<{
        __typename?: 'TeamMemberRole';
        role: TeamRole;
        coachTitle?: string | null;
      }> | null;
    }>;
  }>;
};

export type SearchCoachesByNameQueryVariables = Exact<{
  name: Scalars['String']['input'];
}>;

export type SearchCoachesByNameQuery = {
  __typename?: 'Query';
  coachesByName: Array<{
    __typename?: 'User';
    id: string;
    firstName: string;
    lastName: string;
    teamMemberships: Array<{
      __typename?: 'TeamMember';
      team: { __typename?: 'Team'; name: string };
      roles?: Array<{
        __typename?: 'TeamMemberRole';
        role: TeamRole;
        coachTitle?: string | null;
      }> | null;
    }>;
  }>;
};

export type GetUserByIdQueryVariables = Exact<{
  id: Scalars['ID']['input'];
}>;

export type GetUserByIdQuery = {
  __typename?: 'Query';
  user: {
    __typename?: 'User';
    id: string;
    firstName: string;
    lastName: string;
    email?: string | null;
    dateOfBirth?: any | null;
    phone?: string | null;
    isActive: boolean;
    createdAt: any;
    updatedAt: any;
    teams: Array<{
      __typename?: 'Team';
      id: string;
      name: string;
      shortName?: string | null;
    }>;
    teamMemberships: Array<{
      __typename?: 'TeamMember';
      id: string;
      isActive: boolean;
      joinedDate?: any | null;
      leftDate?: any | null;
      team: {
        __typename?: 'Team';
        id: string;
        name: string;
        shortName?: string | null;
      };
      roles?: Array<{
        __typename?: 'TeamMemberRole';
        id: string;
        role: TeamRole;
        jerseyNumber?: string | null;
        primaryPosition?: string | null;
        coachTitle?: string | null;
      }> | null;
    }>;
  };
};

export type CreateUserMutationVariables = Exact<{
  createUserInput: CreateUserInput;
}>;

export type CreateUserMutation = {
  __typename?: 'Mutation';
  createUser: {
    __typename?: 'User';
    id: string;
    firstName: string;
    lastName: string;
    email?: string | null;
    dateOfBirth?: any | null;
    phone?: string | null;
    isActive: boolean;
    createdAt: any;
    updatedAt: any;
  };
};

export type UpdateUserMutationVariables = Exact<{
  id: Scalars['ID']['input'];
  updateUserInput: UpdateUserInput;
}>;

export type UpdateUserMutation = {
  __typename?: 'Mutation';
  updateUser: {
    __typename?: 'User';
    id: string;
    firstName: string;
    lastName: string;
    email?: string | null;
    dateOfBirth?: any | null;
    phone?: string | null;
    isActive: boolean;
    updatedAt: any;
  };
};

export type RemoveUserMutationVariables = Exact<{
  id: Scalars['ID']['input'];
}>;

export type RemoveUserMutation = {
  __typename?: 'Mutation';
  removeUser: boolean;
};

export type AddPlayerToTeamMutationVariables = Exact<{
  addPlayerToTeamInput: AddPlayerToTeamInput;
}>;

export type AddPlayerToTeamMutation = {
  __typename?: 'Mutation';
  addPlayerToTeam: {
    __typename?: 'Team';
    id: string;
    name: string;
    teamMembers?: Array<{
      __typename?: 'TeamMember';
      id: string;
      user: {
        __typename?: 'User';
        id: string;
        firstName: string;
        lastName: string;
      };
      roles?: Array<{
        __typename?: 'TeamMemberRole';
        role: TeamRole;
        jerseyNumber?: string | null;
        primaryPosition?: string | null;
      }> | null;
    }> | null;
  };
};

export type RemovePlayerFromTeamMutationVariables = Exact<{
  teamId: Scalars['ID']['input'];
  playerId: Scalars['ID']['input'];
}>;

export type RemovePlayerFromTeamMutation = {
  __typename?: 'Mutation';
  removePlayerFromTeam: { __typename?: 'Team'; id: string; name: string };
};

export type AddCoachToTeamMutationVariables = Exact<{
  userId: Scalars['ID']['input'];
  teamId: Scalars['ID']['input'];
  coachTitle: Scalars['String']['input'];
}>;

export type AddCoachToTeamMutation = {
  __typename?: 'Mutation';
  addCoachToTeam: {
    __typename?: 'TeamMember';
    id: string;
    teamId: string;
    userId: string;
    user: {
      __typename?: 'User';
      id: string;
      firstName: string;
      lastName: string;
    };
    roles?: Array<{
      __typename?: 'TeamMemberRole';
      id: string;
      role: TeamRole;
      coachTitle?: string | null;
    }> | null;
  };
};

export type RemoveCoachFromTeamMutationVariables = Exact<{
  userId: Scalars['ID']['input'];
  teamId: Scalars['ID']['input'];
}>;

export type RemoveCoachFromTeamMutation = {
  __typename?: 'Mutation';
  removeCoachFromTeam: boolean;
};

export type UserUpdatedSubscriptionVariables = Exact<{ [key: string]: never }>;

export type UserUpdatedSubscription = {
  __typename?: 'Subscription';
  userUpdated: {
    __typename?: 'User';
    id: string;
    firstName: string;
    lastName: string;
    email?: string | null;
    isActive: boolean;
    updatedAt: any;
  };
};

export type UserCreatedSubscriptionVariables = Exact<{ [key: string]: never }>;

export type UserCreatedSubscription = {
  __typename?: 'Subscription';
  userCreated: {
    __typename?: 'User';
    id: string;
    firstName: string;
    lastName: string;
    email?: string | null;
    isActive: boolean;
    createdAt: any;
  };
};

export const GameCardFragmentDoc = {
  kind: 'Document',
  definitions: [
    {
      kind: 'FragmentDefinition',
      name: { kind: 'Name', value: 'GameCard' },
      typeCondition: {
        kind: 'NamedType',
        name: { kind: 'Name', value: 'GameTeam' },
      },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          { kind: 'Field', name: { kind: 'Name', value: 'id' } },
          { kind: 'Field', name: { kind: 'Name', value: 'teamType' } },
          { kind: 'Field', name: { kind: 'Name', value: 'finalScore' } },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'game' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                { kind: 'Field', name: { kind: 'Name', value: 'status' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'scheduledStart' },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'venue' } },
                { kind: 'Field', name: { kind: 'Name', value: 'createdAt' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'format' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'playersPerTeam' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'durationMinutes' },
                      },
                    ],
                  },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'teams' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'teamType' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'finalScore' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'team' },
                        selectionSet: {
                          kind: 'SelectionSet',
                          selections: [
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'id' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'name' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'shortName' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'homePrimaryColor' },
                            },
                            {
                              kind: 'Field',
                              name: {
                                kind: 'Name',
                                value: 'homeSecondaryColor',
                              },
                            },
                          ],
                        },
                      },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<GameCardFragment, unknown>;
export const GameFormatSelectFragmentDoc = {
  kind: 'Document',
  definitions: [
    {
      kind: 'FragmentDefinition',
      name: { kind: 'Name', value: 'GameFormatSelect' },
      typeCondition: {
        kind: 'NamedType',
        name: { kind: 'Name', value: 'GameFormat' },
      },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          { kind: 'Field', name: { kind: 'Name', value: 'id' } },
          { kind: 'Field', name: { kind: 'Name', value: 'name' } },
          { kind: 'Field', name: { kind: 'Name', value: 'playersPerTeam' } },
          { kind: 'Field', name: { kind: 'Name', value: 'durationMinutes' } },
        ],
      },
    },
  ],
} as unknown as DocumentNode<GameFormatSelectFragment, unknown>;
export const OpponentTeamFragmentDoc = {
  kind: 'Document',
  definitions: [
    {
      kind: 'FragmentDefinition',
      name: { kind: 'Name', value: 'OpponentTeam' },
      typeCondition: {
        kind: 'NamedType',
        name: { kind: 'Name', value: 'Team' },
      },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          { kind: 'Field', name: { kind: 'Name', value: 'id' } },
          { kind: 'Field', name: { kind: 'Name', value: 'name' } },
          { kind: 'Field', name: { kind: 'Name', value: 'shortName' } },
        ],
      },
    },
  ],
} as unknown as DocumentNode<OpponentTeamFragment, unknown>;
export const PlayerCardDataFragmentDoc = {
  kind: 'Document',
  definitions: [
    {
      kind: 'FragmentDefinition',
      name: { kind: 'Name', value: 'PlayerCardData' },
      typeCondition: {
        kind: 'NamedType',
        name: { kind: 'Name', value: 'User' },
      },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          { kind: 'Field', name: { kind: 'Name', value: 'id' } },
          { kind: 'Field', name: { kind: 'Name', value: 'firstName' } },
          { kind: 'Field', name: { kind: 'Name', value: 'lastName' } },
          { kind: 'Field', name: { kind: 'Name', value: 'email' } },
          { kind: 'Field', name: { kind: 'Name', value: 'phone' } },
          { kind: 'Field', name: { kind: 'Name', value: 'dateOfBirth' } },
          { kind: 'Field', name: { kind: 'Name', value: 'isActive' } },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'teamMemberships' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'isActive' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'team' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                    ],
                  },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'roles' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      { kind: 'Field', name: { kind: 'Name', value: 'role' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'jerseyNumber' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'primaryPosition' },
                      },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<PlayerCardDataFragment, unknown>;
export const UserCardFragmentDoc = {
  kind: 'Document',
  definitions: [
    {
      kind: 'FragmentDefinition',
      name: { kind: 'Name', value: 'UserCard' },
      typeCondition: {
        kind: 'NamedType',
        name: { kind: 'Name', value: 'User' },
      },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          { kind: 'Field', name: { kind: 'Name', value: 'id' } },
          { kind: 'Field', name: { kind: 'Name', value: 'firstName' } },
          { kind: 'Field', name: { kind: 'Name', value: 'lastName' } },
          { kind: 'Field', name: { kind: 'Name', value: 'email' } },
          { kind: 'Field', name: { kind: 'Name', value: 'phone' } },
          { kind: 'Field', name: { kind: 'Name', value: 'isActive' } },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'teamMemberships' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'isActive' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'team' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'shortName' },
                      },
                    ],
                  },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'roles' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      { kind: 'Field', name: { kind: 'Name', value: 'role' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'jerseyNumber' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'primaryPosition' },
                      },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<UserCardFragment, unknown>;
export const GameEventFragmentFragmentDoc = {
  kind: 'Document',
  definitions: [
    {
      kind: 'FragmentDefinition',
      name: { kind: 'Name', value: 'GameEventFragment' },
      typeCondition: {
        kind: 'NamedType',
        name: { kind: 'Name', value: 'GameEvent' },
      },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          { kind: 'Field', name: { kind: 'Name', value: 'id' } },
          { kind: 'Field', name: { kind: 'Name', value: 'createdAt' } },
          { kind: 'Field', name: { kind: 'Name', value: 'parentEventId' } },
          { kind: 'Field', name: { kind: 'Name', value: 'periodSecond' } },
          { kind: 'Field', name: { kind: 'Name', value: 'position' } },
          { kind: 'Field', name: { kind: 'Name', value: 'formation' } },
          { kind: 'Field', name: { kind: 'Name', value: 'playerId' } },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'externalPlayerName' },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'externalPlayerNumber' },
          },
          { kind: 'Field', name: { kind: 'Name', value: 'period' } },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'player' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'firstName' } },
                { kind: 'Field', name: { kind: 'Name', value: 'lastName' } },
                { kind: 'Field', name: { kind: 'Name', value: 'email' } },
              ],
            },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'eventType' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                { kind: 'Field', name: { kind: 'Name', value: 'category' } },
              ],
            },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'childEvents' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'playerId' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'externalPlayerName' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'externalPlayerNumber' },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'position' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'player' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'firstName' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'lastName' },
                      },
                    ],
                  },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'eventType' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<GameEventFragmentFragment, unknown>;
export const LineupEventFragmentDoc = {
  kind: 'Document',
  definitions: [
    {
      kind: 'FragmentDefinition',
      name: { kind: 'Name', value: 'LineupEvent' },
      typeCondition: {
        kind: 'NamedType',
        name: { kind: 'Name', value: 'GameEvent' },
      },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          { kind: 'Field', name: { kind: 'Name', value: 'id' } },
          { kind: 'Field', name: { kind: 'Name', value: 'createdAt' } },
          { kind: 'Field', name: { kind: 'Name', value: 'parentEventId' } },
          { kind: 'Field', name: { kind: 'Name', value: 'period' } },
          { kind: 'Field', name: { kind: 'Name', value: 'periodSecond' } },
          { kind: 'Field', name: { kind: 'Name', value: 'position' } },
          { kind: 'Field', name: { kind: 'Name', value: 'formation' } },
          { kind: 'Field', name: { kind: 'Name', value: 'playerId' } },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'externalPlayerName' },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'externalPlayerNumber' },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'player' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'firstName' } },
                { kind: 'Field', name: { kind: 'Name', value: 'lastName' } },
                { kind: 'Field', name: { kind: 'Name', value: 'email' } },
              ],
            },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'eventType' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                { kind: 'Field', name: { kind: 'Name', value: 'category' } },
              ],
            },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'childEvents' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'playerId' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'externalPlayerName' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'externalPlayerNumber' },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'position' } },
                { kind: 'Field', name: { kind: 'Name', value: 'period' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'periodSecond' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'player' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'firstName' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'lastName' },
                      },
                    ],
                  },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'eventType' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<LineupEventFragment, unknown>;
export const TeamGamesPageDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'query',
      name: { kind: 'Name', value: 'TeamGamesPage' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'teamId' },
          },
          type: {
            kind: 'NonNullType',
            type: { kind: 'NamedType', name: { kind: 'Name', value: 'ID' } },
          },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'team' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'id' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'teamId' },
                },
              },
            ],
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                { kind: 'Field', name: { kind: 'Name', value: 'shortName' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'games' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      {
                        kind: 'FragmentSpread',
                        name: { kind: 'Name', value: 'GameCard' },
                      },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
    {
      kind: 'FragmentDefinition',
      name: { kind: 'Name', value: 'GameCard' },
      typeCondition: {
        kind: 'NamedType',
        name: { kind: 'Name', value: 'GameTeam' },
      },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          { kind: 'Field', name: { kind: 'Name', value: 'id' } },
          { kind: 'Field', name: { kind: 'Name', value: 'teamType' } },
          { kind: 'Field', name: { kind: 'Name', value: 'finalScore' } },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'game' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                { kind: 'Field', name: { kind: 'Name', value: 'status' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'scheduledStart' },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'venue' } },
                { kind: 'Field', name: { kind: 'Name', value: 'createdAt' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'format' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'playersPerTeam' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'durationMinutes' },
                      },
                    ],
                  },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'teams' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'teamType' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'finalScore' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'team' },
                        selectionSet: {
                          kind: 'SelectionSet',
                          selections: [
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'id' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'name' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'shortName' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'homePrimaryColor' },
                            },
                            {
                              kind: 'Field',
                              name: {
                                kind: 'Name',
                                value: 'homeSecondaryColor',
                              },
                            },
                          ],
                        },
                      },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<TeamGamesPageQuery, TeamGamesPageQueryVariables>;
export const CreateGameModalDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'query',
      name: { kind: 'Name', value: 'CreateGameModal' },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'teams' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                {
                  kind: 'FragmentSpread',
                  name: { kind: 'Name', value: 'OpponentTeam' },
                },
              ],
            },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'gameFormats' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                {
                  kind: 'FragmentSpread',
                  name: { kind: 'Name', value: 'GameFormatSelect' },
                },
              ],
            },
          },
        ],
      },
    },
    {
      kind: 'FragmentDefinition',
      name: { kind: 'Name', value: 'OpponentTeam' },
      typeCondition: {
        kind: 'NamedType',
        name: { kind: 'Name', value: 'Team' },
      },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          { kind: 'Field', name: { kind: 'Name', value: 'id' } },
          { kind: 'Field', name: { kind: 'Name', value: 'name' } },
          { kind: 'Field', name: { kind: 'Name', value: 'shortName' } },
        ],
      },
    },
    {
      kind: 'FragmentDefinition',
      name: { kind: 'Name', value: 'GameFormatSelect' },
      typeCondition: {
        kind: 'NamedType',
        name: { kind: 'Name', value: 'GameFormat' },
      },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          { kind: 'Field', name: { kind: 'Name', value: 'id' } },
          { kind: 'Field', name: { kind: 'Name', value: 'name' } },
          { kind: 'Field', name: { kind: 'Name', value: 'playersPerTeam' } },
          { kind: 'Field', name: { kind: 'Name', value: 'durationMinutes' } },
        ],
      },
    },
  ],
} as unknown as DocumentNode<
  CreateGameModalQuery,
  CreateGameModalQueryVariables
>;
export const GetUsersForListDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'query',
      name: { kind: 'Name', value: 'GetUsersForList' },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'users' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                {
                  kind: 'FragmentSpread',
                  name: { kind: 'Name', value: 'UserCard' },
                },
              ],
            },
          },
        ],
      },
    },
    {
      kind: 'FragmentDefinition',
      name: { kind: 'Name', value: 'UserCard' },
      typeCondition: {
        kind: 'NamedType',
        name: { kind: 'Name', value: 'User' },
      },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          { kind: 'Field', name: { kind: 'Name', value: 'id' } },
          { kind: 'Field', name: { kind: 'Name', value: 'firstName' } },
          { kind: 'Field', name: { kind: 'Name', value: 'lastName' } },
          { kind: 'Field', name: { kind: 'Name', value: 'email' } },
          { kind: 'Field', name: { kind: 'Name', value: 'phone' } },
          { kind: 'Field', name: { kind: 'Name', value: 'isActive' } },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'teamMemberships' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'isActive' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'team' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'shortName' },
                      },
                    ],
                  },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'roles' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      { kind: 'Field', name: { kind: 'Name', value: 'role' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'jerseyNumber' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'primaryPosition' },
                      },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<
  GetUsersForListQuery,
  GetUsersForListQueryVariables
>;
export const DebugGetTeamsDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'query',
      name: { kind: 'Name', value: 'DebugGetTeams' },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'teams' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                { kind: 'Field', name: { kind: 'Name', value: 'shortName' } },
                { kind: 'Field', name: { kind: 'Name', value: 'description' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'homePrimaryColor' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'homeSecondaryColor' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'awayPrimaryColor' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'awaySecondaryColor' },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'logoUrl' } },
                { kind: 'Field', name: { kind: 'Name', value: 'isActive' } },
                { kind: 'Field', name: { kind: 'Name', value: 'isManaged' } },
                { kind: 'Field', name: { kind: 'Name', value: 'sourceType' } },
                { kind: 'Field', name: { kind: 'Name', value: 'createdAt' } },
                { kind: 'Field', name: { kind: 'Name', value: 'updatedAt' } },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<DebugGetTeamsQuery, DebugGetTeamsQueryVariables>;
export const GetMyTeamsForListDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'query',
      name: { kind: 'Name', value: 'GetMyTeamsForList' },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'myTeams' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                { kind: 'Field', name: { kind: 'Name', value: 'shortName' } },
                { kind: 'Field', name: { kind: 'Name', value: 'description' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'homePrimaryColor' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'homeSecondaryColor' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'awayPrimaryColor' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'awaySecondaryColor' },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'logoUrl' } },
                { kind: 'Field', name: { kind: 'Name', value: 'isActive' } },
                { kind: 'Field', name: { kind: 'Name', value: 'isManaged' } },
                { kind: 'Field', name: { kind: 'Name', value: 'sourceType' } },
                { kind: 'Field', name: { kind: 'Name', value: 'createdById' } },
                { kind: 'Field', name: { kind: 'Name', value: 'createdAt' } },
                { kind: 'Field', name: { kind: 'Name', value: 'updatedAt' } },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<
  GetMyTeamsForListQuery,
  GetMyTeamsForListQueryVariables
>;
export const QuickCreateTeamDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'mutation',
      name: { kind: 'Name', value: 'QuickCreateTeam' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'input' },
          },
          type: {
            kind: 'NonNullType',
            type: {
              kind: 'NamedType',
              name: { kind: 'Name', value: 'CreateTeamInput' },
            },
          },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'createTeam' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'createTeamInput' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'input' },
                },
              },
            ],
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'homePrimaryColor' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'homeSecondaryColor' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'awayPrimaryColor' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'awaySecondaryColor' },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'logoUrl' } },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<
  QuickCreateTeamMutation,
  QuickCreateTeamMutationVariables
>;
export const GetAllPlayersDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'query',
      name: { kind: 'Name', value: 'GetAllPlayers' },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'players' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'firstName' } },
                { kind: 'Field', name: { kind: 'Name', value: 'lastName' } },
                { kind: 'Field', name: { kind: 'Name', value: 'email' } },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<GetAllPlayersQuery, GetAllPlayersQueryVariables>;
export const TeamCalendarSourcesDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'query',
      name: { kind: 'Name', value: 'TeamCalendarSources' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'teamId' },
          },
          type: {
            kind: 'NonNullType',
            type: { kind: 'NamedType', name: { kind: 'Name', value: 'ID' } },
          },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'teamCalendarSources' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'teamId' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'teamId' },
                },
              },
            ],
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'teamId' } },
                { kind: 'Field', name: { kind: 'Name', value: 'provider' } },
                { kind: 'Field', name: { kind: 'Name', value: 'feedUrl' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'calendarName' },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'enabled' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'lastSyncedAt' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'lastSyncStatus' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'lastSyncError' },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'createdAt' } },
                { kind: 'Field', name: { kind: 'Name', value: 'updatedAt' } },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<
  TeamCalendarSourcesQuery,
  TeamCalendarSourcesQueryVariables
>;
export const CreateTeamCalendarSourceDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'mutation',
      name: { kind: 'Name', value: 'CreateTeamCalendarSource' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'input' },
          },
          type: {
            kind: 'NonNullType',
            type: {
              kind: 'NamedType',
              name: { kind: 'Name', value: 'CreateCalendarSourceInput' },
            },
          },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'createTeamCalendarSource' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'input' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'input' },
                },
              },
            ],
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'teamId' } },
                { kind: 'Field', name: { kind: 'Name', value: 'provider' } },
                { kind: 'Field', name: { kind: 'Name', value: 'feedUrl' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'calendarName' },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'enabled' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'lastSyncedAt' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'lastSyncStatus' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'lastSyncError' },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'createdAt' } },
                { kind: 'Field', name: { kind: 'Name', value: 'updatedAt' } },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<
  CreateTeamCalendarSourceMutation,
  CreateTeamCalendarSourceMutationVariables
>;
export const SyncTeamCalendarSourceDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'mutation',
      name: { kind: 'Name', value: 'SyncTeamCalendarSource' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'teamId' },
          },
          type: {
            kind: 'NonNullType',
            type: { kind: 'NamedType', name: { kind: 'Name', value: 'ID' } },
          },
        },
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'sourceId' },
          },
          type: {
            kind: 'NonNullType',
            type: { kind: 'NamedType', name: { kind: 'Name', value: 'ID' } },
          },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'syncTeamCalendarSource' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'teamId' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'teamId' },
                },
              },
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'sourceId' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'sourceId' },
                },
              },
            ],
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'sourceId' } },
                { kind: 'Field', name: { kind: 'Name', value: 'created' } },
                { kind: 'Field', name: { kind: 'Name', value: 'updated' } },
                { kind: 'Field', name: { kind: 'Name', value: 'skipped' } },
                { kind: 'Field', name: { kind: 'Name', value: 'errors' } },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<
  SyncTeamCalendarSourceMutation,
  SyncTeamCalendarSourceMutationVariables
>;
export const GetGameFormatsDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'query',
      name: { kind: 'Name', value: 'GetGameFormats' },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'gameFormats' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'playersPerTeam' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'durationMinutes' },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'description' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'allowsSubstitutions' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'maxSubstitutions' },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'createdAt' } },
                { kind: 'Field', name: { kind: 'Name', value: 'updatedAt' } },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<GetGameFormatsQuery, GetGameFormatsQueryVariables>;
export const GetGamesDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'query',
      name: { kind: 'Name', value: 'GetGames' },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'games' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                { kind: 'Field', name: { kind: 'Name', value: 'status' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'scheduledStart' },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'notes' } },
                { kind: 'Field', name: { kind: 'Name', value: 'venue' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'weatherConditions' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'format' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'playersPerTeam' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'durationMinutes' },
                      },
                    ],
                  },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'teams' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'teamType' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'finalScore' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'formation' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'team' },
                        selectionSet: {
                          kind: 'SelectionSet',
                          selections: [
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'id' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'name' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'shortName' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'homePrimaryColor' },
                            },
                            {
                              kind: 'Field',
                              name: {
                                kind: 'Name',
                                value: 'homeSecondaryColor',
                              },
                            },
                          ],
                        },
                      },
                    ],
                  },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'createdAt' } },
                { kind: 'Field', name: { kind: 'Name', value: 'updatedAt' } },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<GetGamesQuery, GetGamesQueryVariables>;
export const GetGameByIdDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'query',
      name: { kind: 'Name', value: 'GetGameById' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: { kind: 'Variable', name: { kind: 'Name', value: 'id' } },
          type: {
            kind: 'NonNullType',
            type: { kind: 'NamedType', name: { kind: 'Name', value: 'ID' } },
          },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'game' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'id' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'id' },
                },
              },
            ],
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'scheduledStart' },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'status' } },
                { kind: 'Field', name: { kind: 'Name', value: 'actualStart' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'firstHalfEnd' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'secondHalfStart' },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'actualEnd' } },
                { kind: 'Field', name: { kind: 'Name', value: 'pausedAt' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'statsFeatures' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'trackGoals' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'trackScorer' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'trackAssists' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'trackSubstitutions' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'trackPositions' },
                      },
                    ],
                  },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'notes' } },
                { kind: 'Field', name: { kind: 'Name', value: 'venue' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'weatherConditions' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'currentPeriod' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'currentPeriodSecond' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'serverTimestamp' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'format' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'playersPerTeam' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'durationMinutes' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'numberOfPeriods' },
                      },
                    ],
                  },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'teams' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'teamType' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'finalScore' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'formation' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'statsFeatures' },
                        selectionSet: {
                          kind: 'SelectionSet',
                          selections: [
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'trackGoals' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'trackScorer' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'trackAssists' },
                            },
                            {
                              kind: 'Field',
                              name: {
                                kind: 'Name',
                                value: 'trackSubstitutions',
                              },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'trackPositions' },
                            },
                          ],
                        },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'team' },
                        selectionSet: {
                          kind: 'SelectionSet',
                          selections: [
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'id' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'name' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'shortName' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'homePrimaryColor' },
                            },
                            {
                              kind: 'Field',
                              name: {
                                kind: 'Name',
                                value: 'homeSecondaryColor',
                              },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'isManaged' },
                            },
                            {
                              kind: 'Field',
                              name: {
                                kind: 'Name',
                                value: 'teamConfiguration',
                              },
                              selectionSet: {
                                kind: 'SelectionSet',
                                selections: [
                                  {
                                    kind: 'Field',
                                    name: { kind: 'Name', value: 'id' },
                                  },
                                  {
                                    kind: 'Field',
                                    name: {
                                      kind: 'Name',
                                      value: 'defaultFormation',
                                    },
                                  },
                                  {
                                    kind: 'Field',
                                    name: {
                                      kind: 'Name',
                                      value: 'playerNameDisplayFormat',
                                    },
                                  },
                                  {
                                    kind: 'Field',
                                    name: {
                                      kind: 'Name',
                                      value: 'showJerseyNumber',
                                    },
                                  },
                                  {
                                    kind: 'Field',
                                    name: {
                                      kind: 'Name',
                                      value: 'jerseyNumberPosition',
                                    },
                                  },
                                ],
                              },
                            },
                          ],
                        },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'events' },
                        selectionSet: {
                          kind: 'SelectionSet',
                          selections: [
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'id' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'createdAt' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'parentEventId' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'period' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'periodSecond' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'position' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'formation' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'playerId' },
                            },
                            {
                              kind: 'Field',
                              name: {
                                kind: 'Name',
                                value: 'externalPlayerName',
                              },
                            },
                            {
                              kind: 'Field',
                              name: {
                                kind: 'Name',
                                value: 'externalPlayerNumber',
                              },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'player' },
                              selectionSet: {
                                kind: 'SelectionSet',
                                selections: [
                                  {
                                    kind: 'Field',
                                    name: { kind: 'Name', value: 'id' },
                                  },
                                  {
                                    kind: 'Field',
                                    name: { kind: 'Name', value: 'firstName' },
                                  },
                                  {
                                    kind: 'Field',
                                    name: { kind: 'Name', value: 'lastName' },
                                  },
                                  {
                                    kind: 'Field',
                                    name: { kind: 'Name', value: 'email' },
                                  },
                                ],
                              },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'eventType' },
                              selectionSet: {
                                kind: 'SelectionSet',
                                selections: [
                                  {
                                    kind: 'Field',
                                    name: { kind: 'Name', value: 'id' },
                                  },
                                  {
                                    kind: 'Field',
                                    name: { kind: 'Name', value: 'name' },
                                  },
                                  {
                                    kind: 'Field',
                                    name: { kind: 'Name', value: 'category' },
                                  },
                                ],
                              },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'childEvents' },
                              selectionSet: {
                                kind: 'SelectionSet',
                                selections: [
                                  {
                                    kind: 'Field',
                                    name: { kind: 'Name', value: 'id' },
                                  },
                                  {
                                    kind: 'Field',
                                    name: { kind: 'Name', value: 'playerId' },
                                  },
                                  {
                                    kind: 'Field',
                                    name: {
                                      kind: 'Name',
                                      value: 'externalPlayerName',
                                    },
                                  },
                                  {
                                    kind: 'Field',
                                    name: {
                                      kind: 'Name',
                                      value: 'externalPlayerNumber',
                                    },
                                  },
                                  {
                                    kind: 'Field',
                                    name: { kind: 'Name', value: 'position' },
                                  },
                                  {
                                    kind: 'Field',
                                    name: { kind: 'Name', value: 'period' },
                                  },
                                  {
                                    kind: 'Field',
                                    name: {
                                      kind: 'Name',
                                      value: 'periodSecond',
                                    },
                                  },
                                  {
                                    kind: 'Field',
                                    name: { kind: 'Name', value: 'player' },
                                    selectionSet: {
                                      kind: 'SelectionSet',
                                      selections: [
                                        {
                                          kind: 'Field',
                                          name: { kind: 'Name', value: 'id' },
                                        },
                                        {
                                          kind: 'Field',
                                          name: {
                                            kind: 'Name',
                                            value: 'firstName',
                                          },
                                        },
                                        {
                                          kind: 'Field',
                                          name: {
                                            kind: 'Name',
                                            value: 'lastName',
                                          },
                                        },
                                      ],
                                    },
                                  },
                                  {
                                    kind: 'Field',
                                    name: { kind: 'Name', value: 'eventType' },
                                    selectionSet: {
                                      kind: 'SelectionSet',
                                      selections: [
                                        {
                                          kind: 'Field',
                                          name: { kind: 'Name', value: 'id' },
                                        },
                                        {
                                          kind: 'Field',
                                          name: { kind: 'Name', value: 'name' },
                                        },
                                      ],
                                    },
                                  },
                                ],
                              },
                            },
                          ],
                        },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'players' },
                        selectionSet: {
                          kind: 'SelectionSet',
                          selections: [
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'gameEventId' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'playerId' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'playerName' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'firstName' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'lastName' },
                            },
                            {
                              kind: 'Field',
                              name: {
                                kind: 'Name',
                                value: 'externalPlayerName',
                              },
                            },
                            {
                              kind: 'Field',
                              name: {
                                kind: 'Name',
                                value: 'externalPlayerNumber',
                              },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'position' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'isOnField' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'stats' },
                              selectionSet: {
                                kind: 'SelectionSet',
                                selections: [
                                  {
                                    kind: 'Field',
                                    name: {
                                      kind: 'Name',
                                      value: 'totalSeconds',
                                    },
                                  },
                                  {
                                    kind: 'Field',
                                    name: {
                                      kind: 'Name',
                                      value: 'positionTimes',
                                    },
                                    selectionSet: {
                                      kind: 'SelectionSet',
                                      selections: [
                                        {
                                          kind: 'Field',
                                          name: {
                                            kind: 'Name',
                                            value: 'position',
                                          },
                                        },
                                        {
                                          kind: 'Field',
                                          name: {
                                            kind: 'Name',
                                            value: 'minutes',
                                          },
                                        },
                                        {
                                          kind: 'Field',
                                          name: {
                                            kind: 'Name',
                                            value: 'seconds',
                                          },
                                        },
                                      ],
                                    },
                                  },
                                  {
                                    kind: 'Field',
                                    name: { kind: 'Name', value: 'goals' },
                                  },
                                  {
                                    kind: 'Field',
                                    name: { kind: 'Name', value: 'assists' },
                                  },
                                  {
                                    kind: 'Field',
                                    name: {
                                      kind: 'Name',
                                      value: 'lastEntryPeriodSecond',
                                    },
                                  },
                                  {
                                    kind: 'Field',
                                    name: {
                                      kind: 'Name',
                                      value: 'currentPosition',
                                    },
                                  },
                                ],
                              },
                            },
                          ],
                        },
                      },
                    ],
                  },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'createdAt' } },
                { kind: 'Field', name: { kind: 'Name', value: 'updatedAt' } },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<GetGameByIdQuery, GetGameByIdQueryVariables>;
export const CreateGameDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'mutation',
      name: { kind: 'Name', value: 'CreateGame' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'createGameInput' },
          },
          type: {
            kind: 'NonNullType',
            type: {
              kind: 'NamedType',
              name: { kind: 'Name', value: 'CreateGameInput' },
            },
          },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'createGame' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'createGameInput' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'createGameInput' },
                },
              },
            ],
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'scheduledStart' },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'notes' } },
                { kind: 'Field', name: { kind: 'Name', value: 'venue' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'weatherConditions' },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'createdAt' } },
                { kind: 'Field', name: { kind: 'Name', value: 'updatedAt' } },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<CreateGameMutation, CreateGameMutationVariables>;
export const UpdateGameDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'mutation',
      name: { kind: 'Name', value: 'UpdateGame' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: { kind: 'Variable', name: { kind: 'Name', value: 'id' } },
          type: {
            kind: 'NonNullType',
            type: { kind: 'NamedType', name: { kind: 'Name', value: 'ID' } },
          },
        },
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'updateGameInput' },
          },
          type: {
            kind: 'NonNullType',
            type: {
              kind: 'NamedType',
              name: { kind: 'Name', value: 'UpdateGameInput' },
            },
          },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'updateGame' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'id' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'id' },
                },
              },
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'updateGameInput' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'updateGameInput' },
                },
              },
            ],
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'scheduledStart' },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'status' } },
                { kind: 'Field', name: { kind: 'Name', value: 'actualStart' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'firstHalfEnd' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'secondHalfStart' },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'actualEnd' } },
                { kind: 'Field', name: { kind: 'Name', value: 'notes' } },
                { kind: 'Field', name: { kind: 'Name', value: 'venue' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'weatherConditions' },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'createdAt' } },
                { kind: 'Field', name: { kind: 'Name', value: 'updatedAt' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'currentPeriod' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'currentPeriodSecond' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'serverTimestamp' },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'pausedAt' } },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<UpdateGameMutation, UpdateGameMutationVariables>;
export const RemoveGameDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'mutation',
      name: { kind: 'Name', value: 'RemoveGame' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: { kind: 'Variable', name: { kind: 'Name', value: 'id' } },
          type: {
            kind: 'NonNullType',
            type: { kind: 'NamedType', name: { kind: 'Name', value: 'ID' } },
          },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'removeGame' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'id' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'id' },
                },
              },
            ],
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<RemoveGameMutation, RemoveGameMutationVariables>;
export const ReopenGameDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'mutation',
      name: { kind: 'Name', value: 'ReopenGame' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: { kind: 'Variable', name: { kind: 'Name', value: 'id' } },
          type: {
            kind: 'NonNullType',
            type: { kind: 'NamedType', name: { kind: 'Name', value: 'ID' } },
          },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'reopenGame' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'id' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'id' },
                },
              },
            ],
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'status' } },
                { kind: 'Field', name: { kind: 'Name', value: 'actualEnd' } },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<ReopenGameMutation, ReopenGameMutationVariables>;
export const UpdateGameTeamDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'mutation',
      name: { kind: 'Name', value: 'UpdateGameTeam' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'gameTeamId' },
          },
          type: {
            kind: 'NonNullType',
            type: { kind: 'NamedType', name: { kind: 'Name', value: 'ID' } },
          },
        },
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'updateGameTeamInput' },
          },
          type: {
            kind: 'NonNullType',
            type: {
              kind: 'NamedType',
              name: { kind: 'Name', value: 'UpdateGameTeamInput' },
            },
          },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'updateGameTeam' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'gameTeamId' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'gameTeamId' },
                },
              },
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'updateGameTeamInput' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'updateGameTeamInput' },
                },
              },
            ],
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'teamType' } },
                { kind: 'Field', name: { kind: 'Name', value: 'formation' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'statsFeatures' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'trackGoals' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'trackScorer' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'trackAssists' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'trackSubstitutions' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'trackPositions' },
                      },
                    ],
                  },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'tacticalNotes' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'team' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<
  UpdateGameTeamMutation,
  UpdateGameTeamMutationVariables
>;
export const GetGameLineupDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'query',
      name: { kind: 'Name', value: 'GetGameLineup' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'gameTeamId' },
          },
          type: {
            kind: 'NonNullType',
            type: { kind: 'NamedType', name: { kind: 'Name', value: 'ID' } },
          },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'gameLineup' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'gameTeamId' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'gameTeamId' },
                },
              },
            ],
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'gameTeamId' } },
                { kind: 'Field', name: { kind: 'Name', value: 'formation' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'gameRoster' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'gameEventId' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'playerId' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'playerName' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'firstName' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'lastName' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'externalPlayerName' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'externalPlayerNumber' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'position' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'isOnField' },
                      },
                    ],
                  },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'starters' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'gameEventId' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'playerId' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'playerName' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'firstName' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'lastName' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'externalPlayerName' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'externalPlayerNumber' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'position' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'isOnField' },
                      },
                    ],
                  },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'bench' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'gameEventId' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'playerId' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'playerName' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'firstName' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'lastName' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'externalPlayerName' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'externalPlayerNumber' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'position' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'isOnField' },
                      },
                    ],
                  },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'currentOnField' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'gameEventId' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'playerId' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'playerName' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'firstName' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'lastName' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'externalPlayerName' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'externalPlayerNumber' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'position' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'isOnField' },
                      },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<GetGameLineupQuery, GetGameLineupQueryVariables>;
export const GetGameRosterDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'query',
      name: { kind: 'Name', value: 'GetGameRoster' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'gameTeamId' },
          },
          type: {
            kind: 'NonNullType',
            type: { kind: 'NamedType', name: { kind: 'Name', value: 'ID' } },
          },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'gameRoster' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'gameTeamId' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'gameTeamId' },
                },
              },
            ],
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'gameTeamId' } },
                { kind: 'Field', name: { kind: 'Name', value: 'formation' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'players' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'gameEventId' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'playerId' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'playerName' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'firstName' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'lastName' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'externalPlayerName' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'externalPlayerNumber' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'position' },
                      },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<GetGameRosterQuery, GetGameRosterQueryVariables>;
export const GetEventTypesDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'query',
      name: { kind: 'Name', value: 'GetEventTypes' },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'eventTypes' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                { kind: 'Field', name: { kind: 'Name', value: 'category' } },
                { kind: 'Field', name: { kind: 'Name', value: 'description' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'requiresPosition' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'allowsParent' },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<GetEventTypesQuery, GetEventTypesQueryVariables>;
export const AddPlayerToGameRosterDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'mutation',
      name: { kind: 'Name', value: 'AddPlayerToGameRoster' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'input' },
          },
          type: {
            kind: 'NonNullType',
            type: {
              kind: 'NamedType',
              name: { kind: 'Name', value: 'AddToGameRosterInput' },
            },
          },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'addPlayerToGameRoster' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'input' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'input' },
                },
              },
            ],
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                {
                  kind: 'FragmentSpread',
                  name: { kind: 'Name', value: 'LineupEvent' },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'period' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'periodSecond' },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'position' } },
                { kind: 'Field', name: { kind: 'Name', value: 'playerId' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'externalPlayerName' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'externalPlayerNumber' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'eventType' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
    {
      kind: 'FragmentDefinition',
      name: { kind: 'Name', value: 'LineupEvent' },
      typeCondition: {
        kind: 'NamedType',
        name: { kind: 'Name', value: 'GameEvent' },
      },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          { kind: 'Field', name: { kind: 'Name', value: 'id' } },
          { kind: 'Field', name: { kind: 'Name', value: 'createdAt' } },
          { kind: 'Field', name: { kind: 'Name', value: 'parentEventId' } },
          { kind: 'Field', name: { kind: 'Name', value: 'period' } },
          { kind: 'Field', name: { kind: 'Name', value: 'periodSecond' } },
          { kind: 'Field', name: { kind: 'Name', value: 'position' } },
          { kind: 'Field', name: { kind: 'Name', value: 'formation' } },
          { kind: 'Field', name: { kind: 'Name', value: 'playerId' } },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'externalPlayerName' },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'externalPlayerNumber' },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'player' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'firstName' } },
                { kind: 'Field', name: { kind: 'Name', value: 'lastName' } },
                { kind: 'Field', name: { kind: 'Name', value: 'email' } },
              ],
            },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'eventType' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                { kind: 'Field', name: { kind: 'Name', value: 'category' } },
              ],
            },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'childEvents' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'playerId' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'externalPlayerName' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'externalPlayerNumber' },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'position' } },
                { kind: 'Field', name: { kind: 'Name', value: 'period' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'periodSecond' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'player' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'firstName' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'lastName' },
                      },
                    ],
                  },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'eventType' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<
  AddPlayerToGameRosterMutation,
  AddPlayerToGameRosterMutationVariables
>;
export const RemoveFromLineupDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'mutation',
      name: { kind: 'Name', value: 'RemoveFromLineup' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'gameEventId' },
          },
          type: {
            kind: 'NonNullType',
            type: { kind: 'NamedType', name: { kind: 'Name', value: 'ID' } },
          },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'removeFromLineup' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'gameEventId' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'gameEventId' },
                },
              },
            ],
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<
  RemoveFromLineupMutation,
  RemoveFromLineupMutationVariables
>;
export const UpdatePlayerPositionDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'mutation',
      name: { kind: 'Name', value: 'UpdatePlayerPosition' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'gameEventId' },
          },
          type: {
            kind: 'NonNullType',
            type: { kind: 'NamedType', name: { kind: 'Name', value: 'ID' } },
          },
        },
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'position' },
          },
          type: { kind: 'NamedType', name: { kind: 'Name', value: 'String' } },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'updatePlayerPosition' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'gameEventId' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'gameEventId' },
                },
              },
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'position' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'position' },
                },
              },
            ],
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'position' } },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<
  UpdatePlayerPositionMutation,
  UpdatePlayerPositionMutationVariables
>;
export const SubstitutePlayerDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'mutation',
      name: { kind: 'Name', value: 'SubstitutePlayer' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'input' },
          },
          type: {
            kind: 'NonNullType',
            type: {
              kind: 'NamedType',
              name: { kind: 'Name', value: 'SubstitutePlayerInput' },
            },
          },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'substitutePlayer' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'input' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'input' },
                },
              },
            ],
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                {
                  kind: 'FragmentSpread',
                  name: { kind: 'Name', value: 'LineupEvent' },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'period' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'periodSecond' },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'position' } },
                { kind: 'Field', name: { kind: 'Name', value: 'playerId' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'externalPlayerName' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'externalPlayerNumber' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'eventType' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
    {
      kind: 'FragmentDefinition',
      name: { kind: 'Name', value: 'LineupEvent' },
      typeCondition: {
        kind: 'NamedType',
        name: { kind: 'Name', value: 'GameEvent' },
      },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          { kind: 'Field', name: { kind: 'Name', value: 'id' } },
          { kind: 'Field', name: { kind: 'Name', value: 'createdAt' } },
          { kind: 'Field', name: { kind: 'Name', value: 'parentEventId' } },
          { kind: 'Field', name: { kind: 'Name', value: 'period' } },
          { kind: 'Field', name: { kind: 'Name', value: 'periodSecond' } },
          { kind: 'Field', name: { kind: 'Name', value: 'position' } },
          { kind: 'Field', name: { kind: 'Name', value: 'formation' } },
          { kind: 'Field', name: { kind: 'Name', value: 'playerId' } },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'externalPlayerName' },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'externalPlayerNumber' },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'player' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'firstName' } },
                { kind: 'Field', name: { kind: 'Name', value: 'lastName' } },
                { kind: 'Field', name: { kind: 'Name', value: 'email' } },
              ],
            },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'eventType' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                { kind: 'Field', name: { kind: 'Name', value: 'category' } },
              ],
            },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'childEvents' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'playerId' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'externalPlayerName' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'externalPlayerNumber' },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'position' } },
                { kind: 'Field', name: { kind: 'Name', value: 'period' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'periodSecond' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'player' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'firstName' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'lastName' },
                      },
                    ],
                  },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'eventType' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<
  SubstitutePlayerMutation,
  SubstitutePlayerMutationVariables
>;
export const RecordFormationChangeDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'mutation',
      name: { kind: 'Name', value: 'RecordFormationChange' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'input' },
          },
          type: {
            kind: 'NonNullType',
            type: {
              kind: 'NamedType',
              name: { kind: 'Name', value: 'RecordFormationChangeInput' },
            },
          },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'recordFormationChange' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'input' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'input' },
                },
              },
            ],
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                {
                  kind: 'FragmentSpread',
                  name: { kind: 'Name', value: 'LineupEvent' },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'period' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'periodSecond' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'eventType' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
    {
      kind: 'FragmentDefinition',
      name: { kind: 'Name', value: 'LineupEvent' },
      typeCondition: {
        kind: 'NamedType',
        name: { kind: 'Name', value: 'GameEvent' },
      },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          { kind: 'Field', name: { kind: 'Name', value: 'id' } },
          { kind: 'Field', name: { kind: 'Name', value: 'createdAt' } },
          { kind: 'Field', name: { kind: 'Name', value: 'parentEventId' } },
          { kind: 'Field', name: { kind: 'Name', value: 'period' } },
          { kind: 'Field', name: { kind: 'Name', value: 'periodSecond' } },
          { kind: 'Field', name: { kind: 'Name', value: 'position' } },
          { kind: 'Field', name: { kind: 'Name', value: 'formation' } },
          { kind: 'Field', name: { kind: 'Name', value: 'playerId' } },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'externalPlayerName' },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'externalPlayerNumber' },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'player' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'firstName' } },
                { kind: 'Field', name: { kind: 'Name', value: 'lastName' } },
                { kind: 'Field', name: { kind: 'Name', value: 'email' } },
              ],
            },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'eventType' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                { kind: 'Field', name: { kind: 'Name', value: 'category' } },
              ],
            },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'childEvents' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'playerId' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'externalPlayerName' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'externalPlayerNumber' },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'position' } },
                { kind: 'Field', name: { kind: 'Name', value: 'period' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'periodSecond' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'player' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'firstName' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'lastName' },
                      },
                    ],
                  },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'eventType' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<
  RecordFormationChangeMutation,
  RecordFormationChangeMutationVariables
>;
export const RecordPositionChangeDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'mutation',
      name: { kind: 'Name', value: 'RecordPositionChange' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'input' },
          },
          type: {
            kind: 'NonNullType',
            type: {
              kind: 'NamedType',
              name: { kind: 'Name', value: 'RecordPositionChangeInput' },
            },
          },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'recordPositionChange' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'input' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'input' },
                },
              },
            ],
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                {
                  kind: 'FragmentSpread',
                  name: { kind: 'Name', value: 'LineupEvent' },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'period' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'periodSecond' },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'position' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'eventType' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
    {
      kind: 'FragmentDefinition',
      name: { kind: 'Name', value: 'LineupEvent' },
      typeCondition: {
        kind: 'NamedType',
        name: { kind: 'Name', value: 'GameEvent' },
      },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          { kind: 'Field', name: { kind: 'Name', value: 'id' } },
          { kind: 'Field', name: { kind: 'Name', value: 'createdAt' } },
          { kind: 'Field', name: { kind: 'Name', value: 'parentEventId' } },
          { kind: 'Field', name: { kind: 'Name', value: 'period' } },
          { kind: 'Field', name: { kind: 'Name', value: 'periodSecond' } },
          { kind: 'Field', name: { kind: 'Name', value: 'position' } },
          { kind: 'Field', name: { kind: 'Name', value: 'formation' } },
          { kind: 'Field', name: { kind: 'Name', value: 'playerId' } },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'externalPlayerName' },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'externalPlayerNumber' },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'player' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'firstName' } },
                { kind: 'Field', name: { kind: 'Name', value: 'lastName' } },
                { kind: 'Field', name: { kind: 'Name', value: 'email' } },
              ],
            },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'eventType' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                { kind: 'Field', name: { kind: 'Name', value: 'category' } },
              ],
            },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'childEvents' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'playerId' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'externalPlayerName' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'externalPlayerNumber' },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'position' } },
                { kind: 'Field', name: { kind: 'Name', value: 'period' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'periodSecond' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'player' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'firstName' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'lastName' },
                      },
                    ],
                  },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'eventType' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<
  RecordPositionChangeMutation,
  RecordPositionChangeMutationVariables
>;
export const RecordGoalDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'mutation',
      name: { kind: 'Name', value: 'RecordGoal' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'input' },
          },
          type: {
            kind: 'NonNullType',
            type: {
              kind: 'NamedType',
              name: { kind: 'Name', value: 'RecordGoalInput' },
            },
          },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'recordGoal' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'input' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'input' },
                },
              },
            ],
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                {
                  kind: 'FragmentSpread',
                  name: { kind: 'Name', value: 'LineupEvent' },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'period' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'periodSecond' },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'playerId' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'externalPlayerName' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'externalPlayerNumber' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'eventType' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                    ],
                  },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'childEvents' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'playerId' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'externalPlayerName' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'externalPlayerNumber' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'period' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'periodSecond' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'eventType' },
                        selectionSet: {
                          kind: 'SelectionSet',
                          selections: [
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'id' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'name' },
                            },
                          ],
                        },
                      },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
    {
      kind: 'FragmentDefinition',
      name: { kind: 'Name', value: 'LineupEvent' },
      typeCondition: {
        kind: 'NamedType',
        name: { kind: 'Name', value: 'GameEvent' },
      },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          { kind: 'Field', name: { kind: 'Name', value: 'id' } },
          { kind: 'Field', name: { kind: 'Name', value: 'createdAt' } },
          { kind: 'Field', name: { kind: 'Name', value: 'parentEventId' } },
          { kind: 'Field', name: { kind: 'Name', value: 'period' } },
          { kind: 'Field', name: { kind: 'Name', value: 'periodSecond' } },
          { kind: 'Field', name: { kind: 'Name', value: 'position' } },
          { kind: 'Field', name: { kind: 'Name', value: 'formation' } },
          { kind: 'Field', name: { kind: 'Name', value: 'playerId' } },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'externalPlayerName' },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'externalPlayerNumber' },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'player' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'firstName' } },
                { kind: 'Field', name: { kind: 'Name', value: 'lastName' } },
                { kind: 'Field', name: { kind: 'Name', value: 'email' } },
              ],
            },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'eventType' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                { kind: 'Field', name: { kind: 'Name', value: 'category' } },
              ],
            },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'childEvents' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'playerId' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'externalPlayerName' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'externalPlayerNumber' },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'position' } },
                { kind: 'Field', name: { kind: 'Name', value: 'period' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'periodSecond' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'player' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'firstName' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'lastName' },
                      },
                    ],
                  },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'eventType' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<RecordGoalMutation, RecordGoalMutationVariables>;
export const DeleteGoalDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'mutation',
      name: { kind: 'Name', value: 'DeleteGoal' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'gameEventId' },
          },
          type: {
            kind: 'NonNullType',
            type: { kind: 'NamedType', name: { kind: 'Name', value: 'ID' } },
          },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'deleteGoal' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'gameEventId' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'gameEventId' },
                },
              },
            ],
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<DeleteGoalMutation, DeleteGoalMutationVariables>;
export const DeleteSubstitutionDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'mutation',
      name: { kind: 'Name', value: 'DeleteSubstitution' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'gameEventId' },
          },
          type: {
            kind: 'NonNullType',
            type: { kind: 'NamedType', name: { kind: 'Name', value: 'ID' } },
          },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'deleteSubstitution' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'gameEventId' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'gameEventId' },
                },
              },
            ],
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<
  DeleteSubstitutionMutation,
  DeleteSubstitutionMutationVariables
>;
export const DeletePositionSwapDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'mutation',
      name: { kind: 'Name', value: 'DeletePositionSwap' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'gameEventId' },
          },
          type: {
            kind: 'NonNullType',
            type: { kind: 'NamedType', name: { kind: 'Name', value: 'ID' } },
          },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'deletePositionSwap' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'gameEventId' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'gameEventId' },
                },
              },
            ],
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<
  DeletePositionSwapMutation,
  DeletePositionSwapMutationVariables
>;
export const DeleteStarterEntryDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'mutation',
      name: { kind: 'Name', value: 'DeleteStarterEntry' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'gameEventId' },
          },
          type: {
            kind: 'NonNullType',
            type: { kind: 'NamedType', name: { kind: 'Name', value: 'ID' } },
          },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'deleteStarterEntry' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'gameEventId' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'gameEventId' },
                },
              },
            ],
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<
  DeleteStarterEntryMutation,
  DeleteStarterEntryMutationVariables
>;
export const GetDependentEventsDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'query',
      name: { kind: 'Name', value: 'GetDependentEvents' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'gameEventId' },
          },
          type: {
            kind: 'NonNullType',
            type: { kind: 'NamedType', name: { kind: 'Name', value: 'ID' } },
          },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'dependentEvents' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'gameEventId' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'gameEventId' },
                },
              },
            ],
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'dependentEvents' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'eventType' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'period' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'periodSecond' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'playerName' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'description' },
                      },
                    ],
                  },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'count' } },
                { kind: 'Field', name: { kind: 'Name', value: 'canDelete' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'warningMessage' },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<
  GetDependentEventsQuery,
  GetDependentEventsQueryVariables
>;
export const DeleteEventWithCascadeDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'mutation',
      name: { kind: 'Name', value: 'DeleteEventWithCascade' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'gameEventId' },
          },
          type: {
            kind: 'NonNullType',
            type: { kind: 'NamedType', name: { kind: 'Name', value: 'ID' } },
          },
        },
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'eventType' },
          },
          type: {
            kind: 'NonNullType',
            type: {
              kind: 'NamedType',
              name: { kind: 'Name', value: 'String' },
            },
          },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'deleteEventWithCascade' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'gameEventId' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'gameEventId' },
                },
              },
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'eventType' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'eventType' },
                },
              },
            ],
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<
  DeleteEventWithCascadeMutation,
  DeleteEventWithCascadeMutationVariables
>;
export const ResolveEventConflictDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'mutation',
      name: { kind: 'Name', value: 'ResolveEventConflict' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'conflictId' },
          },
          type: {
            kind: 'NonNullType',
            type: { kind: 'NamedType', name: { kind: 'Name', value: 'ID' } },
          },
        },
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'selectedEventId' },
          },
          type: {
            kind: 'NonNullType',
            type: { kind: 'NamedType', name: { kind: 'Name', value: 'ID' } },
          },
        },
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'keepAll' },
          },
          type: { kind: 'NamedType', name: { kind: 'Name', value: 'Boolean' } },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'resolveEventConflict' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'conflictId' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'conflictId' },
                },
              },
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'selectedEventId' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'selectedEventId' },
                },
              },
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'keepAll' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'keepAll' },
                },
              },
            ],
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'period' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'periodSecond' },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'playerId' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'externalPlayerName' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'externalPlayerNumber' },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'conflictId' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'eventType' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<
  ResolveEventConflictMutation,
  ResolveEventConflictMutationVariables
>;
export const UpdateGoalDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'mutation',
      name: { kind: 'Name', value: 'UpdateGoal' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'input' },
          },
          type: {
            kind: 'NonNullType',
            type: {
              kind: 'NamedType',
              name: { kind: 'Name', value: 'UpdateGoalInput' },
            },
          },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'updateGoal' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'input' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'input' },
                },
              },
            ],
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'period' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'periodSecond' },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'playerId' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'externalPlayerName' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'externalPlayerNumber' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'eventType' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                    ],
                  },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'childEvents' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'playerId' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'externalPlayerName' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'externalPlayerNumber' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'period' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'periodSecond' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'eventType' },
                        selectionSet: {
                          kind: 'SelectionSet',
                          selections: [
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'id' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'name' },
                            },
                          ],
                        },
                      },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<UpdateGoalMutation, UpdateGoalMutationVariables>;
export const SwapPositionsDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'mutation',
      name: { kind: 'Name', value: 'SwapPositions' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'input' },
          },
          type: {
            kind: 'NonNullType',
            type: {
              kind: 'NamedType',
              name: { kind: 'Name', value: 'SwapPositionsInput' },
            },
          },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'swapPositions' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'input' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'input' },
                },
              },
            ],
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                {
                  kind: 'FragmentSpread',
                  name: { kind: 'Name', value: 'LineupEvent' },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'period' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'periodSecond' },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'position' } },
                { kind: 'Field', name: { kind: 'Name', value: 'playerId' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'externalPlayerName' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'externalPlayerNumber' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'eventType' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
    {
      kind: 'FragmentDefinition',
      name: { kind: 'Name', value: 'LineupEvent' },
      typeCondition: {
        kind: 'NamedType',
        name: { kind: 'Name', value: 'GameEvent' },
      },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          { kind: 'Field', name: { kind: 'Name', value: 'id' } },
          { kind: 'Field', name: { kind: 'Name', value: 'createdAt' } },
          { kind: 'Field', name: { kind: 'Name', value: 'parentEventId' } },
          { kind: 'Field', name: { kind: 'Name', value: 'period' } },
          { kind: 'Field', name: { kind: 'Name', value: 'periodSecond' } },
          { kind: 'Field', name: { kind: 'Name', value: 'position' } },
          { kind: 'Field', name: { kind: 'Name', value: 'formation' } },
          { kind: 'Field', name: { kind: 'Name', value: 'playerId' } },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'externalPlayerName' },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'externalPlayerNumber' },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'player' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'firstName' } },
                { kind: 'Field', name: { kind: 'Name', value: 'lastName' } },
                { kind: 'Field', name: { kind: 'Name', value: 'email' } },
              ],
            },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'eventType' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                { kind: 'Field', name: { kind: 'Name', value: 'category' } },
              ],
            },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'childEvents' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'playerId' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'externalPlayerName' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'externalPlayerNumber' },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'position' } },
                { kind: 'Field', name: { kind: 'Name', value: 'period' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'periodSecond' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'player' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'firstName' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'lastName' },
                      },
                    ],
                  },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'eventType' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<
  SwapPositionsMutation,
  SwapPositionsMutationVariables
>;
export const BatchLineupChangesDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'mutation',
      name: { kind: 'Name', value: 'BatchLineupChanges' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'input' },
          },
          type: {
            kind: 'NonNullType',
            type: {
              kind: 'NamedType',
              name: { kind: 'Name', value: 'BatchLineupChangesInput' },
            },
          },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'batchLineupChanges' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'input' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'input' },
                },
              },
            ],
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                {
                  kind: 'FragmentSpread',
                  name: { kind: 'Name', value: 'LineupEvent' },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'period' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'periodSecond' },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'position' } },
                { kind: 'Field', name: { kind: 'Name', value: 'playerId' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'externalPlayerName' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'externalPlayerNumber' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'eventType' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
    {
      kind: 'FragmentDefinition',
      name: { kind: 'Name', value: 'LineupEvent' },
      typeCondition: {
        kind: 'NamedType',
        name: { kind: 'Name', value: 'GameEvent' },
      },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          { kind: 'Field', name: { kind: 'Name', value: 'id' } },
          { kind: 'Field', name: { kind: 'Name', value: 'createdAt' } },
          { kind: 'Field', name: { kind: 'Name', value: 'parentEventId' } },
          { kind: 'Field', name: { kind: 'Name', value: 'period' } },
          { kind: 'Field', name: { kind: 'Name', value: 'periodSecond' } },
          { kind: 'Field', name: { kind: 'Name', value: 'position' } },
          { kind: 'Field', name: { kind: 'Name', value: 'formation' } },
          { kind: 'Field', name: { kind: 'Name', value: 'playerId' } },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'externalPlayerName' },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'externalPlayerNumber' },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'player' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'firstName' } },
                { kind: 'Field', name: { kind: 'Name', value: 'lastName' } },
                { kind: 'Field', name: { kind: 'Name', value: 'email' } },
              ],
            },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'eventType' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                { kind: 'Field', name: { kind: 'Name', value: 'category' } },
              ],
            },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'childEvents' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'playerId' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'externalPlayerName' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'externalPlayerNumber' },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'position' } },
                { kind: 'Field', name: { kind: 'Name', value: 'period' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'periodSecond' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'player' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'firstName' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'lastName' },
                      },
                    ],
                  },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'eventType' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<
  BatchLineupChangesMutation,
  BatchLineupChangesMutationVariables
>;
export const GetPlayerPositionStatsDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'query',
      name: { kind: 'Name', value: 'GetPlayerPositionStats' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'gameTeamId' },
          },
          type: {
            kind: 'NonNullType',
            type: { kind: 'NamedType', name: { kind: 'Name', value: 'ID' } },
          },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'playerPositionStats' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'gameTeamId' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'gameTeamId' },
                },
              },
            ],
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'playerId' } },
                { kind: 'Field', name: { kind: 'Name', value: 'playerName' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'externalPlayerName' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'externalPlayerNumber' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'totalMinutes' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'totalSeconds' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'totalPlayTimeSeconds' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'positionTimes' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'position' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'minutes' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'seconds' },
                      },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<
  GetPlayerPositionStatsQuery,
  GetPlayerPositionStatsQueryVariables
>;
export const GetPlayerStatsDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'query',
      name: { kind: 'Name', value: 'GetPlayerStats' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'input' },
          },
          type: {
            kind: 'NonNullType',
            type: {
              kind: 'NamedType',
              name: { kind: 'Name', value: 'PlayerStatsInput' },
            },
          },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'playerStats' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'input' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'input' },
                },
              },
            ],
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'playerId' } },
                { kind: 'Field', name: { kind: 'Name', value: 'playerName' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'externalPlayerName' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'externalPlayerNumber' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'totalMinutes' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'totalSeconds' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'totalPlayTimeSeconds' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'positionTimes' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'position' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'minutes' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'seconds' },
                      },
                    ],
                  },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'goals' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'unassistedGoals' },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'assists' } },
                { kind: 'Field', name: { kind: 'Name', value: 'gamesPlayed' } },
                { kind: 'Field', name: { kind: 'Name', value: 'saves' } },
                { kind: 'Field', name: { kind: 'Name', value: 'isOnField' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'lastEntryGameSeconds' },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<GetPlayerStatsQuery, GetPlayerStatsQueryVariables>;
export const GameEventChangedDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'subscription',
      name: { kind: 'Name', value: 'GameEventChanged' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'gameId' },
          },
          type: {
            kind: 'NonNullType',
            type: { kind: 'NamedType', name: { kind: 'Name', value: 'ID' } },
          },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'gameEventChanged' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'gameId' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'gameId' },
                },
              },
            ],
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'action' } },
                { kind: 'Field', name: { kind: 'Name', value: 'gameId' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'event' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'gameTeamId' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'parentEventId' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'period' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'periodSecond' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'position' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'formation' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'playerId' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'externalPlayerName' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'externalPlayerNumber' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'eventType' },
                        selectionSet: {
                          kind: 'SelectionSet',
                          selections: [
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'id' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'name' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'category' },
                            },
                          ],
                        },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'player' },
                        selectionSet: {
                          kind: 'SelectionSet',
                          selections: [
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'id' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'firstName' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'lastName' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'email' },
                            },
                          ],
                        },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'recordedByUser' },
                        selectionSet: {
                          kind: 'SelectionSet',
                          selections: [
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'id' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'firstName' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'lastName' },
                            },
                          ],
                        },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'childEvents' },
                        selectionSet: {
                          kind: 'SelectionSet',
                          selections: [
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'id' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'period' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'periodSecond' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'playerId' },
                            },
                            {
                              kind: 'Field',
                              name: {
                                kind: 'Name',
                                value: 'externalPlayerName',
                              },
                            },
                            {
                              kind: 'Field',
                              name: {
                                kind: 'Name',
                                value: 'externalPlayerNumber',
                              },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'position' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'player' },
                              selectionSet: {
                                kind: 'SelectionSet',
                                selections: [
                                  {
                                    kind: 'Field',
                                    name: { kind: 'Name', value: 'id' },
                                  },
                                  {
                                    kind: 'Field',
                                    name: { kind: 'Name', value: 'firstName' },
                                  },
                                  {
                                    kind: 'Field',
                                    name: { kind: 'Name', value: 'lastName' },
                                  },
                                ],
                              },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'eventType' },
                              selectionSet: {
                                kind: 'SelectionSet',
                                selections: [
                                  {
                                    kind: 'Field',
                                    name: { kind: 'Name', value: 'id' },
                                  },
                                  {
                                    kind: 'Field',
                                    name: { kind: 'Name', value: 'name' },
                                  },
                                  {
                                    kind: 'Field',
                                    name: { kind: 'Name', value: 'category' },
                                  },
                                ],
                              },
                            },
                          ],
                        },
                      },
                    ],
                  },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'deletedEventId' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'conflict' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'conflictId' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'eventType' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'period' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'periodSecond' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'conflictingEvents' },
                        selectionSet: {
                          kind: 'SelectionSet',
                          selections: [
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'eventId' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'playerName' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'playerId' },
                            },
                            {
                              kind: 'Field',
                              name: {
                                kind: 'Name',
                                value: 'recordedByUserName',
                              },
                            },
                          ],
                        },
                      },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<
  GameEventChangedSubscription,
  GameEventChangedSubscriptionVariables
>;
export const GameUpdatedDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'subscription',
      name: { kind: 'Name', value: 'GameUpdated' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'gameId' },
          },
          type: {
            kind: 'NonNullType',
            type: { kind: 'NamedType', name: { kind: 'Name', value: 'ID' } },
          },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'gameUpdated' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'gameId' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'gameId' },
                },
              },
            ],
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                { kind: 'Field', name: { kind: 'Name', value: 'status' } },
                { kind: 'Field', name: { kind: 'Name', value: 'actualStart' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'firstHalfEnd' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'secondHalfStart' },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'actualEnd' } },
                { kind: 'Field', name: { kind: 'Name', value: 'pausedAt' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'currentPeriod' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'currentPeriodSecond' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'serverTimestamp' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'statsFeatures' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'trackGoals' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'trackScorer' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'trackAssists' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'trackSubstitutions' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'trackPositions' },
                      },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<
  GameUpdatedSubscription,
  GameUpdatedSubscriptionVariables
>;
export const GameTeamUpdatedDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'subscription',
      name: { kind: 'Name', value: 'GameTeamUpdated' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'gameId' },
          },
          type: {
            kind: 'NonNullType',
            type: { kind: 'NamedType', name: { kind: 'Name', value: 'ID' } },
          },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'gameTeamUpdated' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'gameId' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'gameId' },
                },
              },
            ],
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'gameId' } },
                { kind: 'Field', name: { kind: 'Name', value: 'teamType' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'statsFeatures' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'trackGoals' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'trackScorer' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'trackAssists' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'trackSubstitutions' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'trackPositions' },
                      },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<
  GameTeamUpdatedSubscription,
  GameTeamUpdatedSubscriptionVariables
>;
export const BringPlayerOntoFieldDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'mutation',
      name: { kind: 'Name', value: 'BringPlayerOntoField' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'input' },
          },
          type: {
            kind: 'NonNullType',
            type: {
              kind: 'NamedType',
              name: { kind: 'Name', value: 'BringPlayerOntoFieldInput' },
            },
          },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'bringPlayerOntoField' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'input' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'input' },
                },
              },
            ],
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                {
                  kind: 'FragmentSpread',
                  name: { kind: 'Name', value: 'LineupEvent' },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'period' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'periodSecond' },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'position' } },
                { kind: 'Field', name: { kind: 'Name', value: 'playerId' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'externalPlayerName' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'externalPlayerNumber' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'eventType' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
    {
      kind: 'FragmentDefinition',
      name: { kind: 'Name', value: 'LineupEvent' },
      typeCondition: {
        kind: 'NamedType',
        name: { kind: 'Name', value: 'GameEvent' },
      },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          { kind: 'Field', name: { kind: 'Name', value: 'id' } },
          { kind: 'Field', name: { kind: 'Name', value: 'createdAt' } },
          { kind: 'Field', name: { kind: 'Name', value: 'parentEventId' } },
          { kind: 'Field', name: { kind: 'Name', value: 'period' } },
          { kind: 'Field', name: { kind: 'Name', value: 'periodSecond' } },
          { kind: 'Field', name: { kind: 'Name', value: 'position' } },
          { kind: 'Field', name: { kind: 'Name', value: 'formation' } },
          { kind: 'Field', name: { kind: 'Name', value: 'playerId' } },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'externalPlayerName' },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'externalPlayerNumber' },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'player' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'firstName' } },
                { kind: 'Field', name: { kind: 'Name', value: 'lastName' } },
                { kind: 'Field', name: { kind: 'Name', value: 'email' } },
              ],
            },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'eventType' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                { kind: 'Field', name: { kind: 'Name', value: 'category' } },
              ],
            },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'childEvents' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'playerId' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'externalPlayerName' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'externalPlayerNumber' },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'position' } },
                { kind: 'Field', name: { kind: 'Name', value: 'period' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'periodSecond' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'player' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'firstName' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'lastName' },
                      },
                    ],
                  },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'eventType' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<
  BringPlayerOntoFieldMutation,
  BringPlayerOntoFieldMutationVariables
>;
export const RemovePlayerFromFieldDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'mutation',
      name: { kind: 'Name', value: 'RemovePlayerFromField' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'input' },
          },
          type: {
            kind: 'NonNullType',
            type: {
              kind: 'NamedType',
              name: { kind: 'Name', value: 'RemovePlayerFromFieldInput' },
            },
          },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'removePlayerFromField' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'input' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'input' },
                },
              },
            ],
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                {
                  kind: 'FragmentSpread',
                  name: { kind: 'Name', value: 'LineupEvent' },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'period' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'periodSecond' },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'position' } },
                { kind: 'Field', name: { kind: 'Name', value: 'playerId' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'externalPlayerName' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'eventType' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
    {
      kind: 'FragmentDefinition',
      name: { kind: 'Name', value: 'LineupEvent' },
      typeCondition: {
        kind: 'NamedType',
        name: { kind: 'Name', value: 'GameEvent' },
      },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          { kind: 'Field', name: { kind: 'Name', value: 'id' } },
          { kind: 'Field', name: { kind: 'Name', value: 'createdAt' } },
          { kind: 'Field', name: { kind: 'Name', value: 'parentEventId' } },
          { kind: 'Field', name: { kind: 'Name', value: 'period' } },
          { kind: 'Field', name: { kind: 'Name', value: 'periodSecond' } },
          { kind: 'Field', name: { kind: 'Name', value: 'position' } },
          { kind: 'Field', name: { kind: 'Name', value: 'formation' } },
          { kind: 'Field', name: { kind: 'Name', value: 'playerId' } },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'externalPlayerName' },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'externalPlayerNumber' },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'player' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'firstName' } },
                { kind: 'Field', name: { kind: 'Name', value: 'lastName' } },
                { kind: 'Field', name: { kind: 'Name', value: 'email' } },
              ],
            },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'eventType' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                { kind: 'Field', name: { kind: 'Name', value: 'category' } },
              ],
            },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'childEvents' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'playerId' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'externalPlayerName' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'externalPlayerNumber' },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'position' } },
                { kind: 'Field', name: { kind: 'Name', value: 'period' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'periodSecond' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'player' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'firstName' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'lastName' },
                      },
                    ],
                  },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'eventType' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<
  RemovePlayerFromFieldMutation,
  RemovePlayerFromFieldMutationVariables
>;
export const SetSecondHalfLineupDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'mutation',
      name: { kind: 'Name', value: 'SetSecondHalfLineup' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'input' },
          },
          type: {
            kind: 'NonNullType',
            type: {
              kind: 'NamedType',
              name: { kind: 'Name', value: 'SetSecondHalfLineupInput' },
            },
          },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'setSecondHalfLineup' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'input' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'input' },
                },
              },
            ],
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'events' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      {
                        kind: 'FragmentSpread',
                        name: { kind: 'Name', value: 'LineupEvent' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'period' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'periodSecond' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'position' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'playerId' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'externalPlayerName' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'externalPlayerNumber' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'eventType' },
                        selectionSet: {
                          kind: 'SelectionSet',
                          selections: [
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'id' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'name' },
                            },
                          ],
                        },
                      },
                    ],
                  },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'substitutionsOut' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'substitutionsIn' },
                },
              ],
            },
          },
        ],
      },
    },
    {
      kind: 'FragmentDefinition',
      name: { kind: 'Name', value: 'LineupEvent' },
      typeCondition: {
        kind: 'NamedType',
        name: { kind: 'Name', value: 'GameEvent' },
      },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          { kind: 'Field', name: { kind: 'Name', value: 'id' } },
          { kind: 'Field', name: { kind: 'Name', value: 'createdAt' } },
          { kind: 'Field', name: { kind: 'Name', value: 'parentEventId' } },
          { kind: 'Field', name: { kind: 'Name', value: 'period' } },
          { kind: 'Field', name: { kind: 'Name', value: 'periodSecond' } },
          { kind: 'Field', name: { kind: 'Name', value: 'position' } },
          { kind: 'Field', name: { kind: 'Name', value: 'formation' } },
          { kind: 'Field', name: { kind: 'Name', value: 'playerId' } },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'externalPlayerName' },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'externalPlayerNumber' },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'player' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'firstName' } },
                { kind: 'Field', name: { kind: 'Name', value: 'lastName' } },
                { kind: 'Field', name: { kind: 'Name', value: 'email' } },
              ],
            },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'eventType' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                { kind: 'Field', name: { kind: 'Name', value: 'category' } },
              ],
            },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'childEvents' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'playerId' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'externalPlayerName' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'externalPlayerNumber' },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'position' } },
                { kind: 'Field', name: { kind: 'Name', value: 'period' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'periodSecond' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'player' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'firstName' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'lastName' },
                      },
                    ],
                  },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'eventType' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<
  SetSecondHalfLineupMutation,
  SetSecondHalfLineupMutationVariables
>;
export const StartPeriodDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'mutation',
      name: { kind: 'Name', value: 'StartPeriod' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'input' },
          },
          type: {
            kind: 'NonNullType',
            type: {
              kind: 'NamedType',
              name: { kind: 'Name', value: 'StartPeriodInput' },
            },
          },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'startPeriod' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'input' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'input' },
                },
              },
            ],
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'periodEvent' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      {
                        kind: 'FragmentSpread',
                        name: { kind: 'Name', value: 'LineupEvent' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'period' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'periodSecond' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'eventType' },
                        selectionSet: {
                          kind: 'SelectionSet',
                          selections: [
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'id' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'name' },
                            },
                          ],
                        },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'childEvents' },
                        selectionSet: {
                          kind: 'SelectionSet',
                          selections: [
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'id' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'playerId' },
                            },
                            {
                              kind: 'Field',
                              name: {
                                kind: 'Name',
                                value: 'externalPlayerName',
                              },
                            },
                            {
                              kind: 'Field',
                              name: {
                                kind: 'Name',
                                value: 'externalPlayerNumber',
                              },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'position' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'period' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'periodSecond' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'eventType' },
                              selectionSet: {
                                kind: 'SelectionSet',
                                selections: [
                                  {
                                    kind: 'Field',
                                    name: { kind: 'Name', value: 'id' },
                                  },
                                  {
                                    kind: 'Field',
                                    name: { kind: 'Name', value: 'name' },
                                  },
                                ],
                              },
                            },
                          ],
                        },
                      },
                    ],
                  },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'substitutionEvents' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      {
                        kind: 'FragmentSpread',
                        name: { kind: 'Name', value: 'LineupEvent' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'period' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'periodSecond' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'position' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'playerId' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'externalPlayerName' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'externalPlayerNumber' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'eventType' },
                        selectionSet: {
                          kind: 'SelectionSet',
                          selections: [
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'id' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'name' },
                            },
                          ],
                        },
                      },
                    ],
                  },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'period' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'substitutionCount' },
                },
              ],
            },
          },
        ],
      },
    },
    {
      kind: 'FragmentDefinition',
      name: { kind: 'Name', value: 'LineupEvent' },
      typeCondition: {
        kind: 'NamedType',
        name: { kind: 'Name', value: 'GameEvent' },
      },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          { kind: 'Field', name: { kind: 'Name', value: 'id' } },
          { kind: 'Field', name: { kind: 'Name', value: 'createdAt' } },
          { kind: 'Field', name: { kind: 'Name', value: 'parentEventId' } },
          { kind: 'Field', name: { kind: 'Name', value: 'period' } },
          { kind: 'Field', name: { kind: 'Name', value: 'periodSecond' } },
          { kind: 'Field', name: { kind: 'Name', value: 'position' } },
          { kind: 'Field', name: { kind: 'Name', value: 'formation' } },
          { kind: 'Field', name: { kind: 'Name', value: 'playerId' } },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'externalPlayerName' },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'externalPlayerNumber' },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'player' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'firstName' } },
                { kind: 'Field', name: { kind: 'Name', value: 'lastName' } },
                { kind: 'Field', name: { kind: 'Name', value: 'email' } },
              ],
            },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'eventType' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                { kind: 'Field', name: { kind: 'Name', value: 'category' } },
              ],
            },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'childEvents' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'playerId' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'externalPlayerName' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'externalPlayerNumber' },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'position' } },
                { kind: 'Field', name: { kind: 'Name', value: 'period' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'periodSecond' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'player' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'firstName' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'lastName' },
                      },
                    ],
                  },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'eventType' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<StartPeriodMutation, StartPeriodMutationVariables>;
export const EndPeriodDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'mutation',
      name: { kind: 'Name', value: 'EndPeriod' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'input' },
          },
          type: {
            kind: 'NonNullType',
            type: {
              kind: 'NamedType',
              name: { kind: 'Name', value: 'EndPeriodInput' },
            },
          },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'endPeriod' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'input' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'input' },
                },
              },
            ],
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'periodEvent' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      {
                        kind: 'FragmentSpread',
                        name: { kind: 'Name', value: 'LineupEvent' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'period' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'periodSecond' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'eventType' },
                        selectionSet: {
                          kind: 'SelectionSet',
                          selections: [
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'id' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'name' },
                            },
                          ],
                        },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'childEvents' },
                        selectionSet: {
                          kind: 'SelectionSet',
                          selections: [
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'id' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'playerId' },
                            },
                            {
                              kind: 'Field',
                              name: {
                                kind: 'Name',
                                value: 'externalPlayerName',
                              },
                            },
                            {
                              kind: 'Field',
                              name: {
                                kind: 'Name',
                                value: 'externalPlayerNumber',
                              },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'position' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'period' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'periodSecond' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'eventType' },
                              selectionSet: {
                                kind: 'SelectionSet',
                                selections: [
                                  {
                                    kind: 'Field',
                                    name: { kind: 'Name', value: 'id' },
                                  },
                                  {
                                    kind: 'Field',
                                    name: { kind: 'Name', value: 'name' },
                                  },
                                ],
                              },
                            },
                          ],
                        },
                      },
                    ],
                  },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'substitutionEvents' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      {
                        kind: 'FragmentSpread',
                        name: { kind: 'Name', value: 'LineupEvent' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'period' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'periodSecond' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'position' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'playerId' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'externalPlayerName' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'externalPlayerNumber' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'eventType' },
                        selectionSet: {
                          kind: 'SelectionSet',
                          selections: [
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'id' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'name' },
                            },
                          ],
                        },
                      },
                    ],
                  },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'period' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'substitutionCount' },
                },
              ],
            },
          },
        ],
      },
    },
    {
      kind: 'FragmentDefinition',
      name: { kind: 'Name', value: 'LineupEvent' },
      typeCondition: {
        kind: 'NamedType',
        name: { kind: 'Name', value: 'GameEvent' },
      },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          { kind: 'Field', name: { kind: 'Name', value: 'id' } },
          { kind: 'Field', name: { kind: 'Name', value: 'createdAt' } },
          { kind: 'Field', name: { kind: 'Name', value: 'parentEventId' } },
          { kind: 'Field', name: { kind: 'Name', value: 'period' } },
          { kind: 'Field', name: { kind: 'Name', value: 'periodSecond' } },
          { kind: 'Field', name: { kind: 'Name', value: 'position' } },
          { kind: 'Field', name: { kind: 'Name', value: 'formation' } },
          { kind: 'Field', name: { kind: 'Name', value: 'playerId' } },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'externalPlayerName' },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'externalPlayerNumber' },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'player' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'firstName' } },
                { kind: 'Field', name: { kind: 'Name', value: 'lastName' } },
                { kind: 'Field', name: { kind: 'Name', value: 'email' } },
              ],
            },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'eventType' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                { kind: 'Field', name: { kind: 'Name', value: 'category' } },
              ],
            },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'childEvents' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'playerId' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'externalPlayerName' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'externalPlayerNumber' },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'position' } },
                { kind: 'Field', name: { kind: 'Name', value: 'period' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'periodSecond' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'player' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'firstName' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'lastName' },
                      },
                    ],
                  },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'eventType' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<EndPeriodMutation, EndPeriodMutationVariables>;
export const GetMyDashboardDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'query',
      name: { kind: 'Name', value: 'GetMyDashboard' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'upcomingLimit' },
          },
          type: { kind: 'NamedType', name: { kind: 'Name', value: 'Int' } },
        },
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'recentLimit' },
          },
          type: { kind: 'NamedType', name: { kind: 'Name', value: 'Int' } },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'my' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'user' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'firstName' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'lastName' },
                      },
                      { kind: 'Field', name: { kind: 'Name', value: 'email' } },
                    ],
                  },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'teams' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'shortName' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'homePrimaryColor' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'homeSecondaryColor' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'isManaged' },
                      },
                    ],
                  },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'ownedTeams' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                    ],
                  },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'managedTeams' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                    ],
                  },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'upcomingGames' },
                  arguments: [
                    {
                      kind: 'Argument',
                      name: { kind: 'Name', value: 'limit' },
                      value: {
                        kind: 'Variable',
                        name: { kind: 'Name', value: 'upcomingLimit' },
                      },
                    },
                  ],
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'scheduledStart' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'status' },
                      },
                      { kind: 'Field', name: { kind: 'Name', value: 'venue' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'teams' },
                        selectionSet: {
                          kind: 'SelectionSet',
                          selections: [
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'id' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'teamType' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'team' },
                              selectionSet: {
                                kind: 'SelectionSet',
                                selections: [
                                  {
                                    kind: 'Field',
                                    name: { kind: 'Name', value: 'id' },
                                  },
                                  {
                                    kind: 'Field',
                                    name: { kind: 'Name', value: 'name' },
                                  },
                                  {
                                    kind: 'Field',
                                    name: { kind: 'Name', value: 'shortName' },
                                  },
                                  {
                                    kind: 'Field',
                                    name: {
                                      kind: 'Name',
                                      value: 'homePrimaryColor',
                                    },
                                  },
                                ],
                              },
                            },
                          ],
                        },
                      },
                    ],
                  },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'recentGames' },
                  arguments: [
                    {
                      kind: 'Argument',
                      name: { kind: 'Name', value: 'limit' },
                      value: {
                        kind: 'Variable',
                        name: { kind: 'Name', value: 'recentLimit' },
                      },
                    },
                  ],
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'status' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'actualEnd' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'teams' },
                        selectionSet: {
                          kind: 'SelectionSet',
                          selections: [
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'id' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'teamType' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'finalScore' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'team' },
                              selectionSet: {
                                kind: 'SelectionSet',
                                selections: [
                                  {
                                    kind: 'Field',
                                    name: { kind: 'Name', value: 'id' },
                                  },
                                  {
                                    kind: 'Field',
                                    name: { kind: 'Name', value: 'name' },
                                  },
                                  {
                                    kind: 'Field',
                                    name: { kind: 'Name', value: 'shortName' },
                                  },
                                  {
                                    kind: 'Field',
                                    name: {
                                      kind: 'Name',
                                      value: 'homePrimaryColor',
                                    },
                                  },
                                ],
                              },
                            },
                          ],
                        },
                      },
                    ],
                  },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'liveGames' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'status' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'actualStart' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'teams' },
                        selectionSet: {
                          kind: 'SelectionSet',
                          selections: [
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'id' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'teamType' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'finalScore' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'team' },
                              selectionSet: {
                                kind: 'SelectionSet',
                                selections: [
                                  {
                                    kind: 'Field',
                                    name: { kind: 'Name', value: 'id' },
                                  },
                                  {
                                    kind: 'Field',
                                    name: { kind: 'Name', value: 'name' },
                                  },
                                  {
                                    kind: 'Field',
                                    name: { kind: 'Name', value: 'shortName' },
                                  },
                                  {
                                    kind: 'Field',
                                    name: {
                                      kind: 'Name',
                                      value: 'homePrimaryColor',
                                    },
                                  },
                                ],
                              },
                            },
                          ],
                        },
                      },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<GetMyDashboardQuery, GetMyDashboardQueryVariables>;
export const GetMyTeamsViewerDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'query',
      name: { kind: 'Name', value: 'GetMyTeamsViewer' },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'my' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'teams' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'shortName' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'homePrimaryColor' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'homeSecondaryColor' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'isManaged' },
                      },
                    ],
                  },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'ownedTeams' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<
  GetMyTeamsViewerQuery,
  GetMyTeamsViewerQueryVariables
>;
export const GetMyLiveGamesDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'query',
      name: { kind: 'Name', value: 'GetMyLiveGames' },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'my' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'liveGames' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'status' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'actualStart' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'pausedAt' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'teams' },
                        selectionSet: {
                          kind: 'SelectionSet',
                          selections: [
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'id' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'teamType' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'finalScore' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'team' },
                              selectionSet: {
                                kind: 'SelectionSet',
                                selections: [
                                  {
                                    kind: 'Field',
                                    name: { kind: 'Name', value: 'id' },
                                  },
                                  {
                                    kind: 'Field',
                                    name: { kind: 'Name', value: 'name' },
                                  },
                                  {
                                    kind: 'Field',
                                    name: { kind: 'Name', value: 'shortName' },
                                  },
                                  {
                                    kind: 'Field',
                                    name: {
                                      kind: 'Name',
                                      value: 'homePrimaryColor',
                                    },
                                  },
                                ],
                              },
                            },
                          ],
                        },
                      },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<GetMyLiveGamesQuery, GetMyLiveGamesQueryVariables>;
export const GetPlayerCareerStatsDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'query',
      name: { kind: 'Name', value: 'GetPlayerCareerStats' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'playerId' },
          },
          type: {
            kind: 'NonNullType',
            type: { kind: 'NamedType', name: { kind: 'Name', value: 'ID' } },
          },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'playerCareerStats' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'playerId' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'playerId' },
                },
              },
            ],
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'playerId' } },
                { kind: 'Field', name: { kind: 'Name', value: 'playerName' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'totalGamesPlayed' },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'totalGoals' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'totalAssists' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'totalUnassistedGoals' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'totalPlayTimeSeconds' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'teamStats' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'teamId' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'teamName' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'gamesPlayed' },
                      },
                      { kind: 'Field', name: { kind: 'Name', value: 'goals' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'assists' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'unassistedGoals' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'totalPlayTimeSeconds' },
                      },
                    ],
                  },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'gameHistory' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'gameId' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'gameTeamId' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'gameDate' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'teamId' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'teamName' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'opponentName' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'teamScore' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'opponentScore' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'result' },
                      },
                      { kind: 'Field', name: { kind: 'Name', value: 'goals' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'assists' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'unassistedGoals' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'totalPlayTimeSeconds' },
                      },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<
  GetPlayerCareerStatsQuery,
  GetPlayerCareerStatsQueryVariables
>;
export const GetTeamStatsDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'query',
      name: { kind: 'Name', value: 'GetTeamStats' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'input' },
          },
          type: {
            kind: 'NonNullType',
            type: {
              kind: 'NamedType',
              name: { kind: 'Name', value: 'TeamStatsInput' },
            },
          },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'teamStats' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'input' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'input' },
                },
              },
            ],
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'teamId' } },
                { kind: 'Field', name: { kind: 'Name', value: 'teamName' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'aggregateStats' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'gamesPlayed' },
                      },
                      { kind: 'Field', name: { kind: 'Name', value: 'wins' } },
                      { kind: 'Field', name: { kind: 'Name', value: 'draws' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'losses' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'winRate' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'goalsFor' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'goalsAgainst' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'goalDifference' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'totalAssists' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'topScoringSquad' },
                      },
                      {
                        kind: 'Field',
                        name: {
                          kind: 'Name',
                          value: 'topScoringSquadGoalsFor',
                        },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'topDefensiveSquad' },
                      },
                      {
                        kind: 'Field',
                        name: {
                          kind: 'Name',
                          value: 'topDefensiveSquadGoalsAgainst',
                        },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'topScoringSquads' },
                        selectionSet: {
                          kind: 'SelectionSet',
                          selections: [
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'squad' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'goalsFor' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'goalsAgainst' },
                            },
                          ],
                        },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'topDefensiveSquads' },
                        selectionSet: {
                          kind: 'SelectionSet',
                          selections: [
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'squad' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'goalsFor' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'goalsAgainst' },
                            },
                          ],
                        },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'topComboPlayers' },
                        selectionSet: {
                          kind: 'SelectionSet',
                          selections: [
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'player1' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'player2' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'goals' },
                            },
                          ],
                        },
                      },
                    ],
                  },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'playerStats' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'playerId' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'playerName' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'externalPlayerName' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'externalPlayerNumber' },
                      },
                      { kind: 'Field', name: { kind: 'Name', value: 'goals' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'unassistedGoals' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'assists' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'ownGoals' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'totalMinutes' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'totalSeconds' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'totalPlayTimeSeconds' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'gamesPlayed' },
                      },
                    ],
                  },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'gameBreakdown' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'gameId' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'gameTeamId' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'gameName' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'gameDate' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'gameStatus' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'opponentName' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'teamScore' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'opponentScore' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'result' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'totalGoals' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'totalAssists' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'playerStats' },
                        selectionSet: {
                          kind: 'SelectionSet',
                          selections: [
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'playerId' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'playerName' },
                            },
                            {
                              kind: 'Field',
                              name: {
                                kind: 'Name',
                                value: 'externalPlayerName',
                              },
                            },
                            {
                              kind: 'Field',
                              name: {
                                kind: 'Name',
                                value: 'externalPlayerNumber',
                              },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'goals' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'unassistedGoals' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'assists' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'ownGoals' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'totalMinutes' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'totalSeconds' },
                            },
                            {
                              kind: 'Field',
                              name: {
                                kind: 'Name',
                                value: 'totalPlayTimeSeconds',
                              },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'gamesPlayed' },
                            },
                          ],
                        },
                      },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<GetTeamStatsQuery, GetTeamStatsQueryVariables>;
export const GetGameTeamStatsDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'query',
      name: { kind: 'Name', value: 'GetGameTeamStats' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'gameTeamId' },
          },
          type: {
            kind: 'NonNullType',
            type: { kind: 'NamedType', name: { kind: 'Name', value: 'ID' } },
          },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'gameTeamStats' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'gameTeamId' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'gameTeamId' },
                },
              },
            ],
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'gameId' } },
                { kind: 'Field', name: { kind: 'Name', value: 'gameTeamId' } },
                { kind: 'Field', name: { kind: 'Name', value: 'gameName' } },
                { kind: 'Field', name: { kind: 'Name', value: 'gameDate' } },
                { kind: 'Field', name: { kind: 'Name', value: 'gameStatus' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'opponentName' },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'teamScore' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'opponentScore' },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'result' } },
                { kind: 'Field', name: { kind: 'Name', value: 'totalGoals' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'totalAssists' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'playerStats' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'playerId' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'playerName' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'externalPlayerName' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'externalPlayerNumber' },
                      },
                      { kind: 'Field', name: { kind: 'Name', value: 'goals' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'unassistedGoals' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'assists' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'ownGoals' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'totalMinutes' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'totalSeconds' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'totalPlayTimeSeconds' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'gamesPlayed' },
                      },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<
  GetGameTeamStatsQuery,
  GetGameTeamStatsQueryVariables
>;
export const GetTeamsDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'query',
      name: { kind: 'Name', value: 'GetTeams' },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'teams' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                { kind: 'Field', name: { kind: 'Name', value: 'shortName' } },
                { kind: 'Field', name: { kind: 'Name', value: 'description' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'homePrimaryColor' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'homeSecondaryColor' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'awayPrimaryColor' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'awaySecondaryColor' },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'logoUrl' } },
                { kind: 'Field', name: { kind: 'Name', value: 'isActive' } },
                { kind: 'Field', name: { kind: 'Name', value: 'isManaged' } },
                { kind: 'Field', name: { kind: 'Name', value: 'sourceType' } },
                { kind: 'Field', name: { kind: 'Name', value: 'createdAt' } },
                { kind: 'Field', name: { kind: 'Name', value: 'updatedAt' } },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<GetTeamsQuery, GetTeamsQueryVariables>;
export const GetTeamByIdDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'query',
      name: { kind: 'Name', value: 'GetTeamById' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: { kind: 'Variable', name: { kind: 'Name', value: 'id' } },
          type: {
            kind: 'NonNullType',
            type: { kind: 'NamedType', name: { kind: 'Name', value: 'ID' } },
          },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'team' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'id' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'id' },
                },
              },
            ],
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                { kind: 'Field', name: { kind: 'Name', value: 'shortName' } },
                { kind: 'Field', name: { kind: 'Name', value: 'description' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'homePrimaryColor' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'homeSecondaryColor' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'awayPrimaryColor' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'awaySecondaryColor' },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'logoUrl' } },
                { kind: 'Field', name: { kind: 'Name', value: 'isActive' } },
                { kind: 'Field', name: { kind: 'Name', value: 'isManaged' } },
                { kind: 'Field', name: { kind: 'Name', value: 'sourceType' } },
                { kind: 'Field', name: { kind: 'Name', value: 'createdAt' } },
                { kind: 'Field', name: { kind: 'Name', value: 'updatedAt' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'owner' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'user' },
                        selectionSet: {
                          kind: 'SelectionSet',
                          selections: [
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'id' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'firstName' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'lastName' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'email' },
                            },
                          ],
                        },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'roles' },
                        selectionSet: {
                          kind: 'SelectionSet',
                          selections: [
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'role' },
                            },
                          ],
                        },
                      },
                    ],
                  },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'playersWithJersey' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'position' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'jersey' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'depthRank' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'isActive' },
                      },
                    ],
                  },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'roster' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      { kind: 'Field', name: { kind: 'Name', value: 'role' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'jerseyNumber' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'primaryPosition' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'teamMember' },
                        selectionSet: {
                          kind: 'SelectionSet',
                          selections: [
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'id' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'isActive' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'joinedDate' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'leftDate' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'user' },
                              selectionSet: {
                                kind: 'SelectionSet',
                                selections: [
                                  {
                                    kind: 'Field',
                                    name: { kind: 'Name', value: 'id' },
                                  },
                                  {
                                    kind: 'Field',
                                    name: { kind: 'Name', value: 'firstName' },
                                  },
                                  {
                                    kind: 'Field',
                                    name: { kind: 'Name', value: 'lastName' },
                                  },
                                  {
                                    kind: 'Field',
                                    name: { kind: 'Name', value: 'email' },
                                  },
                                ],
                              },
                            },
                          ],
                        },
                      },
                    ],
                  },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'teamConfiguration' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'defaultFormation' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'defaultGameDuration' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'defaultPlayerCount' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'statsFeatures' },
                        selectionSet: {
                          kind: 'SelectionSet',
                          selections: [
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'trackGoals' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'trackScorer' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'trackAssists' },
                            },
                            {
                              kind: 'Field',
                              name: {
                                kind: 'Name',
                                value: 'trackSubstitutions',
                              },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'trackPositions' },
                            },
                          ],
                        },
                      },
                      {
                        kind: 'Field',
                        name: {
                          kind: 'Name',
                          value: 'playerNameDisplayFormat',
                        },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'showJerseyNumber' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'jerseyNumberPosition' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'defaultGameFormat' },
                        selectionSet: {
                          kind: 'SelectionSet',
                          selections: [
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'id' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'name' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'playersPerTeam' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'durationMinutes' },
                            },
                          ],
                        },
                      },
                    ],
                  },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'games' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'teamType' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'finalScore' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'formation' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'game' },
                        selectionSet: {
                          kind: 'SelectionSet',
                          selections: [
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'id' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'name' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'status' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'scheduledStart' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'createdAt' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'teams' },
                              selectionSet: {
                                kind: 'SelectionSet',
                                selections: [
                                  {
                                    kind: 'Field',
                                    name: { kind: 'Name', value: 'id' },
                                  },
                                  {
                                    kind: 'Field',
                                    name: { kind: 'Name', value: 'teamType' },
                                  },
                                  {
                                    kind: 'Field',
                                    name: { kind: 'Name', value: 'team' },
                                    selectionSet: {
                                      kind: 'SelectionSet',
                                      selections: [
                                        {
                                          kind: 'Field',
                                          name: { kind: 'Name', value: 'id' },
                                        },
                                        {
                                          kind: 'Field',
                                          name: { kind: 'Name', value: 'name' },
                                        },
                                        {
                                          kind: 'Field',
                                          name: {
                                            kind: 'Name',
                                            value: 'shortName',
                                          },
                                        },
                                      ],
                                    },
                                  },
                                ],
                              },
                            },
                          ],
                        },
                      },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<GetTeamByIdQuery, GetTeamByIdQueryVariables>;
export const CreateTeamDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'mutation',
      name: { kind: 'Name', value: 'CreateTeam' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'createTeamInput' },
          },
          type: {
            kind: 'NonNullType',
            type: {
              kind: 'NamedType',
              name: { kind: 'Name', value: 'CreateTeamInput' },
            },
          },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'createTeam' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'createTeamInput' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'createTeamInput' },
                },
              },
            ],
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                { kind: 'Field', name: { kind: 'Name', value: 'shortName' } },
                { kind: 'Field', name: { kind: 'Name', value: 'description' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'homePrimaryColor' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'homeSecondaryColor' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'awayPrimaryColor' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'awaySecondaryColor' },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'logoUrl' } },
                { kind: 'Field', name: { kind: 'Name', value: 'isActive' } },
                { kind: 'Field', name: { kind: 'Name', value: 'isManaged' } },
                { kind: 'Field', name: { kind: 'Name', value: 'sourceType' } },
                { kind: 'Field', name: { kind: 'Name', value: 'createdById' } },
                { kind: 'Field', name: { kind: 'Name', value: 'createdAt' } },
                { kind: 'Field', name: { kind: 'Name', value: 'updatedAt' } },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<CreateTeamMutation, CreateTeamMutationVariables>;
export const UpdateTeamDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'mutation',
      name: { kind: 'Name', value: 'UpdateTeam' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: { kind: 'Variable', name: { kind: 'Name', value: 'id' } },
          type: {
            kind: 'NonNullType',
            type: { kind: 'NamedType', name: { kind: 'Name', value: 'ID' } },
          },
        },
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'updateTeamInput' },
          },
          type: {
            kind: 'NonNullType',
            type: {
              kind: 'NamedType',
              name: { kind: 'Name', value: 'UpdateTeamInput' },
            },
          },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'updateTeam' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'id' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'id' },
                },
              },
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'updateTeamInput' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'updateTeamInput' },
                },
              },
            ],
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                { kind: 'Field', name: { kind: 'Name', value: 'shortName' } },
                { kind: 'Field', name: { kind: 'Name', value: 'description' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'homePrimaryColor' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'homeSecondaryColor' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'awayPrimaryColor' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'awaySecondaryColor' },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'logoUrl' } },
                { kind: 'Field', name: { kind: 'Name', value: 'isActive' } },
                { kind: 'Field', name: { kind: 'Name', value: 'isManaged' } },
                { kind: 'Field', name: { kind: 'Name', value: 'createdAt' } },
                { kind: 'Field', name: { kind: 'Name', value: 'updatedAt' } },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<UpdateTeamMutation, UpdateTeamMutationVariables>;
export const UpdateTeamConfigurationDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'mutation',
      name: { kind: 'Name', value: 'UpdateTeamConfiguration' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'teamId' },
          },
          type: {
            kind: 'NonNullType',
            type: { kind: 'NamedType', name: { kind: 'Name', value: 'ID' } },
          },
        },
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'input' },
          },
          type: {
            kind: 'NonNullType',
            type: {
              kind: 'NamedType',
              name: { kind: 'Name', value: 'UpdateTeamConfigurationInput' },
            },
          },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'updateTeamConfiguration' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'teamId' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'teamId' },
                },
              },
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'input' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'input' },
                },
              },
            ],
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'teamId' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'defaultFormation' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'defaultGameDuration' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'defaultPlayerCount' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'statsFeatures' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'trackGoals' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'trackScorer' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'trackAssists' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'trackSubstitutions' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'trackPositions' },
                      },
                    ],
                  },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'playerNameDisplayFormat' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'showJerseyNumber' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'jerseyNumberPosition' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'defaultGameFormat' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'playersPerTeam' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'durationMinutes' },
                      },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<
  UpdateTeamConfigurationMutation,
  UpdateTeamConfigurationMutationVariables
>;
export const CreateUnmanagedTeamDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'mutation',
      name: { kind: 'Name', value: 'CreateUnmanagedTeam' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: { kind: 'Variable', name: { kind: 'Name', value: 'name' } },
          type: {
            kind: 'NonNullType',
            type: {
              kind: 'NamedType',
              name: { kind: 'Name', value: 'String' },
            },
          },
        },
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'shortName' },
          },
          type: { kind: 'NamedType', name: { kind: 'Name', value: 'String' } },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'createUnmanagedTeam' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'name' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'name' },
                },
              },
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'shortName' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'shortName' },
                },
              },
            ],
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                { kind: 'Field', name: { kind: 'Name', value: 'shortName' } },
                { kind: 'Field', name: { kind: 'Name', value: 'isManaged' } },
                { kind: 'Field', name: { kind: 'Name', value: 'sourceType' } },
                { kind: 'Field', name: { kind: 'Name', value: 'createdAt' } },
                { kind: 'Field', name: { kind: 'Name', value: 'updatedAt' } },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<
  CreateUnmanagedTeamMutation,
  CreateUnmanagedTeamMutationVariables
>;
export const FindOrCreateUnmanagedTeamDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'mutation',
      name: { kind: 'Name', value: 'FindOrCreateUnmanagedTeam' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: { kind: 'Variable', name: { kind: 'Name', value: 'name' } },
          type: {
            kind: 'NonNullType',
            type: {
              kind: 'NamedType',
              name: { kind: 'Name', value: 'String' },
            },
          },
        },
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'shortName' },
          },
          type: { kind: 'NamedType', name: { kind: 'Name', value: 'String' } },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'findOrCreateUnmanagedTeam' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'name' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'name' },
                },
              },
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'shortName' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'shortName' },
                },
              },
            ],
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                { kind: 'Field', name: { kind: 'Name', value: 'shortName' } },
                { kind: 'Field', name: { kind: 'Name', value: 'isManaged' } },
                { kind: 'Field', name: { kind: 'Name', value: 'sourceType' } },
                { kind: 'Field', name: { kind: 'Name', value: 'createdAt' } },
                { kind: 'Field', name: { kind: 'Name', value: 'updatedAt' } },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<
  FindOrCreateUnmanagedTeamMutation,
  FindOrCreateUnmanagedTeamMutationVariables
>;
export const GetManagedTeamsDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'query',
      name: { kind: 'Name', value: 'GetManagedTeams' },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'managedTeams' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                { kind: 'Field', name: { kind: 'Name', value: 'shortName' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'homePrimaryColor' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'homeSecondaryColor' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'awayPrimaryColor' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'awaySecondaryColor' },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'logoUrl' } },
                { kind: 'Field', name: { kind: 'Name', value: 'isActive' } },
                { kind: 'Field', name: { kind: 'Name', value: 'isManaged' } },
                { kind: 'Field', name: { kind: 'Name', value: 'sourceType' } },
                { kind: 'Field', name: { kind: 'Name', value: 'createdAt' } },
                { kind: 'Field', name: { kind: 'Name', value: 'updatedAt' } },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<
  GetManagedTeamsQuery,
  GetManagedTeamsQueryVariables
>;
export const GetUnmanagedTeamsDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'query',
      name: { kind: 'Name', value: 'GetUnmanagedTeams' },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'unmanagedTeams' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                { kind: 'Field', name: { kind: 'Name', value: 'shortName' } },
                { kind: 'Field', name: { kind: 'Name', value: 'isManaged' } },
                { kind: 'Field', name: { kind: 'Name', value: 'sourceType' } },
                { kind: 'Field', name: { kind: 'Name', value: 'createdAt' } },
                { kind: 'Field', name: { kind: 'Name', value: 'updatedAt' } },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<
  GetUnmanagedTeamsQuery,
  GetUnmanagedTeamsQueryVariables
>;
export const GetTeamsByManagedStatusDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'query',
      name: { kind: 'Name', value: 'GetTeamsByManagedStatus' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'isManaged' },
          },
          type: {
            kind: 'NonNullType',
            type: {
              kind: 'NamedType',
              name: { kind: 'Name', value: 'Boolean' },
            },
          },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'teamsByManagedStatus' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'isManaged' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'isManaged' },
                },
              },
            ],
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                { kind: 'Field', name: { kind: 'Name', value: 'shortName' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'homePrimaryColor' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'homeSecondaryColor' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'awayPrimaryColor' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'awaySecondaryColor' },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'logoUrl' } },
                { kind: 'Field', name: { kind: 'Name', value: 'isActive' } },
                { kind: 'Field', name: { kind: 'Name', value: 'isManaged' } },
                { kind: 'Field', name: { kind: 'Name', value: 'sourceType' } },
                { kind: 'Field', name: { kind: 'Name', value: 'createdAt' } },
                { kind: 'Field', name: { kind: 'Name', value: 'updatedAt' } },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<
  GetTeamsByManagedStatusQuery,
  GetTeamsByManagedStatusQueryVariables
>;
export const GetMyTeamsDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'query',
      name: { kind: 'Name', value: 'GetMyTeams' },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'myTeams' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                { kind: 'Field', name: { kind: 'Name', value: 'shortName' } },
                { kind: 'Field', name: { kind: 'Name', value: 'description' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'homePrimaryColor' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'homeSecondaryColor' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'awayPrimaryColor' },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'awaySecondaryColor' },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'logoUrl' } },
                { kind: 'Field', name: { kind: 'Name', value: 'isActive' } },
                { kind: 'Field', name: { kind: 'Name', value: 'isManaged' } },
                { kind: 'Field', name: { kind: 'Name', value: 'sourceType' } },
                { kind: 'Field', name: { kind: 'Name', value: 'createdById' } },
                { kind: 'Field', name: { kind: 'Name', value: 'createdAt' } },
                { kind: 'Field', name: { kind: 'Name', value: 'updatedAt' } },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<GetMyTeamsQuery, GetMyTeamsQueryVariables>;
export const GetAllUsersDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'query',
      name: { kind: 'Name', value: 'GetAllUsers' },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'users' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'firstName' } },
                { kind: 'Field', name: { kind: 'Name', value: 'lastName' } },
                { kind: 'Field', name: { kind: 'Name', value: 'email' } },
                { kind: 'Field', name: { kind: 'Name', value: 'dateOfBirth' } },
                { kind: 'Field', name: { kind: 'Name', value: 'phone' } },
                { kind: 'Field', name: { kind: 'Name', value: 'isActive' } },
                { kind: 'Field', name: { kind: 'Name', value: 'createdAt' } },
                { kind: 'Field', name: { kind: 'Name', value: 'updatedAt' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'teams' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'shortName' },
                      },
                    ],
                  },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'teamMemberships' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'isActive' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'joinedDate' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'leftDate' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'team' },
                        selectionSet: {
                          kind: 'SelectionSet',
                          selections: [
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'id' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'name' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'shortName' },
                            },
                          ],
                        },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'roles' },
                        selectionSet: {
                          kind: 'SelectionSet',
                          selections: [
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'id' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'role' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'jerseyNumber' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'primaryPosition' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'coachTitle' },
                            },
                          ],
                        },
                      },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<GetAllUsersQuery, GetAllUsersQueryVariables>;
export const GetUsersByTeamDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'query',
      name: { kind: 'Name', value: 'GetUsersByTeam' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'teamId' },
          },
          type: {
            kind: 'NonNullType',
            type: { kind: 'NamedType', name: { kind: 'Name', value: 'ID' } },
          },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'usersByTeam' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'teamId' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'teamId' },
                },
              },
            ],
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'firstName' } },
                { kind: 'Field', name: { kind: 'Name', value: 'lastName' } },
                { kind: 'Field', name: { kind: 'Name', value: 'email' } },
                { kind: 'Field', name: { kind: 'Name', value: 'phone' } },
                { kind: 'Field', name: { kind: 'Name', value: 'isActive' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'teamMemberships' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'isActive' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'joinedDate' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'team' },
                        selectionSet: {
                          kind: 'SelectionSet',
                          selections: [
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'id' },
                            },
                          ],
                        },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'roles' },
                        selectionSet: {
                          kind: 'SelectionSet',
                          selections: [
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'id' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'role' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'jerseyNumber' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'primaryPosition' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'coachTitle' },
                            },
                          ],
                        },
                      },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<GetUsersByTeamQuery, GetUsersByTeamQueryVariables>;
export const SearchUsersByNameDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'query',
      name: { kind: 'Name', value: 'SearchUsersByName' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: { kind: 'Variable', name: { kind: 'Name', value: 'name' } },
          type: {
            kind: 'NonNullType',
            type: {
              kind: 'NamedType',
              name: { kind: 'Name', value: 'String' },
            },
          },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'usersByName' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'name' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'name' },
                },
              },
            ],
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'firstName' } },
                { kind: 'Field', name: { kind: 'Name', value: 'lastName' } },
                { kind: 'Field', name: { kind: 'Name', value: 'email' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'teamMemberships' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'team' },
                        selectionSet: {
                          kind: 'SelectionSet',
                          selections: [
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'id' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'name' },
                            },
                          ],
                        },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'roles' },
                        selectionSet: {
                          kind: 'SelectionSet',
                          selections: [
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'role' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'primaryPosition' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'coachTitle' },
                            },
                          ],
                        },
                      },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<
  SearchUsersByNameQuery,
  SearchUsersByNameQueryVariables
>;
export const GetUsersCompleteDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'query',
      name: { kind: 'Name', value: 'GetUsersComplete' },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'players' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'firstName' } },
                { kind: 'Field', name: { kind: 'Name', value: 'lastName' } },
                { kind: 'Field', name: { kind: 'Name', value: 'email' } },
                { kind: 'Field', name: { kind: 'Name', value: 'dateOfBirth' } },
                { kind: 'Field', name: { kind: 'Name', value: 'phone' } },
                { kind: 'Field', name: { kind: 'Name', value: 'isActive' } },
                { kind: 'Field', name: { kind: 'Name', value: 'createdAt' } },
                { kind: 'Field', name: { kind: 'Name', value: 'updatedAt' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'teams' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'shortName' },
                      },
                    ],
                  },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'teamMemberships' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'isActive' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'joinedDate' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'leftDate' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'team' },
                        selectionSet: {
                          kind: 'SelectionSet',
                          selections: [
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'id' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'name' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'shortName' },
                            },
                          ],
                        },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'roles' },
                        selectionSet: {
                          kind: 'SelectionSet',
                          selections: [
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'id' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'role' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'jerseyNumber' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'primaryPosition' },
                            },
                          ],
                        },
                      },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<
  GetUsersCompleteQuery,
  GetUsersCompleteQueryVariables
>;
export const GetPlayersByTeamDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'query',
      name: { kind: 'Name', value: 'GetPlayersByTeam' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'teamId' },
          },
          type: {
            kind: 'NonNullType',
            type: { kind: 'NamedType', name: { kind: 'Name', value: 'ID' } },
          },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'playersByTeam' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'teamId' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'teamId' },
                },
              },
            ],
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'firstName' } },
                { kind: 'Field', name: { kind: 'Name', value: 'lastName' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'teamMemberships' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'isActive' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'joinedDate' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'roles' },
                        selectionSet: {
                          kind: 'SelectionSet',
                          selections: [
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'id' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'role' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'jerseyNumber' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'primaryPosition' },
                            },
                          ],
                        },
                      },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<
  GetPlayersByTeamQuery,
  GetPlayersByTeamQueryVariables
>;
export const GetPlayersByPositionDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'query',
      name: { kind: 'Name', value: 'GetPlayersByPosition' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'position' },
          },
          type: {
            kind: 'NonNullType',
            type: {
              kind: 'NamedType',
              name: { kind: 'Name', value: 'String' },
            },
          },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'playersByPosition' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'position' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'position' },
                },
              },
            ],
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'firstName' } },
                { kind: 'Field', name: { kind: 'Name', value: 'lastName' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'teamMemberships' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'roles' },
                        selectionSet: {
                          kind: 'SelectionSet',
                          selections: [
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'id' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'role' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'jerseyNumber' },
                            },
                          ],
                        },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'team' },
                        selectionSet: {
                          kind: 'SelectionSet',
                          selections: [
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'name' },
                            },
                          ],
                        },
                      },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<
  GetPlayersByPositionQuery,
  GetPlayersByPositionQueryVariables
>;
export const SearchPlayersByNameDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'query',
      name: { kind: 'Name', value: 'SearchPlayersByName' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: { kind: 'Variable', name: { kind: 'Name', value: 'name' } },
          type: {
            kind: 'NonNullType',
            type: {
              kind: 'NamedType',
              name: { kind: 'Name', value: 'String' },
            },
          },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'playersByName' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'name' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'name' },
                },
              },
            ],
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'firstName' } },
                { kind: 'Field', name: { kind: 'Name', value: 'lastName' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'teamMemberships' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'team' },
                        selectionSet: {
                          kind: 'SelectionSet',
                          selections: [
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'name' },
                            },
                          ],
                        },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'roles' },
                        selectionSet: {
                          kind: 'SelectionSet',
                          selections: [
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'role' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'primaryPosition' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'jerseyNumber' },
                            },
                          ],
                        },
                      },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<
  SearchPlayersByNameQuery,
  SearchPlayersByNameQueryVariables
>;
export const GetCoachesDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'query',
      name: { kind: 'Name', value: 'GetCoaches' },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'coaches' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'firstName' } },
                { kind: 'Field', name: { kind: 'Name', value: 'lastName' } },
                { kind: 'Field', name: { kind: 'Name', value: 'email' } },
                { kind: 'Field', name: { kind: 'Name', value: 'dateOfBirth' } },
                { kind: 'Field', name: { kind: 'Name', value: 'phone' } },
                { kind: 'Field', name: { kind: 'Name', value: 'isActive' } },
                { kind: 'Field', name: { kind: 'Name', value: 'createdAt' } },
                { kind: 'Field', name: { kind: 'Name', value: 'updatedAt' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'teams' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'shortName' },
                      },
                    ],
                  },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'teamMemberships' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'isActive' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'joinedDate' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'leftDate' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'team' },
                        selectionSet: {
                          kind: 'SelectionSet',
                          selections: [
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'id' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'name' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'shortName' },
                            },
                          ],
                        },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'roles' },
                        selectionSet: {
                          kind: 'SelectionSet',
                          selections: [
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'id' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'role' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'coachTitle' },
                            },
                          ],
                        },
                      },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<GetCoachesQuery, GetCoachesQueryVariables>;
export const GetCoachesByTeamDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'query',
      name: { kind: 'Name', value: 'GetCoachesByTeam' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'teamId' },
          },
          type: {
            kind: 'NonNullType',
            type: { kind: 'NamedType', name: { kind: 'Name', value: 'ID' } },
          },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'coachesByTeam' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'teamId' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'teamId' },
                },
              },
            ],
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'firstName' } },
                { kind: 'Field', name: { kind: 'Name', value: 'lastName' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'teamMemberships' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'isActive' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'joinedDate' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'roles' },
                        selectionSet: {
                          kind: 'SelectionSet',
                          selections: [
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'id' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'role' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'coachTitle' },
                            },
                          ],
                        },
                      },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<
  GetCoachesByTeamQuery,
  GetCoachesByTeamQueryVariables
>;
export const GetCoachesByRoleDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'query',
      name: { kind: 'Name', value: 'GetCoachesByRole' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: { kind: 'Variable', name: { kind: 'Name', value: 'role' } },
          type: {
            kind: 'NonNullType',
            type: {
              kind: 'NamedType',
              name: { kind: 'Name', value: 'String' },
            },
          },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'coachesByRole' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'role' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'role' },
                },
              },
            ],
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'firstName' } },
                { kind: 'Field', name: { kind: 'Name', value: 'lastName' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'teamMemberships' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'joinedDate' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'team' },
                        selectionSet: {
                          kind: 'SelectionSet',
                          selections: [
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'name' },
                            },
                          ],
                        },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'roles' },
                        selectionSet: {
                          kind: 'SelectionSet',
                          selections: [
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'role' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'coachTitle' },
                            },
                          ],
                        },
                      },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<
  GetCoachesByRoleQuery,
  GetCoachesByRoleQueryVariables
>;
export const SearchCoachesByNameDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'query',
      name: { kind: 'Name', value: 'SearchCoachesByName' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: { kind: 'Variable', name: { kind: 'Name', value: 'name' } },
          type: {
            kind: 'NonNullType',
            type: {
              kind: 'NamedType',
              name: { kind: 'Name', value: 'String' },
            },
          },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'coachesByName' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'name' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'name' },
                },
              },
            ],
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'firstName' } },
                { kind: 'Field', name: { kind: 'Name', value: 'lastName' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'teamMemberships' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'team' },
                        selectionSet: {
                          kind: 'SelectionSet',
                          selections: [
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'name' },
                            },
                          ],
                        },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'roles' },
                        selectionSet: {
                          kind: 'SelectionSet',
                          selections: [
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'role' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'coachTitle' },
                            },
                          ],
                        },
                      },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<
  SearchCoachesByNameQuery,
  SearchCoachesByNameQueryVariables
>;
export const GetUserByIdDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'query',
      name: { kind: 'Name', value: 'GetUserById' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: { kind: 'Variable', name: { kind: 'Name', value: 'id' } },
          type: {
            kind: 'NonNullType',
            type: { kind: 'NamedType', name: { kind: 'Name', value: 'ID' } },
          },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'user' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'id' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'id' },
                },
              },
            ],
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'firstName' } },
                { kind: 'Field', name: { kind: 'Name', value: 'lastName' } },
                { kind: 'Field', name: { kind: 'Name', value: 'email' } },
                { kind: 'Field', name: { kind: 'Name', value: 'dateOfBirth' } },
                { kind: 'Field', name: { kind: 'Name', value: 'phone' } },
                { kind: 'Field', name: { kind: 'Name', value: 'isActive' } },
                { kind: 'Field', name: { kind: 'Name', value: 'createdAt' } },
                { kind: 'Field', name: { kind: 'Name', value: 'updatedAt' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'teams' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'shortName' },
                      },
                    ],
                  },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'teamMemberships' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'isActive' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'joinedDate' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'leftDate' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'team' },
                        selectionSet: {
                          kind: 'SelectionSet',
                          selections: [
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'id' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'name' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'shortName' },
                            },
                          ],
                        },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'roles' },
                        selectionSet: {
                          kind: 'SelectionSet',
                          selections: [
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'id' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'role' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'jerseyNumber' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'primaryPosition' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'coachTitle' },
                            },
                          ],
                        },
                      },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<GetUserByIdQuery, GetUserByIdQueryVariables>;
export const CreateUserDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'mutation',
      name: { kind: 'Name', value: 'CreateUser' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'createUserInput' },
          },
          type: {
            kind: 'NonNullType',
            type: {
              kind: 'NamedType',
              name: { kind: 'Name', value: 'CreateUserInput' },
            },
          },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'createUser' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'createUserInput' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'createUserInput' },
                },
              },
            ],
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'firstName' } },
                { kind: 'Field', name: { kind: 'Name', value: 'lastName' } },
                { kind: 'Field', name: { kind: 'Name', value: 'email' } },
                { kind: 'Field', name: { kind: 'Name', value: 'dateOfBirth' } },
                { kind: 'Field', name: { kind: 'Name', value: 'phone' } },
                { kind: 'Field', name: { kind: 'Name', value: 'isActive' } },
                { kind: 'Field', name: { kind: 'Name', value: 'createdAt' } },
                { kind: 'Field', name: { kind: 'Name', value: 'updatedAt' } },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<CreateUserMutation, CreateUserMutationVariables>;
export const UpdateUserDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'mutation',
      name: { kind: 'Name', value: 'UpdateUser' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: { kind: 'Variable', name: { kind: 'Name', value: 'id' } },
          type: {
            kind: 'NonNullType',
            type: { kind: 'NamedType', name: { kind: 'Name', value: 'ID' } },
          },
        },
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'updateUserInput' },
          },
          type: {
            kind: 'NonNullType',
            type: {
              kind: 'NamedType',
              name: { kind: 'Name', value: 'UpdateUserInput' },
            },
          },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'updateUser' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'id' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'id' },
                },
              },
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'updateUserInput' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'updateUserInput' },
                },
              },
            ],
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'firstName' } },
                { kind: 'Field', name: { kind: 'Name', value: 'lastName' } },
                { kind: 'Field', name: { kind: 'Name', value: 'email' } },
                { kind: 'Field', name: { kind: 'Name', value: 'dateOfBirth' } },
                { kind: 'Field', name: { kind: 'Name', value: 'phone' } },
                { kind: 'Field', name: { kind: 'Name', value: 'isActive' } },
                { kind: 'Field', name: { kind: 'Name', value: 'updatedAt' } },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<UpdateUserMutation, UpdateUserMutationVariables>;
export const RemoveUserDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'mutation',
      name: { kind: 'Name', value: 'RemoveUser' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: { kind: 'Variable', name: { kind: 'Name', value: 'id' } },
          type: {
            kind: 'NonNullType',
            type: { kind: 'NamedType', name: { kind: 'Name', value: 'ID' } },
          },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'removeUser' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'id' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'id' },
                },
              },
            ],
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<RemoveUserMutation, RemoveUserMutationVariables>;
export const AddPlayerToTeamDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'mutation',
      name: { kind: 'Name', value: 'AddPlayerToTeam' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'addPlayerToTeamInput' },
          },
          type: {
            kind: 'NonNullType',
            type: {
              kind: 'NamedType',
              name: { kind: 'Name', value: 'AddPlayerToTeamInput' },
            },
          },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'addPlayerToTeam' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'addPlayerToTeamInput' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'addPlayerToTeamInput' },
                },
              },
            ],
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'name' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'teamMembers' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'user' },
                        selectionSet: {
                          kind: 'SelectionSet',
                          selections: [
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'id' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'firstName' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'lastName' },
                            },
                          ],
                        },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'roles' },
                        selectionSet: {
                          kind: 'SelectionSet',
                          selections: [
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'role' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'jerseyNumber' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'primaryPosition' },
                            },
                          ],
                        },
                      },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<
  AddPlayerToTeamMutation,
  AddPlayerToTeamMutationVariables
>;
export const RemovePlayerFromTeamDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'mutation',
      name: { kind: 'Name', value: 'RemovePlayerFromTeam' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'teamId' },
          },
          type: {
            kind: 'NonNullType',
            type: { kind: 'NamedType', name: { kind: 'Name', value: 'ID' } },
          },
        },
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'playerId' },
          },
          type: {
            kind: 'NonNullType',
            type: { kind: 'NamedType', name: { kind: 'Name', value: 'ID' } },
          },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'removePlayerFromTeam' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'teamId' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'teamId' },
                },
              },
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'playerId' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'playerId' },
                },
              },
            ],
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'name' } },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<
  RemovePlayerFromTeamMutation,
  RemovePlayerFromTeamMutationVariables
>;
export const AddCoachToTeamDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'mutation',
      name: { kind: 'Name', value: 'AddCoachToTeam' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'userId' },
          },
          type: {
            kind: 'NonNullType',
            type: { kind: 'NamedType', name: { kind: 'Name', value: 'ID' } },
          },
        },
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'teamId' },
          },
          type: {
            kind: 'NonNullType',
            type: { kind: 'NamedType', name: { kind: 'Name', value: 'ID' } },
          },
        },
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'coachTitle' },
          },
          type: {
            kind: 'NonNullType',
            type: {
              kind: 'NamedType',
              name: { kind: 'Name', value: 'String' },
            },
          },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'addCoachToTeam' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'userId' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'userId' },
                },
              },
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'teamId' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'teamId' },
                },
              },
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'coachTitle' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'coachTitle' },
                },
              },
            ],
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'teamId' } },
                { kind: 'Field', name: { kind: 'Name', value: 'userId' } },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'user' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'firstName' },
                      },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'lastName' },
                      },
                    ],
                  },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'roles' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      { kind: 'Field', name: { kind: 'Name', value: 'role' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'coachTitle' },
                      },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<
  AddCoachToTeamMutation,
  AddCoachToTeamMutationVariables
>;
export const RemoveCoachFromTeamDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'mutation',
      name: { kind: 'Name', value: 'RemoveCoachFromTeam' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'userId' },
          },
          type: {
            kind: 'NonNullType',
            type: { kind: 'NamedType', name: { kind: 'Name', value: 'ID' } },
          },
        },
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'teamId' },
          },
          type: {
            kind: 'NonNullType',
            type: { kind: 'NamedType', name: { kind: 'Name', value: 'ID' } },
          },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'removeCoachFromTeam' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'userId' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'userId' },
                },
              },
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'teamId' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'teamId' },
                },
              },
            ],
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<
  RemoveCoachFromTeamMutation,
  RemoveCoachFromTeamMutationVariables
>;
export const UserUpdatedDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'subscription',
      name: { kind: 'Name', value: 'UserUpdated' },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'userUpdated' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'firstName' } },
                { kind: 'Field', name: { kind: 'Name', value: 'lastName' } },
                { kind: 'Field', name: { kind: 'Name', value: 'email' } },
                { kind: 'Field', name: { kind: 'Name', value: 'isActive' } },
                { kind: 'Field', name: { kind: 'Name', value: 'updatedAt' } },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<
  UserUpdatedSubscription,
  UserUpdatedSubscriptionVariables
>;
export const UserCreatedDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'subscription',
      name: { kind: 'Name', value: 'UserCreated' },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'userCreated' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'firstName' } },
                { kind: 'Field', name: { kind: 'Name', value: 'lastName' } },
                { kind: 'Field', name: { kind: 'Name', value: 'email' } },
                { kind: 'Field', name: { kind: 'Name', value: 'isActive' } },
                { kind: 'Field', name: { kind: 'Name', value: 'createdAt' } },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<
  UserCreatedSubscription,
  UserCreatedSubscriptionVariables
>;
