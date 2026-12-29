const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const file = path.resolve(__dirname, '../../pack/kubejs/server_scripts/everlit_beacon.js')
const src = fs.readFileSync(path.join(path.dirname(file), 'everlit_store.js'), 'utf8') + fs.readFileSync(file, 'utf8')
let click, oil = {}, saved = '', now = 0
const uid = '01234567-89ab-4def-8321-0123456789ab'
const team = {id: '3aa994f2-a721-4a37-b539-058f71c41b8a', owner: false}
const env = {global: {everlitParty: () => team}, JsonIO: {read: () => null}, BlockPos: class {},
  BlockEvents: {placed(){}, broken(){}, rightClicked(id, f){click = f}}, ServerEvents: {tick(){}},
  Text: {translate: (id, ...args) => [id, ...args]}}
vm.createContext(env)
const level = {dimension:'test', isLoaded:() => true, getBlock:() => ({inventory:box})}
const server = {getLevel:() => level, persistentData: {
  getAllKeys:()=>({iterator:()=>({hasNext:()=>false})}), getString:() => saved, putString:(k,v) => {saved = v}, contains:k => k === 'everlit_beacons' && saved !== '', remove(){}, getLong:() => now,
  getInt:k => oil[k] || 0, putInt:(k,v) => {oil[k] = v}
}}
let enabled = true, emptyHand = true, intact = true
const player = {stages:{has:() => enabled},isSpectator:() => false,isShiftKeyDown:() => true,
  isCreative:() => false, uuid: uid, getOffhandItem:() => ({isEmpty:() => emptyHand}),tell(){}}
function boot() {
  vm.runInContext(src, env)
  env.everlitBeaconCheck = (l,x,y,z,n) => ({ok:intact && n === 9,problems:['broken']})
  env.everlitBeaconWrongText = () => 'broken'
  return env.global.everlitBeacon
}
const plain = (n, x=0) => ({x,y:70,z:0,dim:'test',lit:true,level:n,harvestUntil:0,builderUntil:0,grid:''})
let box, visits=0
function stack(tier,count,lane='harvest') {
  return {tier,count,lane,isEmpty(){return this.count===0}, getCount(){return this.count},
    hasTag(tag){return tag === 'everlit:fuel_' + lane || tag === 'everlit:fuel_' + lane + '_t' + tier}}
}
function stock(items, limit=64) {
  visits=0
  box={getSlots:()=>items.length,getStackInSlot(i){visits++;return items[i]},
    extractItem(i,n,simulate){assert.equal(simulate,false);const s=items[i],take=Math.min(limit,s.count,n)
      s.count-=take;return stack(s.tier,take,s.lane)}}
}
let api=boot(), b=plain(9)
api.save(server,[b])
const relay={id:'everlit:relay_nine',count:3,nbt:null,shrink(n){this.count-=n},isEmpty(){return !this.count}}
function upgrade() {click({level,block:b,server,player,hand:'MAIN_HAND',item:relay,cancel(){}})}
upgrade()
b.grid=uid
enabled=false;upgrade();enabled=true
emptyHand=false;upgrade();emptyHand=true
intact=false;upgrade();intact=true
relay.nbt={};upgrade();relay.nbt=null
b.level=8;upgrade();b.level=9
b.grid='party_'+team.id;upgrade()
assert.equal(relay.count,3)
b.harvestUntil=24000;b.builderUntil=300
team.owner=true;upgrade()
assert.equal(b.level,10)
assert.equal(b.harvestUntil,12000)
assert.equal(b.builderUntil,100)
assert.equal(b.builderCredit,1)
assert.equal(relay.count,2)
b.grid=uid;upgrade()
assert.equal(b.level,11)
assert.equal(b.harvestUntil,6000)
assert.equal(b.builderUntil,0)
assert.equal(b.builderCredit,3)
assert.equal(relay.count,1)
api=boot();b=api.load(server)[0]
assert.equal(b.level,11);assert.equal(b.builderCredit,3)
assert.ok(Math.abs(env.everlitBeaconRadius(b,0)-122.66666666)<1e-6)
assert.equal(env.everlitBeaconRadius(b,6000),112)
for (let n=9;n<=40;n++) {
  const beacon=plain(n)
  const rate=2**(n-9)
  const pack=stack(4,64)
  stock([pack])
  assert.equal(api.fuelOnce(server,beacon,0),true)
  const spent=Math.min(64,Math.ceil(rate/1920))
  assert.equal(pack.count,64-spent)
  assert.equal(beacon.harvestUntil,Math.floor(1920*spent/rate)*100)
  assert.equal(beacon.harvestCredit||0,1920*spent%rate)
  if (n>9) {
    const base=env.everlitBeaconRadius({...beacon,harvestUntil:100},0)
    assert.ok(base>112 && base<128)
    const prev=n===10?112:112+16*(n-10)/(n-9)
    assert.ok(Math.abs(base-prev-16/((n-9)*(n-8)))<1e-10)
  }
}
const tab = plain(18)
tab.grid=uid
const key='everlit_oil_'+uid+'_harvest'
oil[key]=2
let sample=stack(1,4)
stock([sample],1)
assert.equal(api.fuelOnce(server,tab,100),true)
assert.equal(sample.count,3)
assert.equal(oil[key],0)
assert.equal(tab.harvestUntil,200)
assert.equal(tab.harvestCredit,208)
assert.equal(api.fuelOnce(server,tab,100),false)
assert.equal(sample.count,3)
stock([sample],0)
assert.equal(api.fuelOnce(server,tab,200),false)
assert.equal(sample.count,3)
assert.equal(tab.harvestCredit,208)
stock([sample],1)
assert.equal(api.fuelOnce(server,tab,200),true)
assert.equal(tab.harvestCredit,448)
assert.equal(tab.harvestUntil,200)
assert.equal(api.fuelOnce(server,tab,300),true)
assert.equal(tab.harvestUntil,400)
assert.equal(tab.harvestCredit,176)

