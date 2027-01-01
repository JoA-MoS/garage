import { setTimeout as delay } from 'node:timers/promises';

// The video API's own copy of what its worker sends
/* eslint-disable @nx/enforce-module-boundaries */
import {
  manifest,
  step,
  WORKER,
} from '../../../video-api/tests/support/run-operations';
/* eslint-enable @nx/enforce-module-boundaries */

import { send, WholeSystem } from './whole-system';

export interface Claim {
  lease: string;
  runId: string;
  stepId: string;
  answer: { answer: unknown } | null;
}

/**
 * A worker that makes two made-up steps. It talks to the video API itself, for
 * the gateway does not serve its operations.
 */
export async function startFakeWorker(system: WholeSystem, name = 'fake') {
  const report = <T>(query: string, variables: Record<string, unknown>) =>
    send<T>(
      `${system.videoUrl}/api/graphql`,
      system.workerAuthorization,
      query,
      variables,
    );
  const { registerWorker: workerId } = await report<{
    registerWorker: string;
  }>(WORKER.registerWorker, {
    name,
    manifest: manifest(step('halves'), step('tracks', ['halves'])),
    resources: ['cpu'],
  });

  const claimIfAny = async () =>
    (
      await report<{ claimStep: Claim | null }>(WORKER.claimStep, {
        workerId,
        free: ['cpu'],
      })
    ).claimStep;

  return {
    id: workerId,
    report,
    /** The next step, which there must be. */
    async claim(): Promise<Claim> {
      const claim = await claimIfAny();
      if (!claim) throw new Error('There is no step to claim');
      return claim;
    },
    /** The next step, as soon as there is one. */
    async waitForClaim(): Promise<Claim> {
      for (let tries = 0; tries < 200; tries++) {
        const claim = await claimIfAny();
        if (claim) return claim;
        await delay(100);
      }
      throw new Error('No step came');
    },
  };
}
