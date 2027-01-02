/** What the coach's page and the video worker send. */
const RUN_FIELDS = `
  id videoId state createdAt startedAt finishedAt waitingForWorker
  steps {
    id stepId label description needs resource state
    progress { done total note }
    duration expectedSeconds warnings error pictures measurements
    question {
      id kind message pictures details proposed previous answer answeredAt
    }
  }`;

export const COACH = {
  run: `query ($id: ID!) { run(id: $id) { ${RUN_FIELDS} } }`,
  video: `query ($id: ID!) {
    video(id: $id) { id settings { version document } runs { ${RUN_FIELDS} } }
  }`,
  saveSettings: `mutation ($videoId: ID!, $document: JSON!, $basedOn: Int!) {
    saveSettings(videoId: $videoId, document: $document, basedOn: $basedOn) {
      version document
    }
  }`,
  startRun: `mutation ($videoId: ID!) {
    startRun(videoId: $videoId) { ${RUN_FIELDS} }
  }`,
  cancelRun: `mutation ($id: ID!) { cancelRun(id: $id) { ${RUN_FIELDS} } }`,
  rerunFrom: `mutation ($runId: ID!, $stepId: ID!) {
    rerunFrom(runId: $runId, stepId: $stepId) { ${RUN_FIELDS} }
  }`,
  askAgain: `mutation ($runId: ID!, $stepId: ID!) {
    askAgain(runId: $runId, stepId: $stepId) { ${RUN_FIELDS} }
  }`,
  answerQuestion: `mutation ($id: ID!, $answer: JSON!) {
    answerQuestion(id: $id, answer: $answer) { ${RUN_FIELDS} }
  }`,
};

export const RUN_UPDATED = `subscription ($id: ID!) {
  runUpdated(runId: $id) { ${RUN_FIELDS} }
}`;

export const WORKER = {
  registerWorker: `mutation ($name: String!, $manifest: JSON!, $resources: [Resource!]!) {
    registerWorker(name: $name, manifest: $manifest, resources: $resources)
  }`,
  claimStep: `mutation ($workerId: ID!, $free: [Resource!]!) {
    claimStep(workerId: $workerId, free: $free) {
      lease runId videoId stepId version force settings
      answer {
        kind message pictures details proposed settingsPath answer
      }
    }
  }`,
  reportProgress: `mutation ($lease: ID!, $progress: StepProgressInput) {
    reportProgress(lease: $lease, progress: $progress) { cancel }
  }`,
  askQuestion: `mutation ($lease: ID!, $question: NewQuestion!) {
    askQuestion(lease: $lease, question: $question)
  }`,
  completeStep: `mutation ($lease: ID!, $result: StepResult!) {
    completeStep(lease: $lease, result: $result)
  }`,
  failStep: `mutation ($lease: ID!, $error: String!) {
    failStep(lease: $lease, error: $error)
  }`,
  releaseStep: `mutation ($lease: ID!) { releaseStep(lease: $lease) }`,
  saveRunSettings: `mutation ($lease: ID!, $changes: JSON!) {
    saveRunSettings(lease: $lease, changes: $changes)
  }`,
};

export const step = (
  id: string,
  needs: string[] = [],
  resource = 'cpu',
  pictures?: string[],
) => ({
  id,
  label: `The ${id}`,
  description: `Makes the ${id}`,
  needs,
  outputs: ['out.json'],
  settings: ['sources'],
  resource,
  version: 3,
  // Left out by workers from before this was asked for
  ...(pictures && { pictures }),
});

export const manifest = (...steps: ReturnType<typeof step>[]) => ({
  schema_version: 1,
  steps,
});

export const HALVES = {
  halftime_s: 1900,
  one_half: false,
  us_defends_first: 'left',
};

export const QUESTION = {
  kind: 'halves',
  message: 'When was half-time?',
  pictures: ['sheet.jpg'],
  details: { agreement: 0.5 },
  proposed: { halftime_s: 1800 },
  settingsPath: 'halves',
};

export const RESULT = {
  reused: false,
  cacheKey: 'key',
  outputs: [{ name: 'out.json', size: 3 }],
  measurements: { tracks: 2, error: null },
  warnings: ['Few tracks'],
};
