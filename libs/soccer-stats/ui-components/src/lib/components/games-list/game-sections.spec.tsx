import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { GamesList, type GamePresentationData } from './games-list';

const HOUR = 60 * 60 * 1000;
const at = (hours: number) => new Date(Date.now() + hours * HOUR).toISOString();

const game = (
  name: string | null,
  status: GamePresentationData['status'],
  scheduledStart: string | null,
): GamePresentationData => ({
  id: `${name}-${status}`,
  name,
  status,
  statusLabel: `label ${status}`,
  scheduledStart,
  homeTeam: { id: 'h', name: 'Lions' },
  awayTeam: { id: 'a', name: 'Riverside' },
});

const completed1 = game('Old final', 'COMPLETED', at(-500));
const completed2 = game('Last final', 'COMPLETED', at(-50));

const titles = (region: HTMLElement) =>
  within(region)
    .getAllByRole('heading', { level: 3 })
    .map((h) => h.textContent);

describe('GamesList sections', () => {
  it('shows live then upcoming games, with past games collapsed', () => {
    render(
      <GamesList
        games={{
          live: [game('Now', 'HALFTIME', at(-1))],
          upcoming: [
            game('Next', 'SCHEDULED', at(3)),
            game('Later', 'SCHEDULED', at(200)),
          ],
          past: [completed2, completed1],
        }}
        onGameClick={vi.fn()}
      />,
    );

    expect(titles(screen.getByRole('region', { name: 'Live games' }))).toEqual([
      'Now',
    ]);
    expect(
      titles(screen.getByRole('region', { name: 'Upcoming games' })),
    ).toEqual(['Next', 'Later']);
    expect(screen.queryByText('Last final')).toBeNull();
    expect(screen.getByText('label HALFTIME')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Past games \(2\)/ }));

    expect(titles(screen.getByRole('region', { name: 'Past games' }))).toEqual([
      'Last final',
      'Old final',
    ]);
  });

  it('expands past games when there is nothing else to show', () => {
    render(
      <GamesList
        games={{ live: [], upcoming: [], past: [completed1] }}
        onGameClick={vi.fn()}
      />,
    );

    expect(screen.getByText('Old final')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Past games/ }));
    expect(screen.queryByText('Old final')).toBeNull();
  });

  it('handles games with no name or start time', () => {
    render(
      <GamesList
        games={{
          live: [],
          upcoming: [game(null, 'SCHEDULED', null)],
          past: [],
        }}
        onGameClick={vi.fn()}
      />,
    );

    expect(screen.getByText('Lions vs Riverside')).toBeTruthy();
    expect(screen.getByText('No date set')).toBeTruthy();
  });
});
