// orbifold.js is a classic browser script (no export statement, so file://
// double-click keeps working). For Node tests, append the export line and
// import it as an ES module via a data: URL.
import { readFileSync } from 'node:fs';

const code = readFileSync(new URL('../orbifold.js', import.meta.url), 'utf8')
  + '\nexport { RT3, SIGNATURES, FOLDS, unfold, prepDomain, sampleSeg };';

export default await import('data:text/javascript;charset=utf-8,' + encodeURIComponent(code));
