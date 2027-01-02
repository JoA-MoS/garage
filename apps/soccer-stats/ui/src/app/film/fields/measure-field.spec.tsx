import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { findPlaces } from './find-place';
import { MeasureField } from './measure-field';
import type { Place } from './measure';
import type { SatelliteMapProps } from './satellite-map';

let map: SatelliteMapProps;
vi.mock('./satellite-map', () => ({
  default: (props: SatelliteMapProps) => {
    map = props;
    return <p>The map</p>;
  },
}));

vi.mock('./find-place', () => ({ findPlaces: vi.fn() }));

const NORTH = 110_614; // metres a degree, near enough, at 12.3456°
const EAST = 108_770;
/** So many metres east and north of a made-up place. */
const at = (x: number, y: number): Place => ({
  lat: 12.3456 + y / NORTH,
  lng: 65.4321 + x / EAST,
});
/** A field of about 72 × 48 m. */
const GOAL_A = [at(-36, -20), at(-36, 20)];
const GOAL_B = [at(36, -20), at(36, 20)];
const NEAR = [at(-30, -24), at(30, -24)];
const FAR = [at(-30, 24), at(30, 24)];

describe('measuring a field', () => {
  const onUse = vi.fn();
  const onType = vi.fn();
  beforeEach(() => vi.clearAllMocks());

  const button = (name: string | RegExp) =>
    screen.getByRole<HTMLButtonElement>('button', { name });
  const press = (name: string | RegExp) => fireEvent.click(button(name));
  const asked = () => screen.getByTestId('asked-line').textContent;
  const go = (text: string) => {
    fireEvent.change(screen.getByLabelText('Address of the field'), {
      target: { value: text },
    });
    press('Go');
  };
  const show = async () => {
    render(
      <MeasureField esriKey="key" players={9} onUse={onUse} onType={onType} />,
    );
    go('12.3456, 65.4321');
    await screen.findByText('The map');
  };
  const click = async (...places: Place[]) => {
    for (const place of places) {
      act(() => map.onClick(place));
    }
  };

  it('goes to coordinates that are pasted', async () => {
    await show();
    expect(map.centre).toEqual({ lat: 12.3456, lng: 65.4321, zoom: 18 });
    go('-1.5 2.5');
    expect(map.centre).toEqual({ lat: -1.5, lng: 2.5, zoom: 18 });
    expect(findPlaces).not.toHaveBeenCalled();
  });

  it('begins anew at another place, but not when none is found', async () => {
    await show();
    await click(...GOAL_A, ...GOAL_B, ...NEAR, ...FAR);
    vi.mocked(findPlaces).mockResolvedValue([]);
    go('nowhere');
    await screen.findByRole('alert');
    expect(button('Use this size').disabled).toBe(false);

    go('-1.5 2.5');
    expect(map.points).toEqual([]);
    expect(asked()).toContain('one goal line');
    expect(button('Use this size').disabled).toBe(true);
    expect(button('Undo').disabled).toBe(true);
  });

  describe('by address', () => {
    const PARK = { address: '1 Park Rd, Town', lat: 12, lng: 65 };
    const OTHER = { address: '1 Park Rd, Village', lat: 13, lng: 66 };
    const form = () =>
      render(
        <MeasureField
          esriKey="key"
          players={9}
          onUse={onUse}
          onType={onType}
        />,
      );

    it('goes near it, and begins once the field is clicked', async () => {
      vi.mocked(findPlaces).mockResolvedValue([PARK]);
      form();
      go(' 1 Park Rd ');
      await screen.findByText('The map');
      expect(vi.mocked(findPlaces).mock.lastCall?.slice(0, 2)).toEqual([
        '1 Park Rd',
        'key',
      ]);
      expect(map.centre).toEqual({ lat: 12, lng: 65, zoom: 16 });
      expect(asked()).toContain('click the middle of your field');
      expect(screen.queryByRole('button', { name: /goal line/ })).toBeNull();

      await click(at(0, 0));
      expect(map.centre).toEqual({ ...at(0, 0), zoom: 18 });
      expect(map.points).toEqual([]);
      expect(asked()).toContain('one goal line');
      await click(GOAL_A[0]);
      expect(map.points).toHaveLength(1);
    });

    it('offers the other places that it may be', async () => {
      vi.mocked(findPlaces).mockResolvedValue([PARK, OTHER]);
      form();
      go('1 Park Rd');
      await screen.findByText('The map');
      expect(button(PARK.address).getAttribute('aria-pressed')).toBe('true');
      press(OTHER.address);
      expect(map.centre).toEqual({ lat: 13, lng: 66, zoom: 16 });
      await click(at(0, 0));
      expect(screen.queryByRole('button', { name: PARK.address })).toBeNull();
    });

    it('says so when there is no such address', async () => {
      vi.mocked(findPlaces).mockResolvedValue([]);
      form();
      go('nowhere');
      expect((await screen.findByRole('alert')).textContent).toBe(
        'No such address was found. Add the town, or try a street nearby.',
      );
      expect(screen.queryByText('The map')).toBeNull();
    });

    it('says so when addresses cannot be looked up', async () => {
      vi.mocked(findPlaces).mockRejectedValue(new Error('403'));
      form();
      go('1 Park Rd');
      expect((await screen.findByRole('alert')).textContent).toBe(
        "Addresses can't be looked up now. Try again, paste the field's coordinates, or type the size instead.",
      );
    });

    it('does not let a slow answer undo a later search', async () => {
      let answer: (places: (typeof PARK)[]) => void = vi.fn();
      vi.mocked(findPlaces).mockReturnValue(
        new Promise((resolve) => (answer = resolve)),
      );
      form();
      go('1 Park Rd');
      go('12.3456, 65.4321');
      await screen.findByText('The map');
      await act(async () => answer([PARK]));
      expect(map.centre).toEqual({ lat: 12.3456, lng: 65.4321, zoom: 18 });
    });
  });

  it('asks for one line after the other, and gives the size', async () => {
    await show();
    expect(asked()).toContain('one goal line');
    expect(button('Use this size').disabled).toBe(true);
    await click(GOAL_A[0]);
    expect(asked()).toContain('one goal line');
    await click(GOAL_A[1]);
    expect(asked()).toContain('the other goal line');
    expect(button(/^one goal line.*✓ done/)).toBeTruthy();
    await click(...GOAL_B);
    expect(asked()).toContain('the near touchline');
    expect(
      screen.getByText(/Length 72\.\d m \(7[89]\.\d yards\)/),
    ).toBeTruthy();
    await click(...NEAR);
    expect(asked()).toContain('the far touchline');
    await click(...FAR);
    expect(asked()).toContain('All lines are done');
    expect(screen.getByText(/Width 48\.\d m \(52\.\d yards\)/)).toBeTruthy();

    press('Use this size');
    const [{ length_m, width_m }] = onUse.mock.lastCall ?? [];
    expect(length_m).toBeCloseTo(72, 0);
    expect(width_m).toBeCloseTo(48, 0);
  });

  it('takes the centre spot for a hidden touchline, and back', async () => {
    await show();
    await click(...GOAL_A, ...GOAL_B, ...NEAR);
    press("It's hidden: use the centre spot");
    expect(asked()).toContain('the centre spot');
    await click(at(0, 0));
    expect(screen.getByText(/Width 48\.\d m/)).toBeTruthy();
    press('Use the far touchline instead');
    expect(asked()).toContain('the far touchline');
    expect(screen.queryByText(/Width/)).toBeNull();
    await click(...FAR);
    expect(screen.getByText(/Width 48\.\d m/)).toBeTruthy();
  });

  it('lets a line be clicked anew, and a point be dragged', async () => {
    await show();
    await click(...GOAL_A, at(30, -20), at(30, 20));
    expect(screen.getByText(/Length 66\./)).toBeTruthy();
    press(/^the other goal line/);
    await click(...GOAL_B);
    expect(screen.getByText(/Length 72\./)).toBeTruthy();
    expect(asked()).toContain('the near touchline');

    for (const [i, place] of [at(40, -20), at(40, 20)].entries()) {
      act(() => map.onMove(map.points[2 + i].id, place));
    }
    expect(screen.getByText(/Length 76\./)).toBeTruthy();
  });

  it('keeps to the line that is chosen until it has its points', async () => {
    await show();
    await click(GOAL_A[0]);
    press(/^the near touchline/);
    await click(NEAR[0]);
    expect(asked()).toContain('the near touchline');
    await click(NEAR[1]);
    expect(map.points.map(({ line }) => line)).toEqual([
      'goal_a',
      'near',
      'near',
    ]);
    // Then back to the one that was left
    expect(asked()).toContain('one goal line');
  });

  it('draws nothing anew on a live update, which would end a drag', async () => {
    const form = () => (
      <MeasureField esriKey="key" players={9} onUse={onUse} onType={onType} />
    );
    const { rerender } = render(form());
    go('12.3456, 65.4321');
    await screen.findByText('The map');
    await click(...GOAL_A);
    const { points, centre } = map;
    rerender(form());
    expect(map.points).toBe(points);
    expect(map.centre).toBe(centre);
  });

  it('takes back one change after the other', async () => {
    await show();
    expect(button('Undo').disabled).toBe(true);
    await click(...GOAL_A, GOAL_B[0]);
    press('Undo');
    expect(map.points).toHaveLength(2);
    press('Undo');
    expect(map.points).toHaveLength(1);
    expect(asked()).toContain('one goal line');
    press('Undo');
    expect(button('Undo').disabled).toBe(true);
    expect(map.points).toEqual([]);
  });

  it('warns, and lets the size be used all the same', async () => {
    await show();
    await click(...GOAL_A, at(36, -20), at(40, 20), ...NEAR, ...FAR);
    expect(screen.getByText(/goal lines are not parallel/)).toBeTruthy();
    expect(button('Use this size').disabled).toBe(false);
  });

  it('warns of a size that is unusual for so many players', async () => {
    await show();
    await click(at(-45, -20), at(-45, 20), at(45, -20), at(45, 20));
    await click(...NEAR, ...FAR);
    expect(screen.getByText(/Fields for 9 players a side/)).toBeTruthy();
    expect(button('Use this size').disabled).toBe(false);
  });

  it('does not take a size that the settings refuse, and says why', async () => {
    await show();
    await click(at(-15, -20), at(-15, 20), at(15, -20), at(15, 20));
    await click(...NEAR, ...FAR);
    expect(screen.getByText(/length must be 40 to 120 m/)).toBeTruthy();
    expect(button('Use this size').disabled).toBe(true);
  });

  it('offers typing when the photo cannot be loaded', async () => {
    await show();
    act(() => map.onProblem());
    expect(screen.getByRole('alert').textContent).toContain(
      "The satellite photo can't be loaded. You can type the size instead.",
    );
    press('Type the size instead');
    expect(onType).toHaveBeenCalled();
  });
});
