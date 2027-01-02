// The light round the page or the screen while he listens, thinks or speaks. A thin bright line, and under it thirteen faint ones, each a little wider, so the light fades out softly. Nothing that has to be drawn again while it shines.
const LINES = [[2, 0.9], ...Array.from({ length: 13 }, (_, i) => [4 + i * 4, 0.16 * (1 - i / 13) ** 1.6])];
export default function Edge({ on = true }) {
  return <svg className={`edge ${on ? 'on' : ''}`} aria-hidden="true">{LINES.map(([w, o]) => <rect key={w} x="1" y="1" width="calc(100% - 2px)" height="calc(100% - 2px)" rx="10" strokeWidth={w} opacity={o} />)}</svg>;
}
