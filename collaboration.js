import {firebaseConfig} from './firebase-config.js';
import {initializeApp,getApps,getApp} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js';
import {getAuth,GoogleAuthProvider,signInWithPopup,onAuthStateChanged,signOut} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js';
import {getFirestore,doc,onSnapshot} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';
import {createService} from './firestore-service.js';
import {createAiService} from './ai-service.js';

const panel=document.getElementById('collabPanel');
const status=document.getElementById('collabStatus');
const controls=document.getElementById('collabControls');
const gate=document.getElementById('collabGate');
const bridge=window.tripCloudBridge;
const encode=value=>btoa(unescape(encodeURIComponent(value))).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
const key=r=>r.collection+'/'+r.id;
const stateFields=new Set(['trip','fx','meta','selectedTravelPlan','weather','issueResolutions']);
function canonical(value){if(Array.isArray(value))return value.map(canonical);if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])]));return value;}
const equal=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
function split(state){
  const out=[];const add=(collection,id,value)=>out.push({collection,id,rev:0,value,deleted:false});
  for(const [name,value] of Object.entries(state))if(!['days','activeDay','documentId'].includes(name)){if(!stateFields.has(name))throw Error('미지원 여행 필드: '+name);add('fields',encode(name),{name,value});}
  for(const [order,d] of state.days.entries()){
    const dayId=encode(d.date+'|'+(d.planVariant||''));const {items,...rest}=d;add('days',dayId,{day:{...rest},order});
    for(const [index,item] of (items||[]).entries())add('items',encode(dayId+'|'+item.id),{dayId,item,index});
  }return out;
}
function assemble(records,tripId,activeDay=0){
  const state={documentId:'cloud-'+tripId,activeDay,days:[]},days=new Map();
  for(const r of records.filter(r=>!r.deleted)){if(r.collection==='fields'&&stateFields.has(r.value.name))state[r.value.name]=r.value.value;else if(r.collection==='days')days.set(r.id,{...r.value.day,items:[],order:r.value.order});}
  for(const r of records.filter(r=>!r.deleted&&r.collection==='items').sort((a,b)=>a.value.index-b.value.index)){const d=days.get(r.value.dayId);if(d)d.items.push(r.value.item);}
  state.days=[...days.values()].sort((a,b)=>a.order-b.order).map(({order,...d})=>d);return state;
}
function changes(base,state){const next=new Map(split(state).map(r=>[key(r),r])),before=new Map(base.map(r=>[key(r),r]));const out=[];for(const [k,r] of next){const old=before.get(k);if(!old||old.deleted||!equal(old.value,r.value))out.push({...r,rev:old?.rev||0});}for(const [k,r] of before)if(!r.deleted&&!next.has(k))out.push({...r,deleted:true});return out;}
let auth,db,service,askAi,tripId,user,base=[],info=null,unsubscribe=null,busy=false,pending=false,ready=false,conflicted=false,queuedState=null,serverRevision=0,pullGeneration=0;
let query=new URLSearchParams(location.search);tripId=query.get('trip');
if(tripId&&!/^[a-zA-Z0-9_-]{10,100}$/.test(tripId))tripId=null;
function message(text){status.textContent=text;}
function button(text,fn){const b=document.createElement('button');b.type='button';b.textContent=text;b.className='btn';b.onclick=async()=>{try{await fn();}catch(e){message(e.message||String(e));}};controls.append(b);return b;}
function call(name,data={}){return service[name](data);}
function draftKey(){return 'travel-draft:'+user?.uid+':'+tripId;}
function stash(){if(!user||!tripId||!queuedState)return;try{localStorage.setItem(draftKey(),JSON.stringify({base,state:queuedState}));}catch(e){message('기기 임시저장 실패: '+e.message);}}
function clearDraft(){try{localStorage.removeItem(draftKey());}catch(e){}}
function showControls(){controls.replaceChildren();if(!user){button('Google 로그인',()=>signInWithPopup(auth,new GoogleAuthProvider()));return;}
  button('로그아웃',async()=>{if(pending||busy||conflicted){message('미저장 변경사항을 먼저 처리하세요.');return;}await signOut(auth);});
  const login=document.createElement('span');login.textContent=user.displayName||user.email;controls.append(login);
  if(!info){button('내 여행 목록',async()=>{const list=await service.listTrips();controls.querySelectorAll('.trip-link').forEach(x=>x.remove());if(!list.length)message('등록된 여행이 없습니다. 원본 HTML을 가져오세요.');for(const id of list){const b=button(id,()=>location.assign('?trip='+encodeURIComponent(id)));b.classList.add('trip-link');}});button('원본 HTML 가져오기',()=>document.getElementById('collabImport').click());return;}
  const names=info.members.map(id=>(info.profiles[id]||id)+(id===info.owner?' (Owner)':' (Editor)'));const label=document.createElement('span');label.textContent=names.join(' · ');controls.append(label);
  if(user.uid===info.owner){if(info.members.length<info.maxMembers)button('초대 링크 생성·복사',async()=>{const r=await call('createInvite');const url=new URL(location.href);url.search='';url.searchParams.set('trip',tripId);url.searchParams.set('invite',r.token);try{await navigator.clipboard.writeText(url.href);message('초대 링크 복사 완료');}catch{prompt('초대 링크 복사',url.href);}});button('초대 관리',async()=>{const list=await call('inviteStatus');for(const item of list){if(item.status==='PENDING'&&confirm('대기 중인 초대를 취소할까요? '+new Date(item.expiresAt).toLocaleString()))await call('revokeInvite',{id:item.id});}message(list.map(x=>x.status).join(' · ')||'초대 없음');});for(const uid of info.members.filter(x=>x!==info.owner))button('편집자 제거',async()=>{if(confirm('공동 편집자 권한을 제거할까요?'))await call('removeEditor',{uid});});}
  button('동기화 재시도',()=>flush());
}
async function pull(){if(!ready||busy||pending||conflicted)return;const generation=++pullGeneration;const r=await call('readTrip');if(generation!==pullGeneration||!ready||pending||busy||r.revision<serverRevision)return;info=r;base=r.records;serverRevision=r.revision;bridge.replace(assemble(base,tripId,bridge.get().activeDay));showControls();message('클라우드 연결 완료 · '+new Date().toLocaleTimeString());}
async function flush(){if(!ready||busy||conflicted||!queuedState)return;busy=true;message('저장 중…');const snapshot=structuredClone(queuedState),delta=changes(base,snapshot);let success=false;try{if(delta.length){const result=await call('editTrip',{changes:delta});const committed=new Map(base.map(r=>[key(r),r]));for(const r of delta)committed.set(key(r),{...r,rev:r.rev+1,value:r.deleted?null:r.value});base=[...committed.values()];serverRevision=result.revision;}if(equal(snapshot,queuedState)){queuedState=null;pending=false;clearDraft();message('저장 완료 · '+new Date().toLocaleTimeString());}else stash();success=true;}catch(e){if(e.code==='functions/aborted'){
      conflicted=true;message('충돌 발생 · 변경사항 임시 보존');const conflicts=e.details?.conflicts||[];for(const row of conflicts){const choose=confirm('같은 항목이 수정되었습니다. 확인=내 변경 유지, 취소=서버 변경 유지\n내 변경: '+JSON.stringify(row.value)+'\n서버: '+JSON.stringify(row.server.value));const idx=base.findIndex(x=>key(x)===key(row));const remote={collection:row.collection,id:row.id,...row.server};if(idx<0)base.push(remote);else base[idx]=remote;if(!choose){const local=new Map(split(queuedState).map(x=>[key(x),x]));local.set(key(row),remote);queuedState=assemble([...local.values()],tripId,queuedState.activeDay);}}
      conflicted=false;bridge.replace(queuedState);stash();success=true;
    }else message('저장 실패 · 임시 변경 보존 · '+e.message);stash();}finally{busy=false;if(success&&queuedState&&!conflicted&&navigator.onLine)setTimeout(flush,0);else if(success&&!pending){try{await pull();}catch(e){message('저장 완료 · 최신 화면 동기화 실패: '+e.message);}}}}
