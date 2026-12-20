const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const root=path.resolve(__dirname,'../../pack/kubejs/server_scripts')
const book=JSON.parse(fs.readFileSync(path.resolve(root,'../../../design/sheets/quests.json'),'utf8'))
function stat(base){
  const mods=new Map()
  return {getModifier:id=>mods.get(id),removeModifier:id=>mods.delete(id),
    addTransientModifier(m){assert.equal(mods.has(m.id),false); mods.set(m.id,m)},
    current:()=>base+[...mods.values()].reduce((a,m)=>a+m.amount*(m.op==='base'?base:1),0)}
}
const classes={
  Attributes:{MOVEMENT_SPEED:'speed'},ForgeMod:{BLOCK_REACH:{get:()=>'reach'}}, UUID:{fromString:s=>s},
  AttributeModifier:class{constructor(id,name,amount,op){Object.assign(this,{id,name,amount,op})} getAmount(){return this.amount}},
  AttributeModifier$Operation:{ADDITION:'add',MULTIPLY_BASE:'base'}
}
let join,tick,drop,online
const env={global:{},Math:Object.create(Math),Java:{loadClass:s=>classes[s.split('.').pop()]},
  ServerEvents:{tick:f=>{tick=f}},PlayerEvents:{loggedIn:f=>{join=f}},LootType:{BLOCK:1},
  LootJS:{modifiers:f=>f({addLootTypeModifier:t=>{assert.equal(t,1);return {apply:f=>{drop=f}}}})}}
vm.createContext(env)
function boot(){
  for(const name of ['generated_mastery','perks'])vm.runInContext(fs.readFileSync(path.join(root,'everlit_'+name+'.js'),'utf8'),env)
}
boot()
const g=env.global
const skills=g.everlitPerks
assert.equal(Object.keys(skills).length,7)
const all=Object.values(skills).flat()
assert.equal(new Set(all).size,35)
assert.deepEqual(JSON.parse(JSON.stringify(skills)),book.mastery_perks)
const quests=book.chapters.flatMap(c=>c.quests)
for(const key of all){
  const q=quests.find(q=>'everlit_'+q.key===key)
  assert.ok(q && q.rewards[0].stage===key && q.text.at(-1).startsWith('个人加成'))
}
const server={players:{contains:p=>p===online,get:()=>online,size:()=>1}}
function tool(damage,id='minecraft:iron_pickaxe'){
  return {id,isEmpty:()=>false,isDamaged:()=>damage>0,getDamageValue:()=>damage,setDamageValue:v=>{damage=v}}
}
function login(state){
  const attributes={speed:stat(0.1),reach:stat(4.5)}
  online={server,level:{isClientSide:()=>false},stages:{has:k=>state.has(k)},uuid:'one',isPlayer:()=>true,
    isCreative:()=>online.creative,isSpectator:()=>online.spectator, getAttribute:k=>attributes[k],
    getMainHandItem:()=>online.tool,tool:tool(9),attributes,team:'A'}
  join({player:online})
  return online
}
function verify(n){
  assert.equal(online.attributes.reach.current(),4.5+n*0.25)
  assert.ok(Math.abs(online.attributes.speed.current()-0.1*(1+n*0.01))<1e-8)
  for(const key of Object.keys(skills))assert.equal(g.everlitPerkTest.rank(online,key),n)
}
function refresh(time){server.tickCount=time;tick({server})}
const owned=new Set()
login(owned)
verify(0)
for(let i=0;i<5;i++){
  for(const row of Object.values(skills))owned.add(row[i])
  refresh(100)
  verify(i)
  owned.add('everlit_lit_ch'+(i+1))
  refresh(200)
  verify(i+1)
}
const saved=JSON.stringify([...owned])
online.team=null
refresh(300)
verify(5)
boot()
login(new Set(JSON.parse(saved)))
verify(5)
refresh(1100)
assert.equal(online.tool.getDamageValue(),9)
refresh(1200)
assert.equal(online.tool.getDamageValue(),4)
refresh(2400)
assert.equal(online.tool.getDamageValue(),0)
online.tool=tool(5,'gtceu:lv_drill')
refresh(3600)
assert.equal(online.tool.getDamageValue(),5)
function mine(id='iron_ore',base='raw_iron',damage=4,chance=0,actor=online){
  const drops=[base]
  env.Math.random=()=>chance
  drop({getPlayer:()=>actor,getEntity:()=>actor,getTool:()=>tool(damage),
    getLootTableId:()=>'minecraft:blocks/'+id,hasLoot:s=>drops.includes(s.substring(10)),addLoot:s=>drops.push(s.substring(10))})
  return drops
}
online.tool=tool(5)
assert.deepEqual(mine(),['raw_iron','raw_iron'])
assert.equal(online.tool.getDamageValue(),4)
assert.deepEqual(mine('deepslate_gold_ore','raw_gold'),['raw_gold','raw_gold'])
assert.deepEqual(mine('copper_ore','raw_copper'),['raw_copper','raw_copper'])
assert.equal(online.tool.getDamageValue(),4)
assert.deepEqual(mine('iron_ore','iron_ore'),['iron_ore'])
assert.deepEqual(mine('iron_ore','raw_iron',4,0.1),['raw_iron'])
assert.deepEqual(mine('iron_ore','raw_iron',4,0,{...online}),['raw_iron'])
function hurt(type,amount){
  g.everlitPerkFall({getEntity:()=>online,getSource:()=>({getType:()=>type}),getAmount:()=>amount,setAmount:n=>{amount=n}})
  return amount
}
function xp(mob,amount){
  g.everlitPerkXp({getAttackingPlayer:()=>online,getEntity:()=>({isMonster:()=>mob}),
    getDroppedExperience:()=>amount,setDroppedExperience:n=>{amount=n}})
  return amount
}
assert.equal(hurt('fall',20),17)
assert.equal(hurt('onFire',20),20)
assert.equal(xp(true,25),30)
assert.equal(xp(false,25),25)
assert.equal(xp(true,0),0)
online.creative=true
refresh(200)
assert.equal(online.attributes.reach.current(),4.5)
assert.equal(xp(true,25),25)
online.creative=false
online.spectator=true
refresh(300)
assert.equal(hurt('fall',20),20)
online.spectator=false
refresh(400)
verify(5)
console.log('35 个节点、各章限级、离队及重登替身、七项效果、机器与精准采集反例通过')
