// MASTER I 3.4: is this package what it seems? Very new, hardly used, or one letter away from a famous one: then he is asked. A name the registry does not know is refused.
import { jsonPublic } from './public-fetch.js';

export const NAME = Object.freeze({ python: /^[A-Za-z0-9](?:[A-Za-z0-9._-]{0,62}[A-Za-z0-9])?$/, node: /^(?:@[a-z0-9][a-z0-9._-]{0,50}\/)?[a-z0-9][a-z0-9._-]{0,60}$/ });
const VERSION = /^[0-9][0-9A-Za-z.+-]{0,30}$/;
const FAMOUS = Object.freeze({
  python: 'requests numpy pandas matplotlib pillow scipy scikit-learn seaborn plotly flask django fastapi uvicorn pydantic sqlalchemy pytest black click rich typer tqdm pyyaml jinja2 beautifulsoup4 lxml selenium playwright scrapy httpx aiohttp boto3 cryptography paramiko openpyxl xlsxwriter python-docx python-pptx pypdf pdfplumber reportlab qrcode opencv-python opencv-python-headless tensorflow torch transformers keras nltk spacy sympy networkx pygame pyqt5 pyside6 tkinterdnd2 colorama termcolor python-dateutil pytz arrow regex markdown docutils sphinx virtualenv setuptools wheel attrs urllib3 certifi idna six psutil watchdog schedule redis pymongo psycopg2 pymysql gtts pyttsx3 pydub moviepy imageio imageio-ffmpeg wordcloud faker phonenumbers geopy folium shapely geopandas yfinance ta statsmodels xgboost lightgbm streamlit gradio dash bokeh altair pyperclip pyautogui python-dotenv tabulate prettytable'.split(' '),
  node: 'react react-dom vue svelte angular next vite webpack rollup esbuild typescript eslint prettier jest vitest mocha chai express koa fastify axios node-fetch lodash underscore moment dayjs date-fns uuid nanoid chalk commander yargs inquirer ora dotenv cors body-parser mongoose sequelize prisma pg mysql mysql2 sqlite3 better-sqlite3 redis socket.io ws jsonwebtoken bcrypt bcryptjs passport multer sharp jimp cheerio puppeteer playwright three d3 chart.js echarts plotly.js leaflet jquery bootstrap tailwindcss postcss autoprefixer sass less qrcode pdfkit pdf-lib docx exceljs xlsx papaparse marked zod yup rxjs redux zustand immer classnames clsx framer-motion styled-components nodemailer cross-env rimraf glob fs-extra semver debug'.split(' '),
});
export const isFamous = (name) => Object.values(FAMOUS).some((l) => l.includes(String(name).toLowerCase()));
const plain = (kind, n) => (kind === 'python' ? n.toLowerCase().replace(/[-_.]+/g, '-') : n.toLowerCase());

// one letter more, less, other, or two neighbours swapped
export function oneOff(a, b) {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i += 1;
  const [x, y] = [a.slice(i), b.slice(i)];
  return x.slice(1) === y.slice(1) || x.slice(1) === y || x === y.slice(1) || (x.length > 1 && x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2));
}

// "seaborn", "seaborn==0.13.2", "@scope/x@1.2.3" -> { name, version } or null
export function readName(kind, raw) {
  const text = String(raw ?? '').trim();
  const m = kind === 'python' ? /^([^=<>!~\s[\]]+)(?:\[[\w,-]+\])?(?:==(.+))?$/.exec(text) : /^(@?[^@\s]+)(?:@(.+))?$/.exec(text);
  if (!m || !NAME[kind]?.test(m[1]) || (m[2] && m[2] !== 'latest' && !VERSION.test(m[2]))) return null;
  return { name: m[1], version: m[2] && m[2] !== 'latest' ? m[2] : null };
}

const DAY = 86_400_000;
// -> { name, version, exists, odd: '' or why he should look twice }
export async function checkPackage(kind, raw, { json = jsonPublic, now = Date.now(), signal } = {}) {
  const p = readName(kind, raw);
  if (!p) return { name: String(raw).slice(0, 60), version: null, exists: false, odd: '', bad: true };
  const name = plain(kind, p.name); const famous = FAMOUS[kind];
  const slip = famous.includes(name) ? null : famous.find((f) => f.length > 3 && (oneOff(name, f) || name.replace(/-/g, '') === f.replace(/-/g, '')));
  const doc = await json(kind === 'python' ? `https://pypi.org/pypi/${encodeURIComponent(p.name)}/json` : `https://registry.npmjs.org/${p.name.replace('/', '%2F')}`, { signal, maxBytes: 60 * 1024 * 1024, totalMs: 150_000 });
  if (!doc) return { ...p, exists: false, odd: '' };
  if (famous.includes(name)) return { ...p, exists: true, odd: '' };
  const born = kind === 'python' ? Math.min(...Object.values(doc.releases ?? {}).flat().map((f) => Date.parse(f.upload_time_iso_8601)).filter(Number.isFinite)) : Date.parse(doc.time?.created);
  let used = null;
  try {
    const d = await json(kind === 'python' ? `https://pypistats.org/api/packages/${encodeURIComponent(name)}/recent` : `https://api.npmjs.org/downloads/point/last-month/${p.name}`, { signal });
    used = kind === 'python' ? d?.data?.last_month ?? 0 : d?.downloads ?? 0;
  } catch { /* nobody could say */ }
  const odd = slip ? `its name is almost “${slip}”` : !Number.isFinite(born) || now - born < 90 * DAY ? 'it is very new' : used === null ? 'I could not find out how much it is used' : used < 2000 ? 'hardly anybody uses it' : '';
  return { ...p, exists: true, odd };
}
