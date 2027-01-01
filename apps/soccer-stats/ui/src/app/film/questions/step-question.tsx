import { useApolloClient, useMutation, useQuery } from '@apollo/client/react';

import { codeOf } from '../film-errors';
import {
  AnswerQuestion,
  FilmRunQuery,
  FilmVideoQuery,
} from '../film-operations';
import type { FilmQuestion, FilmRun, FilmStep } from '../film-operations';

import { QuestionForm } from './question-form';

/** The question to show for a step: one that is open, or being looked at. */
export const questionOf = ({
  state,
  question,
}: FilmStep): FilmQuestion | null => {
  if (!question) return null;
  const isLookedAt =
    !!question.answeredAt && ['WAITING', 'READY', 'RUNNING'].includes(state);
  return state === 'NEEDS_INPUT' || isLookedAt ? question : null;
};

export function StepQuestion({
  run,
  question,
}: {
  run: FilmRun;
  question: FilmQuestion;
}) {
  const client = useApolloClient();
  // The film was perhaps not made yet when the page was opened
  const { data, refetch } = useQuery(FilmVideoQuery, {
    variables: { id: run.videoId },
    fetchPolicy: 'cache-and-network',
  });
  const [answerQuestion] = useMutation(AnswerQuestion);
  if (!data?.video) return null;

  const answer = async (answer: object) => {
    try {
      await answerQuestion({ variables: { id: question.id, answer } });
    } catch (error) {
      if (codeOf(error) === 'QUESTION_CLOSED') {
        void client
          .refetchQueries({ include: [FilmRunQuery] })
          .catch(() => undefined);
      }
      throw error;
    }
  };
  return (
    <QuestionForm
      question={question}
      video={data.video}
      onAnswer={answer}
      onFilmFailed={() => void refetch().catch(() => undefined)}
    />
  );
}
