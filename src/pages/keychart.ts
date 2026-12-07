import { getInstrument, INSTRUMENTS, partInterval } from '../music/instruments';
import { keyName, planForKey } from '../music/keys';

/** The 12 concert keys (as fifths) in chart order: C, D♭, D, E♭, E, F, G♭, G, A♭, A, B♭, B. */
export const CONCERT_KEYS = [0, -5, 2, -3, 4, -1, -6, 1, -4, 3, -2, 5];

/** For each concert key, the written key every instrument reads (respelled past six sharps or flats). */
export function keyChart(): { concert: string; cells: { id: string; key: string }[] }[] {
  const concert = getInstrument('concert');
  const players = INSTRUMENTS.filter(i => i.id !== 'concert');
  return CONCERT_KEYS.map(f => ({
    concert: keyName(f),
    cells: players.map(i => ({ id: i.id, key: keyName(planForKey(partInterval(concert, i, 0), f).fifths) })),
  }));
}

/** Chart columns: instruments that read the same written keys share one column, in instrument order. */
export function keyChartColumns(): { ids: string[]; keys: string[] }[] {
  const chart = keyChart();
  const cols: { ids: string[]; keys: string[] }[] = [];
  chart[0].cells.forEach((c, i) => {
    const keys = chart.map(r => r.cells[i].key);
    const same = cols.find(col => col.keys.every((k, j) => k === keys[j]));
    if (same) same.ids.push(c.id);
    else cols.push({ ids: [c.id], keys });
  });
  return cols;
}
