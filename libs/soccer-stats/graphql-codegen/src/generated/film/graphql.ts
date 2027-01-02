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
export type CalendarProvider = 'PLAYMETRICS' | 'SPORTSENGINE';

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
export type CalendarSyncStatus = 'ERROR' | 'NEVER_SYNCED' | 'SUCCESS';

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
export type GameEventAction =
  | 'CONFLICT_DETECTED'
  | 'CREATED'
  | 'DELETED'
  | 'DUPLICATE_DETECTED'
  | 'UPDATED';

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
export type GameStatus =
  | 'CANCELLED'
  | 'COMPLETED'
  | 'FIRST_HALF'
  | 'HALFTIME'
  | 'IN_PROGRESS'
  | 'SCHEDULED'
  | 'SECOND_HALF';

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
export type JerseyNumberPosition = 'AFTER' | 'BEFORE';

/** Controls visibility of last name to other users */
export type LastNameVisibility = 'PUBLIC' | 'TEAM_ONLY';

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
export type PlayerNameDisplayFormat =
  | 'FIRSTINITIAL_LAST'
  | 'FIRSTINITIAL_LASTINITIAL'
  | 'FIRST_LAST'
  | 'FIRST_LASTINITIAL'
  | 'FIRST_NAME'
  | 'LAST_COMMA_FIRST'
  | 'LAST_NAME';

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

export type Resource = 'cpu' | 'gpu';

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

export type RunState =
  | 'CANCELLED'
  | 'DONE'
  | 'FAILED'
  | 'NEEDS_INPUT'
  | 'QUEUED'
  | 'RUNNING';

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
export type SourceType = 'EXTERNAL' | 'INTERNAL';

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

export type StepState =
  | 'CANCELLED'
  | 'DONE'
  | 'FAILED'
  | 'NEEDS_INPUT'
  | 'READY'
  | 'REUSED'
  | 'RUNNING'
  | 'WAITING';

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
export type SubstitutionReason =
  | 'INJURY'
  | 'LATE_ARRIVAL'
  | 'OTHER'
  | 'RED_CARD'
  | 'TACTICAL';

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
export type TeamRole =
  | 'COACH'
  | 'FAN'
  | 'GUARDIAN'
  | 'GUEST_COACH'
  | 'MANAGER'
  | 'OWNER'
  | 'PLAYER';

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

export type VideoState = 'READY' | 'UPLOADING';

export type FilmQuestionFragment = {
  __typename?: 'Question';
  id: string;
  kind: string;
  message: string;
  pictures: Array<string>;
  details: any;
  proposed?: any | null;
  previous?: any | null;
  answer?: any | null;
  answeredAt?: any | null;
};

export type FilmStepFragment = {
  __typename?: 'RunStep';
  id: string;
  stepId: string;
  label: string;
  description: string;
  needs: Array<string>;
  state: StepState;
  duration?: number | null;
  expectedSeconds?: number | null;
  warnings: Array<string>;
  error?: string | null;
  pictures: Array<string>;
  measurements?: any | null;
  progress?: {
    __typename?: 'StepProgress';
    done: number;
    total?: number | null;
    note: string;
  } | null;
  question?: {
    __typename?: 'Question';
    id: string;
    kind: string;
    message: string;
    pictures: Array<string>;
    details: any;
    proposed?: any | null;
    previous?: any | null;
    answer?: any | null;
    answeredAt?: any | null;
  } | null;
};

export type FilmRunFragment = {
  __typename?: 'Run';
  id: string;
  videoId: string;
  state: RunState;
  createdAt: any;
  startedAt?: any | null;
  finishedAt?: any | null;
  waitingForWorker: boolean;
  steps: Array<{
    __typename?: 'RunStep';
    id: string;
    stepId: string;
    label: string;
    description: string;
    needs: Array<string>;
    state: StepState;
    duration?: number | null;
    expectedSeconds?: number | null;
    warnings: Array<string>;
    error?: string | null;
    pictures: Array<string>;
    measurements?: any | null;
    progress?: {
      __typename?: 'StepProgress';
      done: number;
      total?: number | null;
      note: string;
    } | null;
    question?: {
      __typename?: 'Question';
      id: string;
      kind: string;
      message: string;
      pictures: Array<string>;
      details: any;
      proposed?: any | null;
      previous?: any | null;
      answer?: any | null;
      answeredAt?: any | null;
    } | null;
  }>;
};

export type FilmVideoFragment = {
  __typename?: 'Video';
  id: string;
  gameId: string;
  teamId: string;
  state: VideoState;
  createdAt: any;
  film?: string | null;
  replay?: { __typename?: 'VideoReplay'; info: string } | null;
  files: Array<{ __typename?: 'VideoFile'; size: number; uploaded: boolean }>;
  settings: { __typename?: 'VideoSettings'; version: number; document: any };
  runs: Array<{
    __typename?: 'Run';
    id: string;
    state: RunState;
    createdAt: any;
  }>;
};

export type FilmPageQueryVariables = Exact<{
  gameId: Scalars['ID']['input'];
}>;

export type FilmPageQuery = {
  __typename?: 'Query';
  game: {
    __typename?: 'Game';
    id: string;
    name?: string | null;
    teams?: Array<{
      __typename?: 'GameTeam';
      id: string;
      team: { __typename?: 'Team'; id: string; name: string };
    }> | null;
    videos?: Array<{
      __typename?: 'Video';
      id: string;
      gameId: string;
      teamId: string;
      state: VideoState;
      createdAt: any;
      film?: string | null;
      replay?: { __typename?: 'VideoReplay'; info: string } | null;
      files: Array<{
        __typename?: 'VideoFile';
        size: number;
        uploaded: boolean;
      }>;
      settings: {
        __typename?: 'VideoSettings';
        version: number;
        document: any;
      };
      runs: Array<{
        __typename?: 'Run';
        id: string;
        state: RunState;
        createdAt: any;
      }>;
    }> | null;
  };
  myTeamMemberships: Array<{
    __typename?: 'TeamMember';
    id: string;
    teamId: string;
    isActive: boolean;
    roles?: Array<{
      __typename?: 'TeamMemberRole';
      id: string;
      role: TeamRole;
    }> | null;
  }>;
};

export type ReplayPageQueryVariables = Exact<{
  gameId: Scalars['ID']['input'];
}>;

export type ReplayPageQuery = {
  __typename?: 'Query';
  game: {
    __typename?: 'Game';
    id: string;
    name?: string | null;
    teams?: Array<{
      __typename?: 'GameTeam';
      id: string;
      team: { __typename?: 'Team'; id: string; name: string };
    }> | null;
    videos?: Array<{
      __typename?: 'Video';
      id: string;
      film?: string | null;
      replay?: {
        __typename?: 'VideoReplay';
        info: string;
        windows: Array<string>;
      } | null;
    }> | null;
  };
  myTeamMemberships: Array<{
    __typename?: 'TeamMember';
    id: string;
    teamId: string;
    isActive: boolean;
    roles?: Array<{
      __typename?: 'TeamMemberRole';
      id: string;
      role: TeamRole;
    }> | null;
  }>;
};

export type FilmMembershipFragment = {
  __typename?: 'TeamMember';
  id: string;
  teamId: string;
  isActive: boolean;
  roles?: Array<{
    __typename?: 'TeamMemberRole';
    id: string;
    role: TeamRole;
  }> | null;
};

export type FilmMembershipsQueryVariables = Exact<{ [key: string]: never }>;

export type FilmMembershipsQuery = {
  __typename?: 'Query';
  myTeamMemberships: Array<{
    __typename?: 'TeamMember';
    id: string;
    teamId: string;
    isActive: boolean;
    roles?: Array<{
      __typename?: 'TeamMemberRole';
      id: string;
      role: TeamRole;
    }> | null;
  }>;
};

export type FilmVideoQueryVariables = Exact<{
  id: Scalars['ID']['input'];
}>;

export type FilmVideoQuery = {
  __typename?: 'Query';
  video: {
    __typename?: 'Video';
    id: string;
    gameId: string;
    teamId: string;
    state: VideoState;
    createdAt: any;
    film?: string | null;
    replay?: { __typename?: 'VideoReplay'; info: string } | null;
    files: Array<{ __typename?: 'VideoFile'; size: number; uploaded: boolean }>;
    settings: { __typename?: 'VideoSettings'; version: number; document: any };
    runs: Array<{
      __typename?: 'Run';
      id: string;
      state: RunState;
      createdAt: any;
    }>;
  };
};

export type FilmRunQueryVariables = Exact<{
  id: Scalars['ID']['input'];
}>;

