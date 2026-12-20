const fs=require('fs'),vm=require('vm'),assert=require('assert'),path=require('path');
const read=file=>{const local=path.join(__dirname,file);return fs.readFileSync(fs.existsSync(local)?local:path.join(__dirname,file.replace(/^public\//,'')),'utf8');};
const html=read('public/index.html'),seed=JSON.parse(read('private/trip-seed.json'));
const embedded=JSON.parse(Buffer.from(html.match(/const EMBEDDED_STATE_B64='([^']+)'/)[1],'base64'));
assert.equal(embedded.days.flatMap(d=>d.items).length,0);
assert.ok(!html.includes('tripAiDefaultKey'));
const backup=read('private/통영_공동편집_독립백업.html');
assert.deepStrictEqual(JSON.parse(Buffer.from(backup.match(/const EMBEDDED_STATE_B64='([^']+)'/)[1],'base64')),seed);
const source=read('public/collaboration.js');const code=source.slice(source.indexOf('const encode='),source.indexOf('let auth,db'));
const ctx={btoa,unescape,encodeURIComponent,structuredClone,seed};vm.createContext(ctx);
vm.runInContext(code+`;globalThis.result=assemble(split(seed),seed.documentId,seed.activeDay);globalThis.delta=changes(split(seed),seed);const copy=structuredClone(seed);copy.days[0].items[0].title+=' test';globalThis.edits=changes(split(seed),copy);`,ctx);
assert.deepStrictEqual(JSON.parse(JSON.stringify(ctx.result.days)),seed.days);
for(const field of Object.keys(seed).filter(x=>!['days','documentId','activeDay'].includes(x)))assert.deepStrictEqual(JSON.parse(JSON.stringify(ctx.result[field])),seed[field]);
assert.equal(ctx.delta.length,0);assert.equal(ctx.edits.length,1);assert.equal(ctx.edits[0].collection,'items');
new Function(html.match(/<script>([\s\S]*?)<\/script>/)[1]);
console.log('PASS: empty public seed; embedded key removed; exact offline seed; state roundtrip; single-item diff; HTML JavaScript syntax');

