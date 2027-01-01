// 在隔离上下文执行真实的选做任务脚本。每次只装入待测的一条。
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const list = items => ({size:()=>items.length,get:i=>items[i]})
class Pos {
  constructor(x,y,z){this.x=x;this.y=y;this.z=z}
  getX(){return this.x}
  getY(){return this.y}
  getZ(){return this.z}
  offset(x,y,z){return new Pos(this.x+x,this.y+y,this.z+z)}
  above(i=1){return this.offset(0,i,0)}
  below(i=1){return this.offset(0,-i,0)}
  equals(pos){return !!pos && this.key()===pos.key()}
  key(){return [this.x,this.y,this.z].join(',')}
}
function scene(name,chapter,start,parts,extra={}) {
  const hooks={},cells=new Map(),missing=new Set(),entities=new Map()
  const route=fs.readFileSync('pack/kubejs/server_scripts/everlit_'+name+'.js','utf8')
  const strings=['zh_cn','en_us'].map(loc=>JSON.parse(fs.readFileSync('pack/kubejs/assets/everlit/lang/'+loc+'.json','utf8')))
  const loaded=pos=>!missing.has(pos.key())
  const item=(i,n=1,tags=[])=>({id:'minecraft:'+i,isEmpty:()=>i==='air'||n===0,getCount:()=>n,hasTag:k=>tags.includes(k)})
  const set=(pos,id,props={},tags=[])=>{
    const block={id:'minecraft:'+id,getPos:()=>pos,properties:{get:key=>props[key]},hasTag:s=>tags.includes(s)}
    cells.set(pos.key(),block)
    return block
  }
  const get=pos=>{
    assert.ok(loaded(pos),'read from unloaded position '+pos.key())
    return cells.get(pos.key()) || set(pos,'air')
  }
  const level={getBlock:get,isLoaded:loaded,dimension:'minecraft:overworld',isClientSide:()=>false,getEntity:key=>entities.get(String(key))}
  const page={getCodeString:()=>chapter,getQuests:()=>list([{getCodeString:()=>start}])}
  const types={'dev.ftb.mods.ftbquests.quest.TeamData':{get:p=>p.noTeam?null:{isCompleted:q=>!p.locked&&q.getCodeString()===start}},
    'dev.ftb.mods.ftbquests.quest.ServerQuestFile':{INSTANCE:{getAllChapters:()=>list([page])}},
    'net.minecraft.resources.ResourceLocation':class {constructor(ns,id){assert.equal(ns,'everlit');assert.ok(id.startsWith(name+'/'));this.key=id.split('/')[1];assert.ok(parts.includes(this.key))}},
    'java.util.UUID':{fromString:k=>k},'net.minecraft.core.BlockPos':Pos,...extra}
  function on(key){return (a,b)=>{(hooks[key]||=[]).push([b?a:null,b||a])}}
  function emit(key,data){for(const [filter,fn] of hooks[key]||[]) if(!filter||filter===(data.block||data.entity||data.item)?.id)fn(data)}
  function eventApi(){return new Proxy({},{get:(_,key)=>on(key)})}
  const ctx={global:{},PlayerEvents:eventApi(),BlockEvents:eventApi(),EntityEvents:eventApi(),ItemEvents:eventApi(),
    Text:{translate:key=>{for(const lang of strings)assert.ok(lang[key],key);return key}},
    Java:{loadClass:key=>{assert.ok(types[key],key);return types[key]}}}
  vm.runInNewContext(fs.readFileSync('pack/kubejs/server_scripts/everlit_trail.js','utf8'),ctx)
  vm.runInNewContext(route,ctx)
  function make(uuid){
    const data=[],messages=[]
    const p={uuid,level,x:0.5,y:1,z:0.5,type:'minecraft:player',earned:data,messages,main:item('air'),shift:false,
      isCreative:()=>!!p.creative,isAlive:()=>!p.dead,isSpectator:()=>!!p.spectator,getVehicle:()=>p.ride||null,
      getMainHandItem:()=>p.main,isShiftKeyDown:()=>p.shift,onGround:()=>!p.air,tell:s=>messages.push(s),
      server:{getAdvancements:()=>({getAdvancement:a=>a})},
      getAdvancements:()=>({getOrStartProgress:a=>({isDone:()=>data.includes(a.key)}),
        award:(a,n)=>{assert.equal(n,'record');assert.ok(!data.includes(a.key));data.push(a.key);return true}}),
      tick:(n=1)=>{while(n--)emit('tick',{player:p})},leave:()=>emit('loggedOut',{player:p}),
      at:(pos,key='rightClicked',held=p.main,hand='MAIN_HAND')=>{p.main=held;emit(key,{player:p,block:get(pos),hand,item:held})}}
    return p
  }
  return {p:make('one'),q:make('two'),set,get,item,emit,ctx,level,entities,missing}
}
module.exports={scene,Pos,assert}