export type FilmRunQuery = {
  __typename?: 'Query';
  run: {
    __typename?: 'Run';
    id: string;
    videoId: string;
    state: RunState;
    createdAt: any;
    startedAt?: any | null;
    finishedAt?: any | null;
    waitingForWorker: boolean;
    steps: Array<{
      __typename?: 'RunStep';
      id: string;
      stepId: string;
      label: string;
      description: string;
      needs: Array<string>;
      state: StepState;
      duration?: number | null;
      expectedSeconds?: number | null;
      warnings: Array<string>;
      error?: string | null;
      pictures: Array<string>;
      measurements?: any | null;
      progress?: {
        __typename?: 'StepProgress';
        done: number;
        total?: number | null;
        note: string;
      } | null;
      question?: {
        __typename?: 'Question';
        id: string;
        kind: string;
        message: string;
        pictures: Array<string>;
        details: any;
        proposed?: any | null;
        previous?: any | null;
        answer?: any | null;
        answeredAt?: any | null;
      } | null;
    }>;
  };
};

export type FilmRunUpdatedSubscriptionVariables = Exact<{
  id: Scalars['ID']['input'];
}>;

export type FilmRunUpdatedSubscription = {
  __typename?: 'Subscription';
  runUpdated: {
    __typename?: 'Run';
    id: string;
    videoId: string;
    state: RunState;
    createdAt: any;
    startedAt?: any | null;
    finishedAt?: any | null;
    waitingForWorker: boolean;
    steps: Array<{
      __typename?: 'RunStep';
      id: string;
      stepId: string;
      label: string;
      description: string;
      needs: Array<string>;
      state: StepState;
      duration?: number | null;
      expectedSeconds?: number | null;
      warnings: Array<string>;
      error?: string | null;
      pictures: Array<string>;
      measurements?: any | null;
      progress?: {
        __typename?: 'StepProgress';
        done: number;
        total?: number | null;
        note: string;
      } | null;
      question?: {
        __typename?: 'Question';
        id: string;
        kind: string;
        message: string;
        pictures: Array<string>;
        details: any;
        proposed?: any | null;
        previous?: any | null;
        answer?: any | null;
        answeredAt?: any | null;
      } | null;
    }>;
  };
};

export type FilmVenueFragment = {
  __typename?: 'Venue';
  id: string;
  name: string;
  lengthM: number;
  widthM: number;
  boxes?: any | null;
  snapLines: Array<string>;
};

export type FilmVenuesQueryVariables = Exact<{
  teamId: Scalars['ID']['input'];
}>;

export type FilmVenuesQuery = {
  __typename?: 'Query';
  venues: Array<{
    __typename?: 'Venue';
    id: string;
    name: string;
    lengthM: number;
    widthM: number;
    boxes?: any | null;
    snapLines: Array<string>;
  }>;
};

export type FilmSaveVenueMutationVariables = Exact<{
  teamId: Scalars['ID']['input'];
  venue: VenueInput;
  id?: InputMaybe<Scalars['ID']['input']>;
}>;

export type FilmSaveVenueMutation = {
  __typename?: 'Mutation';
  saveVenue: {
    __typename?: 'Venue';
    id: string;
    name: string;
    lengthM: number;
    widthM: number;
    boxes?: any | null;
    snapLines: Array<string>;
  };
};

export type FilmDeleteVenueMutationVariables = Exact<{
  id: Scalars['ID']['input'];
}>;

export type FilmDeleteVenueMutation = {
  __typename?: 'Mutation';
  deleteVenue: boolean;
};

export type FilmCreateVideoMutationVariables = Exact<{
  gameId: Scalars['ID']['input'];
  teamId: Scalars['ID']['input'];
  files: Array<NewVideoFile> | NewVideoFile;
}>;

export type FilmCreateVideoMutation = {
  __typename?: 'Mutation';
  createVideo: {
    __typename?: 'CreatedVideo';
    uploadUrls: Array<string>;
    video: {
      __typename?: 'Video';
      id: string;
      gameId: string;
      teamId: string;
      state: VideoState;
      createdAt: any;
      film?: string | null;
      replay?: { __typename?: 'VideoReplay'; info: string } | null;
      files: Array<{
        __typename?: 'VideoFile';
        size: number;
        uploaded: boolean;
      }>;
      settings: {
        __typename?: 'VideoSettings';
        version: number;
        document: any;
      };
      runs: Array<{
        __typename?: 'Run';
        id: string;
        state: RunState;
        createdAt: any;
      }>;
    };
  };
};

export type FilmDeleteVideoMutationVariables = Exact<{
  id: Scalars['ID']['input'];
}>;

export type FilmDeleteVideoMutation = {
  __typename?: 'Mutation';
  deleteVideo: boolean;
};

export type FilmSaveSettingsMutationVariables = Exact<{
  videoId: Scalars['ID']['input'];
  document: Scalars['JSON']['input'];
  basedOn: Scalars['Int']['input'];
}>;

export type FilmSaveSettingsMutation = {
  __typename?: 'Mutation';
  saveSettings: {
    __typename?: 'VideoSettings';
    version: number;
    document: any;
  };
};

export type FilmStartRunMutationVariables = Exact<{
  videoId: Scalars['ID']['input'];
}>;

export type FilmStartRunMutation = {
  __typename?: 'Mutation';
  startRun: {
    __typename?: 'Run';
    id: string;
    videoId: string;
    state: RunState;
    createdAt: any;
    startedAt?: any | null;
    finishedAt?: any | null;
    waitingForWorker: boolean;
    steps: Array<{
      __typename?: 'RunStep';
      id: string;
      stepId: string;
      label: string;
      description: string;
      needs: Array<string>;
      state: StepState;
      duration?: number | null;
      expectedSeconds?: number | null;
      warnings: Array<string>;
      error?: string | null;
      pictures: Array<string>;
      measurements?: any | null;
      progress?: {
        __typename?: 'StepProgress';
        done: number;
        total?: number | null;
        note: string;
      } | null;
      question?: {
        __typename?: 'Question';
        id: string;
        kind: string;
        message: string;
        pictures: Array<string>;
        details: any;
        proposed?: any | null;
        previous?: any | null;
        answer?: any | null;
        answeredAt?: any | null;
      } | null;
    }>;
  };
};

export type FilmCancelRunMutationVariables = Exact<{
  id: Scalars['ID']['input'];
}>;

export type FilmCancelRunMutation = {
  __typename?: 'Mutation';
  cancelRun: {
    __typename?: 'Run';
    id: string;
    videoId: string;
    state: RunState;
    createdAt: any;
    startedAt?: any | null;
    finishedAt?: any | null;
    waitingForWorker: boolean;
    steps: Array<{
      __typename?: 'RunStep';
      id: string;
      stepId: string;
      label: string;
      description: string;
      needs: Array<string>;
      state: StepState;
      duration?: number | null;
      expectedSeconds?: number | null;
      warnings: Array<string>;
      error?: string | null;
      pictures: Array<string>;
      measurements?: any | null;
      progress?: {
        __typename?: 'StepProgress';
        done: number;
        total?: number | null;
        note: string;
      } | null;
      question?: {
        __typename?: 'Question';
        id: string;
        kind: string;
        message: string;
        pictures: Array<string>;
        details: any;
        proposed?: any | null;
        previous?: any | null;
        answer?: any | null;
        answeredAt?: any | null;
      } | null;
    }>;
  };
};

export type FilmRerunFromMutationVariables = Exact<{
  runId: Scalars['ID']['input'];
  stepId: Scalars['ID']['input'];
}>;

export type FilmRerunFromMutation = {
  __typename?: 'Mutation';
  rerunFrom: {
    __typename?: 'Run';
    id: string;
    videoId: string;
    state: RunState;
    createdAt: any;
    startedAt?: any | null;
    finishedAt?: any | null;
    waitingForWorker: boolean;
    steps: Array<{
      __typename?: 'RunStep';
      id: string;
      stepId: string;
      label: string;
      description: string;
      needs: Array<string>;
      state: StepState;
      duration?: number | null;
      expectedSeconds?: number | null;
      warnings: Array<string>;
      error?: string | null;
      pictures: Array<string>;
      measurements?: any | null;
      progress?: {
        __typename?: 'StepProgress';
        done: number;
        total?: number | null;
        note: string;
      } | null;
      question?: {
        __typename?: 'Question';
        id: string;
        kind: string;
        message: string;
        pictures: Array<string>;
        details: any;
        proposed?: any | null;
        previous?: any | null;
        answer?: any | null;
        answeredAt?: any | null;
      } | null;
    }>;
  };
};

export type FilmAskAgainMutationVariables = Exact<{
  runId: Scalars['ID']['input'];
  stepId: Scalars['ID']['input'];
}>;

