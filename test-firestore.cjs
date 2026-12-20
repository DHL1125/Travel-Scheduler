// REST tests against the local Firestore emulator only. No production writes.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const project='demo-travel-scheduler';
const endpoint='http://127.0.0.1:8188/v1/projects/'+project+'/databases/(default)/documents';
const full=path=>'projects/'+project+'/databases/(default)/documents/'+path;
const b64=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
function jwt(uid,provider='google.com'){const now=Math.floor(Date.now()/1000);return b64({alg:'none',typ:'JWT'})+'.'+b64({iss:'https://securetoken.google.com/'+project,aud:project,iat:now,exp:now+3600,sub:uid,user_id:uid,auth_time:now,firebase:{sign_in_provider:provider,identities:{}},name:uid})+'.';}
function val(v){if(v===null)return {nullValue:null};if(typeof v==='string')return {stringValue:v};if(typeof v==='boolean')return {booleanValue:v};if(Number.isInteger(v))return {integerValue:String(v)};if(typeof v==='number')return {doubleValue:v};if(v instanceof Date)return {timestampValue:v.toISOString()};if(Array.isArray(v))return {arrayValue:{values:v.map(val)}};return {mapValue:{fields:fields(v)}};}
function fields(v){return Object.fromEntries(Object.entries(v).map(([k,v])=>[k,val(v)]));}
const time=fieldPath=>({fieldPath,setToServerValue:'REQUEST_TIME'});
const inc=fieldPath=>({fieldPath,increment:val(1)});
const add=(fieldPath,uid)=>({fieldPath,appendMissingElements:{values:[val(uid)]}});
function write(path,data,mask,transforms=[],exists){const out={update:{name:full(path),fields:fields(data)}};if(mask)out.updateMask={fieldPaths:mask};if(transforms.length)out.updateTransforms=transforms;if(exists!==undefined)out.currentDocument={exists};return out;}
const base='trips/testtrip01',invite=base+'/invitations/'+'a'.repeat(64),item=base+'/items/testitem';
async function http(path,user,method='GET',body,provider){const headers={'Content-Type':'application/json'};if(user)headers.Authorization='Bearer '+jwt(user,provider);return fetch(endpoint+path,{method,headers,body:body&&JSON.stringify(body)});}
async function expect(label,res,success){const body=await res.text();assert.equal(res.ok,success,label+' '+res.status+' '+body.slice(0,400));console.log('PASS '+label+' ('+res.status+')');return body;}
const commit=(who,writes,provider)=>http(':commit',who,'POST',{writes},provider);
const seed=JSON.parse(fs.readFileSync(require('node:path').join(__dirname,'private','trip-seed.json'),'utf8'));
const encoded=x=>Buffer.from(x).toString('base64url');
const initialRecords=[];for(const [k,v] of Object.entries(seed))if(!['days','activeDay','documentId'].includes(k))initialRecords.push(['fields',encoded(k),{name:k,value:v}]);
for(const [order,d] of seed.days.entries()){const id=encoded(d.date+'|'+(d.planVariant||'')),{items,...day}=d;initialRecords.push(['days',id,{day,order}]);for(const [index,i] of items.entries())initialRecords.push(['items',encoded(id+'|'+i.id),{dayId:id,item:i,index}]);}
const rec=(path,value,uid,rev=1)=>write(path,{value,rev,deleted:false,updatedBy:uid},null,[time('updatedAt')]);
const touch=()=>write(base,{},[],[inc('revision'),time('updatedAt')],true);
const root={owner:'owner1',members:['owner1'],profiles:{owner1:'Owner'},maxMembers:2,revision:1,activeInviteId:null};
function claim(who){return [write(base,{activeInviteId:null,profiles:{[who]:who}},['activeInviteId','profiles.'+who],[inc('revision'),time('updatedAt'),add('members',who)],true),write(invite,{status:'ACCEPTED',acceptedBy:who},['status','acceptedBy'],[time('acceptedAt')],true)];}
async function main(){
 await expect('anonymous user cannot create trip',await commit(null,[write(base,root,null,[time('updatedAt')],false)]),false);
 await expect('non-Google provider rejected',await commit('owner1',[write(base,root,null,[time('updatedAt')],false)],'password'),false);
 await expect('owner initial import 2 days 11 items',await commit('owner1',[write(base,root,null,[time('updatedAt')],false),...initialRecords.map(([c,id,v])=>rec(base+'/'+c+'/'+id,v,'owner1'))]),true);
 await expect('anonymous read denied',await http('/'+base,null),false);
 await expect('uninvited read denied',await http('/'+base,'intruder'),false);
 await expect('uninvited direct root membership bypass rejected',await commit('intruder',[write(base,{members:['owner1','intruder'],profiles:{owner1:'Owner',intruder:'intruder'}},['members','profiles'],[inc('revision'),time('updatedAt')],true)]),false);
 await expect('owner creates random invitation atomically',await commit('owner1',[write(base,{activeInviteId:'a'.repeat(64)},['activeInviteId'],[inc('revision'),time('updatedAt')],true),write(invite,{owner:'owner1',status:'PENDING',expiresAt:new Date(Date.now()+3600000)},null,[time('createdAt')],false)]),true);
 await expect('logged in bearer can read exact pending invitation',await http('/'+invite,'editor1'),true);
 await expect('uninvited user cannot list invitations',await http('/'+base+'/invitations','intruder'),false);
 await expect('invite status alone cannot be consumed',await commit('editor1',[write(invite,{status:'ACCEPTED',acceptedBy:'editor1'},['status','acceptedBy'],[time('acceptedAt')],true)]),false);
 const race=await Promise.all([commit('editor1',claim('editor1')),commit('editor2',claim('editor2'))]);assert.equal(race.filter(r=>r.ok).length,1,'single concurrent winner');const winner=race[0].ok?'editor1':'editor2',loser=winner==='editor1'?'editor2':'editor1';console.log('PASS one concurrent invitation winner: '+winner);
 await expect('winner reads trip',await http('/'+base,winner),true);
 await expect('loser read denied',await http('/'+base,loser),false);
 await expect('used token replay denied',await commit(loser,claim(loser)),false);
 await expect('owner cannot invite above maximum',await commit('owner1',[write(base,{activeInviteId:'b'.repeat(64)},['activeInviteId'],[inc('revision'),time('updatedAt')],true),write(base+'/invitations/'+'b'.repeat(64),{owner:'owner1',status:'PENDING',expiresAt:new Date(Date.now()+3600000)},null,[time('createdAt')],false)]),false);
 await expect('approved editor creates item with root revision',await commit(winner,[touch(),rec(item,{dayId:'d',item:{id:'i',title:'택시'},index:0},winner)]),true);
 await expect('direct item write without root revision rejected',await commit(winner,[rec(item,{dayId:'d',item:{id:'i',title:'조작'},index:0},winner,2)]),false);
 await expect('arbitrary state field rejected',await commit(winner,[touch(),rec(base+'/fields/forged',{name:'__proto__',value:{polluted:true}},winner)]),false);
 const independent=await Promise.all([commit('owner1',[touch(),rec(base+'/items/independentA',{dayId:'d',item:{id:'a',title:'A'},index:1},'owner1')]),commit(winner,[touch(),rec(base+'/items/independentB',{dayId:'d',item:{id:'b',title:'B'},index:2},winner)])]);assert.ok(independent.every(r=>r.ok));console.log('PASS simultaneous different items both committed');
 const edit1=commit('owner1',[touch(),rec(item,{dayId:'d',item:{id:'i',title:'A'},index:0},'owner1',2)]),edit2=commit(winner,[touch(),rec(item,{dayId:'d',item:{id:'i',title:'B'},index:0},winner,2)]);const edits=await Promise.all([edit1,edit2]);assert.equal(edits.filter(r=>r.ok).length,1);console.log('PASS same-item stale revision rejected');
 await expect('editor cannot remove owner',await commit(winner,[write(base,{owner:winner,members:[winner],profiles:{[winner]:winner}},['owner','members','profiles'],[inc('revision'),time('updatedAt')],true)]),false);
 await expect('owner removes editor',await commit('owner1',[write(base,{members:['owner1'],profiles:{owner1:'Owner'}},['members','profiles'],[inc('revision'),time('updatedAt')],true)]),true);
 await expect('removed editor read denied',await http('/'+base,winner),false);
 const short=base+'/invitations/'+'c'.repeat(64);
 await expect('owner can create second invitation after editor removal',await commit('owner1',[write(base,{activeInviteId:'c'.repeat(64)},['activeInviteId'],[inc('revision'),time('updatedAt')],true),write(short,{owner:'owner1',status:'PENDING',expiresAt:new Date(Date.now()+3000)},null,[time('createdAt')],false)]),true);
 await new Promise(r=>setTimeout(r,3200));
 await expect('expired invitation direct read rejected',await http('/'+short,'newEditor'),false);
 await expect('expired invitation direct claim rejected',await commit('newEditor',[write(base,{activeInviteId:null,profiles:{newEditor:'newEditor'}},['activeInviteId','profiles.newEditor'],[inc('revision'),time('updatedAt'),add('members','newEditor')],true),write(short,{status:'ACCEPTED',acceptedBy:'newEditor'},['status','acceptedBy'],[time('acceptedAt')],true)]),false);
 await expect('owner revokes expired invitation',await commit('owner1',[write(base,{activeInviteId:null},['activeInviteId'],[inc('revision'),time('updatedAt')],true),write(short,{status:'EXPIRED'},['status'],[time('closedAt')],true)]),true);
 console.log('ALL FIRESTORE RULE TESTS PASSED');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
