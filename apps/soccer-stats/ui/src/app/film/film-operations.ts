import type { DocumentType } from '@garage/soccer-stats/graphql-codegen/film';
import { graphql } from '@garage/soccer-stats/graphql-codegen/film';

export const FilmQuestionFragment = graphql(`
  fragment FilmQuestion on Question {
    id
    kind
    message
    pictures
    details
    proposed
    previous
    answer
    answeredAt
  }
`);
export type FilmQuestion = DocumentType<typeof FilmQuestionFragment>;

export const FilmStepFragment = graphql(`
  fragment FilmStep on RunStep {
    id
    stepId
    label
    description
    needs
    state
    progress {
      done
      total
      note
    }
    duration
    expectedSeconds
    warnings
    error
    pictures
    measurements
    question {
      ...FilmQuestion
    }
  }
`);
export type FilmStep = DocumentType<typeof FilmStepFragment>;

export const FilmRunFragment = graphql(`
  fragment FilmRun on Run {
    id
    videoId
    state
    createdAt
    startedAt
    finishedAt
    waitingForWorker
    steps {
      ...FilmStep
    }
  }
`);
export type FilmRun = DocumentType<typeof FilmRunFragment>;

export const FilmVideoFragment = graphql(`
  fragment FilmVideo on Video {
    id
    gameId
    teamId
    state
    createdAt
    film
    replay {
      info
    }
    files {
      size
      uploaded
    }
    settings {
      version
      document
    }
    runs {
      id
      state
      createdAt
    }
  }
`);
export type FilmVideo = DocumentType<typeof FilmVideoFragment>;

export const FilmPageQuery = graphql(`
  query FilmPage($gameId: ID!) {
    game(id: $gameId) {
      id
      name
      teams {
        id
        team {
          id
          name
        }
      }
      videos {
        ...FilmVideo
      }
    }
    myTeamMemberships {
      ...FilmMembership
    }
  }
`);

export const ReplayPageQuery = graphql(`
  query ReplayPage($gameId: ID!) {
    game(id: $gameId) {
      id
      name
      teams {
        id
        team {
          id
          name
        }
      }
      videos {
        id
        film
        replay {
          info
          windows
        }
      }
    }
    myTeamMemberships {
      ...FilmMembership
    }
  }
`);

export const FilmMembershipFragment = graphql(`
  fragment FilmMembership on TeamMember {
    id
    teamId
    isActive
    roles {
      id
      role
    }
  }
`);
export type FilmMembership = DocumentType<typeof FilmMembershipFragment>;

export const FilmMembershipsQuery = graphql(`
  query FilmMemberships {
    myTeamMemberships {
      ...FilmMembership
    }
  }
`);

export const FilmVideoQuery = graphql(`
  query FilmVideo($id: ID!) {
    video(id: $id) {
      ...FilmVideo
    }
  }
`);

export const FilmRunQuery = graphql(`
  query FilmRun($id: ID!) {
    run(id: $id) {
      ...FilmRun
    }
  }
`);

export const FilmRunUpdated = graphql(`
  subscription FilmRunUpdated($id: ID!) {
    runUpdated(runId: $id) {
      ...FilmRun
    }
  }
`);

export const FilmVenueFragment = graphql(`
  fragment FilmVenue on Venue {
    id
    name
    lengthM
    widthM
    boxes
    snapLines
  }
`);
export type FilmVenue = DocumentType<typeof FilmVenueFragment>;

export const VenuesQuery = graphql(`
  query FilmVenues($teamId: ID!) {
    venues(teamId: $teamId) {
      ...FilmVenue
    }
  }
`);

export const SaveVenue = graphql(`
  mutation FilmSaveVenue($teamId: ID!, $venue: VenueInput!, $id: ID) {
    saveVenue(teamId: $teamId, venue: $venue, id: $id) {
      ...FilmVenue
    }
  }
`);

export const DeleteVenue = graphql(`
  mutation FilmDeleteVenue($id: ID!) {
    deleteVenue(id: $id)
  }
`);

export const CreateVideo = graphql(`
  mutation FilmCreateVideo(
    $gameId: ID!
    $teamId: ID!
    $files: [NewVideoFile!]!
  ) {
    createVideo(gameId: $gameId, teamId: $teamId, files: $files) {
      video {
        ...FilmVideo
      }
      uploadUrls
    }
  }
`);

export const DeleteVideo = graphql(`
  mutation FilmDeleteVideo($id: ID!) {
    deleteVideo(id: $id)
  }
`);

export const SaveSettings = graphql(`
  mutation FilmSaveSettings($videoId: ID!, $document: JSON!, $basedOn: Int!) {
    saveSettings(videoId: $videoId, document: $document, basedOn: $basedOn) {
      version
      document
    }
  }
`);

export const StartRun = graphql(`
  mutation FilmStartRun($videoId: ID!) {
    startRun(videoId: $videoId) {
      ...FilmRun
    }
  }
`);

export const CancelRun = graphql(`
  mutation FilmCancelRun($id: ID!) {
    cancelRun(id: $id) {
      ...FilmRun
    }
  }
`);

export const RerunFrom = graphql(`
  mutation FilmRerunFrom($runId: ID!, $stepId: ID!) {
    rerunFrom(runId: $runId, stepId: $stepId) {
      ...FilmRun
    }
  }
`);

export const AskAgain = graphql(`
  mutation FilmAskAgain($runId: ID!, $stepId: ID!) {
    askAgain(runId: $runId, stepId: $stepId) {
      ...FilmRun
    }
  }
`);

export const AnswerQuestion = graphql(`
  mutation FilmAnswerQuestion($id: ID!, $answer: JSON!) {
    answerQuestion(id: $id, answer: $answer) {
      ...FilmRun
    }
  }
`);