export type FilmAskAgainMutation = {
  __typename?: 'Mutation';
  askAgain: {
    __typename?: 'Run';
    id: string;
    videoId: string;
    state: RunState;
    createdAt: any;
    startedAt?: any | null;
    finishedAt?: any | null;
    waitingForWorker: boolean;
    steps: Array<{
      __typename?: 'RunStep';
      id: string;
      stepId: string;
      label: string;
      description: string;
      needs: Array<string>;
      state: StepState;
      duration?: number | null;
      expectedSeconds?: number | null;
      warnings: Array<string>;
      error?: string | null;
      pictures: Array<string>;
      measurements?: any | null;
      progress?: {
        __typename?: 'StepProgress';
        done: number;
        total?: number | null;
        note: string;
      } | null;
      question?: {
        __typename?: 'Question';
        id: string;
        kind: string;
        message: string;
        pictures: Array<string>;
        details: any;
        proposed?: any | null;
        previous?: any | null;
        answer?: any | null;
        answeredAt?: any | null;
      } | null;
    }>;
  };
};

export type FilmAnswerQuestionMutationVariables = Exact<{
  id: Scalars['ID']['input'];
  answer: Scalars['JSON']['input'];
}>;

export type FilmAnswerQuestionMutation = {
  __typename?: 'Mutation';
  answerQuestion: {
    __typename?: 'Run';
    id: string;
    videoId: string;
    state: RunState;
    createdAt: any;
    startedAt?: any | null;
    finishedAt?: any | null;
    waitingForWorker: boolean;
    steps: Array<{
      __typename?: 'RunStep';
      id: string;
      stepId: string;
      label: string;
      description: string;
      needs: Array<string>;
      state: StepState;
      duration?: number | null;
      expectedSeconds?: number | null;
      warnings: Array<string>;
      error?: string | null;
      pictures: Array<string>;
      measurements?: any | null;
      progress?: {
        __typename?: 'StepProgress';
        done: number;
        total?: number | null;
        note: string;
      } | null;
      question?: {
        __typename?: 'Question';
        id: string;
        kind: string;
        message: string;
        pictures: Array<string>;
        details: any;
        proposed?: any | null;
        previous?: any | null;
        answer?: any | null;
        answeredAt?: any | null;
      } | null;
    }>;
  };
};

export const FilmQuestionFragmentDoc = {
  kind: 'Document',
  definitions: [
    {
      kind: 'FragmentDefinition',
      name: { kind: 'Name', value: 'FilmQuestion' },
      typeCondition: {
        kind: 'NamedType',
        name: { kind: 'Name', value: 'Question' },
      },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          { kind: 'Field', name: { kind: 'Name', value: 'id' } },
          { kind: 'Field', name: { kind: 'Name', value: 'kind' } },
          { kind: 'Field', name: { kind: 'Name', value: 'message' } },
          { kind: 'Field', name: { kind: 'Name', value: 'pictures' } },
          { kind: 'Field', name: { kind: 'Name', value: 'details' } },
          { kind: 'Field', name: { kind: 'Name', value: 'proposed' } },
          { kind: 'Field', name: { kind: 'Name', value: 'previous' } },
          { kind: 'Field', name: { kind: 'Name', value: 'answer' } },
          { kind: 'Field', name: { kind: 'Name', value: 'answeredAt' } },
        ],
      },
    },
  ],
} as unknown as DocumentNode<FilmQuestionFragment, unknown>;
export const FilmStepFragmentDoc = {
  kind: 'Document',
  definitions: [
    {
      kind: 'FragmentDefinition',
      name: { kind: 'Name', value: 'FilmStep' },
      typeCondition: {
        kind: 'NamedType',
        name: { kind: 'Name', value: 'RunStep' },
      },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          { kind: 'Field', name: { kind: 'Name', value: 'id' } },
          { kind: 'Field', name: { kind: 'Name', value: 'stepId' } },
          { kind: 'Field', name: { kind: 'Name', value: 'label' } },
          { kind: 'Field', name: { kind: 'Name', value: 'description' } },
          { kind: 'Field', name: { kind: 'Name', value: 'needs' } },
          { kind: 'Field', name: { kind: 'Name', value: 'state' } },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'progress' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'done' } },
                { kind: 'Field', name: { kind: 'Name', value: 'total' } },
                { kind: 'Field', name: { kind: 'Name', value: 'note' } },
              ],
            },
          },
          { kind: 'Field', name: { kind: 'Name', value: 'duration' } },
          { kind: 'Field', name: { kind: 'Name', value: 'expectedSeconds' } },
          { kind: 'Field', name: { kind: 'Name', value: 'warnings' } },
          { kind: 'Field', name: { kind: 'Name', value: 'error' } },
          { kind: 'Field', name: { kind: 'Name', value: 'pictures' } },
          { kind: 'Field', name: { kind: 'Name', value: 'measurements' } },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'question' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                {
                  kind: 'FragmentSpread',
                  name: { kind: 'Name', value: 'FilmQuestion' },
                },
              ],
            },
          },
        ],
      },
    },
    {
      kind: 'FragmentDefinition',
      name: { kind: 'Name', value: 'FilmQuestion' },
      typeCondition: {
        kind: 'NamedType',
        name: { kind: 'Name', value: 'Question' },
      },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          { kind: 'Field', name: { kind: 'Name', value: 'id' } },
          { kind: 'Field', name: { kind: 'Name', value: 'kind' } },
          { kind: 'Field', name: { kind: 'Name', value: 'message' } },
          { kind: 'Field', name: { kind: 'Name', value: 'pictures' } },
          { kind: 'Field', name: { kind: 'Name', value: 'details' } },
          { kind: 'Field', name: { kind: 'Name', value: 'proposed' } },
          { kind: 'Field', name: { kind: 'Name', value: 'previous' } },
          { kind: 'Field', name: { kind: 'Name', value: 'answer' } },
          { kind: 'Field', name: { kind: 'Name', value: 'answeredAt' } },
        ],
      },
    },
  ],
} as unknown as DocumentNode<FilmStepFragment, unknown>;
export const FilmRunFragmentDoc = {
  kind: 'Document',
  definitions: [
    {
      kind: 'FragmentDefinition',
      name: { kind: 'Name', value: 'FilmRun' },
      typeCondition: {
        kind: 'NamedType',
        name: { kind: 'Name', value: 'Run' },
      },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          { kind: 'Field', name: { kind: 'Name', value: 'id' } },
          { kind: 'Field', name: { kind: 'Name', value: 'videoId' } },
          { kind: 'Field', name: { kind: 'Name', value: 'state' } },
          { kind: 'Field', name: { kind: 'Name', value: 'createdAt' } },
          { kind: 'Field', name: { kind: 'Name', value: 'startedAt' } },
          { kind: 'Field', name: { kind: 'Name', value: 'finishedAt' } },
          { kind: 'Field', name: { kind: 'Name', value: 'waitingForWorker' } },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'steps' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                {
                  kind: 'FragmentSpread',
                  name: { kind: 'Name', value: 'FilmStep' },
                },
              ],
            },
          },
        ],
      },
    },
    {
      kind: 'FragmentDefinition',
      name: { kind: 'Name', value: 'FilmQuestion' },
      typeCondition: {
        kind: 'NamedType',
        name: { kind: 'Name', value: 'Question' },
      },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          { kind: 'Field', name: { kind: 'Name', value: 'id' } },
          { kind: 'Field', name: { kind: 'Name', value: 'kind' } },
          { kind: 'Field', name: { kind: 'Name', value: 'message' } },
          { kind: 'Field', name: { kind: 'Name', value: 'pictures' } },
          { kind: 'Field', name: { kind: 'Name', value: 'details' } },
          { kind: 'Field', name: { kind: 'Name', value: 'proposed' } },
          { kind: 'Field', name: { kind: 'Name', value: 'previous' } },
          { kind: 'Field', name: { kind: 'Name', value: 'answer' } },
          { kind: 'Field', name: { kind: 'Name', value: 'answeredAt' } },
        ],
      },
    },
    {
      kind: 'FragmentDefinition',
      name: { kind: 'Name', value: 'FilmStep' },
      typeCondition: {
        kind: 'NamedType',
        name: { kind: 'Name', value: 'RunStep' },
      },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          { kind: 'Field', name: { kind: 'Name', value: 'id' } },
          { kind: 'Field', name: { kind: 'Name', value: 'stepId' } },
          { kind: 'Field', name: { kind: 'Name', value: 'label' } },
          { kind: 'Field', name: { kind: 'Name', value: 'description' } },
          { kind: 'Field', name: { kind: 'Name', value: 'needs' } },
          { kind: 'Field', name: { kind: 'Name', value: 'state' } },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'progress' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'done' } },
                { kind: 'Field', name: { kind: 'Name', value: 'total' } },
                { kind: 'Field', name: { kind: 'Name', value: 'note' } },
              ],
            },
          },
          { kind: 'Field', name: { kind: 'Name', value: 'duration' } },
          { kind: 'Field', name: { kind: 'Name', value: 'expectedSeconds' } },
          { kind: 'Field', name: { kind: 'Name', value: 'warnings' } },
          { kind: 'Field', name: { kind: 'Name', value: 'error' } },
          { kind: 'Field', name: { kind: 'Name', value: 'pictures' } },
          { kind: 'Field', name: { kind: 'Name', value: 'measurements' } },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'question' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                {
                  kind: 'FragmentSpread',
                  name: { kind: 'Name', value: 'FilmQuestion' },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<FilmRunFragment, unknown>;
export const FilmVideoFragmentDoc = {
  kind: 'Document',
  definitions: [
    {
      kind: 'FragmentDefinition',
      name: { kind: 'Name', value: 'FilmVideo' },
      typeCondition: {
        kind: 'NamedType',
        name: { kind: 'Name', value: 'Video' },
      },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          { kind: 'Field', name: { kind: 'Name', value: 'id' } },
          { kind: 'Field', name: { kind: 'Name', value: 'gameId' } },
          { kind: 'Field', name: { kind: 'Name', value: 'teamId' } },
          { kind: 'Field', name: { kind: 'Name', value: 'state' } },
          { kind: 'Field', name: { kind: 'Name', value: 'createdAt' } },
          { kind: 'Field', name: { kind: 'Name', value: 'film' } },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'replay' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'info' } },
              ],
            },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'files' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'size' } },
                { kind: 'Field', name: { kind: 'Name', value: 'uploaded' } },
              ],
            },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'settings' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'version' } },
                { kind: 'Field', name: { kind: 'Name', value: 'document' } },
              ],
            },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'runs' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'state' } },
                { kind: 'Field', name: { kind: 'Name', value: 'createdAt' } },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<FilmVideoFragment, unknown>;
