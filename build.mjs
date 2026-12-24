import {readFileSync, writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
function read(name) {return readFileSync(new URL(name,import.meta.url),'utf8');}
export function render(raw=null, demo='discount', live=false) {
  const source=['audit.mjs','cases.mjs','labels.mjs','share.mjs','ui.mjs'].map(name=>
    read(name).replace(/^import .+?;[ \t]*$/gm,'').replace(/^export /gm,'')).join('\n');
  const initial=JSON.stringify({raw,demo,live}).replaceAll('<','\\u003c').replaceAll('>','\\u003e');
  if (/<\/script/i.test(source)) throw Error('Unexpected script terminator');
  return read('index.template.html').replace('/*STYLE*/',()=>read('style.css'))
    .replace('/*APP*/',()=>'"use strict";\nconst boot='+initial+';\n'+source);
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  writeFileSync(new URL('AI-Lie-Detector.html',import.meta.url),render());
}