const all=Array.from({length:128},(_,i)=>plain(1,(i-64)*512-1))
api.save(server,all)
let compared=0
const inside=env.everlitBeaconWithin
env.everlitBeaconWithin=(...a)=>{compared++;return inside(...a)}
for(const tower of all){
  const x=tower.x+0.5
  assert.equal(api.covers(server,'test',x+24,0.5),true)
  assert.equal(api.covers(server,'test',x+24.01,0.5),false)
}
assert.equal(compared,256)
for(const b of all){b.level=100;b.builderUntil=100}
api.save(server,all)
compared=0
for(const tower of all){
  const x=tower.x+0.5
  assert.equal(api.covers(server,'test',x+191,0.5),true)
  assert.equal(api.covers(server,'test',x+192,0.5),false)
}
assert.equal(compared,256)
for (const n of [1,9,10,30,100,1100]) {
  stock(Array.from({length:54},()=>stack(1,0)))
  assert.equal(api.fuelOnce(server,plain(n),100),false)
  assert.equal(visits,54)
}
console.log('逐级升级、油路权限、余量折算、重启、双路、局部提取和范围索引通过')
let draws=0
// 包里这版 Rhino 的 Math 没有常数。照着去掉，免得只在 Node 里算得对。
env.Math=Object.create(Math)
for(const name of ['E','PI','LN10','LN2','LOG2E','LOG10E','SQRT1_2','SQRT2'])Object.defineProperty(env.Math,name,{value:undefined})
env.Math.random=()=>{draws++;return 0.5}
// 刚要到、还没生成好的区块要跳过，读一格就会让主线程停下来等
const pending={hasChunk:()=>true,isLoaded:()=>true,getChunkSource:()=>({getChunkNow:()=>null}),
  getBlock(){assert.fail('读了没生成好的区块')},getBlockState(){assert.fail('读了没生成好的区块')}}
assert.equal(api.growAt(pending,1000,1000,70),0)
env.everlitBeaconGrowAt=()=>1
for(const builderUntil of [0,100]) {
  const cost=n=>{
    draws=0
    const hits=api.growCrops(server,{...plain(n),harvestUntil:100,builderUntil},0)
    assert.equal(draws,hits*2)
    return hits
  }
  const baseline=cost(9)
  assert.equal(baseline,Math.ceil(Math.PI*(builderUntil?168:112)**2/144))
  for(const n of [10,16,101,2000])assert.equal(cost(n),baseline)
}

