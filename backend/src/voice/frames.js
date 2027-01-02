// Small messages through a pipe: [length u32, little end first][kind u8][body]. A pipe cuts where it likes, so the pieces are put together again here.
const MOST = 1024 * 1024;
export function frame(kind, body) {
  const head = Buffer.alloc(5);
  head.writeUInt32LE(body.length, 0);
  head[4] = kind;
  return Buffer.concat([head, body]);
}
// -> (chunk) => calls onFrame(kind, body) for every whole message in it
export function createFrames(onFrame) {
  let rest = Buffer.alloc(0);
  return (chunk) => {
    rest = rest.length ? Buffer.concat([rest, chunk]) : chunk;
    while (rest.length >= 5) {
      const size = rest.readUInt32LE(0);
      if (size > MOST) throw new Error('message too long');
      if (rest.length < 5 + size) return;
      const kind = rest[4];
      const body = rest.subarray(5, 5 + size);
      rest = rest.subarray(5 + size);
      onFrame(kind, body);
    }
  };
}
