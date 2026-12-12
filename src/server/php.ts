/**
 * Протоколы MyDoc хранятся в формате PHP serialize. Длины строк в нём — в байтах UTF-8,
 * поэтому разбор идёт по Buffer, а не по строке.
 */
export function phpUnserialize(input: string): unknown {
  const buf = Buffer.from(input, 'utf8');
  let pos = 0;

  const readUntil = (ch: string) => {
    const i = buf.indexOf(ch, pos, 'utf8');
    if (i < 0) throw new Error('php: unexpected end');
    const s = buf.toString('utf8', pos, i);
    pos = i + 1;
    return s;
  };

  const parse = (): unknown => {
    const type = String.fromCharCode(buf[pos]);
    switch (type) {
      case 'N':
        pos += 2;
        return null;
      case 'b':
        pos += 2;
        return readUntil(';') === '1';
      case 'i':
        pos += 2;
        return parseInt(readUntil(';'), 10);
      case 'd':
        pos += 2;
        return parseFloat(readUntil(';'));
      case 's': {
        pos += 2;
        const len = parseInt(readUntil(':'), 10);
        pos += 1; // "
        const s = buf.toString('utf8', pos, pos + len);
        pos += len + 2; // ";
        return s;
      }
      case 'a': {
        pos += 2;
        const n = parseInt(readUntil(':'), 10);
        pos += 1; // {
        const entries: [string | number, unknown][] = [];
        for (let i = 0; i < n; i++) {
          const k = parse() as string | number;
          entries.push([k, parse()]);
        }
        pos += 1; // }
        const isList = entries.every(([k], i) => k === i);
        return isList ? entries.map(([, v]) => v) : Object.fromEntries(entries);
      }
      default:
        throw new Error(`php: unsupported type ${type} at ${pos}`);
    }
  };

  return parse();
}

export function phpSerialize(v: unknown): string {
  if (v === null || v === undefined) return 'N;';
  if (typeof v === 'boolean') return `b:${v ? 1 : 0};`;
  if (typeof v === 'number') return Number.isInteger(v) ? `i:${v};` : `d:${v};`;
  if (typeof v === 'string') return `s:${Buffer.byteLength(v, 'utf8')}:"${v}";`;
  const entries: [string | number, unknown][] = Array.isArray(v)
    ? v.map((x, i) => [i, x])
    : Object.entries(v as Record<string, unknown>);
  return `a:${entries.length}:{${entries.map(([k, x]) => phpSerialize(k) + phpSerialize(x)).join('')}}`;
}
