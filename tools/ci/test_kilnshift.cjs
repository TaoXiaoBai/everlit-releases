// 跑实际事件处理函数。玩家、FTB 任务、容器与各刻读数为替身，不能替代真服熔炼。
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict')
const code = fs.readFileSync('pack/kubejs/server_scripts/everlit_kilnshift.js', 'utf8')
const lang = JSON.parse(fs.readFileSync('design/sheets/lang_extra.json', 'utf8'))
const seen = new Set()
class Location {
  constructor(ns, path) {
    assert.equal(ns,'everlit')
    assert.match(path,/^kilnshift\/(cold|glass|blocked|stone)$/)
    this.key = path.split('/')[1]
  }
}
const seq = a => ({size:()=>a.length, get:i=>a[i]})
const codeOf = id => ({getCodeString:()=>id})
const start = codeOf('5004798E69F99D7A')
const page = {...codeOf('390FC9D58989DBE2'), getQuests:()=>seq([codeOf('0'), start])}
class Menu {constructor(be) {this.slots=seq([{container:be}])}}
function setup() {
  const a={events:{},messages:[],earned:[],tick:0,ready:true,stick:true,alive:true,loaded:true,reads:0,
    slots:['sand','',''],burn:0,cook:0,visits:0}
  const level={equals:other=>level===other,dimension:'minecraft:overworld',isClientSide:()=>a.client,isLoaded:()=>a.loaded,
    getBlockEntity:where=>{assert(a.loaded);assert.equal(where,pos);return a.tile}}
  const pos={getX:()=>0,getY:()=>64,getZ:()=>0}
  class Furnace {
    getLevel(){return level}
    getBlockPos(){return pos}
    equals(other){return other===this}
    saveWithoutMetadata() {
      ++a.reads
      return {getShort:key=>{assert(['BurnTime','CookTime'].includes(key));return key==='BurnTime'?a.burn:a.cook}}
    }
    getItem(i) {
      const item=a.slots[i]
      return {isEmpty:()=>!item, id:'minecraft:'+item, getCount:()=>i===a.double?2:1, nbt:i===a.tagged?{tagged:1}:null,
        hasTag:()=>{throw Error('KubeJS hasTag expects a tag name')}}
    }
  }
  const team={isCompleted:q=>{assert.equal(q,start);return a.ready}}
  const classes={
    'net.minecraft.world.inventory.FurnaceMenu':Menu,
    'net.minecraft.world.level.block.entity.FurnaceBlockEntity':Furnace,
    'net.minecraft.resources.ResourceLocation':Location,
    'dev.ftb.mods.ftbquests.quest.TeamData':{get:()=>a.noTeam?null:team},
    'dev.ftb.mods.ftbquests.quest.ServerQuestFile':{INSTANCE:{getAllChapters:()=>seq([codeOf('1'),page])}}
  }
  const player={uuid:'A',x:0.5,y:64.5,z:0.5,level,isAlive:()=>a.alive,isSpectator:()=>a.spectator,
    isCreative:()=>a.creative,getOffhandItem:()=>({id:a.stick?'minecraft:stick':'minecraft:paper'}),
    tell:message=>a.messages.push(message),server:{getAdvancements:()=>({getAdvancement:id=>id})},
    getAdvancements:()=>({getOrStartProgress:k=>({isDone:()=>a.earned.includes(k.key)}),
      award:(k,c)=>{assert.equal(c,'record');assert(!a.earned.includes(k.key));a.earned.push(k.key);return true}})}
  a.player=player
  a.tile=new Furnace()
  const ctx={PlayerEvents:{},Java:{loadClass:k=>{assert(classes[k],k);return classes[k]}},
    Text:{translate:key=>{for(const language of ['en_us','zh_cn'])assert(lang[language][key],key)
      seen.add(key);return key.split('.').at(-1)}}}
  for(const event of ['inventoryClosed','tick','loggedOut'])ctx.PlayerEvents[event]=fn=>{a.events[event]=fn}
  vm.runInNewContext(code,ctx)
  a.close=(menu=new Menu(a.tile))=>a.events.inventoryClosed({player,inventoryContainer:menu})
  a.active=()=>ctx.everlitKilnJobs.A
  a.next=(n=4,p=player)=>{for(let i=0;i<n;i++){a.tick++;a.events.tick({player:p})}}
  a.replace=()=>{a.tile=new Furnace()}
  a.read=(input,output,heat,progress)=>{a.slots=[input,'',output];a.burn=heat;a.cook=progress;a.next()}
  return a
}
function cold() {
  const a=setup()
  a.close()
  assert.deepEqual(a.earned,['cold'])
  assert.deepEqual(a.slots,['sand','',''])
  return a
}
function glass() {
  const a=cold()
  a.read('sand','',1597,4)
  a.read('sand','',1593,8)
  a.read('','glass',1401,0)
  assert.deepEqual(a.earned,['cold','glass'])
  return a
}
function blockage() {
  const a=glass()
  a.read('cobblestone','glass',1397,0)
  a.next(19)
  assert.deepEqual(a.earned,['cold','glass'])
  a.next(1)
  assert.deepEqual(a.earned,['cold','glass','blocked'])
  return a
}
for(const adjust of [a=>a.client=true,a=>a.ready=false,a=>a.noTeam=true,a=>a.spectator=true,
  a=>a.creative=true,a=>a.alive=false,a=>a.stick=false,a=>a.loaded=false,
  a=>a.player.level.dimension='minecraft:the_nether',a=>a.burn=1,a=>a.cook=1,
  a=>a.slots[0]='red_sand',a=>a.slots[1]='coal',a=>a.slots[2]='glass',a=>a.double=0,a=>a.tagged=0]){
  const a=setup()
  adjust(a);a.close();a.next()
  assert(!a.active());assert.deepEqual(a.earned,[]);assert.deepEqual(a.messages,[])
}
{
  const a=setup(), old=new Menu(a.tile)
  a.replace();a.close(old);a.close({});a.close(new Menu({}))
  a.next(7200)
  assert(!a.active());assert.equal(a.reads,0)
}
for(const change of [a=>a.player.x=8.51,a=>a.replace(),a=>a.loaded=false,a=>a.alive=false,
  a=>a.player.level.dimension='minecraft:the_nether',a=>a.creative=true]){
  const a=cold()
  change(a);a.next()
  assert(!a.active());assert.equal(a.messages.at(-1),'retry')
}
{
  const a=cold()
  a.next(100,{uuid:'B'})
  assert.equal(a.active().age,0)
  a.next(3600);a.close();assert.equal(a.active().age,3600)
  a.next(1);assert(!a.active())
  a.close();a.events.loggedOut({player:a.player});assert(!a.active())
  a.close();assert.deepEqual(a.earned,['cold'])
}
{
  const a=cold()
  a.read('','glass',1510,0)
  assert(!a.active());assert.deepEqual(a.earned,['cold'])
}
{
  const a=glass()
  a.read('cobblestone','glass',1390,0)
  a.next(12);a.read('','glass',1374,0)
  a.read('cobblestone','glass',1370,0);a.next(12)
  a.read('cobblestone','',1354,1)
  assert(!a.active());assert.equal(a.messages.at(-1),'early')
}
for(const heat of [0,1600]){
  const a=blockage()
  a.read('cobblestone','',heat,2)
  assert(!a.active());assert.equal(a.messages.at(-1),'cooled')
}
{
  const a=blockage()
  a.read('cobblestone','',1300,1);a.read('','stone',1100,0)
  assert(!a.active());assert(!a.earned.includes('stone'))
}
{
  const a=blockage()
  a.read('cobblestone','',1373,4);a.read('cobblestone','',1369,8)
  a.read('','stone',1177,0)
  assert.deepEqual(a.earned,['cold','glass','blocked','stone'])
  assert.deepEqual(a.messages,a.earned)
  assert.deepEqual(a.slots,['','','stone']);assert(!a.active())
  a.slots=['sand','',''];a.burn=0;a.close()
  assert(!a.active());assert.equal(a.earned.length,4)
}
for(const key of Object.keys(lang.zh_cn).filter(k=>k.startsWith('everlit.kilnshift.')))assert(seen.has(key),key)
console.log('Kiln exercise passed. Same furnace, output blockage, continuous burn, recovery, exit and retry.')
