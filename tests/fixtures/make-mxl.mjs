// Usage: node tests/fixtures/make-mxl.mjs  (regenerates sample.mxl from trumpet-ode.musicxml)
import fs from 'node:fs';
import JSZip from 'jszip';

const dir = new URL('.', import.meta.url);
const xml = fs.readFileSync(new URL('trumpet-ode.musicxml', dir));
const zip = new JSZip();
zip.file('META-INF/container.xml', `<?xml version="1.0" encoding="UTF-8"?>
<container>
  <rootfiles>
    <rootfile full-path="trumpet-ode.musicxml" media-type="application/vnd.recordare.musicxml+xml"/>
  </rootfiles>
</container>
`);
zip.file('trumpet-ode.musicxml', xml);
fs.writeFileSync(new URL('sample.mxl', dir), await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }));