// 每轮 17,280 个五秒时段。按一阶、九级塔一个时段的能量分别给两路记账。
// 只把 FTB 团队存在性、物品栏与持久化替身接入实际灯塔脚本，不模拟实体或区块加载耗时。
function runFuelDay(n, interruptions) {
  const lanes = ['harvest','builder']
  const teams = ['e0ceacc4-337a-472a-b11b-3b1020378642','caa8cc2d-d80f-4b27-b200-864bdebdd6e0']
  const members = new Set(teams)
  const group = {id:teams[0],owner:true}
  const data = {}, opened = []
  let loaded = true, tick = 0, memory = '', state, tower, hand
  const storage = lanes.map(l => stack(4,1,l))
  const world = {dimension:'test',isLoaded:() => loaded,getBlock(x,y,z) {
    assert.ok(loaded)
    return {inventory:{getSlots:()=>2,getStackInSlot:i=>storage[i],extractItem(i,k,simulate) {
      assert.equal(simulate,false)
      const s = storage[i]
      assert.equal(k,1)
      assert.ok(s.count >= 1)
      s.count--
      return stack(4,1,s.lane)
    }}}
  }}
  const srv = {getLevel:()=>world,persistentData:{
    getAllKeys:()=>({iterator:()=>({hasNext:()=>false})}), getString:()=>memory, putString:(k,v)=>{memory=v}, contains:k=>k==='everlit_beacons'&&memory!=='', remove(){}, getLong:()=>tick,
    getInt:k=>data[k]??0, putInt:(k,v)=>{assert.ok(v>=0 && v<=128);data[k]=v}
  }}
  const actor = {getOffhandItem:()=>hand,stages:{has:key=>key==='everlit_lit_final'},tell(){}}
  function restore() {
    const scope = {global:{everlitParty:()=>group,everlitCrewStamp:(s,p,t)=>opened.push(t)}, BlockPos:class {},
      JsonIO:{read:()=>null},BlockEvents:{placed(){},broken(){},rightClicked(){}},ServerEvents:{tick(){}},
      Text:{translate:k=>k},Java:{loadClass(path){
        if (path==='java.util.UUID') return {fromString:x=>x}
        assert.equal(path,'dev.ftb.mods.ftbteams.api.FTBTeamsAPI')
        return {api:()=>({getManager:()=>({getTeamByID:id=>({isPresent:()=>members.has(id)})})})}
      }}}
    vm.runInNewContext(src,scope)
    state=scope.global.everlitBeacon
    if (!memory) state.save(srv,[plain(n)])
    tower=state.load(srv)[0]
  }
  restore()
  const rates=2**(n-9)
  const ledger = lanes.map(()=>({paid:1920,used:0,off:0}))
  const key=(i,j)=>'everlit_oil_party_'+teams[j]+'_'+lanes[i]
  const total=(i)=>teams.reduce((a,id,j)=>a+(data[key(i,j)]||0),0)
  function link(i) {
    hand=i==null ? {isEmpty:()=>true} : {isEmpty:()=>false, id:'everlit:kindling_'+lanes[i]+'_t4',
      nbt:null,count:1,shrink(amt){assert.equal(amt,1);this.count--}}
    state.gridUse({player:actor,level:world,block:tower,server:srv,item:{id:'minecraft:chain'}})
    if (i!=null) {
      assert.equal(hand.count,0)
      ledger[i].paid+=1920
    }
  }
  link()
  assert.equal(tower.grid,'party_'+teams[0])
  let frozen
  for (let k=0;k<17280;k++) {
    tick=k*100
    if (interruptions) {
      if (k===1799) assert.ok(tower.harvestUntil<=tick && tower.builderUntil<=tick)
      if (k===4321) {
        group.id=teams[1]
        link()
        assert.equal(tower.grid,'party_'+teams[0])  // 换队不能直接取走在用的旧队油路
        members.delete(teams[0])
        frozen=[data[key(0,0)],data[key(1,0)]]
        assert.ok(frozen.every(x=>x>0))
        link()
        assert.equal(tower.grid,'party_'+teams[1])
      }
      loaded=k<7200 || k>=8700
      if (k===8300 || k===14000) {state.save(srv,[tower]);restore()}
    }
    if (loaded) {
      for (let i=0;i<2;i++) {
        // 分开复供，避免两条油路同时扣错仍能对平总账。
        if (interruptions && k<1800+60*i) continue
        const cur=key(i,group.id===teams[0]?0:1)
        if ((data[cur]||0)<(i===0?12:20)) link(i)
      }
    }
    if (interruptions && k===1860) assert.equal(ledger[1].off-ledger[0].off,60)
    const last=[total(0),total(1)]
    const fed=state.fuelOnce(srv,tower,tick)
    if (!loaded) {
      assert.equal(fed,false)
      assert.deepEqual([total(0),total(1)],last)
    }
    if (frozen) assert.deepEqual([data[key(0,0)],data[key(1,0)]],frozen)
    for (let i=0;i<2;i++) {
      const account=ledger[i], lane=lanes[i]
      const periods=Math.max(0,(tower[lane+'Until']-tick)/100)
      const credit=tower[lane+'Credit']||0
      assert.ok(Number.isInteger(periods) && credit>=0 && credit<rates)
      const available=storage[i].count*1920+total(i)*240+periods*rates+credit
      assert.equal(account.paid,account.used+available,lane+' L'+n+' step '+k)
      if (interruptions && k>=1800 && k<1860) assert.equal(periods>0,i===0)
      if (interruptions && (k===1860 || k===8700)) assert.ok(periods>0)
      if (periods>0) account.used+=rates
      else account.off++
    }
  }
  const end=17280*100
  state.save(srv,[tower])
  restore()
  for (let i=0;i<2;i++) {
    const a=ledger[i], lane=lanes[i]
    const until=Math.max(0,(tower[lane+'Until']-end)/100)
    const left=storage[i].count*1920+total(i)*240+until*rates+(tower[lane+'Credit']||0)
    assert.equal(a.paid,a.used+left,lane+' 24h closing L'+n)
    if (frozen) assert.equal(data[key(i,0)],frozen[i])
    assert.equal(a.used,(17280-a.off)*rates)
    if (interruptions) {
      // 卸载不再扣油，先前付过的时段仍走时。各路复供起点决定卸载瞬间的余量。
      const start=1800+60*i, online=7200-start
      const prepaid=Math.floor(Math.ceil(online*rates/240)*240/rates)-online
      assert.equal(a.off,start-1920/rates+1500-prepaid)
    }
    else { assert.equal(a.off,0);assert.equal(a.used/1920,9*rates) }
  }
  assert.equal(opened.length,interruptions?2:1)
  return ledger
}
for(const n of [10,11,12,13,14,15]){
  const stable=runFuelDay(n,false)
  const gaps=runFuelDay(n,true)
  console.log('L'+n+' 24h each lane '+stable[0].used/1920+' tier-4, outage periods '+gaps.map(g=>g.off).join('/')+', ledger balanced')
}

