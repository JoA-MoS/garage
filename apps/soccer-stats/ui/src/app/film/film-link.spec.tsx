import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import FilmLink from './film-link';
import { aMembership, fakeFilmApi, refusal } from './testing/fake-film';

const show = async (answer: unknown) => {
  const api = fakeFilmApi({ FilmMemberships: () => answer });
  api.render(<FilmLink gameId="game" teamIds={['ours', 'theirs']} />);
  await waitFor(() => expect(api.asked('FilmMemberships')).toHaveLength(1));
  await new Promise((resolve) => setTimeout(resolve));
  return screen.queryByRole('link', { name: 'Film' });
};
const memberships = (...list: unknown[]) => ({ myTeamMemberships: list });

describe('FilmLink', () => {
  it.each(['OWNER', 'MANAGER', 'COACH'])('shows for an %s', async (role) => {
    await show(memberships(aMembership('ours', role)));
    expect(
      (await screen.findByRole('link', { name: 'Film' })).getAttribute('href'),
    ).toBe('/games/game/film');
  });

  it.each([
    ['a guest coach', memberships(aMembership('ours', 'GUEST_COACH'))],
    ['a player', memberships(aMembership('ours', 'PLAYER'))],
    ['a former coach', memberships(aMembership('ours', 'COACH', false))],
    ['staff of another team', memberships(aMembership('other', 'OWNER'))],
    ['nobody in particular', memberships()],
    ['an error', refusal('UNAUTHENTICATED')],
  ])('shows nothing for %s', async (_who, answer) => {
    expect(await show(answer)).toBeNull();
  });
});