export const FilmMembershipFragmentDoc = {
  kind: 'Document',
  definitions: [
    {
      kind: 'FragmentDefinition',
      name: { kind: 'Name', value: 'FilmMembership' },
      typeCondition: {
        kind: 'NamedType',
        name: { kind: 'Name', value: 'TeamMember' },
      },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          { kind: 'Field', name: { kind: 'Name', value: 'id' } },
          { kind: 'Field', name: { kind: 'Name', value: 'teamId' } },
          { kind: 'Field', name: { kind: 'Name', value: 'isActive' } },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'roles' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'role' } },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<FilmMembershipFragment, unknown>;
export const FilmVenueFragmentDoc = {
  kind: 'Document',
  definitions: [
    {
      kind: 'FragmentDefinition',
      name: { kind: 'Name', value: 'FilmVenue' },
      typeCondition: {
        kind: 'NamedType',
        name: { kind: 'Name', value: 'Venue' },
      },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          { kind: 'Field', name: { kind: 'Name', value: 'id' } },
          { kind: 'Field', name: { kind: 'Name', value: 'name' } },
          { kind: 'Field', name: { kind: 'Name', value: 'lengthM' } },
          { kind: 'Field', name: { kind: 'Name', value: 'widthM' } },
          { kind: 'Field', name: { kind: 'Name', value: 'boxes' } },
          { kind: 'Field', name: { kind: 'Name', value: 'snapLines' } },
        ],
      },
    },
  ],
} as unknown as DocumentNode<FilmVenueFragment, unknown>;
export const FilmPageDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'query',
      name: { kind: 'Name', value: 'FilmPage' },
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
            name: { kind: 'Name', value: 'game' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'id' },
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
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'teams' },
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
                    ],
                  },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'videos' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      {
                        kind: 'FragmentSpread',
                        name: { kind: 'Name', value: 'FilmVideo' },
                      },
                    ],
                  },
                },
              ],
            },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'myTeamMemberships' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                {
                  kind: 'FragmentSpread',
                  name: { kind: 'Name', value: 'FilmMembership' },
                },
              ],
            },
          },
        ],
      },
    },
    {
      kind: 'FragmentDefinition',
      name: { kind: 'Name', value: 'FilmVideo' },
      typeCondition: {
        kind: 'NamedType',
        name: { kind: 'Name', value: 'Video' },
      },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          { kind: 'Field', name: { kind: 'Name', value: 'id' } },
          { kind: 'Field', name: { kind: 'Name', value: 'gameId' } },
          { kind: 'Field', name: { kind: 'Name', value: 'teamId' } },
          { kind: 'Field', name: { kind: 'Name', value: 'state' } },
          { kind: 'Field', name: { kind: 'Name', value: 'createdAt' } },
          { kind: 'Field', name: { kind: 'Name', value: 'film' } },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'replay' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'info' } },
              ],
            },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'files' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'size' } },
                { kind: 'Field', name: { kind: 'Name', value: 'uploaded' } },
              ],
            },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'settings' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'version' } },
                { kind: 'Field', name: { kind: 'Name', value: 'document' } },
              ],
            },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'runs' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'state' } },
                { kind: 'Field', name: { kind: 'Name', value: 'createdAt' } },
              ],
            },
          },
        ],
      },
    },
    {
      kind: 'FragmentDefinition',
      name: { kind: 'Name', value: 'FilmMembership' },
      typeCondition: {
        kind: 'NamedType',
        name: { kind: 'Name', value: 'TeamMember' },
      },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          { kind: 'Field', name: { kind: 'Name', value: 'id' } },
          { kind: 'Field', name: { kind: 'Name', value: 'teamId' } },
          { kind: 'Field', name: { kind: 'Name', value: 'isActive' } },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'roles' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'role' } },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<FilmPageQuery, FilmPageQueryVariables>;
export const ReplayPageDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'query',
      name: { kind: 'Name', value: 'ReplayPage' },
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
            name: { kind: 'Name', value: 'game' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'id' },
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
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'teams' },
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
                    ],
                  },
                },
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'videos' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                      { kind: 'Field', name: { kind: 'Name', value: 'film' } },
                      {
                        kind: 'Field',
                        name: { kind: 'Name', value: 'replay' },
                        selectionSet: {
                          kind: 'SelectionSet',
                          selections: [
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'info' },
                            },
                            {
                              kind: 'Field',
                              name: { kind: 'Name', value: 'windows' },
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
            name: { kind: 'Name', value: 'myTeamMemberships' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                {
                  kind: 'FragmentSpread',
                  name: { kind: 'Name', value: 'FilmMembership' },
                },
              ],
            },
          },
        ],
      },
    },
    {
      kind: 'FragmentDefinition',
      name: { kind: 'Name', value: 'FilmMembership' },
      typeCondition: {
        kind: 'NamedType',
        name: { kind: 'Name', value: 'TeamMember' },
      },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          { kind: 'Field', name: { kind: 'Name', value: 'id' } },
          { kind: 'Field', name: { kind: 'Name', value: 'teamId' } },
          { kind: 'Field', name: { kind: 'Name', value: 'isActive' } },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'roles' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'role' } },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<ReplayPageQuery, ReplayPageQueryVariables>;
export const FilmMembershipsDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'query',
      name: { kind: 'Name', value: 'FilmMemberships' },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'myTeamMemberships' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                {
                  kind: 'FragmentSpread',
                  name: { kind: 'Name', value: 'FilmMembership' },
                },
              ],
            },
          },
        ],
      },
    },
    {
      kind: 'FragmentDefinition',
      name: { kind: 'Name', value: 'FilmMembership' },
      typeCondition: {
        kind: 'NamedType',
        name: { kind: 'Name', value: 'TeamMember' },
      },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          { kind: 'Field', name: { kind: 'Name', value: 'id' } },
          { kind: 'Field', name: { kind: 'Name', value: 'teamId' } },
          { kind: 'Field', name: { kind: 'Name', value: 'isActive' } },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'roles' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'role' } },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<
  FilmMembershipsQuery,
  FilmMembershipsQueryVariables
>;
export const FilmVideoDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'query',
      name: { kind: 'Name', value: 'FilmVideo' },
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
            name: { kind: 'Name', value: 'video' },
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
                {
                  kind: 'FragmentSpread',
                  name: { kind: 'Name', value: 'FilmVideo' },
                },
              ],
            },
          },
        ],
      },
    },
    {
      kind: 'FragmentDefinition',
      name: { kind: 'Name', value: 'FilmVideo' },
      typeCondition: {
        kind: 'NamedType',
        name: { kind: 'Name', value: 'Video' },
      },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          { kind: 'Field', name: { kind: 'Name', value: 'id' } },
          { kind: 'Field', name: { kind: 'Name', value: 'gameId' } },
          { kind: 'Field', name: { kind: 'Name', value: 'teamId' } },
          { kind: 'Field', name: { kind: 'Name', value: 'state' } },
          { kind: 'Field', name: { kind: 'Name', value: 'createdAt' } },
          { kind: 'Field', name: { kind: 'Name', value: 'film' } },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'replay' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'info' } },
              ],
            },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'files' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'size' } },
                { kind: 'Field', name: { kind: 'Name', value: 'uploaded' } },
              ],
            },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'settings' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'version' } },
                { kind: 'Field', name: { kind: 'Name', value: 'document' } },
              ],
            },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'runs' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'state' } },
                { kind: 'Field', name: { kind: 'Name', value: 'createdAt' } },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<FilmVideoQuery, FilmVideoQueryVariables>;
