// MASTER I 3.10: the text of an error may be looked up, but nothing of his may be in it: a cell of his table, a name, the title of a file. So this is no list of what is
// taken out, it is a list of what may stay: the words error texts are made of. Any other word stays here.
import { isFamous } from '../net/package-check.js';

const set = (text) => new Set(text.split(/\s+/).filter(Boolean));
const WORDS = set(`a an the of to in on at by for from with without into as is are was were be been being has have had does do did done not no none cannot can't can could couldn't will
  would won't should must may might or and if but only than then that this it its you your there when while before after between during until already still yet also both each every any all some other
  another same different more less least most many few first last next previous file files directory folder path name names such exist exists existing exists found find missing empty full open opened close
  closed read reading write writing written load loading loaded save create created delete deleted remove move rename copy permission permissions denied access allowed forbidden string strings str int
  integer integers float floats number numbers bool boolean bytes byte list lists dict dictionary tuple set array arrays object objects type types value values key keys index indices indexes range length size shape
  shapes column columns row rows cell cells sheet sheets worksheet workbook merged table tables function functions method methods attribute attributes argument arguments parameter parameters variable
  variables class classes instance module modules package packages import imported importing export exports library convert converted conversion parse parsing parsed decode encode decoding encoding codec
  character characters text data input output line lines token tokens syntax invalid valid unexpected expected expecting unterminated literal literals base indent indented indentation block statement expression
  operator operand operands unsupported supported support supports format formats version versions concatenate concatenated callable iterable iterate subscriptable hashable unhashable unpack unpacked
  positional required takes take given got get gets giving returned return returns null undefined nan inf infinity infinite zero division divide overflow underflow out bounds maximum minimum recursion depth
  exceeded exceeds limit memory space left device disk resource temporarily unavailable busy locked lock timeout timed connection connect connected refused reset aborted network host server client request requests response
  responses http https url address port socket ssl certificate verify verification failed failure fail fails error errors exception exceptions warning warnings internal external command commands recognized operable
  program batch script executable process exited exit code status signal killed stopped terminated interrupted running run runs start started starting database operational constraint unique foreign query near sql
  json xml html css csv zip pdf image images picture font fonts mode color truncated corrupt corrupted damaged header headers footer end position beginning extra eof eol please check use using used make sure
  try trying tried again see did mean instead perhaps maybe help default defined declared reference referenced assignment assigned local global nonlocal enclosed scope ambiguous truth element elements sequence
  sequences item items mapping match matching matches mismatch multiple dimensions dimension dimensional equal align aligned broadcast together properties property setting read-only readonly constant promise async
  await handler uncaught unhandled rejected errno win32 winerror os system installed install installing dependency dependencies resolve resolved conflict attempted relative parent known initialized partially
  likely due circular negative positive large small too long short big context manager protocol coroutine generator thread event loop display backend user root administrator unknown date time datetime day month year
  internally stream seek compressed method password-protected encrypted decrypted unable implemented implementation deprecated removed renamed optional explicit implicit cast casting precision invalid_grant`);
// what may stand in quotes: kinds of values and encodings, no value
const KINDS = set('int str float list dict tuple set bytes bool NoneType function module type method generator coroutine range utf-8 utf8 utf-16 ascii charmap cp1252 latin-1 DataFrame Series ndarray Workbook Worksheet Cell MergedCell Document Paragraph Table Image datetime date Timestamp undefined null object number string array');
const NAMES = set(`Error Exception ArithmeticError AssertionError AttributeError BlockingIOError BrokenPipeError BufferError ChildProcessError ConnectionError ConnectionAbortedError ConnectionRefusedError ConnectionResetError
  DeprecationWarning EOFError FileExistsError FileNotFoundError FloatingPointError ImportError IndentationError IndexError InterruptedError IOError IsADirectoryError KeyError KeyboardInterrupt LookupError MemoryError ModuleNotFoundError
  NameError NotADirectoryError NotImplementedError OSError OverflowError PermissionError ProcessLookupError RecursionError ReferenceError ResourceWarning RuntimeError RuntimeWarning StopIteration SyntaxError SyntaxWarning SystemError
  SystemExit TabError TimeoutError TypeError UnboundLocalError UnicodeDecodeError UnicodeEncodeError UnicodeError UnicodeTranslateError UserWarning ValueError ZeroDivisionError RangeError URIError EvalError AggregateError DOMException
  BadZipFile BadZipfile LargeZipFile InvalidFileException IllegalCharacterError ReadOnlyWorkbookException JSONDecodeError PackageNotFoundError UnidentifiedImageError DecompressionBombError DecompressionBombWarning OperationalError IntegrityError
  ProgrammingError DatabaseError DataError NotSupportedError ParserError ParserWarning EmptyDataError MergeError IntCastingNaNError OutOfBoundsDatetime SettingWithCopyWarning LinAlgError AxisError HTTPError URLError ConnectTimeout ReadTimeout Timeout SSLError
  TooManyRedirects MissingSchema InvalidURL PdfReadError PdfReadWarning PdfStreamError PdfWriteError FileNotDecryptedError WrongPasswordError DependencyError XMLSyntaxError ParseError ExpatError CalledProcessError TimeoutExpired UnpicklingError
  InvalidVersion ResolutionImpossible AbortError ERR! npm uv pip Traceback`);