bridge.persist=()=>{if(!ready)return false;const next=structuredClone(bridge.get());if(!changes(base,next).length&&!busy)return true;queuedState=next;pending=true;stash();clearTimeout(bridge.timer);bridge.timer=setTimeout(flush,250);return false;};
bridge.ask=async payload=>{if(!ready||pending||busy||conflicted)throw Error('먼저 클라우드 저장을 완료하세요.');if(!user||!info?.members.includes(user.uid))throw Error('여행 접근 권한 없음');await call('readTrip');return askAi(payload);};
bridge.canBackup=()=>ready&&user?.uid===info?.owner&&!pending&&!busy&&!conflicted;
bridge.waitSaved=async()=>{await flush();while(busy)await new Promise(r=>setTimeout(r,100));if(pending||conflicted)throw Error('클라우드 저장이 완료되지 않았습니다.');};
let lastAiChange=null;
bridge.recordAi=(before,after)=>{lastAiChange={before:split(before),after:split(after)};};
bridge.undoAi=async()=>{
 if(!lastAiChange||pending||busy||conflicted)throw Error('변경 취소 전에 동기화를 완료하세요.');
 await pull();const current=new Map(base.map(r=>[key(r),r]));const previous=new Map(lastAiChange.before.map(r=>[key(r),r]));const result=new Map(lastAiChange.after.map(r=>[key(r),r]));
 for(const k of new Set([...previous.keys(),...result.keys()])){const old=previous.get(k),next=result.get(k);if(equal(old?.value,next?.value))continue;const actual=current.get(k);if(!equal(actual?.deleted?undefined:actual?.value,next?.value))throw Error('다른 사용자가 AI 변경 항목을 수정했습니다. 항목을 직접 확인하세요.');if(old)current.set(k,{...old,rev:actual?.rev||0});else current.set(k,{...actual,deleted:true,value:null});}
 bridge.replace(assemble([...current.values()],tripId,bridge.get().activeDay));bridge.persist();await bridge.waitSaved();lastAiChange=null;
};
async function openTrip(){await call('readTrip');ready=true;await pull();gate.hidden=true;panel.hidden=false;const raw=localStorage.getItem(draftKey());if(raw){const saved=JSON.parse(raw);if(confirm('미저장 임시 변경을 복구할까요?')){base=saved.base;queuedState=saved.state;pending=true;bridge.replace(queuedState);await flush();}else clearDraft();}unsubscribe=onSnapshot(doc(db,'trips',tripId),async snap=>{if(!snap.exists()){ready=false;gate.hidden=false;message('권한 없음');return;}try{if(snap.data().revision>serverRevision)await pull();}catch(e){message(e.message);}},e=>{ready=false;gate.hidden=false;message('접근 권한 없음 · '+e.message);});}
document.getElementById('collabImport').onchange=async e=>{try{const file=e.target.files[0];if(!file)return;const text=await file.text();const match=text.match(/const EMBEDDED_STATE_B64='([^']+)'/);const data=match?JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(match[1]),c=>c.charCodeAt(0)))):JSON.parse(text);if(!data.trip||!Array.isArray(data.days))throw Error('원본 여행 데이터 형식 오류');tripId=crypto.randomUUID();await call('createTrip',{records:split(data)});location.assign('?trip='+encodeURIComponent(tripId));}catch(err){message(err.message);}};
window.addEventListener('offline',()=>message('오프라인 · 변경사항 임시 보존'));
window.addEventListener('online',async()=>{if(pending)await flush();else await pull();});
window.addEventListener('beforeunload',e=>{if(pending||busy){e.preventDefault();e.returnValue='';}});
if(!firebaseConfig.projectId){message('Firebase 프로젝트 설정이 필요합니다.');gate.hidden=false;}else{
  const app=getApps().length?getApp():initializeApp(firebaseConfig);auth=getAuth(app);db=getFirestore(app);service=createService(db,()=>user,()=>tripId);askAi=createAiService(app);
  const blank=bridge.get();onAuthStateChanged(auth,async u=>{unsubscribe?.();ready=false;pullGeneration++;info=null;user=u;gate.hidden=false;panel.hidden=false;base=[];serverRevision=0;queuedState=null;pending=false;bridge.replace(blank);showControls();if(!u){message('Google 계정으로 로그인하세요.');return;}try{if(query.get('invite')&&tripId){await call('acceptInvite',{token:query.get('invite')});query.delete('invite');history.replaceState(null,'','?'+query.toString());}if(tripId)await openTrip();else message('여행을 선택하거나 원본 HTML을 가져오세요.');}catch(e){message(e.message);}});
}