// 首次点灯才扣。用实际右键和专家状态代码，结构、进度发放与玩家背包由夹具提供。
function firstWick(status, override, creative) {
  let use, saved = '', valid = true
  const scope = vm.createContext({
    global: {everlitParty: () => null},
    JsonIO: {read: () => ({get: k => k === 'beaconConsumesWick' && override})},
    Text: {translate: k => k}, BlockPos: class {},
    BlockEvents: {placed(){}, broken(){}, rightClicked(id, fn){if (id === 'everlit:beacon_core') use = fn}},
    ServerEvents: {tick(){}, loaded(){}, commandRegistry(){}, tags(){}}
  })
  vm.runInContext(src, scope)
  vm.runInContext(fs.readFileSync(path.join(path.dirname(file), 'everlit_expert.js'), 'utf8'), scope)
  const world = {players:{size:()=>0}, persistentData: {
    getLong: () => 0,
    getInt: key => key === scope.global.everlitExpert.key ? status : 0,
    getString: () => saved, putString(k, value) { assert.equal(k, 'everlit_beacons'); saved = value },
    getAllKeys: () => ({iterator: () => ({hasNext: () => false})}), contains: k => k === 'everlit_beacons' && saved !== '', remove() {}
  }}
  scope.everlitBeaconCheck = () => ({ok:valid, problems:['fixture']})
  scope.everlitBeaconWrongText = () => 'broken'
  scope.everlitBeaconGrant = () => true
  const expected = !creative && (override || status === 1) ? 1 : 0
  function light(x, tier, cost) {
    let used = 0, cancelled = 0
    const wick = {id:'everlit:wick_l' + tier, shrink(n){used += n}}
    const actor = {isSpectator:()=>false, isShiftKeyDown:()=>false, isCreative:()=>creative,
      getMainHandItem:()=>wick, tell(){}}
    use({hand:'MAIN_HAND', level:{dimension:'test'}, block:{x,y:70,z:0}, server:world,
      item:wick, player:actor, cancel(){cancelled++}})
    assert.equal(cancelled, 1)
    assert.equal(used, cost, JSON.stringify({status, override, creative, x, tier, valid}))
  }
  valid = false
  light(0, 1, 0)
  valid = true
  light(0, 1, expected)
  light(0, 1, 0)
  light(0, 2, 0)
  light(0, 2, 0)
  light(64, 2, expected)
  light(64, 2, 0)
  assert.deepEqual(JSON.parse(saved).map(t => [t.x,t.level,t.lit]), [[0,2,true],[64,2,true]])
}
for (const status of [0,2,1]) for (const override of [false,true]) {
  for (const creative of [false,true]) firstWick(status, override, creative)
}
console.log('灯芯扣取覆盖普通、待重启、专家，配置开关与生存、创造共 84 次交互')

