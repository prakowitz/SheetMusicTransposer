import type { OpenSheetMusicDisplay } from 'opensheetmusicdisplay';

type Page = 'Letter_P' | 'A4_P' | 'Endless';
const instances = new WeakMap<HTMLElement, OpenSheetMusicDisplay>();

export async function renderScore(
  el: HTMLElement,
  xml: string,
  o?: { page?: Page },
): Promise<void> {
  const pageFormat = o?.page ?? 'Endless';
  let osmd = instances.get(el);
  if (osmd) {
    osmd.setOptions({ pageFormat });
  } else {
    const { OpenSheetMusicDisplay } = await import('opensheetmusicdisplay');
    osmd = instances.get(el);
    if (osmd) {
      osmd.setOptions({ pageFormat });
    } else {
      osmd = new OpenSheetMusicDisplay(el, {
        autoResize: true,
        backend: 'svg',
        drawTitle: true,
        drawPartNames: true,
        pageFormat,
      });
      instances.set(el, osmd);
    }
  }
  await osmd.load(xml);
  osmd.render();
}

/** Removes any score drawn in `el` and ends its OSMD instance (listeners included); the next renderScore starts fresh. */
export function clearScore(el: HTMLElement): void {
  instances.get(el)?.destroy();
  instances.delete(el);
  el.replaceChildren();
}