export const FilmRunDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'query',
      name: { kind: 'Name', value: 'FilmRun' },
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
            name: { kind: 'Name', value: 'run' },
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
                {
                  kind: 'FragmentSpread',
                  name: { kind: 'Name', value: 'FilmRun' },
                },
              ],
            },
          },
        ],
      },
    },
    {
      kind: 'FragmentDefinition',
      name: { kind: 'Name', value: 'FilmQuestion' },
      typeCondition: {
        kind: 'NamedType',
        name: { kind: 'Name', value: 'Question' },
      },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          { kind: 'Field', name: { kind: 'Name', value: 'id' } },
          { kind: 'Field', name: { kind: 'Name', value: 'kind' } },
          { kind: 'Field', name: { kind: 'Name', value: 'message' } },
          { kind: 'Field', name: { kind: 'Name', value: 'pictures' } },
          { kind: 'Field', name: { kind: 'Name', value: 'details' } },
          { kind: 'Field', name: { kind: 'Name', value: 'proposed' } },
          { kind: 'Field', name: { kind: 'Name', value: 'previous' } },
          { kind: 'Field', name: { kind: 'Name', value: 'answer' } },
          { kind: 'Field', name: { kind: 'Name', value: 'answeredAt' } },
        ],
      },
    },
    {
      kind: 'FragmentDefinition',
      name: { kind: 'Name', value: 'FilmStep' },
      typeCondition: {
        kind: 'NamedType',
        name: { kind: 'Name', value: 'RunStep' },
      },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          { kind: 'Field', name: { kind: 'Name', value: 'id' } },
          { kind: 'Field', name: { kind: 'Name', value: 'stepId' } },
          { kind: 'Field', name: { kind: 'Name', value: 'label' } },
          { kind: 'Field', name: { kind: 'Name', value: 'description' } },
          { kind: 'Field', name: { kind: 'Name', value: 'needs' } },
          { kind: 'Field', name: { kind: 'Name', value: 'state' } },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'progress' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'done' } },
                { kind: 'Field', name: { kind: 'Name', value: 'total' } },
                { kind: 'Field', name: { kind: 'Name', value: 'note' } },
              ],
            },
          },
          { kind: 'Field', name: { kind: 'Name', value: 'duration' } },
          { kind: 'Field', name: { kind: 'Name', value: 'expectedSeconds' } },
          { kind: 'Field', name: { kind: 'Name', value: 'warnings' } },
          { kind: 'Field', name: { kind: 'Name', value: 'error' } },
          { kind: 'Field', name: { kind: 'Name', value: 'pictures' } },
          { kind: 'Field', name: { kind: 'Name', value: 'measurements' } },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'question' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                {
                  kind: 'FragmentSpread',
                  name: { kind: 'Name', value: 'FilmQuestion' },
                },
              ],
            },
          },
        ],
      },
    },
    {
      kind: 'FragmentDefinition',
      name: { kind: 'Name', value: 'FilmRun' },
      typeCondition: {
        kind: 'NamedType',
        name: { kind: 'Name', value: 'Run' },
      },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          { kind: 'Field', name: { kind: 'Name', value: 'id' } },
          { kind: 'Field', name: { kind: 'Name', value: 'videoId' } },
          { kind: 'Field', name: { kind: 'Name', value: 'state' } },
          { kind: 'Field', name: { kind: 'Name', value: 'createdAt' } },
          { kind: 'Field', name: { kind: 'Name', value: 'startedAt' } },
          { kind: 'Field', name: { kind: 'Name', value: 'finishedAt' } },
          { kind: 'Field', name: { kind: 'Name', value: 'waitingForWorker' } },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'steps' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                {
                  kind: 'FragmentSpread',
                  name: { kind: 'Name', value: 'FilmStep' },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<FilmRunQuery, FilmRunQueryVariables>;
export const FilmRunUpdatedDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'subscription',
      name: { kind: 'Name', value: 'FilmRunUpdated' },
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
            name: { kind: 'Name', value: 'runUpdated' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'runId' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'id' },
                },
              },
            ],
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                {
                  kind: 'FragmentSpread',
                  name: { kind: 'Name', value: 'FilmRun' },
                },
              ],
            },
          },
        ],
      },
    },
    {
      kind: 'FragmentDefinition',
      name: { kind: 'Name', value: 'FilmQuestion' },
      typeCondition: {
        kind: 'NamedType',
        name: { kind: 'Name', value: 'Question' },
      },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          { kind: 'Field', name: { kind: 'Name', value: 'id' } },
          { kind: 'Field', name: { kind: 'Name', value: 'kind' } },
          { kind: 'Field', name: { kind: 'Name', value: 'message' } },
          { kind: 'Field', name: { kind: 'Name', value: 'pictures' } },
          { kind: 'Field', name: { kind: 'Name', value: 'details' } },
          { kind: 'Field', name: { kind: 'Name', value: 'proposed' } },
          { kind: 'Field', name: { kind: 'Name', value: 'previous' } },
          { kind: 'Field', name: { kind: 'Name', value: 'answer' } },
          { kind: 'Field', name: { kind: 'Name', value: 'answeredAt' } },
        ],
      },
    },
    {
      kind: 'FragmentDefinition',
      name: { kind: 'Name', value: 'FilmStep' },
      typeCondition: {
        kind: 'NamedType',
        name: { kind: 'Name', value: 'RunStep' },
      },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          { kind: 'Field', name: { kind: 'Name', value: 'id' } },
          { kind: 'Field', name: { kind: 'Name', value: 'stepId' } },
          { kind: 'Field', name: { kind: 'Name', value: 'label' } },
          { kind: 'Field', name: { kind: 'Name', value: 'description' } },
          { kind: 'Field', name: { kind: 'Name', value: 'needs' } },
          { kind: 'Field', name: { kind: 'Name', value: 'state' } },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'progress' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'done' } },
                { kind: 'Field', name: { kind: 'Name', value: 'total' } },
                { kind: 'Field', name: { kind: 'Name', value: 'note' } },
              ],
            },
          },
          { kind: 'Field', name: { kind: 'Name', value: 'duration' } },
          { kind: 'Field', name: { kind: 'Name', value: 'expectedSeconds' } },
          { kind: 'Field', name: { kind: 'Name', value: 'warnings' } },
          { kind: 'Field', name: { kind: 'Name', value: 'error' } },
          { kind: 'Field', name: { kind: 'Name', value: 'pictures' } },
          { kind: 'Field', name: { kind: 'Name', value: 'measurements' } },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'question' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                {
                  kind: 'FragmentSpread',
                  name: { kind: 'Name', value: 'FilmQuestion' },
                },
              ],
            },
          },
        ],
      },
    },
    {
      kind: 'FragmentDefinition',
      name: { kind: 'Name', value: 'FilmRun' },
      typeCondition: {
        kind: 'NamedType',
        name: { kind: 'Name', value: 'Run' },
      },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          { kind: 'Field', name: { kind: 'Name', value: 'id' } },
          { kind: 'Field', name: { kind: 'Name', value: 'videoId' } },
          { kind: 'Field', name: { kind: 'Name', value: 'state' } },
          { kind: 'Field', name: { kind: 'Name', value: 'createdAt' } },
          { kind: 'Field', name: { kind: 'Name', value: 'startedAt' } },
          { kind: 'Field', name: { kind: 'Name', value: 'finishedAt' } },
          { kind: 'Field', name: { kind: 'Name', value: 'waitingForWorker' } },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'steps' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                {
                  kind: 'FragmentSpread',
                  name: { kind: 'Name', value: 'FilmStep' },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<
  FilmRunUpdatedSubscription,
  FilmRunUpdatedSubscriptionVariables
>;
export const FilmVenuesDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'query',
      name: { kind: 'Name', value: 'FilmVenues' },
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
            name: { kind: 'Name', value: 'venues' },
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
                {
                  kind: 'FragmentSpread',
                  name: { kind: 'Name', value: 'FilmVenue' },
                },
              ],
            },
          },
        ],
      },
    },
    {
      kind: 'FragmentDefinition',
      name: { kind: 'Name', value: 'FilmVenue' },
      typeCondition: {
        kind: 'NamedType',
        name: { kind: 'Name', value: 'Venue' },
      },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          { kind: 'Field', name: { kind: 'Name', value: 'id' } },
          { kind: 'Field', name: { kind: 'Name', value: 'name' } },
          { kind: 'Field', name: { kind: 'Name', value: 'lengthM' } },
          { kind: 'Field', name: { kind: 'Name', value: 'widthM' } },
          { kind: 'Field', name: { kind: 'Name', value: 'boxes' } },
          { kind: 'Field', name: { kind: 'Name', value: 'snapLines' } },
        ],
      },
    },
  ],
} as unknown as DocumentNode<FilmVenuesQuery, FilmVenuesQueryVariables>;
export const FilmSaveVenueDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'mutation',
      name: { kind: 'Name', value: 'FilmSaveVenue' },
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
            name: { kind: 'Name', value: 'venue' },
          },
          type: {
            kind: 'NonNullType',
            type: {
              kind: 'NamedType',
              name: { kind: 'Name', value: 'VenueInput' },
            },
          },
        },
        {
          kind: 'VariableDefinition',
          variable: { kind: 'Variable', name: { kind: 'Name', value: 'id' } },
          type: { kind: 'NamedType', name: { kind: 'Name', value: 'ID' } },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'saveVenue' },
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
                name: { kind: 'Name', value: 'venue' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'venue' },
                },
              },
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
                {
                  kind: 'FragmentSpread',
                  name: { kind: 'Name', value: 'FilmVenue' },
                },
              ],
            },
          },
        ],
      },
    },
    {
      kind: 'FragmentDefinition',
      name: { kind: 'Name', value: 'FilmVenue' },
      typeCondition: {
        kind: 'NamedType',
        name: { kind: 'Name', value: 'Venue' },
      },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          { kind: 'Field', name: { kind: 'Name', value: 'id' } },
          { kind: 'Field', name: { kind: 'Name', value: 'name' } },
          { kind: 'Field', name: { kind: 'Name', value: 'lengthM' } },
          { kind: 'Field', name: { kind: 'Name', value: 'widthM' } },
          { kind: 'Field', name: { kind: 'Name', value: 'boxes' } },
          { kind: 'Field', name: { kind: 'Name', value: 'snapLines' } },
        ],
      },
    },
  ],
} as unknown as DocumentNode<
  FilmSaveVenueMutation,
  FilmSaveVenueMutationVariables
