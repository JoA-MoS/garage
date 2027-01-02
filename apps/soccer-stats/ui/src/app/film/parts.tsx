import type { ButtonHTMLAttributes, ReactNode } from 'react';

const LOOKS = {
  main: 'bg-blue-600 text-white hover:bg-blue-700',
  plain:
    'border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-gray-700 dark:text-slate-300 hover:bg-gray-50 dark:hover:bg-slate-800',
  danger: 'bg-red-600 text-white hover:bg-red-700',
};

export function Button({
  look = 'plain',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { look?: keyof typeof LOOKS }) {
  return (
    <button
      type="button"
      {...props}
      className={`min-h-11 min-w-11 rounded-md px-4 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${LOOKS[look]} ${props.className ?? ''}`}
    />
  );
}

export const Card = ({ children }: { children: ReactNode }) => (
  <section className="rounded-lg bg-white p-4 shadow sm:p-6 dark:bg-slate-900">
    {children}
  </section>
);

/** Something that went wrong. Read out at once. */
export const Problem = ({ children }: { children: ReactNode }) => (
  <p
    role="alert"
    className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800 dark:border-red-800 dark:bg-red-950/40 dark:text-red-200"
  >
    {children}
  </p>
);

export const ProgressBar = ({
  percent,
  label,
}: {
  percent: number;
  label: string;
}) => (
  <div
    role="progressbar"
    aria-label={label}
    aria-valuemin={0}
    aria-valuemax={100}
    aria-valuenow={percent}
    className="h-2 overflow-hidden rounded-full bg-gray-200 dark:bg-slate-700"
  >
    <div className="h-full bg-blue-600" style={{ width: `${percent}%` }} />
  </div>
);
