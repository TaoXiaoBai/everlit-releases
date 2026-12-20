// 对实际服务器脚本投递不同顺序的事件。这里只替换世界、玩家、存储和进度接口。
const fs = require('node:fs')
const vm = require('node:vm')
const assert = require('node:assert/strict')
function nbt() {
  const data = new Map()
  return {getLong:k=>data.get(k) || 0, getBoolean:k=>!!data.get(k),
    putLong:(k,v)=>data.set(k,v), putBoolean:(k,v)=>data.set(k,v)}
}
const report = {}
for (const type of ['minecraft:wither','minecraft:elder_guardian','minecraft:warden']) {
  const result = report[type] = {}
  function run(key, play, wanted) {
    const deaths = {}, victories = []
    const roster = []
    const server = {persistentData:nbt(),players:{
      size:()=>roster.length,get:i=>roster[i],contains:p=>roster.includes(p)}}
    const level = {dimension:'world',isClientSide:()=>false}
    const mob = type => ({type,level,server,x:0,y:0,z:0,persistentData:nbt(),isPlayer:()=>false})
    const player = uuid => ({...mob('minecraft:player'),uuid,isAlive:()=>true,isPlayer:()=>true})
    const boss = mob(type), a = player('a'), b = player('b')
    roster.push(a,b)
    const ctx = vm.createContext({
      global: {everlitTrialEligible:p=>!p.excluded, everlitAccountId:p=>p.uuid,
        everlitTrialProgress:(p,k)=>()=>victories.push(p.uuid + '/' + k)},
      EntityEvents:{death:(id,f)=>{deaths[id]=f}}
    })
    const reload = () => vm.runInContext(fs.readFileSync('pack/kubejs/server_scripts/everlit_flawless.js','utf8'),ctx)
    reload()
    const hit = (target,from,n=1) => ctx.global.everlitDuelDamage({
      getEntity:()=>target,getAmount:()=>n,getSource:()=>({getActual:()=>from})})
    play({hit,a,b,boss,roster,player,mob,reload})
    deaths[type]({entity:boss})
    deaths[type]({entity:boss})
    const name = type.split(':')[1].replace('elder_guardian','guardian')
    result[key] = victories
    assert.deepEqual(victories,wanted.map(id=>id+'/flawless_'+name),type+' '+key)
  }
  run('clean',({hit,a,boss})=>hit(boss,a),['a'])
  run('hurt',({hit,a,boss})=>{hit(boss,a);hit(a,null);hit(boss,a)},[])
  run('first',({hit,a,boss})=>{hit(a,boss);hit(boss,a)},[])
  run('blocked',({hit,a,boss})=>{hit(boss,a);hit(a,boss,0)},['a'])
  run('team',({hit,a,b,boss})=>{hit(boss,b);hit(a,null);hit(boss,a)},['b'])
  run('late',({hit,a,b,boss})=>{b.x=65;hit(boss,a);b.x=0;hit(boss,b)},['a'])
  run('away',({hit,a,boss})=>{hit(boss,a);a.y=65},[])
  run('separate',({hit,a,boss,mob})=>{hit(mob(boss.type),a);hit(a,null);hit(boss,a)},['a'])
  run('rejoin',({hit,a,boss,roster,player,reload})=>{
    hit(boss,a);hit(a,boss);reload();roster[0]=player('a');hit(boss,roster[0])
  },[])
  run('excluded',({hit,a,boss})=>{a.excluded=true;hit(boss,a);a.excluded=false;hit(boss,a)},[])
  run('spectator',({hit,a,boss})=>{hit(boss,a);a.excluded=true},[])
}
console.log(JSON.stringify(report))
