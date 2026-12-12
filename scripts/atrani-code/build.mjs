// Puts the table of the town into the page: scripts/atrani-code/page.html + data.json -> public/atrani-code/index.html
import fs from 'node:fs';
const here = new URL('.', import.meta.url);
const page = fs.readFileSync(new URL('page.html', here), 'utf8');
const data = fs.readFileSync(new URL('data.json', here), 'utf8').trim();
if (!page.includes('/*@DATA@*/null')) throw new Error('no place for the data in page.html');
const out = new URL('../../public/atrani-code/index.html', here);
fs.mkdirSync(new URL('.', out), { recursive: true });
fs.writeFileSync(out, page.replace('/*@DATA@*/null', () => data));
console.log('public/atrani-code/index.html', (fs.statSync(out).size / 1024).toFixed(1) + ' KB');
