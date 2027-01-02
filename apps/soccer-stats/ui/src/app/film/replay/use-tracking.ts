import { useEffect, useRef, useState } from 'react';

import { createTracking } from './tracking';
import type { Tracking, TrackingLinks } from './tracking';

/**
 * The tracking of a film. `version` changes whenever `tracking` may have
 * something else to give.
 */
export function useTracking(
  links: TrackingLinks | null,
  onStale: () => void,
): { tracking: Tracking | null; version: number } {
  const [tracking, setTracking] = useState<Tracking | null>(null);
  const [version, setVersion] = useState(0);
  const latest = useRef({ links, onStale });
  useEffect(() => {
    latest.current = { links, onStale };
  });

  // The signature after the "?" changes each hour. It is the same file.
  const file = links?.info.split('?')[0];
  useEffect(() => {
    if (!file || !latest.current.links) return;
    const made = createTracking(latest.current.links, {
      onChange: () => setVersion((before) => before + 1),
      onStale: () => latest.current.onStale(),
    });
    setTracking(made);
    return () => {
      made.stop();
      setTracking(null);
    };
  }, [file]);

  useEffect(() => {
    if (links) tracking?.renew(links);
  }, [links, tracking]);

  return { tracking, version };
}
