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
  Attributes:{MOVEMENT_SPEED:'speed', MAX_HEALTH:'hp', LUCK:'luck', ATTACK_DAMAGE:'attack',ARMOR:'armor',KNOCKBACK_RESISTANCE:'kb'},
  ForgeMod:{BLOCK_REACH:{get:()=>'reach'},ENTITY_REACH:{get:()=>'entity'},STEP_HEIGHT_ADDITION:{get:()=>'step'},SWIM_SPEED:{get:()=>'swim'}},
  TeamData:{get:()=>team},LootContextParams:{BLOCK_STATE:'state'}, UUID:{fromString:s=>s},
  AttributeModifier:class{constructor(id,name,amount,op){Object.assign(this,{id,name,amount,op})} getAmount(){return this.amount}},
  AttributeModifier$Operation:{ADDITION:'add',MULTIPLY_BASE:'base'},
  BlockItem:class {}
}
let join,tick,drop,online,fishLoot
const env={global:{},FTBQuestsEvents:{completed:f=>{env.trade=f}}, Item:{of:(id,count)=>({id,count})},Math:Object.create(Math),Java:{loadClass:s=>classes[s.split('.').pop()]},
  ServerEvents:{tick:f=>{tick=f}},PlayerEvents:{loggedIn:f=>{join=f}},LootType:{BLOCK:1,FISHING:2},
  LootJS:{modifiers:f=>f({addLootTypeModifier:t=>({apply:f=>{if(t===2)fishLoot=f;else {assert.equal(t,1);drop=f}}})})}}
vm.createContext(env)
function boot(){
  for(const name of ['generated_mastery','perks'])vm.runInContext(fs.readFileSync(path.join(root,'everlit_'+name+'.js'),'utf8'),env)
}
boot()
const g=env.global
const skills=g.everlitPerks
assert.equal(Object.keys(skills).length,36)
const all=Object.values(skills).flat()
assert.equal(new Set(all).size,180)
assert.deepEqual(JSON.parse(JSON.stringify(skills)),book.mastery_perks)
const quests=book.chapters.flatMap(c=>c.quests)
for(const key of all){
  const q=quests.find(q=>'everlit_'+q.key===key)
  assert.ok(q && q.rewards[0].stage===key && q.text.at(-1).startsWith('个人加成'))
}
const ledger=new Map()
const server={persistentData:{getLong:k=>ledger.get(k)||0,putLong:(k,v)=>ledger.set(k,v),
  getInt:k=>ledger.get(k)||0,putInt:(k,v)=>ledger.set(k,v),remove:k=>ledger.delete(k)},players:{contains:p=>p===online,get:()=>online,size:()=>1}}
