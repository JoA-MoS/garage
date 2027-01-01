import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import SatelliteMap from './satellite-map';
import type { SatelliteMapProps } from './satellite-map';

// Leaflet looks for this to know that there is SVG, which jsdom leaves out
vi.hoisted(() => {
  Object.assign(SVGSVGElement.prototype, { createSVGRect: () => ({}) });
});

const CENTRE = { lat: 12.3456, lng: 65.4321, zoom: 18 };

describe('the satellite photo', () => {
  const asked: string[] = [];
  let credit: () => Promise<Partial<Response>>;
  beforeEach(() => {
    asked.length = 0;
    credit = async () => ({
      json: async () => ({ copyrightText: 'Source: <b>Sky</b> & Co' }),
    });
    vi.stubGlobal('fetch', (address: string) => {
      asked.push(address);
      return credit();
    });
    // jsdom has no layout, and without a size there are no tiles
    for (const side of ['clientWidth', 'clientHeight'] as const) {
      vi.spyOn(HTMLElement.prototype, side, 'get').mockReturnValue(500);
    }
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const show = async (changes: Partial<SatelliteMapProps> = {}) => {
    const props = {
      esriKey: 'a key',
      centre: CENTRE,
      points: [],
      onClick: vi.fn(),
      onMove: vi.fn(),
      onProblem: vi.fn(),
      ...changes,
    };
    const { container } = render(<SatelliteMap {...props} />);
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    return {
      ...props,
      map: screen.getByRole('application'),
      tiles: () =>
        Array.from(container.querySelectorAll<HTMLElement>('.leaflet-tile')),
    };
  };

  it('asks for tiles with the key, and for nothing else', async () => {
    const { tiles } = await show();
    expect(tiles().length).toBeGreaterThan(0);
    for (const tile of tiles()) {
      expect(tile.getAttribute('src')).toMatch(
        /^https:\/\/ibasemaps-api\.arcgis\.com\/arcgis\/rest\/services\/World_Imagery\/MapServer\/tile\/18\/\d+\/\d+\?token=a%20key$/,
      );
    }
    expect(asked).toEqual([expect.stringMatching(/MapServer\?f=json&token=/)]);
  });

  it('begins as close as it is told', async () => {
    const { tiles } = await show({ centre: { ...CENTRE, zoom: 16 } });
    expect(tiles()[0].getAttribute('src')).toContain('/tile/16/');
  });

  it("shows Esri's name and the service's own credit, as text", async () => {
    const { map } = await show();
    expect(map.textContent).toContain('Powered by Esri');
    expect(map.textContent).toContain('Source: <b>Sky</b> & Co');
  });

  it('shows a credit also when the service names none', async () => {
    credit = () => Promise.reject(new TypeError('no connection'));
    const { map } = await show();
    expect(map.textContent).toContain('GIS User Community');
  });

  it('places a point in its middle with Enter', async () => {
    const { map, onClick } = await show();
    expect(map.tabIndex).toBe(0);
    fireEvent.keyDown(map, { key: 'Enter' });
    const [{ lat, lng }] = vi.mocked(onClick).mock.lastCall ?? [];
    expect(lat).toBeCloseTo(CENTRE.lat, 4);
    expect(lng).toBeCloseTo(CENTRE.lng, 4);
  });

  it('takes a double click for one', async () => {
    const { map, onClick } = await show();
    fireEvent.click(map, { clientX: 250, clientY: 250, detail: 1 });
    fireEvent.click(map, { clientX: 250, clientY: 250, detail: 2 });
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('gives the very place of a point that is clicked again', async () => {
    const point = {
      id: 'a',
      line: 'near',
      color: 'red',
      lat: 12.3457,
      lng: 65.4322,
    };
    const { onClick } = await show({ points: [point] });
    fireEvent.click(screen.getByTestId('map-point'), { detail: 1 });
    expect(onClick).toHaveBeenCalledWith({ lat: 12.3457, lng: 65.4322 });
  });

  it('says once that the tiles do not come', async () => {
    const { tiles, onProblem } = await show();
    const [first, second, third, fourth] = tiles();
    fireEvent.error(first);
    fireEvent.error(second);
    expect(onProblem).not.toHaveBeenCalled();
    fireEvent.error(third);
    fireEvent.error(fourth);
    expect(onProblem).toHaveBeenCalledTimes(1);
  });

  it('bears a tile that is missing among others', async () => {
    const { tiles, onProblem } = await show();
    const all = tiles();
    for (let i = 0; i < 4; i += 2) {
      fireEvent.error(all[i]);
      fireEvent.load(all[i + 1]);
    }
    expect(onProblem).not.toHaveBeenCalled();
  });
});
