export async function renderScore(
  el: HTMLElement,
  xml: string,
  o?: { page?: 'Letter_P' | 'A4_P' | 'Endless' },
): Promise<void> {
  const { OpenSheetMusicDisplay } = await import('opensheetmusicdisplay');
  el.innerHTML = '';
  const osmd = new OpenSheetMusicDisplay(el, {
    autoResize: true,
    backend: 'svg',
    drawTitle: true,
    drawPartNames: true,
    pageFormat: o?.page ?? 'Endless',
  });
  await osmd.load(xml);
  osmd.render();
}
