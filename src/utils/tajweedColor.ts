export type TajweedRun = { start: number; end: number; color: string | null };

const COLOR_MAP: Record<string, string> = {
  madda_obligatory: '#7B87FF',
  ghunnah: '#FF7E1E',
  qalaqah: '#DD0008',
  idgham_ghunnah: '#1BC29A',
  idgham_wo_ghunnah: '#48C214',
  iqlab: '#26BFFD',
  ikhafa: '#B948DE',
  ikhafa_shafawi: '#D500B7',
  idgham_shafawi: '#58B800',
  tafkheem: '#B8860B',
};

const IS_BASE = /[\u0621-\u064A\u0671]/;
const IS_MARK = /[\u064B-\u065F\u0670\u06D6-\u06ED\u08F0-\u08F3\u0653\u0654\u0655\u0656\u0657\u0658\u0659\u065A\u06E1]/;
const HAS_SUKUN = /[\u0652\u06E1]/;
const HAS_TANWEEN = /[\u064B\u064C\u064D\u08F0\u08F1\u08F2]/;
const HEAVY = /[\u062E\u0635\u0636\u063A\u0637\u0642\u0638]/;
const QALQ = /[\u0642\u0637\u0628\u062C\u062F]/;
const IDGH_GH = /[\u064A\u0648\u0645\u0646]/;
const IDGH_NO = /[\u0644\u0631]/;

export function colorizeRuns(text: string): TajweedRun[] {
  const chars = [...text];
  const cls: (string | null)[] = new Array(chars.length).fill(null);

  const marksAfter = (i: number) => {
    let m = '';
    let j = i + 1;
    while (j < chars.length && IS_MARK.test(chars[j])) {
      m += chars[j];
      j++;
    }
    return { m, end: j };
  };

  const nextBase = (from: number): string | null => {
    for (let j = from; j < chars.length; j++) {
      if (IS_BASE.test(chars[j])) return chars[j];
    }
    return null;
  };

  const paint = (i: number, end: number, c: string) => {
    for (let k = i; k < end; k++) cls[k] = c;
  };

  for (let i = 0; i < chars.length; i++) {
    const c = chars[i];
    if (!IS_BASE.test(c)) continue;
    const { m, end } = marksAfter(i);
    const sukun = HAS_SUKUN.test(m);
    if (m.includes('\u0653')) {
      paint(i, end, 'madda_obligatory');
      continue;
    }
    if ((c === '\u0646' || c === '\u0645') && m.includes('\u0651')) {
      paint(i, end, 'ghunnah');
      continue;
    }
    if (QALQ.test(c) && sukun) {
      paint(i, end, 'qalaqah');
      continue;
    }
    if ((c === '\u0646' && sukun) || HAS_TANWEEN.test(m)) {
      const nb = nextBase(end);
      if (nb) {
        if (IDGH_GH.test(nb)) paint(i, end, 'idgham_ghunnah');
        else if (IDGH_NO.test(nb)) paint(i, end, 'idgham_wo_ghunnah');
        else if (nb === '\u0628') paint(i, end, 'iqlab');
        else if (!'\u0621\u0623\u0625\u0622\u0626\u0624\u0639\u062D\u063A\u062E\u0647\u0627'.includes(nb))
          paint(i, end, 'ikhafa');
      }
      if (cls[i]) continue;
    }
    if (c === '\u0645' && sukun) {
      const nb = nextBase(end);
      if (nb === '\u0628') {
        paint(i, end, 'ikhafa_shafawi');
        continue;
      }
      if (nb === '\u0645') {
        paint(i, end, 'idgham_shafawi');
        continue;
      }
    }
    if (HEAVY.test(c)) paint(i, end, 'tafkheem');
  }

  const runs: TajweedRun[] = [];
  let cur: string | null = null;
  let bufStart = 0;
  for (let i = 0; i <= chars.length; i++) {
    const c = i < chars.length ? cls[i] : null;
    if (i === chars.length || c !== cur) {
      if (i > bufStart) {
        runs.push({ start: bufStart, end: i, color: cur ? COLOR_MAP[cur] ?? null : null });
      }
      cur = c;
      bufStart = i;
    }
  }
  return runs;
}
