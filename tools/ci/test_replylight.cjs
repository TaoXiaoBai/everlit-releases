// 跑实际注册的事件。方块、逐刻读数、视线、玩家和任务数据用替身，真灯另由集成服测试。
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict')
const source = fs.readFileSync('pack/kubejs/server_scripts/everlit_replylight.js','utf8')
const lang = JSON.parse(fs.readFileSync('design/sheets/lang_extra.json','utf8'))
const keys = new Set()
class Pos {
  constructor(x,y,z) {Object.assign(this,{x,y,z})}
  getX(){return this.x} getY(){return this.y} getZ(){return this.z}
  equals(p){return !!p && this.x===p.x && this.y===p.y && this.z===p.z}
  above(){return new Pos(this.x,this.y+1,this.z)}
  north(){return new Pos(this.x,this.y,this.z-1)}
  south(){return new Pos(this.x,this.y,this.z+1)}
  east(){return new Pos(this.x+1,this.y,this.z)}
  west(){return new Pos(this.x-1,this.y,this.z)}
}
class Loc {
  constructor(ns,id) {
    assert.equal(ns,'everlit')
    assert.match(id,/^replylight\/(lamp|flashes|steady|shore)$/)
    this.key=id.split('/')[1]
  }
}
const list = arr=>({size:()=>arr.length, get:i=>arr[i]})
const start = {getCodeString:()=>'0DDD2178F20523B1'}
const pages = list([{getCodeString:()=>'elsewhere'}, {getCodeString:()=>'3E74BA9EF6F543A9',
  getQuests:()=>list([{getCodeString:()=>'wrong'},start])}])
