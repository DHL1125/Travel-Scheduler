// Isolated Chromium browser test. Never signs into the user's account.
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const profile=path.join(__dirname,'private','test-tools','browser-'+Date.now());fs.mkdirSync(profile,{recursive:true});
const executable='C:/Program Files/Google/Chrome/Application/chrome.exe';
const child=cp.spawn(executable,['--headless=new','--disable-gpu','--no-first-run','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{windowsHide:true,stdio:'ignore'});
async function main(){
 const portFile=path.join(profile,'DevToolsActivePort');for(let i=0;i<100&&!fs.existsSync(portFile);i++)await delay(100);assert.ok(fs.existsSync(portFile),'Chrome DevTools not started');
 const port=fs.readFileSync(portFile,'utf8').split(/\r?\n/)[0],tabs=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
 const ws=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j;});let id=0;const pending=new Map();ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id){pending.get(m.id)?.(m);pending.delete(m.id);}};
 function send(method,params={}){return new Promise((r,j)=>{const i=++id;pending.set(i,m=>m.error?j(Error(m.error.message)):r(m.result));ws.send(JSON.stringify({id:i,method,params}));});}
 async function evaluate(expression){const r=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;}
 async function navigate(url,condition){await send('Page.navigate',{url});for(let i=0;i<120;i++){try{if(await evaluate(condition))return;}catch{}await delay(150);}throw Error('Page did not initialize: '+url);}
 const source=process.argv[2];assert.ok(source,'Original HTML path required');
 const backup=path.join(__dirname,'private','통영_공동편집_독립백업.html');
 const summary=`(()=>{state.fx=embeddedState().fx;return {title:state.trip.title,days:state.days.length,items:state.days.flatMap(d=>d.items).length,stats:travelStats(),member:state.trip.members,settlement:settlementData(),weather:state.weather.city};})()`;
 await navigate(pathToFileURL(source).href,'typeof travelStats === "function" && document.readyState === "complete"');const before=await evaluate(summary);
 await navigate(pathToFileURL(backup).href,'typeof travelStats === "function" && typeof tripCloudBridge !== "undefined" && document.readyState === "complete"');const after=await evaluate(summary);
 assert.deepStrictEqual(after,before,'Original and offline backup results differ');assert.equal(after.days,2);assert.equal(after.items,11);console.log('PASS actual browser original/offline title, days, items, calculated budget, settlement and weather city identical');
 await navigate('https://dhl1125.github.io/Travel-Scheduler/','document.getElementById("collabControls")?.textContent.includes("Google 로그인")');
 const site=await evaluate(`({version:APP_META.version,locked:!document.getElementById('collabGate').hidden,items:state.days.flatMap(d=>d.items).length,login:document.getElementById('collabControls').innerText,status:document.getElementById('collabStatus').textContent})`);
 assert.equal(site.version,'3.0.1');assert.ok(site.locked);assert.equal(site.items,0);assert.ok(site.login.includes('Google 로그인'));console.log('PASS live GitHub Pages auth gate '+JSON.stringify(site));
 await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:2,mobile:true});const mobile=await evaluate(`({width:document.documentElement.clientWidth,scrollWidth:document.documentElement.scrollWidth,login:!!document.getElementById('collabControls').querySelector('button'),locked:!document.getElementById('collabGate').hidden})`);assert.ok(mobile.login&&mobile.locked);console.log('PASS mobile viewport auth screen '+JSON.stringify(mobile));
 ws.close();
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>child.kill());

