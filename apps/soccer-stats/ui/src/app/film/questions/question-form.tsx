import { useState } from 'react';

import { filmMessage } from '../film-errors';
import type { FilmQuestion, FilmVideo } from '../film-operations';
import { Problem } from '../parts';

import { FieldForm, fieldMessage } from './field-form';
import { HalvesForm } from './halves-form';
import type { Halves } from './halves-form';
import { KitsForm } from './kits-form';

interface Props {
  question: FilmQuestion;
  video: FilmVideo;
  onAnswer: (answer: object) => Promise<void>;
  onFilmFailed?: () => void;
}

/** Asks what the worker wants to know. Each question begins anew. */
export const QuestionForm = (props: Props) => (
  <OneQuestion key={props.question.id} {...props} />
);

function OneQuestion({ question, video, onAnswer, onFilmFailed }: Props) {
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<unknown>();
  const isSent = isSending || !!question.answeredAt;

  const send = async (answer: object) => {
    setIsSending(true);
    setError(undefined);
    try {
      await onAnswer(answer);
    } catch (error) {
      setError(error);
      setIsSending(false);
    }
  };

  const form = () => {
    const common = { isSent, onSend: (answer: object) => void send(answer) };
    switch (question.kind) {
      case 'halves':
        return (
          <HalvesForm
            {...common}
            proposed={question.proposed as Halves | null}
            film={video.film ?? null}
            onFilmFailed={() => onFilmFailed?.()}
          />
        );
      case 'name_groups':
        return <KitsForm {...common} question={question} />;
      case 'field_marks':
        return (
          <FieldForm
            {...common}
            teamId={video.teamId}
            question={question}
            settings={video.settings.document as Record<string, unknown>}
          />
        );
      default:
        return null;
    }
  };
  const shown = form();

  return (
    <div className="space-y-4">
      <p className="font-medium text-gray-900 dark:text-slate-100">
        {question.kind === 'field_marks'
          ? fieldMessage(question)
          : question.message}
      </p>
      {shown ? (
        <fieldset disabled={isSent} className="min-w-0">
          {shown}
        </fieldset>
      ) : (
        <p>This page can&apos;t answer this question yet.</p>
      )}
      {error !== undefined && <Problem>{filmMessage(error)}</Problem>}
      {isSent && (
        <p role="status">
          Sent. The worker goes on with it as soon as it is free.
        </p>
      )}
    </div>
  );
}
