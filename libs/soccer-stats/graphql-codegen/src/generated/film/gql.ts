/* eslint-disable */
import * as types from './graphql';
import { TypedDocumentNode as DocumentNode } from '@graphql-typed-document-node/core';

/**
 * Map of all GraphQL operations in the project.
 *
 * This map has several performance disadvantages:
 * 1. It is not tree-shakeable, so it will include all operations in the project.
 * 2. It is not minifiable, so the string of a GraphQL query will be multiple times inside the bundle.
 * 3. It does not support dead code elimination, so it will add unused operations.
 *
 * Therefore it is highly recommended to use the babel or swc plugin for production.
 * Learn more about it here: https://the-guild.dev/graphql/codegen/plugins/presets/preset-client#reducing-bundle-size
 */
type Documents = {
  '\n  fragment FilmQuestion on Question {\n    id\n    kind\n    message\n    pictures\n    details\n    proposed\n    previous\n    answer\n    answeredAt\n  }\n': typeof types.FilmQuestionFragmentDoc;
  '\n  fragment FilmStep on RunStep {\n    id\n    stepId\n    label\n    description\n    needs\n    state\n    progress {\n      done\n      total\n      note\n    }\n    duration\n    expectedSeconds\n    warnings\n    error\n    pictures\n    measurements\n    question {\n      ...FilmQuestion\n    }\n  }\n': typeof types.FilmStepFragmentDoc;
  '\n  fragment FilmRun on Run {\n    id\n    videoId\n    state\n    createdAt\n    startedAt\n    finishedAt\n    waitingForWorker\n    steps {\n      ...FilmStep\n    }\n  }\n': typeof types.FilmRunFragmentDoc;
  '\n  fragment FilmVideo on Video {\n    id\n    gameId\n    teamId\n    state\n    createdAt\n    film\n    replay {\n      info\n    }\n    files {\n      size\n      uploaded\n    }\n    settings {\n      version\n      document\n    }\n    runs {\n      id\n      state\n      createdAt\n    }\n  }\n': typeof types.FilmVideoFragmentDoc;
  '\n  query FilmPage($gameId: ID!) {\n    game(id: $gameId) {\n      id\n      name\n      teams {\n        id\n        team {\n          id\n          name\n        }\n      }\n      videos {\n        ...FilmVideo\n      }\n    }\n    myTeamMemberships {\n      ...FilmMembership\n    }\n  }\n': typeof types.FilmPageDocument;
  '\n  query ReplayPage($gameId: ID!) {\n    game(id: $gameId) {\n      id\n      name\n      teams {\n        id\n        team {\n          id\n          name\n        }\n      }\n      videos {\n        id\n        film\n        replay {\n          info\n          windows\n        }\n      }\n    }\n    myTeamMemberships {\n      ...FilmMembership\n    }\n  }\n': typeof types.ReplayPageDocument;
  '\n  fragment FilmMembership on TeamMember {\n    id\n    teamId\n    isActive\n    roles {\n      id\n      role\n    }\n  }\n': typeof types.FilmMembershipFragmentDoc;
  '\n  query FilmMemberships {\n    myTeamMemberships {\n      ...FilmMembership\n    }\n  }\n': typeof types.FilmMembershipsDocument;
  '\n  query FilmVideo($id: ID!) {\n    video(id: $id) {\n      ...FilmVideo\n    }\n  }\n': typeof types.FilmVideoDocument;
  '\n  query FilmRun($id: ID!) {\n    run(id: $id) {\n      ...FilmRun\n    }\n  }\n': typeof types.FilmRunDocument;
  '\n  subscription FilmRunUpdated($id: ID!) {\n    runUpdated(runId: $id) {\n      ...FilmRun\n    }\n  }\n': typeof types.FilmRunUpdatedDocument;
  '\n  fragment FilmVenue on Venue {\n    id\n    name\n    lengthM\n    widthM\n    boxes\n    snapLines\n  }\n': typeof types.FilmVenueFragmentDoc;
  '\n  query FilmVenues($teamId: ID!) {\n    venues(teamId: $teamId) {\n      ...FilmVenue\n    }\n  }\n': typeof types.FilmVenuesDocument;
  '\n  mutation FilmSaveVenue($teamId: ID!, $venue: VenueInput!, $id: ID) {\n    saveVenue(teamId: $teamId, venue: $venue, id: $id) {\n      ...FilmVenue\n    }\n  }\n': typeof types.FilmSaveVenueDocument;
  '\n  mutation FilmDeleteVenue($id: ID!) {\n    deleteVenue(id: $id)\n  }\n': typeof types.FilmDeleteVenueDocument;
  '\n  mutation FilmCreateVideo(\n    $gameId: ID!\n    $teamId: ID!\n    $files: [NewVideoFile!]!\n  ) {\n    createVideo(gameId: $gameId, teamId: $teamId, files: $files) {\n      video {\n        ...FilmVideo\n      }\n      uploadUrls\n    }\n  }\n': typeof types.FilmCreateVideoDocument;
  '\n  mutation FilmDeleteVideo($id: ID!) {\n    deleteVideo(id: $id)\n  }\n': typeof types.FilmDeleteVideoDocument;
  '\n  mutation FilmSaveSettings($videoId: ID!, $document: JSON!, $basedOn: Int!) {\n    saveSettings(videoId: $videoId, document: $document, basedOn: $basedOn) {\n      version\n      document\n    }\n  }\n': typeof types.FilmSaveSettingsDocument;
  '\n  mutation FilmStartRun($videoId: ID!) {\n    startRun(videoId: $videoId) {\n      ...FilmRun\n    }\n  }\n': typeof types.FilmStartRunDocument;
  '\n  mutation FilmCancelRun($id: ID!) {\n    cancelRun(id: $id) {\n      ...FilmRun\n    }\n  }\n': typeof types.FilmCancelRunDocument;
  '\n  mutation FilmRerunFrom($runId: ID!, $stepId: ID!) {\n    rerunFrom(runId: $runId, stepId: $stepId) {\n      ...FilmRun\n    }\n  }\n': typeof types.FilmRerunFromDocument;
  '\n  mutation FilmAskAgain($runId: ID!, $stepId: ID!) {\n    askAgain(runId: $runId, stepId: $stepId) {\n      ...FilmRun\n    }\n  }\n': typeof types.FilmAskAgainDocument;
  '\n  mutation FilmAnswerQuestion($id: ID!, $answer: JSON!) {\n    answerQuestion(id: $id, answer: $answer) {\n      ...FilmRun\n    }\n  }\n': typeof types.FilmAnswerQuestionDocument;
};
const documents: Documents = {
  '\n  fragment FilmQuestion on Question {\n    id\n    kind\n    message\n    pictures\n    details\n    proposed\n    previous\n    answer\n    answeredAt\n  }\n':
    types.FilmQuestionFragmentDoc,
  '\n  fragment FilmStep on RunStep {\n    id\n    stepId\n    label\n    description\n    needs\n    state\n    progress {\n      done\n      total\n      note\n    }\n    duration\n    expectedSeconds\n    warnings\n    error\n    pictures\n    measurements\n    question {\n      ...FilmQuestion\n    }\n  }\n':
    types.FilmStepFragmentDoc,
  '\n  fragment FilmRun on Run {\n    id\n    videoId\n    state\n    createdAt\n    startedAt\n    finishedAt\n    waitingForWorker\n    steps {\n      ...FilmStep\n    }\n  }\n':
    types.FilmRunFragmentDoc,
  '\n  fragment FilmVideo on Video {\n    id\n    gameId\n    teamId\n    state\n    createdAt\n    film\n    replay {\n      info\n    }\n    files {\n      size\n      uploaded\n    }\n    settings {\n      version\n      document\n    }\n    runs {\n      id\n      state\n      createdAt\n    }\n  }\n':
    types.FilmVideoFragmentDoc,
  '\n  query FilmPage($gameId: ID!) {\n    game(id: $gameId) {\n      id\n      name\n      teams {\n        id\n        team {\n          id\n          name\n        }\n      }\n      videos {\n        ...FilmVideo\n      }\n    }\n    myTeamMemberships {\n      ...FilmMembership\n    }\n  }\n':
    types.FilmPageDocument,
  '\n  query ReplayPage($gameId: ID!) {\n    game(id: $gameId) {\n      id\n      name\n      teams {\n        id\n        team {\n          id\n          name\n        }\n      }\n      videos {\n        id\n        film\n        replay {\n          info\n          windows\n        }\n      }\n    }\n    myTeamMemberships {\n      ...FilmMembership\n    }\n  }\n':
    types.ReplayPageDocument,
  '\n  fragment FilmMembership on TeamMember {\n    id\n    teamId\n    isActive\n    roles {\n      id\n      role\n    }\n  }\n':
    types.FilmMembershipFragmentDoc,
  '\n  query FilmMemberships {\n    myTeamMemberships {\n      ...FilmMembership\n    }\n  }\n':
    types.FilmMembershipsDocument,
  '\n  query FilmVideo($id: ID!) {\n    video(id: $id) {\n      ...FilmVideo\n    }\n  }\n':
    types.FilmVideoDocument,
  '\n  query FilmRun($id: ID!) {\n    run(id: $id) {\n      ...FilmRun\n    }\n  }\n':
    types.FilmRunDocument,
  '\n  subscription FilmRunUpdated($id: ID!) {\n    runUpdated(runId: $id) {\n      ...FilmRun\n    }\n  }\n':
    types.FilmRunUpdatedDocument,
  '\n  fragment FilmVenue on Venue {\n    id\n    name\n    lengthM\n    widthM\n    boxes\n    snapLines\n  }\n':
    types.FilmVenueFragmentDoc,
  '\n  query FilmVenues($teamId: ID!) {\n    venues(teamId: $teamId) {\n      ...FilmVenue\n    }\n  }\n':
    types.FilmVenuesDocument,
  '\n  mutation FilmSaveVenue($teamId: ID!, $venue: VenueInput!, $id: ID) {\n    saveVenue(teamId: $teamId, venue: $venue, id: $id) {\n      ...FilmVenue\n    }\n  }\n':
    types.FilmSaveVenueDocument,
  '\n  mutation FilmDeleteVenue($id: ID!) {\n    deleteVenue(id: $id)\n  }\n':
    types.FilmDeleteVenueDocument,
  '\n  mutation FilmCreateVideo(\n    $gameId: ID!\n    $teamId: ID!\n    $files: [NewVideoFile!]!\n  ) {\n    createVideo(gameId: $gameId, teamId: $teamId, files: $files) {\n      video {\n        ...FilmVideo\n      }\n      uploadUrls\n    }\n  }\n':
    types.FilmCreateVideoDocument,
  '\n  mutation FilmDeleteVideo($id: ID!) {\n    deleteVideo(id: $id)\n  }\n':
    types.FilmDeleteVideoDocument,
  '\n  mutation FilmSaveSettings($videoId: ID!, $document: JSON!, $basedOn: Int!) {\n    saveSettings(videoId: $videoId, document: $document, basedOn: $basedOn) {\n      version\n      document\n    }\n  }\n':
    types.FilmSaveSettingsDocument,
  '\n  mutation FilmStartRun($videoId: ID!) {\n    startRun(videoId: $videoId) {\n      ...FilmRun\n    }\n  }\n':
    types.FilmStartRunDocument,
  '\n  mutation FilmCancelRun($id: ID!) {\n    cancelRun(id: $id) {\n      ...FilmRun\n    }\n  }\n':
    types.FilmCancelRunDocument,
  '\n  mutation FilmRerunFrom($runId: ID!, $stepId: ID!) {\n    rerunFrom(runId: $runId, stepId: $stepId) {\n      ...FilmRun\n    }\n  }\n':
    types.FilmRerunFromDocument,
  '\n  mutation FilmAskAgain($runId: ID!, $stepId: ID!) {\n    askAgain(runId: $runId, stepId: $stepId) {\n      ...FilmRun\n    }\n  }\n':
    types.FilmAskAgainDocument,
  '\n  mutation FilmAnswerQuestion($id: ID!, $answer: JSON!) {\n    answerQuestion(id: $id, answer: $answer) {\n      ...FilmRun\n    }\n  }\n':
    types.FilmAnswerQuestionDocument,
};

