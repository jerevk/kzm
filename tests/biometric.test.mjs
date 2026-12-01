import test from 'node:test';
import assert from 'node:assert/strict';
import {createBiometricControl} from '../public/js/biometric.js';
test('Biometric control stays hidden on the web',async()=>{
 const button={};
 const control=createBiometricControl({getButton:()=>button,toast:()=>{}});
 await control.refresh();
 assert.equal(button.hidden,true);
});
test('Android biometric settings change only after native confirmation',async()=>{
 const button={},messages=[],calls=[];
 let enabled=false,approve=true;
 const bridge={postMessage(raw){
  const q=JSON.parse(raw);calls.push(q.cmd);
  const ok=q.cmd==='status'||approve;
  if(ok&&q.cmd!=='status')enabled=q.cmd==='enable';
  queueMicrotask(()=>this.onmessage({data:JSON.stringify({id:q.id,ok,enabled,available:true,error:'Otkazano'})}));
 }};
 const control=createBiometricControl({bridge,getButton:()=>button,toast:s=>messages.push(s)});
 await control.refresh();assert.equal(button.hidden,false);
 await control.toggle();assert.match(button.innerHTML,/uključeno/);
 approve=false;await assert.rejects(control.toggle(),/Otkazano/);assert.match(button.innerHTML,/uključeno/);
 approve=true;await control.toggle();assert.match(button.innerHTML,/Uključi/);
 assert.deepEqual(calls,['status','enable','disable','disable']);assert.equal(messages.length,2);
});
