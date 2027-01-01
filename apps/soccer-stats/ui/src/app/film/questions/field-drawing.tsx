/** Where the points are on a field from above, near side down; from 0 to 1. */
const PLACES: Record<string, [x: number, y: number]> = {
  c_nl: [0, 1],
  c_nr: [1, 1],
  c_fl: [0, 0],
  c_fr: [1, 0],
  h_n: [0.5, 1],
  h_f: [0.5, 0],
  spot: [0.5, 0.5],
  gl_n: [0, 0.6],
  gl_f: [0, 0.4],
  gr_n: [1, 0.6],
  gr_f: [1, 0.4],
};
const [WIDTH, HEIGHT, EDGE] = [150, 90, 10];

/** Shows which point of the field is meant. */
export function FieldDrawing({ point }: { point: string | null }) {
  const place = point ? PLACES[point] : undefined;
  return (
    <svg
      aria-hidden
      width={WIDTH + 2 * EDGE}
      height={HEIGHT + 2 * EDGE + 14}
      className="shrink-0"
    >
      <g
        transform={`translate(${EDGE} ${EDGE})`}
        fill="none"
        stroke="white"
        strokeWidth={1.5}
      >
        <rect
          x={-EDGE}
          y={-EDGE}
          width={WIDTH + 2 * EDGE}
          height={HEIGHT + 2 * EDGE}
          fill="#15803d"
          stroke="none"
        />
        <rect width={WIDTH} height={HEIGHT} />
        <path d={`M${WIDTH / 2} 0V${HEIGHT}`} />
        <circle cx={WIDTH / 2} cy={HEIGHT / 2} r={14} />
        <rect y={HEIGHT * 0.2} width={20} height={HEIGHT * 0.6} />
        <rect
          x={WIDTH - 20}
          y={HEIGHT * 0.2}
          width={20}
          height={HEIGHT * 0.6}
        />
        <path
          d={`M0 ${HEIGHT * 0.4}h-5v${HEIGHT * 0.2}h5M${WIDTH} ${HEIGHT * 0.4}h5v${HEIGHT * 0.2}h-5`}
        />
        {place && (
          <circle
            data-testid="drawn-point"
            data-point={point}
            cx={place[0] * WIDTH}
            cy={place[1] * HEIGHT}
            r={6}
            fill="#facc15"
            stroke="black"
          />
        )}
      </g>
      <text
        x={WIDTH / 2 + EDGE}
        y={HEIGHT + 2 * EDGE + 12}
        textAnchor="middle"
        className="fill-gray-600 text-[11px]"
      >
        camera side
      </text>
    </svg>
  );
}
