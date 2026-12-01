import test from 'node:test';
import assert from 'node:assert/strict';
import {createNativePushManager} from '../public/js/push.js';

test('Android notifications use native bridge and authenticated player ID',async()=>{
 const calls=[],button={},messages=[];
 let player='player-1';
 const bridge={postMessage(raw){
  const q=JSON.parse(raw);calls.push(q);
  const state={id:q.id,ok:true,enabled:q.cmd==='enable',pending:false};
  queueMicrotask(()=>this.onmessage({data:JSON.stringify(state)}));
 }};
 const manager=createNativePushManager({api:async path=>{assert.equal(path,'/push/config');return {configured:true,appId:'c8b150a0-f0f8-4589-b8be-0cc0403cf5e8'};},getPlayerId:()=>player,getButton:()=>button,toast:x=>messages.push(x)},bridge);
 await manager.initUser();
 assert.equal(calls[0].cmd,'init');assert.equal(calls[0].playerId,player);
 await manager.toggle();
 assert.equal(calls[1].cmd,'enable');
 assert.match(button.innerHTML,/Obavijesti uključene/);
 assert.equal(messages[0],'Obavijesti su uključene.');
 player=null;manager.logout();await Promise.resolve();
 assert.equal(calls.at(-1).cmd,'logout');
 assert.match(button.innerHTML,/Uključi obavijesti/);
});
