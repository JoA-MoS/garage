import { GameSettings } from './game-settings.entity';
import { Question } from './question.entity';
import { Run } from './run.entity';
import { StepRun } from './step-run.entity';
import { Venue } from './venue.entity';
import { Video } from './video.entity';
import { Worker } from './worker.entity';

export * from './game-settings.entity';
export * from './is-uuid';
export * from './question.entity';
export * from './run.entity';
export * from './step-run.entity';
export * from './venue.entity';
export * from './video.entity';
export * from './worker.entity';

export const entities = [
  Video,
  GameSettings,
  Run,
  StepRun,
  Question,
  Worker,
  Venue,
];
