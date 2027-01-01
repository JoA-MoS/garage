import { useMutation, useQuery } from '@apollo/client/react';
import { useState } from 'react';
import type { ReactNode } from 'react';

import { filmMessage } from '../film-errors';
import { DeleteVenue, SaveVenue, VenuesQuery } from '../film-operations';
import type { FilmVenue } from '../film-operations';
import { getEsriKey } from '../../services/environment';
import { Button, Problem } from '../parts';
import {
  allBoxes,
  fillSizes,
  readSizes,
  SizeInputs,
  YARD,
} from '../questions/field-sizes';
import type { SizesSoFar } from '../questions/field-sizes';

import { MeasureField } from './measure-field';

export interface FieldValue {
  sizes: SizesSoFar;
  /** The painted ones, as `snap_lines` in the settings. */
  lines: string[];
}

interface Props {
  teamId: string;
  /** On the field, of one team. */
  players: number;
  value: FieldValue;
  onChange: (value: FieldValue) => void;
}

/** Sizes closer than this are the same: a yard has no end in metres. */
const SAME_M = 0.005;

/** The size of the field: of a saved one, or typed. */
export function FieldChoice({ teamId, players, value, onChange }: Props) {
  const { data, error } = useQuery(VenuesQuery, {
    variables: { teamId },
    fetchPolicy: 'cache-and-network',
  });
  const venues = data?.venues ?? [];
  const isLoading = !data && !error;
  const esriKey = getEsriKey();

  const { length_m, width_m } = value.sizes.metres;
  // What the coach asked to see. Until then, a size that is there shows first
  const [asked, setAsked] = useState<
    'list' | 'size' | 'typing' | 'measuring'
  >();
  const [usedId, setUsedId] = useState<string>();
  const view =
    asked ?? (length_m !== null || width_m !== null ? 'size' : 'list');

  const same = venues.filter((venue) => hasSize(venue, value.sizes));
  const known =
    view === 'size'
      ? (same.find(({ id }) => id === usedId) ?? same[0])
      : undefined;

  if (view === 'list' && isLoading) {
    return <p className="text-gray-500">Loading…</p>;
  }
  if (view === 'measuring') {
    return (
      <MeasureField
        esriKey={esriKey}
        players={players}
        onType={() => setAsked('typing')}
        onUse={(size) => {
          // The boxes can't be seen so well: they stay as they are
          const boxes = allBoxes(value.sizes);
          onChange({
            ...value,
            sizes: fillSizes(value.sizes, { ...size, boxes }),
          });
          setAsked('typing');
        }}
      />
    );
  }
  const measuring = esriKey && (
    <Button onClick={() => setAsked('measuring')}>Measure a new field</Button>
  );
  if (view === 'list' && (venues.length > 0 || esriKey)) {
    return (
      <section className="space-y-3">
        <p className="font-medium">Which field was this game on?</p>
        {venues.length > 0 && (
          <ul className="divide-y divide-gray-200 rounded-md border border-gray-200">
            {venues.map((venue) => (
              <SavedField
                key={venue.id}
                teamId={teamId}
                venue={venue}
                onUse={() => {
                  onChange({
                    sizes: fillSizes(value.sizes, {
                      length_m: venue.lengthM,
                      width_m: venue.widthM,
                      boxes: venue.boxes,
                    }),
                    lines: venue.snapLines,
                  });
                  setUsedId(venue.id);
                  setAsked('size');
                }}
              />
            ))}
          </ul>
        )}
        <div className="flex flex-wrap gap-2">
          {measuring}
          <Button onClick={() => setAsked('typing')}>
            Type the size instead
          </Button>
        </div>
      </section>
    );
  }

  const another = venues.length > 0 && (
    <Button onClick={() => setAsked('list')}>Choose another field</Button>
  );
  if (known) {
    return (
      <div className="flex flex-wrap items-center gap-4">
        <p>
          <span className="block font-medium">{known.name}</span>
          <span className="text-sm text-gray-600">{sizeText(known)}</span>
        </p>
        {another}
      </div>
    );
  }
  return (
    <div className="space-y-3">
      {error && !data && (
        <p className="text-sm text-amber-800">
          Your saved fields can&apos;t be loaded now. You can still type the
          size.
        </p>
      )}
      <SizeInputs
        value={value.sizes}
        players={players}
        onChange={(sizes) => {
          // Else the inputs would go as soon as a saved field has this size
          setAsked('typing');
          onChange({ ...value, sizes });
        }}
      />
      <div className="flex flex-wrap items-start gap-2">
        {another}
        {measuring}
        <SaveField
          teamId={teamId}
          value={value}
          onSaved={(id) => {
            setUsedId(id);
            setAsked('size');
          }}
        />
      </div>
    </div>
  );
}