function fixture(side='east') {
  const lamp=new Pos(-16,90,15), button=lamp.above(), lever=lamp[side]()
  const a={lamp,button,lever,side,facing:side,dim:'minecraft:overworld',reads:0,lit:false,down:false,on:false,
    stone:'stone_button',buttonFace:'floor',leverFace:'wall',events:{},click:{},broken:{}}
  const level={
    get dimension(){return a.dim},isClientSide:()=>!!a.client,isLoaded:pos=>!pos.equals(a.unloaded),
    getBlock(pos) {
      assert(!pos.equals(a.unloaded))
      a.reads++
      const b=(id,v)=>({id:'minecraft:'+id,properties:new Map(Object.entries(v).map(([k,x])=>[k,String(x)]))})
      if(pos.equals(lamp)) return b('redstone_lamp',{lit:a.lit})
      if(pos.equals(button)) return b(a.stone,{face:a.buttonFace,powered:a.down})
      if(pos.equals(lever)) return b('lever',{face:a.leverFace,facing:a.facing,powered:a.on})
      return b('air',{})
    }}
  const classes={
    'net.minecraft.resources.ResourceLocation':Loc,
    'dev.ftb.mods.ftbquests.quest.TeamData':{get:p=>p.noTeam?null:{isCompleted:q=>q===start&&p.ready}},
    'dev.ftb.mods.ftbquests.quest.ServerQuestFile':{INSTANCE:{getAllChapters:()=>pages}}}
  const ctx={BlockEvents:{rightClicked:(k,f)=>a.click[k]=f,broken:(k,f)=>a.broken[k]=f},
    PlayerEvents:{tick:f=>a.events.tick=f,loggedOut:f=>a.events.exit=f},
    Java:{loadClass:k=>{assert(classes[k],k);return classes[k]}},
    Text:{translate:k=>{keys.add(k);assert(lang.zh_cn[k]&&lang.en_us[k],k);return k.split('.').pop()}}}
  vm.runInNewContext(source,ctx)
  a.player=id=>{
    const p={level,uuid:id,x:lamp.x+0.5,y:90,z:lamp.z+2.5,ready:true,earned:[],messages:[],rays:0,hit:lamp,
      isAlive:()=>!p.dead,isSpectator:()=>!!p.spec,isCreative:()=>!!p.creative,isShiftKeyDown:()=>!!p.shift,
      isUsingItem:()=>!!p.item,getUseItem:()=>({id:'minecraft:'+p.item}),
      pick:(dist,pt,fluid)=>{
        assert(dist>=33 && pt===1 && !fluid);p.rays++
        return {getType:()=>p.miss?'MISS':'BLOCK',getBlockPos:()=>p.hit}
      },
      server:{getAdvancements:()=>({getAdvancement:loc=>loc})},
      getAdvancements:()=>({getOrStartProgress:adv=>({isDone:()=>p.earned.includes(adv.key)}),
        award:(adv,criterion)=>{assert.equal(criterion,'record');assert(!p.earned.includes(adv.key));p.earned.push(adv.key);return true}}),
      tell:t=>p.messages.push(t)}
    p.click=(kind,pos,item='air',hand='MAIN_HAND')=>{
      let cancel=false
      a.click['minecraft:'+kind]({player:p,hand,item:{id:'minecraft:'+item},level,block:{getPos:()=>pos},cancel:()=>cancel=true})
      return cancel
    }
    p.enrol=(item='paper',hand='MAIN_HAND',shift=true)=>{
      p.shift=shift
      const done=p.click('redstone_lamp',lamp,item,hand)
      p.shift=false
      return done
    }
    p.tick=(n=1)=>{for(let i=0;i<n;i++)a.events.tick({player:p})}
    p.exit=()=>a.events.exit({player:p})
    p.press=(pos=button,hand)=>assert(!p.click('stone_button',pos,'air',hand))
    p.toggle=()=>assert(!p.click('lever',lever))
    p.short=(ticks=20)=>{
      p.press();a.lit=a.down=true;p.tick(ticks);a.down=false;p.tick(4)
      a.lit=false;p.tick()
    }
    p.two=()=>{p.short();p.short()}
    p.steady=()=>{p.toggle();a.on=a.lit=true;p.tick(41)}
    p.at=x=>{p.x=lamp.x+0.5+x;p.z=lamp.z+0.5;p.item='spyglass'}
    return p
  }
  a.p=a.player('one')
  a.break=(type,pos)=>a.broken['minecraft:'+type]({block:{getPos:()=>pos},level})
  return a
}
const stages=['lamp','flashes','steady','shore']
const completed=(p,n)=>assert.deepEqual(p.earned,stages.slice(0,n))
for(const side of ['north','south','east','west']){
  const a=fixture(side),p=a.p
  p.tick(40);assert.equal(a.reads,0)
  assert(p.enrol());completed(p,1)
  p.short(19);completed(p,1);assert.equal(p.messages.at(-1),'once')
  p.short(21);completed(p,2)
  p.toggle();a.on=a.lit=true;p.tick(40);completed(p,2);p.tick();completed(p,3)
  p.at(15.99);p.tick();p.at(32.01);p.tick()
  p.at(20);p.shift=true;p.tick();p.shift=false;p.item='bow';p.tick();p.item=null;p.tick()
  assert.equal(p.rays,0)
  p.at(20);p.hit=a.lever;p.tick();p.hit=a.lamp.west();p.tick();p.hit=a.lamp;p.miss=true;p.tick()
  completed(p,3)
  p.miss=false;p.at(side==='west'?-32:16);p.tick();completed(p,4)
  const before=a.reads
  p.tick(10);assert.equal(a.reads,before)
  assert(!p.enrol());completed(p,4)
}
for(const bad of [{client:true},{dim:'minecraft:the_nether'},{lit:true},{on:true},{down:true},{facing:'north'},
  {stone:'oak_button'},{buttonFace:'wall'},{leverFace:'floor'}]){
  const a=fixture();Object.assign(a,bad);assert(!a.p.enrol());completed(a.p,0)
}
for(const prop of ['noTeam','creative','dead','spec','ready']){
  const {p}=fixture();p[prop]=prop!=='ready';assert(!p.enrol());completed(p,0)
}
{
  const {p}=fixture()
  assert(!p.enrol('paper','OFF_HAND'));assert(!p.enrol('map'));assert(!p.enrol('paper','MAIN_HAND',false))
  completed(p,0)
}
for(const interrupt of [
  (a,p)=>{a.dim='minecraft:the_end'},(a,p)=>p.dead=true,(a,p)=>p.spec=true,(a,p)=>p.creative=true,
  (a,p)=>a.unloaded=a.lever,(a,p)=>a.unloaded=a.button,(a,p)=>a.unloaded=a.lamp,
  (a,p)=>a.break('redstone_lamp',a.lamp),(a,p)=>a.break('lever',a.lever),(a,p)=>a.break('stone_button',a.button),
  (a,p)=>p.x+=42,(a,p)=>p.y+=33,(a,p)=>p.tick(6000),(a,p)=>a.lit=true,(a,p)=>a.down=true,
  (a,p)=>{p.press()},(a,p)=>{p.press(a.button.north());a.lit=a.down=true},
  (a,p)=>{p.press(a.button,'OFF_HAND');a.lit=a.down=true},
  (a,p)=>{p.press();a.lit=a.down=true;p.tick(20);a.down=false;p.tick(2);a.down=true},
  (a,p)=>{p.toggle();a.on=a.lit=true},(a,p)=>{p.press();a.lit=a.down=true;p.tick(28)},
  (a,p)=>p.short(18),(a,p)=>p.short(22)
]){
  const a=fixture(),p=a.p
  assert(p.enrol());interrupt(a,p);p.tick()
  assert.equal(p.messages.at(-1),'retry')
  const before=a.reads;p.tick(10);assert.equal(a.reads,before);completed(p,1)
}
{
  const a=fixture(),p=a.p,q=a.player('two')
  assert(p.enrol());assert(!q.enrol());assert.equal(q.messages.at(-1),'busy')
  q.press();a.down=a.lit=true;p.tick();assert.equal(p.messages.at(-1),'retry')
  a.lit=a.down=false;assert(p.enrol())
  p.press();a.down=a.lit=true;p.tick(10);p.press();p.tick(10);a.down=false;p.tick(4);a.lit=false;p.tick()
  completed(p,1);p.short();completed(p,2);p.exit()
  assert(q.enrol());q.two();q.steady();q.at(20);q.tick();completed(q,4);completed(p,2)
  a.on=a.lit=false;assert(p.enrol());p.toggle();a.lit=a.on=true;p.tick(45);completed(p,2)
  assert.equal(p.messages.at(-1),'retry')
  a.on=a.lit=false;assert(p.enrol());p.two();p.steady();a.on=a.lit=false;p.at(20);p.tick();completed(p,3)
  assert.equal(p.messages.at(-1),'retry')
  assert(p.enrol());p.two();p.steady();p.at(20);p.tick();completed(p,4)
}
assert.deepEqual([...keys].sort(),Object.keys(lang.zh_cn).filter(k=>k.startsWith('everlit.replylight.')).sort())
console.log('Reply light: four faces, two measured pulses, two seconds steady, range and sight, interruption and separate operators OK')
