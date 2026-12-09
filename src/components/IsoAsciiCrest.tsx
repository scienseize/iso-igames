// Colored ASCII-art conversion of the ISO (iAcademy Student Organization) bear crest
// from public/iso.jpg, rendered as monospace SVG text so it scales crisply in the header.

type Tone = '' | 'cyan' | 'blue' | 'red' | 'white' | 'dark'
type Run = readonly [Tone, string]

const TONE_COLOR: Record<Exclude<Tone, ''>, string> = {
  cyan: '#38c6ff',
  blue: '#1c86e8',
  red: '#f04448',
  white: '#eef4fa',
  dark: '#4a617a',
}

const ASCII_ROWS: readonly (readonly Run[])[] = [
  [['', '            '], ['dark', '...']],
  [['', '         '], ['dark', '.'], ['cyan', '+'], ['dark', '.'], ['cyan', '%+'], ['dark', '..'], ['cyan', '%%'], ['dark', '...']],
  [['', '       '], ['dark', '..'], ['cyan', '%%#####'], ['dark', '...'], ['blue', '%'], ['dark', '.']],
  [['', '     '], ['dark', '..'], ['cyan', '#%'], ['dark', '.'], ['cyan', '%##'], ['dark', '.'], ['cyan', '%'], ['dark', ':::::..']],
  [['', '   '], ['dark', ':'], ['cyan', '%%+'], ['dark', '.'], ['cyan', '%#%#'], ['dark', '.'], ['cyan', '#'], ['dark', '.'], ['red', '*'], ['dark', ':'], ['blue', '%'], ['dark', ':'], ['blue', '=:%'], ['cyan', '%'], ['dark', ':']],
  [['', '   '], ['dark', ':'], ['cyan', '#++'], ['dark', '.'], ['cyan', '######'], ['dark', '.'], ['red', '**'], ['dark', ':'], ['blue', '%%'], ['dark', '.'], ['cyan', '+#'], ['dark', ':']],
  [['', '  '], ['dark', '.'], ['cyan', '%'], ['white', '#'], ['dark', '..'], ['white', '#'], ['dark', '.'], ['cyan', '#%%#'], ['dark', ':'], ['blue', '='], ['dark', ':::'], ['blue', '%='], ['dark', ':'], ['blue', ':'], ['cyan', '%'], ['dark', ':']],
  [['', '  '], ['cyan', '+'], ['dark', '.'], ['white', '@'], ['dark', '.:::::::.::...'], ['white', '#@#'], ['blue', '%'], ['dark', '.']],
  [['', ' '], ['dark', '..:'], ['white', '@'], ['dark', '.::::::'], ['white', '#'], ['dark', ':'], ['white', '@#@#'], ['dark', '::'], ['white', '#@@'], ['dark', ':'], ['blue', '%'], ['dark', '.']],
  [['', ' '], ['dark', ':'], ['cyan', '%'], ['dark', ':'], ['white', '@@@'], ['dark', '::'], ['white', '@#'], ['dark', '.'], ['white', '@@'], ['dark', '..'], ['white', '#@#'], ['dark', '..:'], ['white', '@'], ['dark', ':'], ['blue', '%'], ['dark', '.']],
  [['dark', '.'], ['cyan', '#'], ['dark', ':::'], ['white', '@'], ['dark', '..'], ['white', '#'], ['dark', ':'], ['white', '+'], ['dark', ':.'], ['white', '#'], ['dark', '.'], ['white', '@'], ['dark', ':'], ['white', '@@'], ['dark', ':'], ['white', '#@@#'], ['blue', '%:']],
  [['dark', '.'], ['cyan', '%'], ['blue', '%'], ['dark', '..'], ['white', '#'], ['dark', ':'], ['white', '##@'], ['dark', '.'], ['', ' '], ['dark', '.'], ['white', '@##'], ['dark', '.'], ['white', '+'], ['blue', '=%='], ['dark', '....']],
  [['cyan', '+'], ['blue', '='], ['dark', ':'], ['white', '#'], ['dark', ':.'], ['white', '#@##'], ['dark', '..'], ['white', '##@#'], ['blue', '=%'], ['dark', '..']],
  [['', '  '], ['dark', '.'], ['white', '#'], ['dark', '.......'], ['cyan', '%#+'], ['blue', '%='], ['dark', '.']],
  [['', '           '], ['dark', '....']],
]

const CELL_H = 12
const VIEW_W = 187.2
const VIEW_H = ASCII_ROWS.length * CELL_H

export function IsoAsciiCrest({ className = 'brand-crest' }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
      role="img"
      aria-label="ISO — iAcademy Student Organization"
      focusable="false"
    >
      <g
        fontFamily="var(--font-mono)"
        fontSize="11.5"
        fontWeight="700"
        aria-hidden="true"
      >
        {ASCII_ROWS.map((runs, rowIndex) => (
          <text
            key={rowIndex}
            x="0"
            y={+((rowIndex + 0.85) * CELL_H).toFixed(1)}
            xmlSpace="preserve"
          >
            {runs.map(([tone, text], runIndex) =>
              tone ? (
                <tspan key={runIndex} fill={TONE_COLOR[tone]}>
                  {text}
                </tspan>
              ) : (
                text
              ),
            )}
          </text>
        ))}
      </g>
    </svg>
  )
}