const PARTS = set('utils exceptions errors error core parser common io decoder core.exceptions client structures compat generic parsers index indexes frame cell workbook reader writer drawing _reader _utils expat etree lxml sqlite3 zipfile json xml urllib subprocess pickle csv struct binascii shutil http ssl socket');
// how a package is called where it is imported, when that is not its name in the registry
const IMPORTS = set('docx pptx openpyxl PIL cv2 bs4 yaml sklearn dateutil fitz pypdf PyPDF2 pdfplumber reportlab matplotlib numpy pandas scipy seaborn requests lxml qrcode xlsxwriter XlsxWriter flask django tkinter pytest imageio imageio_ffmpeg skimage torch attr jwt Crypto serial usb win32api win32com pythoncom wx gi MySQLdb psycopg2 dotenv markdown');
const isLibrary = (name) => IMPORTS.has(name) || isFamous(name);
const ENDING = /^\.(?:xlsx?|xlsm|xlsb|docx?|pptx?|pdf|csv|json|xml|html?|png|jpe?g|gif|webp|svg|zip|txt|md|py|js|mjs|cjs|ts|tsx|jsx|ttf|otf|mp3|mp4|wav)$/i;
const TRIM = /^[("'`[<{]+|[)"'`\]>},;:.!?]+$/g;

// one word of the text: may it go?
function mayStay(word) {
  const bare = word.replace(/\(\)/g, '').replace(TRIM, ''); // "int()" is int
  if (!bare || /^\d{1,3}$/.test(bare) || /^0x[0-9a-f]{1,4}$/i.test(bare) || ENDING.test(bare)) return true;
  if (WORDS.has(bare.toLowerCase()) || KINDS.has(bare) || NAMES.has(bare) || /^E[A-Z]{4,12}$/.test(bare) || isLibrary(bare)) return true;
  const parts = bare.split('.'); // openpyxl.utils.exceptions.InvalidFileException
  return parts.length > 1 && parts.every((p) => NAMES.has(p) || PARTS.has(p) || isLibrary(p));
}
// "ValueError:", "zipfile.BadZipFile:"
export const isErrorName = (word) => NAMES.has(String(word ?? '').replace(TRIM, '').split('.').at(-1));

// text: one line, without paths. -> what may leave, or '' when that would be no use
export function plainError(text) {
  const missing = /\b(?:No module named|Cannot find (?:module|package))\s+(['"])([\w@./-]{1,60})\1/i.exec(text);
  if (missing) return isLibrary(missing[2].split(/[./]/)[0]) || isLibrary(missing[2]) ? [...text.slice(0, missing.index).split(' '), missing[0]].filter((w) => w && (w === missing[0] || mayStay(w))).join(' ') : '';
  // whatever stands in quotes is a value, unless it is one kind of value. (The apostrophe in "can't" is no quote.)
  const open = text.replace(/(^|[\s([{:,=])(['"`])((?:(?!\2(?![\p{L}])).)*)\2(?![\p{L}])/gu, (m, before, _q, inside) => (KINDS.has(inside) ? m : `${before} `));
  const words = open.split(/\s+/).filter(Boolean); const first = words.findIndex((w) => !mayStay(w));
  if (first < 0) return words.join(' ');
  const front = words.slice(0, first);
  if (front.length >= (isErrorName(front[0]) ? 5 : 4)) return front.join(' '); // his value stands at the end: "could not convert string to float: ..."
  const rest = words.filter(mayStay);
  return (words.length - rest.length) * 3 < words.length ? rest.join(' ') : '';
}
