// Kit's colours out of look/tokens.css
const NAMES = ['red', 'deep', 'lite', 'white', 'dark', 'eye', 'sock', 'paw', 'far', 'shade', 'rim', 'pure', 'tip', 'seam', 'joint', 'bad', 'mouth', 'dust', 'heart'];
export const furOf = (el) => { const css = window.getComputedStyle(el); return Object.fromEntries(NAMES.map((n) => [n, css.getPropertyValue(`--kit-${n}`).trim()])); };
