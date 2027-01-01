import type { Place } from './measure';

const SERVICE =
  'https://geocode-api.arcgis.com/arcgis/rest/services/World/GeocodeServer/findAddressCandidates';
const MOST = 5;

export interface FoundPlace extends Place {
  address: string;
}

interface Answer {
  candidates?: { address: string; location: { x: number; y: number } }[];
}

/** Where an address may be, the likeliest first. Esri's answer isn't kept. */
export async function findPlaces(
  address: string,
  esriKey: string,
  signal: AbortSignal,
): Promise<FoundPlace[]> {
  // Posted, for a link with the address in it would be logged on its way
  const response = await fetch(SERVICE, {
    method: 'POST',
    body: new URLSearchParams({
      f: 'json',
      singleLine: address,
      maxLocations: `${MOST}`,
      token: esriKey,
    }),
    signal,
    referrerPolicy: 'strict-origin',
  });
  // A refusal comes with a 200, and without candidates
  const { candidates }: Answer = await response.json();
  if (!candidates) throw new Error('The address service refused');
  const places = new Map<string, FoundPlace>();
  for (const { address, location } of candidates) {
    if (!places.has(address)) {
      places.set(address, { address, lat: location.y, lng: location.x });
    }
  }
  return [...places.values()];
}