function tool(damage,id='minecraft:iron_pickaxe'){
  return {id,getItem:()=>({}),isEmpty:()=>false,isDamaged:()=>damage>0,getDamageValue:()=>damage,setDamageValue:v=>{damage=v}}
}
function login(state){
  const attributes={speed:stat(0.1),reach:stat(4.5),entity:stat(3),hp:stat(20),luck:stat(0),attack:stat(1),armor:stat(0),kb:stat(0),step:stat(0),swim:stat(1)}
  online={server,level:{isClientSide:()=>false},stages:{has:k=>state.has(k)},uuid:'one',getHealth:()=>20,getMaxHealth:()=>attributes.hp.current(),isPlayer:()=>true,
    isCreative:()=>online.creative,isSpectator:()=>online.spectator, getAttribute:k=>attributes[k],
    getMainHandItem:()=>online.tool,tool:tool(9),attributes,team:'A'}
  join({player:online})
  return online
}
function verify(n){
  assert.equal(online.attributes.reach.current(),4.5+n*0.5)
  assert.ok(Math.abs(online.attributes.speed.current()-0.1*(1+n*0.02))<1e-8)
  for(const [k,v] of Object.entries({hp:20+2*n,entity:3+0.3*n,luck:0.3*n,attack:1+0.03*n,armor:n,kb:0.05*n,step:0.2*n,swim:1+0.05*n}))
    assert.ok(Math.abs(online.attributes[k].current()-v)<1e-8,k)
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
  owned.add(['everlit_lit_ch1','everlit_lit_ch2','everlit_lit_ch4','everlit_lit_ch5','everlit_lit_final'][i])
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
  g.everlitPerkHurt({getEntity:()=>online,getSource:()=>({getType:()=>type}),getAmount:()=>amount,setAmount:n=>{amount=n}})
  return amount
}
function xp(nonPlayer,amount){
  g.everlitPerkXp({getAttackingPlayer:()=>online,getEntity:()=>({isPlayer:()=>!nonPlayer}),
    getDroppedExperience:()=>amount,setDroppedExperience:n=>{amount=n}})
  return amount
}
assert.equal(hurt('fall',20),5)
assert.equal(hurt('onFire',20),20)
assert.equal(xp(true,20),30)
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
assert.equal(hurt('magic',20),14)
assert.equal(hurt('indirectMagic',20),14)
env.Math.random=()=>0
let points=0
online.giveExperiencePoints=n=>{points+=n}
const event={getEntity:()=>online,isCanceled:()=>false,getOrb:()=>({getValue:()=>10})}
g.everlitPerkPickup(event)
g.everlitPerkPickup({...event,isCanceled:()=>true})
assert.equal(points,3)
assert.equal(g.everlitExtraMark({getSource:()=>({getActual:()=>online})}),1)
assert.equal(g.everlitExtraMark({getSource:()=>({getActual:()=>null})}),0)
let sat=9
online.getFoodData=()=>({getFoodLevel:()=>10,getSaturationLevel:()=>sat,setSaturation:n=>{sat=n}})
for (const edible of [false,true]){
  g.everlitPerkMeal({...event,getItem:()=>({isEdible:()=>edible})})
  assert.equal(sat,edible?10:9)
}
function catchFish(ids,roll,owner=online,player=online){
  const result=ids.map(id=>({id,isEmpty:()=>false}))
  fishLoot({getPlayer:()=>player,getEntity:()=>({type:'minecraft:fishing_bobber',getOwner:()=>owner}),
    getLoot:()=>({size:()=>result.length,get:i=>result[i]}),getRandom:()=>({nextFloat:()=>roll}),
    addLoot:id=>result.push({id})})
  return result.map(x=>x.id)
}
for(const id of ['minecraft:salmon','minecraft:cod','minecraft:tropical_fish','minecraft:pufferfish']){
  assert.deepEqual(catchFish([id,id],0.249),[id,id,id])
  assert.deepEqual(catchFish([id],0.25),[id])
  assert.deepEqual(catchFish([id],0,null),[id])
  assert.deepEqual(catchFish([id],0,online,null),[id])
}
assert.deepEqual(catchFish(['minecraft:enchanted_book'],0),['minecraft:enchanted_book'])
assert.deepEqual(catchFish([],0),[])
for(const ripe of [false,true]){
  const added=[]
  drop({getPlayer:()=>online,getEntity:()=>online,getTool:()=>tool(4),getLootTableId:()=>'minecraft:blocks/carrots',
    hasLoot:()=>true,getVanillaContext:()=>({getParamOrNull:k=>({getBlock:()=>({isMaxAge:()=>ripe})})}),addLoot:id=>added.push(id)})
  assert.deepEqual(added,ripe?['minecraft:carrot']:[])
}
let done=false,born=0
const child={type:'minecraft:cow',isAlive:()=>true,isBaby:()=>true,getId:()=>1,getX:()=>0,getY:()=>1,getZ:()=>0,
  persistentData:{getBoolean:()=>done,putBoolean:()=>{done=true}},
  level:{getEntity:()=>child,createEntity:()=>({setAge:n=>assert.equal(n,-24000),setPos(){}}),addFreshEntity:()=>born++}}