// 右键存油的回执必须和实际扣油一致。用不对称的余额和倍率检查两路的顺序。
function fuelReceipt(status, rule, shared) {
  const scope = vm.createContext({
    global:{everlitCycle:{}, everlitParty:()=>({id:team.id,owner:true})}, JsonIO:env.JsonIO, Text:env.Text,
    BlockEvents:{placed(){}, broken(){}, rightClicked(){}},
    ServerEvents:{tick(){}, loaded(){}, commandRegistry(){}, tags(){}},
    Java:{loadClass(name) {
      if (name === 'java.util.UUID') return {fromString:id=>id}
      assert.equal(name, 'dev.ftb.mods.ftbteams.api.FTBTeamsAPI')
      return {api:()=>({getManager:()=>({getTeamByID:id=>({isPresent:()=>id === team.id})})})}
    }}
  })
  vm.runInContext(src, scope)
  vm.runInContext(fs.readFileSync(path.join(path.dirname(file), 'everlit_expert.js'), 'utf8'), scope)
  const beacon = scope.global.everlitBeacon
  const tower = plain(8), rows = []
  tower.grid = shared ? 'party_' + team.id : uid
  const prefix = 'everlit_oil_' + tower.grid + '_'
  const data = {[scope.global.everlitExpert.key]:status, everlit_cycle_rule:rule, [prefix+'builder']:3}
  const world = {persistentData:{
    getInt:k=>data[k] || 0, putInt:(k,v)=>{data[k]=v}, putString(){}, getAllKeys:()=>({iterator:()=>({hasNext:()=>false})}), contains:()=>false, remove(){}, getLong:()=>0
  }}
  beacon.save(world, [tower])
  const fuel = {id:'everlit:kindling_harvest_t2', count:1, isEmpty:()=>false, shrink(n){this.count-=n}}
  beacon.gridUse({server:world, level, block:tower, item:{id:shared?'minecraft:chain':'minecraft:ender_eye'},
    player:{...player, getOffhandItem:()=>fuel, tell:row=>rows.push(row)}})
  const base = status === 1 ? 10 : 20
  const hearth = rule === 1 ? base / 2 : base
  const kiln = rule === 2 ? base / 2 : base
  assert.equal(fuel.count, 0)
  assert.deepEqual(rows, [[shared ? 'everlit.grid.contribute' : 'everlit.grid.deposit'],
    ['everlit.grid.balance','2','3',String(hearth),String(kiln)]])
  assert.equal(beacon.gridDraw(world, tower, 300), true)
  assert.equal(tower.harvestUntil, 300 + hearth * 1200)
  assert.equal(tower.builderUntil, 300 + kiln * 1200)
  assert.equal(data[prefix+'harvest'], 1)
  assert.equal(data[prefix+'builder'], 2)
}
for (const status of [0,2,1]) for (const rule of [0,1,2]) {
  for (const shared of [false,true]) fuelReceipt(status, rule, shared)
}