/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 *
 *
 * @example
 * ```ts
 * const query = graphql(`query GetUser($id: ID!) { user(id: $id) { name } }`);
 * ```
 *
 * The query argument is unknown!
 * Please regenerate the types.
 */
export function graphql(source: string): unknown;

/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(
  source: '\n  fragment FilmQuestion on Question {\n    id\n    kind\n    message\n    pictures\n    details\n    proposed\n    previous\n    answer\n    answeredAt\n  }\n',
): (typeof documents)['\n  fragment FilmQuestion on Question {\n    id\n    kind\n    message\n    pictures\n    details\n    proposed\n    previous\n    answer\n    answeredAt\n  }\n'];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(
  source: '\n  fragment FilmStep on RunStep {\n    id\n    stepId\n    label\n    description\n    needs\n    state\n    progress {\n      done\n      total\n      note\n    }\n    duration\n    expectedSeconds\n    warnings\n    error\n    pictures\n    measurements\n    question {\n      ...FilmQuestion\n    }\n  }\n',
): (typeof documents)['\n  fragment FilmStep on RunStep {\n    id\n    stepId\n    label\n    description\n    needs\n    state\n    progress {\n      done\n      total\n      note\n    }\n    duration\n    expectedSeconds\n    warnings\n    error\n    pictures\n    measurements\n    question {\n      ...FilmQuestion\n    }\n  }\n'];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(
  source: '\n  fragment FilmRun on Run {\n    id\n    videoId\n    state\n    createdAt\n    startedAt\n    finishedAt\n    waitingForWorker\n    steps {\n      ...FilmStep\n    }\n  }\n',
): (typeof documents)['\n  fragment FilmRun on Run {\n    id\n    videoId\n    state\n    createdAt\n    startedAt\n    finishedAt\n    waitingForWorker\n    steps {\n      ...FilmStep\n    }\n  }\n'];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(
  source: '\n  fragment FilmVideo on Video {\n    id\n    gameId\n    teamId\n    state\n    createdAt\n    film\n    replay {\n      info\n    }\n    files {\n      size\n      uploaded\n    }\n    settings {\n      version\n      document\n    }\n    runs {\n      id\n      state\n      createdAt\n    }\n  }\n',
): (typeof documents)['\n  fragment FilmVideo on Video {\n    id\n    gameId\n    teamId\n    state\n    createdAt\n    film\n    replay {\n      info\n    }\n    files {\n      size\n      uploaded\n    }\n    settings {\n      version\n      document\n    }\n    runs {\n      id\n      state\n      createdAt\n    }\n  }\n'];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(
  source: '\n  query FilmPage($gameId: ID!) {\n    game(id: $gameId) {\n      id\n      name\n      teams {\n        id\n        team {\n          id\n          name\n        }\n      }\n      videos {\n        ...FilmVideo\n      }\n    }\n    myTeamMemberships {\n      ...FilmMembership\n    }\n  }\n',
): (typeof documents)['\n  query FilmPage($gameId: ID!) {\n    game(id: $gameId) {\n      id\n      name\n      teams {\n        id\n        team {\n          id\n          name\n        }\n      }\n      videos {\n        ...FilmVideo\n      }\n    }\n    myTeamMemberships {\n      ...FilmMembership\n    }\n  }\n'];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(
  source: '\n  query ReplayPage($gameId: ID!) {\n    game(id: $gameId) {\n      id\n      name\n      teams {\n        id\n        team {\n          id\n          name\n        }\n      }\n      videos {\n        id\n        film\n        replay {\n          info\n          windows\n        }\n      }\n    }\n    myTeamMemberships {\n      ...FilmMembership\n    }\n  }\n',
): (typeof documents)['\n  query ReplayPage($gameId: ID!) {\n    game(id: $gameId) {\n      id\n      name\n      teams {\n        id\n        team {\n          id\n          name\n        }\n      }\n      videos {\n        id\n        film\n        replay {\n          info\n          windows\n        }\n      }\n    }\n    myTeamMemberships {\n      ...FilmMembership\n    }\n  }\n'];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(
  source: '\n  fragment FilmMembership on TeamMember {\n    id\n    teamId\n    isActive\n    roles {\n      id\n      role\n    }\n  }\n',
): (typeof documents)['\n  fragment FilmMembership on TeamMember {\n    id\n    teamId\n    isActive\n    roles {\n      id\n      role\n    }\n  }\n'];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(
  source: '\n  query FilmMemberships {\n    myTeamMemberships {\n      ...FilmMembership\n    }\n  }\n',
): (typeof documents)['\n  query FilmMemberships {\n    myTeamMemberships {\n      ...FilmMembership\n    }\n  }\n'];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(
  source: '\n  query FilmVideo($id: ID!) {\n    video(id: $id) {\n      ...FilmVideo\n    }\n  }\n',
): (typeof documents)['\n  query FilmVideo($id: ID!) {\n    video(id: $id) {\n      ...FilmVideo\n    }\n  }\n'];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(
  source: '\n  query FilmRun($id: ID!) {\n    run(id: $id) {\n      ...FilmRun\n    }\n  }\n',
): (typeof documents)['\n  query FilmRun($id: ID!) {\n    run(id: $id) {\n      ...FilmRun\n    }\n  }\n'];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(
  source: '\n  subscription FilmRunUpdated($id: ID!) {\n    runUpdated(runId: $id) {\n      ...FilmRun\n    }\n  }\n',
): (typeof documents)['\n  subscription FilmRunUpdated($id: ID!) {\n    runUpdated(runId: $id) {\n      ...FilmRun\n    }\n  }\n'];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(
  source: '\n  fragment FilmVenue on Venue {\n    id\n    name\n    lengthM\n    widthM\n    boxes\n    snapLines\n  }\n',
): (typeof documents)['\n  fragment FilmVenue on Venue {\n    id\n    name\n    lengthM\n    widthM\n    boxes\n    snapLines\n  }\n'];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(
  source: '\n  query FilmVenues($teamId: ID!) {\n    venues(teamId: $teamId) {\n      ...FilmVenue\n    }\n  }\n',
): (typeof documents)['\n  query FilmVenues($teamId: ID!) {\n    venues(teamId: $teamId) {\n      ...FilmVenue\n    }\n  }\n'];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(
  source: '\n  mutation FilmSaveVenue($teamId: ID!, $venue: VenueInput!, $id: ID) {\n    saveVenue(teamId: $teamId, venue: $venue, id: $id) {\n      ...FilmVenue\n    }\n  }\n',
): (typeof documents)['\n  mutation FilmSaveVenue($teamId: ID!, $venue: VenueInput!, $id: ID) {\n    saveVenue(teamId: $teamId, venue: $venue, id: $id) {\n      ...FilmVenue\n    }\n  }\n'];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(
  source: '\n  mutation FilmDeleteVenue($id: ID!) {\n    deleteVenue(id: $id)\n  }\n',
): (typeof documents)['\n  mutation FilmDeleteVenue($id: ID!) {\n    deleteVenue(id: $id)\n  }\n'];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(
  source: '\n  mutation FilmCreateVideo(\n    $gameId: ID!\n    $teamId: ID!\n    $files: [NewVideoFile!]!\n  ) {\n    createVideo(gameId: $gameId, teamId: $teamId, files: $files) {\n      video {\n        ...FilmVideo\n      }\n      uploadUrls\n    }\n  }\n',
): (typeof documents)['\n  mutation FilmCreateVideo(\n    $gameId: ID!\n    $teamId: ID!\n    $files: [NewVideoFile!]!\n  ) {\n    createVideo(gameId: $gameId, teamId: $teamId, files: $files) {\n      video {\n        ...FilmVideo\n      }\n      uploadUrls\n    }\n  }\n'];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(
  source: '\n  mutation FilmDeleteVideo($id: ID!) {\n    deleteVideo(id: $id)\n  }\n',
): (typeof documents)['\n  mutation FilmDeleteVideo($id: ID!) {\n    deleteVideo(id: $id)\n  }\n'];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(
  source: '\n  mutation FilmSaveSettings($videoId: ID!, $document: JSON!, $basedOn: Int!) {\n    saveSettings(videoId: $videoId, document: $document, basedOn: $basedOn) {\n      version\n      document\n    }\n  }\n',
): (typeof documents)['\n  mutation FilmSaveSettings($videoId: ID!, $document: JSON!, $basedOn: Int!) {\n    saveSettings(videoId: $videoId, document: $document, basedOn: $basedOn) {\n      version\n      document\n    }\n  }\n'];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(
  source: '\n  mutation FilmStartRun($videoId: ID!) {\n    startRun(videoId: $videoId) {\n      ...FilmRun\n    }\n  }\n',
): (typeof documents)['\n  mutation FilmStartRun($videoId: ID!) {\n    startRun(videoId: $videoId) {\n      ...FilmRun\n    }\n  }\n'];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(
  source: '\n  mutation FilmCancelRun($id: ID!) {\n    cancelRun(id: $id) {\n      ...FilmRun\n    }\n  }\n',
): (typeof documents)['\n  mutation FilmCancelRun($id: ID!) {\n    cancelRun(id: $id) {\n      ...FilmRun\n    }\n  }\n'];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(
  source: '\n  mutation FilmRerunFrom($runId: ID!, $stepId: ID!) {\n    rerunFrom(runId: $runId, stepId: $stepId) {\n      ...FilmRun\n    }\n  }\n',
): (typeof documents)['\n  mutation FilmRerunFrom($runId: ID!, $stepId: ID!) {\n    rerunFrom(runId: $runId, stepId: $stepId) {\n      ...FilmRun\n    }\n  }\n'];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(
  source: '\n  mutation FilmAskAgain($runId: ID!, $stepId: ID!) {\n    askAgain(runId: $runId, stepId: $stepId) {\n      ...FilmRun\n    }\n  }\n',
): (typeof documents)['\n  mutation FilmAskAgain($runId: ID!, $stepId: ID!) {\n    askAgain(runId: $runId, stepId: $stepId) {\n      ...FilmRun\n    }\n  }\n'];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(
  source: '\n  mutation FilmAnswerQuestion($id: ID!, $answer: JSON!) {\n    answerQuestion(id: $id, answer: $answer) {\n      ...FilmRun\n    }\n  }\n',
): (typeof documents)['\n  mutation FilmAnswerQuestion($id: ID!, $answer: JSON!) {\n    answerQuestion(id: $id, answer: $answer) {\n      ...FilmRun\n    }\n  }\n'];

export function graphql(source: string) {
  return (documents as any)[source] ?? {};
}

export type DocumentType<TDocumentNode extends DocumentNode<any, any>> =
  TDocumentNode extends DocumentNode<infer TType, any> ? TType : never;
