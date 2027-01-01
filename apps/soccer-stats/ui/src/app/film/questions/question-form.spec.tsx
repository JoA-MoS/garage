import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { CombinedGraphQLErrors } from '@apollo/client/errors';
import { describe, expect, it, vi } from 'vitest';

import { FilmPage } from '../film-page';
import type { FilmQuestion } from '../film-operations';
import {
  aPage,
  aQuestion,
  aRun,
  aStep,
  aVideo,
  fakeFilmApi,
  refusal,
} from '../testing/fake-film';

import { QuestionForm } from './question-form';

const halves = (changes: Partial<FilmQuestion> = {}) =>
  aQuestion('halves', {
    message: 'Say when half-time was',
    proposed: { halftime_s: 2070, one_half: false, us_defends_first: 'left' },
    ...changes,
  });
const time = () => screen.getByLabelText<HTMLInputElement>('Half-time');
const send = () =>
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
const refused = (code: string) =>
  new CombinedGraphQLErrors({ data: null, errors: [refusal(code)] });

describe('answering a question', () => {
  const show = (
    question: FilmQuestion,
    onAnswer = vi.fn(async () => undefined),
  ) => {
    const form = (question: FilmQuestion) => (
      <QuestionForm question={question} video={aVideo()} onAnswer={onAnswer} />
    );
    const view = render(form(question));
    return {
      onAnswer,
      change: (next: FilmQuestion) => view.rerender(form(next)),
    };
  };

  it('sends it once, and says that the worker is looking', async () => {
    const { onAnswer, change } = show(halves());
    send();
    expect(
      await screen.findByText(
        'Sent. The worker goes on with it as soon as it is free.',
      ),
    ).toBeTruthy();
    expect(onAnswer).toHaveBeenCalledTimes(1);
    expect(time().matches(':disabled')).toBe(true);
    expect(screen.queryByRole('button', { name: 'Send' })).toBeNull();

    change(halves({ answeredAt: '2030-01-02T11:30:00Z' }));
    expect(
      screen.getByText(
        'Sent. The worker goes on with it as soon as it is free.',
      ),
    ).toBeTruthy();
  });

  it('is closed if it was answered before the page was opened', () => {
    show(halves({ answeredAt: '2030-01-02T11:30:00Z' }));
    expect(
      screen.getByText(
        'Sent. The worker goes on with it as soon as it is free.',
      ),
    ).toBeTruthy();
    expect(time().matches(':disabled')).toBe(true);
  });

  it('says that someone else has answered it', async () => {
    show(
      halves(),
      vi.fn(async () => {
        throw refused('QUESTION_CLOSED');
      }),
    );
    send();
    expect(
      await screen.findByText('This question was already answered.'),
    ).toBeTruthy();
  });

  it('keeps what was entered when it could not be sent', async () => {
    const onAnswer = vi
      .fn()
      .mockRejectedValueOnce(refused('SERVICE_UNAVAILABLE'));
    show(halves(), onAnswer);
    fireEvent.change(time(), { target: { value: '31:07' } });
    send();
    expect(await screen.findByText(/can't be reached/)).toBeTruthy();
    expect(time().value).toBe('31:07');

    send();
    expect(await screen.findByText(/^Sent/)).toBeTruthy();
    expect(onAnswer).toHaveBeenCalledTimes(2);
  });

  it('keeps what was entered through updates, until there is a new question', () => {
    const { change } = show(halves());
    fireEvent.change(time(), { target: { value: '31:07' } });
    change(
      halves({
        proposed: { halftime_s: 5, one_half: false, us_defends_first: 'left' },
      }),
    );
    expect(time().value).toBe('31:07');

    change(
      halves({
        id: 'next',
        message: 'That is after the end',
        proposed: {
          halftime_s: 1800,
          one_half: false,
          us_defends_first: 'left',
        },
      }),
    );
    expect(time().value).toBe('30:00');
    expect(screen.getByText('That is after the end')).toBeTruthy();
  });

  it('says that it does not know a kind', () => {
    show(aQuestion('pick_a_ball', { message: 'Which ball?' }));
    expect(
      screen.getByText("This page can't answer this question yet."),
    ).toBeTruthy();
    expect(screen.getByText('Which ball?')).toBeTruthy();
  });
});

describe('a question on the Film page', () => {
  const asking = (question = halves()) =>
    aRun({
      state: 'NEEDS_INPUT',
      steps: [
        aStep('halves', { label: 'Halves', state: 'NEEDS_INPUT', question }),
      ],
    });
  const show = (answer: () => unknown) => {
    let run = asking();
    const { id, state, createdAt } = run;
    const video = aVideo({
      runs: [{ __typename: 'Run', id, state, createdAt }],
    });
    const api = fakeFilmApi({
      FilmPage: () => aPage({ videos: [video] }),
      FilmRun: () => ({ run }),
      FilmVideo: () => ({ video: { ...video, film: '/film.mp4?expires=1' } }),
      FilmAnswerQuestion: answer,
    });
    api.render(<FilmPage gameId="game" userId="user" />);
    return { api, become: (next: typeof run) => (run = next) };
  };
  const answered = aRun({
    steps: [
      aStep('halves', {
        label: 'Halves',
        state: 'READY',
        question: halves({ answeredAt: '2030-01-02T11:30:00Z' }),
      }),
    ],
  });

  it('gets the film, which was not there when the page was opened', async () => {
    show(() => null);
    await waitFor(() =>
      expect(document.querySelector('video')?.getAttribute('src')).toBe(
        '/film.mp4?expires=1',
      ),
    );
  });

  it('is sent, and stays in view while the worker is looking', async () => {
    const { api } = show(() => ({ answerQuestion: answered }));
    await screen.findByLabelText('Half-time');
    send();
    expect(await screen.findByText(/^Sent/)).toBeTruthy();
    expect(api.asked('FilmAnswerQuestion')).toEqual([
      {
        id: 'question',
        answer: { halftime_s: 2070, one_half: false, us_defends_first: 'left' },
      },
    ]);

    await api.update({
      ...answered,
      steps: [{ ...answered.steps[0], state: 'DONE' }],
    });
    expect(screen.queryByText(/^Sent/)).toBeNull();
  });

  it('reads the run again when it was answered elsewhere', async () => {
    const { api, become } = show(() => refusal('QUESTION_CLOSED'));
    await screen.findByLabelText('Half-time');
    become(answered);
    await act(async () => send());
    await waitFor(() => expect(api.asked('FilmRun')).toHaveLength(2));
  });
});