>;
export const FilmDeleteVenueDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'mutation',
      name: { kind: 'Name', value: 'FilmDeleteVenue' },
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
            name: { kind: 'Name', value: 'deleteVenue' },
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
} as unknown as DocumentNode<
  FilmDeleteVenueMutation,
  FilmDeleteVenueMutationVariables
>;
export const FilmCreateVideoDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'mutation',
      name: { kind: 'Name', value: 'FilmCreateVideo' },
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
            name: { kind: 'Name', value: 'files' },
          },
          type: {
            kind: 'NonNullType',
            type: {
              kind: 'ListType',
              type: {
                kind: 'NonNullType',
                type: {
                  kind: 'NamedType',
                  name: { kind: 'Name', value: 'NewVideoFile' },
                },
              },
            },
          },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'createVideo' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'gameId' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'gameId' },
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
                name: { kind: 'Name', value: 'files' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'files' },
                },
              },
            ],
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                {
                  kind: 'Field',
                  name: { kind: 'Name', value: 'video' },
                  selectionSet: {
                    kind: 'SelectionSet',
                    selections: [
                      {
                        kind: 'FragmentSpread',
                        name: { kind: 'Name', value: 'FilmVideo' },
                      },
                    ],
                  },
                },
                { kind: 'Field', name: { kind: 'Name', value: 'uploadUrls' } },
              ],
            },
          },
        ],
      },
    },
    {
      kind: 'FragmentDefinition',
      name: { kind: 'Name', value: 'FilmVideo' },
      typeCondition: {
        kind: 'NamedType',
        name: { kind: 'Name', value: 'Video' },
      },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          { kind: 'Field', name: { kind: 'Name', value: 'id' } },
          { kind: 'Field', name: { kind: 'Name', value: 'gameId' } },
          { kind: 'Field', name: { kind: 'Name', value: 'teamId' } },
          { kind: 'Field', name: { kind: 'Name', value: 'state' } },
          { kind: 'Field', name: { kind: 'Name', value: 'createdAt' } },
          { kind: 'Field', name: { kind: 'Name', value: 'film' } },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'replay' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'info' } },
              ],
            },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'files' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'size' } },
                { kind: 'Field', name: { kind: 'Name', value: 'uploaded' } },
              ],
            },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'settings' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'version' } },
                { kind: 'Field', name: { kind: 'Name', value: 'document' } },
              ],
            },
          },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'runs' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'id' } },
                { kind: 'Field', name: { kind: 'Name', value: 'state' } },
                { kind: 'Field', name: { kind: 'Name', value: 'createdAt' } },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<
  FilmCreateVideoMutation,
  FilmCreateVideoMutationVariables
>;
export const FilmDeleteVideoDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'mutation',
      name: { kind: 'Name', value: 'FilmDeleteVideo' },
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
            name: { kind: 'Name', value: 'deleteVideo' },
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
} as unknown as DocumentNode<
  FilmDeleteVideoMutation,
  FilmDeleteVideoMutationVariables
>;
export const FilmSaveSettingsDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'mutation',
      name: { kind: 'Name', value: 'FilmSaveSettings' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'videoId' },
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
            name: { kind: 'Name', value: 'document' },
          },
          type: {
            kind: 'NonNullType',
            type: { kind: 'NamedType', name: { kind: 'Name', value: 'JSON' } },
          },
        },
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'basedOn' },
          },
          type: {
            kind: 'NonNullType',
            type: { kind: 'NamedType', name: { kind: 'Name', value: 'Int' } },
          },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'saveSettings' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'videoId' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'videoId' },
                },
              },
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'document' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'document' },
                },
              },
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'basedOn' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'basedOn' },
                },
              },
            ],
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'version' } },
                { kind: 'Field', name: { kind: 'Name', value: 'document' } },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<
  FilmSaveSettingsMutation,
  FilmSaveSettingsMutationVariables
