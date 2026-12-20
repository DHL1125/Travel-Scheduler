import {getAI,getGenerativeModel,GoogleAIBackend} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-ai.js';
import {initializeAppCheck,ReCaptchaEnterpriseProvider} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-app-check.js';
import {appCheckSiteKey} from './firebase-config.js';

export function createAiService(app){
 let ai;
 return async function ask(payload){
  if(!appCheckSiteKey)throw Error('Firebase AI Logic 및 App Check 사이트 키 설정이 필요합니다.');
  if(!ai){initializeAppCheck(app,{provider:new ReCaptchaEnterpriseProvider(appCheckSiteKey),isTokenAutoRefreshEnabled:true});ai=getAI(app,{backend:new GoogleAIBackend()});}
  const {systemInstruction,generationConfig,contents}=payload;
  const model=getGenerativeModel(ai,{model:'gemini-3.5-flash-lite',systemInstruction,generationConfig});
  const response=await model.generateContent({contents});
  return {candidates:[{content:{parts:[{text:response.response.text()}]}}],modelVersion:'gemini-3.5-flash-lite'};
 };
}