server.scheduleInTicks=(n,f)=>f()
for(const type of ['minecraft:villager','minecraft:cow','minecraft:cow']){
  child.type=type
  g.everlitPerkTwins({...event,getCausedByPlayer:()=>online,getChild:()=>child})
  assert.equal(born,type==='minecraft:cow'?1:0)
}
const team={getTeamId:()=>'A',areRewardsBlocked:()=>false}
const pending=[]
server.scheduleInTicks=(n,f)=>{assert.equal(n,1);pending.push(f)}
function settle(){while(pending.length)pending.shift()()}
const paid=[]
online.give=item=>paid.push(item)
let time=123
assert.equal(Object.keys(g.everlitPerkTrades).length,97)
for (const [id,[kind,guild,n]] of Object.entries(g.everlitPerkTrades)){
  const amount=Math.floor(n/(kind==='commission'?2:4))
  const base=paid.length
  const e={getObject:()=>({getCodeString:()=>id}),getPlayer:()=>online,event:{getData:()=>team,getTime:()=>new Date(time)}}
  env.trade({...e,getPlayer:()=>null})
  env.trade({...e,event:{getData:()=>({...team})}})
  assert.equal(paid.length,base)
  env.trade(e)
  env.trade(e)
  if (kind==='refund') assert.equal(paid.length,base)
  settle()
  assert.equal(paid.length,base+(amount>0?1:0))
  if (amount) assert.deepEqual(paid.at(-1),{id:'everlit:guild_coin_'+guild,count:amount})
  time++
  env.trade(e)
  settle()
  assert.equal(paid.length,base+(amount>0?2:0))
}
// Two paid purchases in one tick, logout before inventory write-back, then reconnect.
const old=online
const refund=Object.keys(g.everlitPerkTrades).find(id=>g.everlitPerkTrades[id].join() === 'refund,builder,4')
assert.ok(refund)
const start=paid.length
for (let i=0;i<2;i++){
  time++
  env.trade({getObject:()=>({getCodeString:()=>refund}),getPlayer:()=>old,event:{getData:()=>team,getTime:()=>new Date(time)}})
}
online={...old,uuid:'other'}
join({player:online})
settle()
assert.equal(paid.length,start)
online={...old}
join({player:online})
join({player:online})
assert.equal(paid.length,start+1)
assert.deepEqual(paid.at(-1),{id:'everlit:guild_coin_builder',count:2})
login(new Set())
verify(0)
assert.deepEqual(catchFish(['minecraft:cod'],0),['minecraft:cod'])
assert.equal(g.everlitPerkPayment(old,'commission','builder',20),0)
// 拿着方块才快，换手半秒内生效，不碰原来那项移速，也不叠两层。
{
  const got=new Set([...Object.values(skills).flat(),'everlit_lit_ch1','everlit_lit_ch2','everlit_lit_ch4','everlit_lit_ch5','everlit_lit_final'])
  login(got)
  const speed=()=>Math.round(online.attributes.speed.current()*1e6)/1e6
  assert.equal(speed(),0.11)
  const block={id:'minecraft:stone',getItem:()=>new classes.BlockItem(),isEmpty:()=>false,isDamaged:()=>false}
  online.tool=block
  refresh(10)
  assert.equal(speed(),0.12)
  refresh(20);refresh(100)
  assert.equal(speed(),0.12)
  refresh(107)
  online.tool=tool(5)
  refresh(107)
  assert.equal(speed(),0.12)
  refresh(110)
  assert.equal(speed(),0.11)
  online.tool=block
  got.delete('everlit_lit_final')
  refresh(120)
  assert.equal(speed(),0.118)
  got.add('everlit_lit_final')
  online.spectator=true
  refresh(200)
  assert.equal(speed(),0.1)
  online.spectator=false
  refresh(300)
  let deals=0
  online.giveExperiencePoints=n=>{deals+=n}
  g.everlitPerkDeal({getEntity:()=>online})
  assert.equal(deals,5)
  online.creative=true
  g.everlitPerkDeal({getEntity:()=>online})
  online.creative=false
  g.everlitPerkDeal({getEntity:()=>({...online})})
  assert.equal(deals,5)
  login(new Set())
  g.everlitPerkDeal({getEntity:()=>online})
  assert.equal(deals,5)
}
console.log('180 mastery stages, 36 effects, 97 fixed orders and purchases, personal ownership, exclusions and replay tests passed')
