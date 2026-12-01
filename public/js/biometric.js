export function createBiometricControl({bridge,getButton,toast}){
 const supported=!!bridge&&typeof bridge.postMessage==='function';
 let sequence=0,state={enabled:false,available:false},ready=false;
 const pending=new Map();
 function request(cmd){
  return new Promise((resolve,reject)=>{
   const id=++sequence;
   const timer=setTimeout(()=>{pending.delete(id);reject(new Error('Android nije odgovorio.'));},cmd==='status'?10000:120000);
   pending.set(id,{resolve,reject,timer});
   try{bridge.postMessage(JSON.stringify({id,cmd}));}catch(e){pending.delete(id);clearTimeout(timer);reject(e);}
  });
 }
 if(supported)bridge.onmessage=event=>{
  let result;try{result=JSON.parse(event.data);}catch{return;}
  const entry=pending.get(result.id);if(!entry)return;
  pending.delete(result.id);clearTimeout(entry.timer);
  if(result.ok)entry.resolve(result);else entry.reject(new Error(result.error||'Provjera identiteta nije uspjela.'));
 };
 function render(){
  const button=getButton();if(!button)return;
  button.hidden=!supported||!ready||(!state.available&&!state.enabled);
  button.innerHTML='<span class="nav-icon">🔐</span> '+(state.enabled?'Biometrijsko otključavanje uključeno':'Uključi biometrijsko otključavanje');
 }
 async function refresh(){
  if(!supported){render();return;}
  try{state=await request('status');ready=true;}catch{ready=false;}
  render();
 }
 async function toggle(){
  if(!supported)return;
  if(!ready)await refresh();
  if(!ready)throw new Error('Provjera identiteta nije dostupna.');
  state=await request(state.enabled?'disable':'enable');render();
  toast(state.enabled?'Biometrijsko otključavanje je uključeno.':'Biometrijsko otključavanje je isključeno.');
 }
 return {refresh,toggle};
}
