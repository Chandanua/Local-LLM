// What kind of file it is, by its ending, and the words he uses for it.
import path from 'node:path';

const KIND_OF = new Map(Object.entries({
  Pictures: 'jpg jpeg png gif webp bmp heic heif tif tiff svg ico raw cr2 nef avif dng arw', Videos: 'mp4 mkv mov avi wmv webm m4v 3gp flv', Music: 'mp3 wav flac m4a aac ogg wma opus',
  Documents: 'pdf doc docx odt rtf txt md epub', Tables: 'xls xlsx xlsm csv ods tsv', Slides: 'ppt pptx odp key', Archives: 'zip rar 7z tar gz tgz bz2 xz iso',
  Programs: 'exe msi msix msixbundle appx apk bat cmd ps1 jar', Code: 'py js ts jsx tsx html css json xml yaml yml java c cpp h cs go rs php rb sql ipynb sh', Fonts: 'ttf otf woff woff2',
}).flatMap(([kind, ends]) => ends.split(' ').map((e) => [`.${e}`, kind])));
export const kindOf = (name) => KIND_OF.get(path.extname(String(name)).toLowerCase()) ?? 'Other';
const WORD = { photo: 'Pictures', picture: 'Pictures', image: 'Pictures', pic: 'Pictures', video: 'Videos', movie: 'Videos', music: 'Music', song: 'Music', document: 'Documents', archive: 'Archives', program: 'Programs' };
export const kindNamed = (word) => WORD[String(word ?? '').trim().toLowerCase().replace(/s$/, '')] ?? null;

// "*.pdf", "IMG_", "photos" -> does this name fit? Nothing given: every name does.
export function fitsName(only) {
  const t = String(only ?? '').trim(); if (!t) return () => true;
  const kind = kindNamed(t); if (kind) return (n) => kindOf(n) === kind;
  if (/^(?:media|photos? and videos?|videos? and photos?)$/i.test(t)) return (n) => ['Pictures', 'Videos'].includes(kindOf(n));
  if (!/[*?]/.test(t)) return (n) => n.toLowerCase().includes(t.toLowerCase());
  const re = new RegExp(`^${t.split(/([*?])/).map((p) => (p === '*' ? '.*' : p === '?' ? '.' : p.replace(/[.+^${}()|[\]\\]/g, '\\$&'))).join('')}$`, 'isu');
  return (n) => re.test(n);
}
export const LEAVE = /^(?:desktop\.ini|thumbs\.db|\..*|~\$.*)$|\.(?:crdownload|part|partial|download|tmp|lnk|url)$/i; // half a download, a shortcut, an open Office file
export const PROJECT = /^(?:\.git|package\.json|pyproject\.toml|requirements\.txt|cargo\.toml|pom\.xml|build\.gradle|cmakelists\.txt|.*\.sln)$/i;
