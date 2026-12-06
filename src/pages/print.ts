import { renderScore, clearScore } from '../render/osmd';

export type Paper = 'Letter' | 'A4';

/**
 * Draw each part, page-sized, into #print-root (kept off screen; the print CSS shows only it),
 * each under its header line, then open the browser's print dialog.
 * `title` is the full header line, e.g. "Ode to Joy: E♭ Alto Sax (from Trumpet in B♭)".
 */
export async function printParts(parts: { title: string; xml: string }[], paper: Paper): Promise<void> {
  const root = printRoot();
  clearRoot(root);
  pageStyle().textContent = `@page{size:${paper === 'A4' ? 'A4' : 'letter'} portrait}`;
  root.dataset.paper = paper;
  for (const p of parts) {
    const part = document.createElement('section');
    part.className = 'print-part';
    const head = Object.assign(document.createElement('p'), { className: 'print-head', textContent: p.title });
    const sheet = Object.assign(document.createElement('div'), { className: 'print-sheet' });
    part.append(head, sheet);
    root.append(part);
    await renderScore(sheet, p.xml, { page: paper === 'A4' ? 'A4_P' : 'Letter_P' });
  }
  document.documentElement.classList.add('print-parts');
  window.print();
}

function clearRoot(root: HTMLElement): void {
  for (const s of root.querySelectorAll<HTMLElement>('.print-sheet')) clearScore(s);
  root.replaceChildren();
}

/** Back to printing the page itself (Ctrl+P) once the parts have gone to the printer; free the copy. */
function donePrinting(): void {
  if (!document.documentElement.classList.contains('print-parts')) return;
  document.documentElement.classList.remove('print-parts');
  const root = document.getElementById('print-root');
  if (root) clearRoot(root);
}
addEventListener('afterprint', donePrinting);
// Some browsers don't send afterprint; leaving print media means the same thing.
matchMedia('print').addEventListener('change', e => { if (!e.matches) donePrinting(); });

function printRoot(): HTMLElement {
  let root = document.getElementById('print-root');
  if (!root) {
    root = Object.assign(document.createElement('div'), { id: 'print-root' });
    root.setAttribute('aria-hidden', 'true'); // a copy of the parts for paper only
    document.body.append(root);
  }
  return root;
}

function pageStyle(): HTMLStyleElement {
  let s = document.getElementById('print-page-size') as HTMLStyleElement | null;
  if (!s) {
    s = Object.assign(document.createElement('style'), { id: 'print-page-size' });
    document.head.append(s);
  }
  return s;
}