function SavedField({
  teamId,
  venue,
  onUse,
}: {
  teamId: string;
  venue: FilmVenue;
  onUse: () => void;
}) {
  const [doing, setDoing] = useState<'rename' | 'delete'>();
  const refetch = { refetchQueries: [VenuesQuery], awaitRefetchQueries: true };
  const [save, saving] = useMutation(SaveVenue, refetch);
  const [remove, removing] = useMutation(DeleteVenue, refetch);
  const { id, name, lengthM, widthM, boxes, snapLines } = venue;

  return (
    <li aria-label={name} className="space-y-2 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p>
          <span className="block font-medium">{name}</span>
          <span className="text-sm text-gray-600">{sizeText(venue)}</span>
        </p>
        <div className="flex flex-wrap gap-2">
          <Button look="main" onClick={onUse}>
            Use this field
          </Button>
          <Button onClick={() => setDoing('rename')}>Rename</Button>
          <Button onClick={() => setDoing('delete')}>Delete</Button>
        </div>
      </div>
      {doing === 'rename' && (
        <NameForm
          label="New name"
          name={name}
          isSaving={saving.loading}
          error={saving.error}
          onCancel={() => setDoing(undefined)}
          onSave={
            (name) =>
              void save({
                variables: {
                  teamId,
                  id,
                  venue: { name, lengthM, widthM, boxes, snapLines },
                },
              })
                .then(() => setDoing(undefined))
                .catch(() => undefined) /* shown in the form */
          }
        />
      )}
      {doing === 'delete' && (
        <div className="space-y-2">
          <p className="text-sm">
            Delete this field? Earlier games keep their size.
          </p>
          {removing.error && <Problem>{filmMessage(removing.error)}</Problem>}
          <div className="flex gap-2">
            <Button
              look="danger"
              disabled={removing.loading}
              onClick={
                () =>
                  void remove({ variables: { id } }).catch(
                    () => undefined,
                  ) /* shown above */
              }
            >
              Yes, delete
            </Button>
            <Button onClick={() => setDoing(undefined)}>Keep it</Button>
          </div>
        </div>
      )}
    </li>
  );
}

/** Offers to keep the size, once it is right. Nobody has to. */
function SaveField({
  teamId,
  value: { sizes, lines },
  onSaved,
}: {
  teamId: string;
  value: FieldValue;
  onSaved: (id: string) => void;
}) {
  const [isNaming, setIsNaming] = useState(false);
  const [save, { loading, error }] = useMutation(SaveVenue, {
    refetchQueries: [VenuesQuery],
    awaitRefetchQueries: true,
  });
  const { sizes: read } = readSizes(sizes);
  if (!read) return null;
  if (!isNaming) {
    return (
      <Button onClick={() => setIsNaming(true)}>
        Save this field for next time
      </Button>
    );
  }
  return (
    <NameForm
      label="Name of the field"
      name=""
      isSaving={loading}
      error={error}
      onCancel={() => setIsNaming(false)}
      onSave={
        (name) =>
          void save({
            variables: {
              teamId,
              venue: {
                name,
                lengthM: read.length_m,
                widthM: read.width_m,
                boxes: allBoxes(sizes),
                snapLines: lines,
              },
            },
          })
            .then(({ data }) => data && onSaved(data.saveVenue.id))
            .catch(() => undefined) /* shown in the form */
      }
    />
  );
}

function NameForm({
  label,
  name,
  isSaving,
  error,
  onSave,
  onCancel,
}: {
  label: ReactNode;
  name: string;
  isSaving: boolean;
  error: unknown;
  onSave: (name: string) => void;
  onCancel: () => void;
}) {
  const [text, setText] = useState(name);
  const given = text.trim();
  return (
    <form
      className="space-y-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (given && !isSaving) onSave(given);
      }}
    >
      <div className="flex flex-wrap items-end gap-2">
        <label className="text-sm">
          <span className="block font-medium">{label}</span>
          <input
            value={text}
            maxLength={80}
            onChange={({ target }) => setText(target.value)}
            className="min-h-11 w-64 max-w-full rounded border border-gray-300 px-2 py-1"
          />
        </label>
        <Button type="submit" look="main" disabled={!given || isSaving}>
          Save
        </Button>
        <Button onClick={onCancel}>Cancel</Button>
      </div>
      {error ? <Problem>{filmMessage(error)}</Problem> : null}
    </form>
  );
}

/** Whether its numbers are these. Its painted lines may have changed since. */
function hasSize(venue: FilmVenue, sizes: SizesSoFar): boolean {
  const { metres } = fillSizes(sizes, {
    length_m: venue.lengthM,
    width_m: venue.widthM,
    boxes: venue.boxes,
  });
  return (Object.keys(metres) as (keyof typeof metres)[]).every((name) => {
    const now = sizes.metres[name];
    return now !== null && Math.abs(now - (metres[name] ?? NaN)) < SAME_M;
  });
}

/** As "72.5 × 48.0 m (79.3 × 52.5 yards)". */
function sizeText({ lengthM, widthM }: FilmVenue): string {
  const inUnits = (unit: number) =>
    [lengthM, widthM].map((size) => (size / unit).toFixed(1)).join(' × ');
  return `${inUnits(1)} m (${inUnits(YARD)} yards)`;
}
