import { escapeText, foldLine, formatDate, formatUtc, writeCalendar } from './ics-writer.js';
import { parseCalendar } from './ics-parser.js';

describe('ics-writer', () => {
  it('escapes TEXT values', () => {
    expect(escapeText('a\\b;c,d\ne\r\nf')).toBe('a\\\\b\\;c\\,d\\ne\\nf');
  });

  it('leaves lines of up to 75 octets alone', () => {
    const line = `SUMMARY:${'x'.repeat(67)}`;
    expect(Buffer.byteLength(line)).toBe(75);
    expect(foldLine(line)).toBe(line);
  });

  it('folds long lines at 75 octets with a leading space on continuations', () => {
    const line = `DESCRIPTION:${'a'.repeat(200)}`;
    const folded = foldLine(line);
    const parts = folded.split('\r\n');
    expect(parts.length).toBeGreaterThan(2);
    for (const part of parts) expect(Buffer.byteLength(part)).toBeLessThanOrEqual(75);
    expect(parts.slice(1).every((part) => part.startsWith(' '))).toBe(true);
    expect(parts.map((part, index) => (index ? part.slice(1) : part)).join('')).toBe(line);
  });

  it('never splits a multi-byte UTF-8 character', () => {
    const line = `X-WR-CALNAME:${'é'.repeat(60)}🏠${'ü'.repeat(30)}`;
    const parts = foldLine(line).split('\r\n');
    for (const part of parts) {
      expect(Buffer.byteLength(part)).toBeLessThanOrEqual(75);
      expect(Buffer.from(part, 'utf8').toString('utf8')).toBe(part);
      expect(part).not.toContain('�');
    }
    expect(parts.map((part, index) => (index ? part.slice(1) : part)).join('')).toBe(line);
  });

  it('formats dates and UTC timestamps', () => {
    expect(formatDate('2026-10-18')).toBe('20261018');
    expect(formatUtc(new Date('2026-10-18T09:05:07.123Z'))).toBe('20261018T090507Z');
  });

  it('writes a calendar our own parser reads back identically', () => {
    const body = writeCalendar({
      prodId: '-//Test//EN',
      name: 'Loft; "Canal", Amsterdam',
      events: [
        {
          uid: 'one@stayledger.app',
          stamp: new Date('2026-10-01T10:00:00Z'),
          start: '2026-11-01',
          end: '2026-11-04',
          summary: 'Reserved',
          description: `Line one\nLine two, with ${'long text '.repeat(10)}`,
        },
      ],
    });
    expect(body.endsWith('\r\n')).toBe(true);
    expect(body.replace(/\r\n/g, '')).not.toContain('\n');
    expect(body).toContain('X-WR-CALNAME:Loft\\; "Canal"\\, Amsterdam\r\n');
    const parsed = parseCalendar(Buffer.from(body), 'UTC');
    expect(parsed.events[0]).toMatchObject({
      uid: 'one@stayledger.app',
      checkIn: '2026-11-01',
      checkOut: '2026-11-04',
      description: `Line one\nLine two, with ${'long text '.repeat(10)}`.trim(),
    });
  });
});