>;
export const FilmStartRunDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'mutation',
      name: { kind: 'Name', value: 'FilmStartRun' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'videoId' },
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
            name: { kind: 'Name', value: 'startRun' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'videoId' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'videoId' },
                },
              },
            ],
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                {
                  kind: 'FragmentSpread',
                  name: { kind: 'Name', value: 'FilmRun' },
                },
              ],
            },
          },
        ],
      },
    },
    {
      kind: 'FragmentDefinition',
      name: { kind: 'Name', value: 'FilmQuestion' },
      typeCondition: {
        kind: 'NamedType',
        name: { kind: 'Name', value: 'Question' },
      },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          { kind: 'Field', name: { kind: 'Name', value: 'id' } },
          { kind: 'Field', name: { kind: 'Name', value: 'kind' } },
          { kind: 'Field', name: { kind: 'Name', value: 'message' } },
          { kind: 'Field', name: { kind: 'Name', value: 'pictures' } },
          { kind: 'Field', name: { kind: 'Name', value: 'details' } },
          { kind: 'Field', name: { kind: 'Name', value: 'proposed' } },
          { kind: 'Field', name: { kind: 'Name', value: 'previous' } },
          { kind: 'Field', name: { kind: 'Name', value: 'answer' } },
          { kind: 'Field', name: { kind: 'Name', value: 'answeredAt' } },
        ],
      },
    },
    {
      kind: 'FragmentDefinition',
      name: { kind: 'Name', value: 'FilmStep' },
      typeCondition: {
        kind: 'NamedType',
        name: { kind: 'Name', value: 'RunStep' },
      },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          { kind: 'Field', name: { kind: 'Name', value: 'id' } },
          { kind: 'Field', name: { kind: 'Name', value: 'stepId' } },
          { kind: 'Field', name: { kind: 'Name', value: 'label' } },
          { kind: 'Field', name: { kind: 'Name', value: 'description' } },
          { kind: 'Field', name: { kind: 'Name', value: 'needs' } },
          { kind: 'Field', name: { kind: 'Name', value: 'state' } },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'progress' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'done' } },
                { kind: 'Field', name: { kind: 'Name', value: 'total' } },
                { kind: 'Field', name: { kind: 'Name', value: 'note' } },
              ],
            },
          },
          { kind: 'Field', name: { kind: 'Name', value: 'duration' } },
          { kind: 'Field', name: { kind: 'Name', value: 'expectedSeconds' } },
          { kind: 'Field', name: { kind: 'Name', value: 'warnings' } },
          { kind: 'Field', name: { kind: 'Name', value: 'error' } },
          { kind: 'Field', name: { kind: 'Name', value: 'pictures' } },
          { kind: 'Field', name: { kind: 'Name', value: 'measurements' } },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'question' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                {
                  kind: 'FragmentSpread',
                  name: { kind: 'Name', value: 'FilmQuestion' },
                },
              ],
            },
          },
        ],
      },
    },
    {
      kind: 'FragmentDefinition',
      name: { kind: 'Name', value: 'FilmRun' },
      typeCondition: {
        kind: 'NamedType',
        name: { kind: 'Name', value: 'Run' },
      },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          { kind: 'Field', name: { kind: 'Name', value: 'id' } },
          { kind: 'Field', name: { kind: 'Name', value: 'videoId' } },
          { kind: 'Field', name: { kind: 'Name', value: 'state' } },
          { kind: 'Field', name: { kind: 'Name', value: 'createdAt' } },
          { kind: 'Field', name: { kind: 'Name', value: 'startedAt' } },
          { kind: 'Field', name: { kind: 'Name', value: 'finishedAt' } },
          { kind: 'Field', name: { kind: 'Name', value: 'waitingForWorker' } },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'steps' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                {
                  kind: 'FragmentSpread',
                  name: { kind: 'Name', value: 'FilmStep' },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<
  FilmStartRunMutation,
  FilmStartRunMutationVariables
>;
export const FilmCancelRunDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'mutation',
      name: { kind: 'Name', value: 'FilmCancelRun' },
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
            name: { kind: 'Name', value: 'cancelRun' },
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
                {
                  kind: 'FragmentSpread',
                  name: { kind: 'Name', value: 'FilmRun' },
                },
              ],
            },
          },
        ],
      },
    },
    {
      kind: 'FragmentDefinition',
      name: { kind: 'Name', value: 'FilmQuestion' },
      typeCondition: {
        kind: 'NamedType',
        name: { kind: 'Name', value: 'Question' },
      },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          { kind: 'Field', name: { kind: 'Name', value: 'id' } },
          { kind: 'Field', name: { kind: 'Name', value: 'kind' } },
          { kind: 'Field', name: { kind: 'Name', value: 'message' } },
          { kind: 'Field', name: { kind: 'Name', value: 'pictures' } },
          { kind: 'Field', name: { kind: 'Name', value: 'details' } },
          { kind: 'Field', name: { kind: 'Name', value: 'proposed' } },
          { kind: 'Field', name: { kind: 'Name', value: 'previous' } },
          { kind: 'Field', name: { kind: 'Name', value: 'answer' } },
          { kind: 'Field', name: { kind: 'Name', value: 'answeredAt' } },
        ],
      },
    },
    {
      kind: 'FragmentDefinition',
      name: { kind: 'Name', value: 'FilmStep' },
      typeCondition: {
        kind: 'NamedType',
        name: { kind: 'Name', value: 'RunStep' },
      },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          { kind: 'Field', name: { kind: 'Name', value: 'id' } },
          { kind: 'Field', name: { kind: 'Name', value: 'stepId' } },
          { kind: 'Field', name: { kind: 'Name', value: 'label' } },
          { kind: 'Field', name: { kind: 'Name', value: 'description' } },
          { kind: 'Field', name: { kind: 'Name', value: 'needs' } },
          { kind: 'Field', name: { kind: 'Name', value: 'state' } },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'progress' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'done' } },
                { kind: 'Field', name: { kind: 'Name', value: 'total' } },
                { kind: 'Field', name: { kind: 'Name', value: 'note' } },
              ],
            },
          },
          { kind: 'Field', name: { kind: 'Name', value: 'duration' } },
          { kind: 'Field', name: { kind: 'Name', value: 'expectedSeconds' } },
          { kind: 'Field', name: { kind: 'Name', value: 'warnings' } },
          { kind: 'Field', name: { kind: 'Name', value: 'error' } },
          { kind: 'Field', name: { kind: 'Name', value: 'pictures' } },
          { kind: 'Field', name: { kind: 'Name', value: 'measurements' } },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'question' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                {
                  kind: 'FragmentSpread',
                  name: { kind: 'Name', value: 'FilmQuestion' },
                },
              ],
            },
          },
        ],
      },
    },
    {
      kind: 'FragmentDefinition',
      name: { kind: 'Name', value: 'FilmRun' },
      typeCondition: {
        kind: 'NamedType',
        name: { kind: 'Name', value: 'Run' },
      },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          { kind: 'Field', name: { kind: 'Name', value: 'id' } },
          { kind: 'Field', name: { kind: 'Name', value: 'videoId' } },
          { kind: 'Field', name: { kind: 'Name', value: 'state' } },
          { kind: 'Field', name: { kind: 'Name', value: 'createdAt' } },
          { kind: 'Field', name: { kind: 'Name', value: 'startedAt' } },
          { kind: 'Field', name: { kind: 'Name', value: 'finishedAt' } },
          { kind: 'Field', name: { kind: 'Name', value: 'waitingForWorker' } },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'steps' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                {
                  kind: 'FragmentSpread',
                  name: { kind: 'Name', value: 'FilmStep' },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<
  FilmCancelRunMutation,
  FilmCancelRunMutationVariables
>;
export const FilmRerunFromDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'mutation',
      name: { kind: 'Name', value: 'FilmRerunFrom' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'runId' },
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
            name: { kind: 'Name', value: 'stepId' },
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
            name: { kind: 'Name', value: 'rerunFrom' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'runId' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'runId' },
                },
              },
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'stepId' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'stepId' },
                },
              },
            ],
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                {
                  kind: 'FragmentSpread',
                  name: { kind: 'Name', value: 'FilmRun' },
                },
              ],
            },
          },
        ],
      },
    },
    {
      kind: 'FragmentDefinition',
      name: { kind: 'Name', value: 'FilmQuestion' },
      typeCondition: {
        kind: 'NamedType',
        name: { kind: 'Name', value: 'Question' },
      },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          { kind: 'Field', name: { kind: 'Name', value: 'id' } },
          { kind: 'Field', name: { kind: 'Name', value: 'kind' } },
          { kind: 'Field', name: { kind: 'Name', value: 'message' } },
          { kind: 'Field', name: { kind: 'Name', value: 'pictures' } },
          { kind: 'Field', name: { kind: 'Name', value: 'details' } },
          { kind: 'Field', name: { kind: 'Name', value: 'proposed' } },
          { kind: 'Field', name: { kind: 'Name', value: 'previous' } },
          { kind: 'Field', name: { kind: 'Name', value: 'answer' } },
          { kind: 'Field', name: { kind: 'Name', value: 'answeredAt' } },
        ],
      },
    },
    {
      kind: 'FragmentDefinition',
      name: { kind: 'Name', value: 'FilmStep' },
      typeCondition: {
        kind: 'NamedType',
        name: { kind: 'Name', value: 'RunStep' },
      },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          { kind: 'Field', name: { kind: 'Name', value: 'id' } },
          { kind: 'Field', name: { kind: 'Name', value: 'stepId' } },
          { kind: 'Field', name: { kind: 'Name', value: 'label' } },
          { kind: 'Field', name: { kind: 'Name', value: 'description' } },
          { kind: 'Field', name: { kind: 'Name', value: 'needs' } },
          { kind: 'Field', name: { kind: 'Name', value: 'state' } },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'progress' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'done' } },
                { kind: 'Field', name: { kind: 'Name', value: 'total' } },
                { kind: 'Field', name: { kind: 'Name', value: 'note' } },
              ],
            },
          },
          { kind: 'Field', name: { kind: 'Name', value: 'duration' } },
          { kind: 'Field', name: { kind: 'Name', value: 'expectedSeconds' } },
          { kind: 'Field', name: { kind: 'Name', value: 'warnings' } },
          { kind: 'Field', name: { kind: 'Name', value: 'error' } },
          { kind: 'Field', name: { kind: 'Name', value: 'pictures' } },
          { kind: 'Field', name: { kind: 'Name', value: 'measurements' } },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'question' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                {
                  kind: 'FragmentSpread',
                  name: { kind: 'Name', value: 'FilmQuestion' },
                },
              ],
            },
          },
        ],
      },
    },
    {
      kind: 'FragmentDefinition',
      name: { kind: 'Name', value: 'FilmRun' },
      typeCondition: {
        kind: 'NamedType',
        name: { kind: 'Name', value: 'Run' },
      },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          { kind: 'Field', name: { kind: 'Name', value: 'id' } },
          { kind: 'Field', name: { kind: 'Name', value: 'videoId' } },
          { kind: 'Field', name: { kind: 'Name', value: 'state' } },
          { kind: 'Field', name: { kind: 'Name', value: 'createdAt' } },
          { kind: 'Field', name: { kind: 'Name', value: 'startedAt' } },
          { kind: 'Field', name: { kind: 'Name', value: 'finishedAt' } },
          { kind: 'Field', name: { kind: 'Name', value: 'waitingForWorker' } },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'steps' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                {
                  kind: 'FragmentSpread',
                  name: { kind: 'Name', value: 'FilmStep' },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<
  FilmRerunFromMutation,
  FilmRerunFromMutationVariables
>;
export const FilmAskAgainDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'mutation',
      name: { kind: 'Name', value: 'FilmAskAgain' },
      variableDefinitions: [
        {
          kind: 'VariableDefinition',
          variable: {
            kind: 'Variable',
            name: { kind: 'Name', value: 'runId' },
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
            name: { kind: 'Name', value: 'stepId' },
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
            name: { kind: 'Name', value: 'askAgain' },
            arguments: [
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'runId' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'runId' },
                },
              },
              {
                kind: 'Argument',
                name: { kind: 'Name', value: 'stepId' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'stepId' },
                },
              },
            ],
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                {
                  kind: 'FragmentSpread',
                  name: { kind: 'Name', value: 'FilmRun' },
                },
              ],
            },
          },
        ],
      },
    },
    {
      kind: 'FragmentDefinition',
      name: { kind: 'Name', value: 'FilmQuestion' },
      typeCondition: {
        kind: 'NamedType',
        name: { kind: 'Name', value: 'Question' },
      },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          { kind: 'Field', name: { kind: 'Name', value: 'id' } },
          { kind: 'Field', name: { kind: 'Name', value: 'kind' } },
          { kind: 'Field', name: { kind: 'Name', value: 'message' } },
          { kind: 'Field', name: { kind: 'Name', value: 'pictures' } },
          { kind: 'Field', name: { kind: 'Name', value: 'details' } },
          { kind: 'Field', name: { kind: 'Name', value: 'proposed' } },
          { kind: 'Field', name: { kind: 'Name', value: 'previous' } },
          { kind: 'Field', name: { kind: 'Name', value: 'answer' } },
          { kind: 'Field', name: { kind: 'Name', value: 'answeredAt' } },
        ],
      },
    },
    {
      kind: 'FragmentDefinition',
      name: { kind: 'Name', value: 'FilmStep' },
      typeCondition: {
        kind: 'NamedType',
        name: { kind: 'Name', value: 'RunStep' },
      },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          { kind: 'Field', name: { kind: 'Name', value: 'id' } },
          { kind: 'Field', name: { kind: 'Name', value: 'stepId' } },
          { kind: 'Field', name: { kind: 'Name', value: 'label' } },
          { kind: 'Field', name: { kind: 'Name', value: 'description' } },
          { kind: 'Field', name: { kind: 'Name', value: 'needs' } },
          { kind: 'Field', name: { kind: 'Name', value: 'state' } },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'progress' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'done' } },
                { kind: 'Field', name: { kind: 'Name', value: 'total' } },
                { kind: 'Field', name: { kind: 'Name', value: 'note' } },
              ],
            },
          },
          { kind: 'Field', name: { kind: 'Name', value: 'duration' } },
          { kind: 'Field', name: { kind: 'Name', value: 'expectedSeconds' } },
          { kind: 'Field', name: { kind: 'Name', value: 'warnings' } },
          { kind: 'Field', name: { kind: 'Name', value: 'error' } },
          { kind: 'Field', name: { kind: 'Name', value: 'pictures' } },
          { kind: 'Field', name: { kind: 'Name', value: 'measurements' } },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'question' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                {
                  kind: 'FragmentSpread',
                  name: { kind: 'Name', value: 'FilmQuestion' },
                },
              ],
            },
          },
        ],
      },
    },
    {
      kind: 'FragmentDefinition',
      name: { kind: 'Name', value: 'FilmRun' },
      typeCondition: {
        kind: 'NamedType',
        name: { kind: 'Name', value: 'Run' },
      },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          { kind: 'Field', name: { kind: 'Name', value: 'id' } },
          { kind: 'Field', name: { kind: 'Name', value: 'videoId' } },
          { kind: 'Field', name: { kind: 'Name', value: 'state' } },
          { kind: 'Field', name: { kind: 'Name', value: 'createdAt' } },
          { kind: 'Field', name: { kind: 'Name', value: 'startedAt' } },
          { kind: 'Field', name: { kind: 'Name', value: 'finishedAt' } },
          { kind: 'Field', name: { kind: 'Name', value: 'waitingForWorker' } },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'steps' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                {
                  kind: 'FragmentSpread',
                  name: { kind: 'Name', value: 'FilmStep' },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<
  FilmAskAgainMutation,
  FilmAskAgainMutationVariables
>;
export const FilmAnswerQuestionDocument = {
  kind: 'Document',
  definitions: [
    {
      kind: 'OperationDefinition',
      operation: 'mutation',
      name: { kind: 'Name', value: 'FilmAnswerQuestion' },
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
            name: { kind: 'Name', value: 'answer' },
          },
          type: {
            kind: 'NonNullType',
            type: { kind: 'NamedType', name: { kind: 'Name', value: 'JSON' } },
          },
        },
      ],
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'answerQuestion' },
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
                name: { kind: 'Name', value: 'answer' },
                value: {
                  kind: 'Variable',
                  name: { kind: 'Name', value: 'answer' },
                },
              },
            ],
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                {
                  kind: 'FragmentSpread',
                  name: { kind: 'Name', value: 'FilmRun' },
                },
              ],
            },
          },
        ],
      },
    },
    {
      kind: 'FragmentDefinition',
      name: { kind: 'Name', value: 'FilmQuestion' },
      typeCondition: {
        kind: 'NamedType',
        name: { kind: 'Name', value: 'Question' },
      },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          { kind: 'Field', name: { kind: 'Name', value: 'id' } },
          { kind: 'Field', name: { kind: 'Name', value: 'kind' } },
          { kind: 'Field', name: { kind: 'Name', value: 'message' } },
          { kind: 'Field', name: { kind: 'Name', value: 'pictures' } },
          { kind: 'Field', name: { kind: 'Name', value: 'details' } },
          { kind: 'Field', name: { kind: 'Name', value: 'proposed' } },
          { kind: 'Field', name: { kind: 'Name', value: 'previous' } },
          { kind: 'Field', name: { kind: 'Name', value: 'answer' } },
          { kind: 'Field', name: { kind: 'Name', value: 'answeredAt' } },
        ],
      },
    },
    {
      kind: 'FragmentDefinition',
      name: { kind: 'Name', value: 'FilmStep' },
      typeCondition: {
        kind: 'NamedType',
        name: { kind: 'Name', value: 'RunStep' },
      },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          { kind: 'Field', name: { kind: 'Name', value: 'id' } },
          { kind: 'Field', name: { kind: 'Name', value: 'stepId' } },
          { kind: 'Field', name: { kind: 'Name', value: 'label' } },
          { kind: 'Field', name: { kind: 'Name', value: 'description' } },
          { kind: 'Field', name: { kind: 'Name', value: 'needs' } },
          { kind: 'Field', name: { kind: 'Name', value: 'state' } },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'progress' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                { kind: 'Field', name: { kind: 'Name', value: 'done' } },
                { kind: 'Field', name: { kind: 'Name', value: 'total' } },
                { kind: 'Field', name: { kind: 'Name', value: 'note' } },
              ],
            },
          },
          { kind: 'Field', name: { kind: 'Name', value: 'duration' } },
          { kind: 'Field', name: { kind: 'Name', value: 'expectedSeconds' } },
          { kind: 'Field', name: { kind: 'Name', value: 'warnings' } },
          { kind: 'Field', name: { kind: 'Name', value: 'error' } },
          { kind: 'Field', name: { kind: 'Name', value: 'pictures' } },
          { kind: 'Field', name: { kind: 'Name', value: 'measurements' } },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'question' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                {
                  kind: 'FragmentSpread',
                  name: { kind: 'Name', value: 'FilmQuestion' },
                },
              ],
            },
          },
        ],
      },
    },
    {
      kind: 'FragmentDefinition',
      name: { kind: 'Name', value: 'FilmRun' },
      typeCondition: {
        kind: 'NamedType',
        name: { kind: 'Name', value: 'Run' },
      },
      selectionSet: {
        kind: 'SelectionSet',
        selections: [
          { kind: 'Field', name: { kind: 'Name', value: 'id' } },
          { kind: 'Field', name: { kind: 'Name', value: 'videoId' } },
          { kind: 'Field', name: { kind: 'Name', value: 'state' } },
          { kind: 'Field', name: { kind: 'Name', value: 'createdAt' } },
          { kind: 'Field', name: { kind: 'Name', value: 'startedAt' } },
          { kind: 'Field', name: { kind: 'Name', value: 'finishedAt' } },
          { kind: 'Field', name: { kind: 'Name', value: 'waitingForWorker' } },
          {
            kind: 'Field',
            name: { kind: 'Name', value: 'steps' },
            selectionSet: {
              kind: 'SelectionSet',
              selections: [
                {
                  kind: 'FragmentSpread',
                  name: { kind: 'Name', value: 'FilmStep' },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<
  FilmAnswerQuestionMutation,
  FilmAnswerQuestionMutationVariables
>;
