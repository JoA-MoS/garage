import * as Leaflet from 'leaflet';
import 'leaflet/dist/leaflet.css';
import './satellite-map.css';
import { useEffect, useRef } from 'react';

import type { Place } from './measure';

const SERVICE =
  'https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer';
/** Until the service has said whose pictures they are. */
const CREDIT = 'Esri, Maxar, Earthstar Geographics, and the GIS User Community';
const SHARPEST = 19;
const FAILED_TILES = 3;

export interface MapPoint extends Place {
  id: string;
  /** Points with the same line are joined. */
  line: string;
  color: string;
}

export interface View extends Place {
  zoom: number;
}

export interface SatelliteMapProps {
  esriKey: string;
  /** A new object moves the map there, also if it is the same place. */
  centre: View;
  /** A new array draws them anew, which ends a drag. */
  points: MapPoint[];
  onClick: (place: Place) => void;
  onMove: (id: string, place: Place) => void;
  /** The photo can't be loaded. */
  onProblem: () => void;
}

/**
 * Esri's satellite photo. Only this file knows Leaflet, and it is loaded apart
 * from the rest. Esri gets to know the area and the app's address, no more.
 * (And an address that is looked up: see find-place.ts.)
 */
export default function SatelliteMap(props: SatelliteMapProps) {
  const { esriKey, centre, points } = props;
  const holder = useRef<HTMLDivElement>(null);
  const map = useRef<Leaflet.Map | null>(null);
  const drawn = useRef<Leaflet.LayerGroup | null>(null);
  const latest = useRef(props);
  useEffect(() => {
    latest.current = props;
  });

  useEffect(() => {
    if (!holder.current) return;
    const { lat, lng, zoom } = latest.current.centre;
    const made = Leaflet.map(holder.current, {
      center: [lat, lng],
      zoom,
      maxZoom: SHARPEST + 3,
      doubleClickZoom: false,
    });
    made.attributionControl.setPrefix('Powered by Esri');
    made.on('click', ({ latlng, originalEvent }) => {
      // The second half of a double click is no second point
      if (originalEvent.detail <= 1) latest.current.onClick(placeOf(latlng));
    });

    let failed = 0;
    const token = encodeURIComponent(esriKey);
    Leaflet.tileLayer(`${SERVICE}/tile/{z}/{y}/{x}?token=${token}`, {
      maxNativeZoom: SHARPEST,
      maxZoom: SHARPEST + 3,
      referrerPolicy: 'strict-origin',
    })
      .on('tileload', () => (failed = 0))
      .on('tileerror', () => {
        failed += 1;
        if (failed === FAILED_TILES) latest.current.onProblem();
      })
      .addTo(made);

    const stop = new AbortController();
    void creditOf(token, stop.signal).then((credit) => {
      if (!stop.signal.aborted) made.attributionControl.addAttribution(credit);
    });

    map.current = made;
    drawn.current = Leaflet.layerGroup().addTo(made);
    return () => {
      stop.abort();
      made.remove();
      map.current = drawn.current = null;
    };
  }, [esriKey]);

  useEffect(() => {
    map.current?.setView([centre.lat, centre.lng], centre.zoom, {
      animate: false,
    });
  }, [centre]);

  useEffect(() => {
    const layer = drawn.current;
    if (!layer) return;
    layer.clearLayers();
    for (const line of new Set(points.map((point) => point.line))) {
      const ends = points.filter((point) => point.line === line);
      Leaflet.polyline(
        ends.map(({ lat, lng }) => [lat, lng]),
        { color: ends[0].color, weight: 2, interactive: false },
      ).addTo(layer);
    }
    for (const { id, lat, lng, color } of points) {
      Leaflet.marker([lat, lng], {
        draggable: true,
        keyboard: false,
        icon: Leaflet.divIcon({
          className: '',
          iconSize: [24, 24],
          html: `<span data-testid="map-point" style="display:block;width:24px;height:24px;border-radius:50%;border:2px solid ${color};background:radial-gradient(circle,${color} 2px,rgba(255,255,255,.25) 3px)"></span>`,
        }),
      })
        // At just its place, for a corner where two lines meet. The map would
        // round it to a pixel
        .on('click', ({ originalEvent }) => {
          if (originalEvent.detail <= 1) latest.current.onClick({ lat, lng });
        })
        .on('dragend', ({ target }) =>
          latest.current.onMove(id, placeOf(target.getLatLng())),
        )
        .addTo(layer);
    }
  }, [points, esriKey]);

  return (
    <div className="relative">
      <div
        ref={holder}
        role="application"
        aria-label="Satellite photo. Arrow keys move it, Enter places a point in its middle."
        className="satellite-map peer isolate h-[28rem] w-full rounded-md"
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || event.target !== holder.current) return;
          event.preventDefault();
          if (map.current) props.onClick(placeOf(map.current.getCenter()));
        }}
      />
      <span
        aria-hidden
        className="pointer-events-none absolute left-1/2 top-1/2 hidden -translate-x-1/2 -translate-y-1/2 text-2xl leading-none text-yellow-300 peer-focus-visible:block"
      >
        +
      </span>
    </div>
  );
}

const placeOf = ({ lat, lng }: Leaflet.LatLng): Place => ({ lat, lng });

/** Whose pictures they are, as the service says it, safe to show as HTML. */
async function creditOf(token: string, signal: AbortSignal): Promise<string> {
  let credit = CREDIT;
  try {
    const answer = await fetch(`${SERVICE}?f=json&token=${token}`, {
      signal,
      referrerPolicy: 'strict-origin',
    });
    const { copyrightText } = await answer.json();
    if (typeof copyrightText === 'string') credit = copyrightText || CREDIT;
  } catch {
    // The tiles tell whether the service can be reached
  }
  const text = document.createElement('span');
  text.textContent = credit;
  return text.innerHTML;
}
