// Windows' "came from the internet" mark lives in a side stream that a copy of the bytes leaves behind. It is carried over, so Windows still warns before the copy
// runs, and a job that reads the copy knows where it came from (permissions/marks.js). Best effort: WSL folders and some drives have no such stream.
import fs from 'node:fs';

const fsp = fs.promises;
export async function copyInternetMark(src, dest) {
  if (process.platform !== 'win32') return;
  try {
    const h = await fsp.open(`${src}:Zone.Identifier`, 'r');
    let mark;
    try {
      const { bytesRead, buffer } = await h.read(Buffer.alloc(4096), 0, 4096, 0);
      mark = buffer.subarray(0, bytesRead);
    } finally {
      await h.close();
    }
    if (mark.length) await fsp.writeFile(`${dest}:Zone.Identifier`, mark, { flag: 'wx' });
  } catch {
    // no mark, or the drive keeps none
  }
}
