// Runs the plugin against a fake Discord client: node test/sim.js
const fs=require("fs"),assert=require("assert");const src=fs.readFileSync(require("path").join(__dirname,"..","dontcntrolme.js"),"utf8");
const wait=ms=>new Promise(r=>setTimeout(r,ms));
function world({status=204,joinable=true,rtcNull=false}={}){
 const w={toasts:[],patches:[],sent:[],enq:[],client:null,sm:false,sd:false};const H={};let send,un;
 const gateway=new Proxy({onSend:(o,h)=>{send=h}},{get:(t,k)=>t[k]??k});
 w.op4=p=>{const r=send(p);if(r===false)return;p=r||p;w.sent.push({...p});
  setTimeout(()=>{if(!p.channel_id)w.ev(null);else if(joinable)w.ev(p.channel_id,p)},5)};
 w.ev=(ch,x={},s="S")=>{const e={user_id:"me",session_id:s,guild_id:"G",channel_id:ch,self_mute:w.sm,self_deaf:w.sd,mute:false,deaf:false,...x};e.channel_id=ch;
  const r=H.voiceStateUpdate(e);if(r!==false&&s==="S")w.client=ch;return r};
 const phoenix={gateway,hook:(n,h)=>{H[n]=h.before},settings:{define:s=>(w.spec=s,w.settings=Object.fromEntries(Object.entries(s).map(([k,v])=>[k,v.default])))},
  here:()=>({userId:"me"}),sleep:ms=>wait(ms/10),log:{warn(){},error:e=>{w.err=e}},storage:{get:()=>undefined,set(){}},ui:{toast:t=>w.toasts.push(t),addMenuAction:a=>{(w.menu??={})[a.label]=a;return()=>{delete w.menu[a.label]}}},onUnload:f=>w.unload=f,
  enqueue:(n,p)=>{w.enq.push(p);w.client=p.channel_id},
  discord:{voice:async a=>{a==="toggleMute"?w.sm=!w.sm:w.sd=!w.sd;w.op4({guild_id:w.client&&"G",channel_id:w.client,self_mute:w.sm,self_deaf:w.sd})},
   patch:async(p,b)=>{w.patches.push([p,b]);return{ok:status<300,status}}}};
 new Function("phoenix",src)(phoenix);H.ready({user:{id:"me"},session_id:"S"});w.H=H;
 w.join=async()=>{w.op4({guild_id:"G",channel_id:"C",self_mute:false,self_deaf:false});await wait(20);w.sent=[]};return w}
(async()=>{let w;
 w=world();await w.join();w.ev("C",{mute:true,deaf:true});await wait(100);
 assert.deepEqual(w.patches,[["/guilds/G/members/me",{mute:false}],["/guilds/G/members/me",{deaf:false}]]);console.log("ok unmute+undeafen");
 w=world({status:403});await w.join();w.ev("C",{mute:true});await wait(100);w.ev("C",{mute:true});await wait(100);assert.equal(w.patches.length,1);assert.equal(w.toasts.length,1);console.log("ok no permission: one try, one toast");
 w=world();await w.join();assert.equal(w.ev(null),false);await wait(300);assert.equal(w.client,"C");assert.equal(w.sent[0].channel_id,"C");assert.equal(w.sm,false);assert.equal(w.enq.length,0);console.log("ok rejoin");
 w=world();await w.join();w.ev(null);w.op4({guild_id:null,channel_id:null,self_mute:false,self_deaf:false});await wait(300);assert.equal(w.client,"C");console.log("ok rejoin when client sends its own leave");
 w=world();await w.join();w.op4({guild_id:null,channel_id:null,self_mute:false,self_deaf:false});await wait(300);assert.equal(w.client,null);assert.equal(w.sent.length,1);console.log("ok own leave stays left");
 w=world();await w.join();w.ev("X",{},"PHONE");w.ev(null);await wait(200);assert.equal(w.sent.length,0);console.log("ok other device");
 {const o={joinable:true};w=world(o)}await w.join();
 w=world({joinable:false});w.op4({guild_id:"G",channel_id:"C"});w.ev("C");w.sent=[];w.ev(null);await wait(900);assert.equal(w.client,null);assert.equal(w.enq.length,1);assert.equal(w.toasts.length,1);console.log("ok locked channel gives up cleanly");
 w=world();await w.join();for(let i=0;i<6;i++){w.ev(null);await wait(250)}assert.equal(w.client,null);assert.equal(w.toasts.length,1);console.log("ok limit after 5");
 w=world();await w.join();const r=w.H.voiceStateUpdateBatch({guild_id:"G",voice_states:[{user_id:"a",channel_id:"C"},{user_id:"me",session_id:"S",channel_id:null}]});assert.equal(r.voice_states.length,1);await wait(300);assert.equal(w.client,"C");console.log("ok batch");
 w=world();await w.join();w.settings.rejoin=false;assert.notEqual(w.ev(null),false);await wait(100);assert.equal(w.sent.length,0);console.log("ok switch off");
 const P=w=>w.menu["ثبتني هنا"],U=w=>w.menu["شيل التثبيت"];
 w=world();await w.join();assert(P(w).visible({id:"C"}));assert(!P(w).visible({id:"T"}));P(w).onPress({id:"C"});assert(U(w).visible({id:"C"}));assert(!P(w).visible({id:"C"}));
 w.ev("X");await wait(400);assert.equal(w.client,"C");assert.equal(w.sm,false);assert(w.sent.every(p=>p.channel_id==="C"));console.log("ok pinned: moved, goes back");
 w.ev("X");w.ev("Y");await wait(500);assert.equal(w.client,"C");console.log("ok pinned: moved twice");
 w.ev("X");w.ev(null);await wait(500);assert.equal(w.client,"C");console.log("ok pinned: moved then disconnected");
 w=world();await w.join();P(w).onPress({id:"C"});w.op4({guild_id:"G",channel_id:"Z"});await wait(300);assert.equal(w.client,"Z");w.ev("X");await wait(300);assert.equal(w.client,"X");console.log("ok pinned: own move is respected");
 w=world();await w.join();P(w).onPress({id:"C"});U(w).onPress();w.ev("X");await wait(300);assert.equal(w.client,"X");console.log("ok unpinned: move stays");
 w=world({status:403});w.settings.language="en";w.spec.language.onChange("en");assert.deepEqual(Object.keys(w.menu),["Pin me here","Unpin me"]);
 await w.join();w.ev("C",{mute:true});await wait(100);assert.match(w.toasts[0],/^You don't/);console.log("ok language switch");
 assert.equal(w.err,undefined);
})().catch(e=>{console.error("FAIL",e);process.exit(1)});
