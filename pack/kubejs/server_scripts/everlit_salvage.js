// One personal voyage per account. No chunk tickets, teleports or inventory rewards.
// Only a pilot can move the log. Each call reads the current party, not a cached roster.
var everlitSalvageLive = {}
var everlitSalvageNotice = {}
// Require consecutive checks in this login. Never bank a partial dive across a pause.
var everlitSalvageDepth = {}

function everlitSalvageBook(p) {
  return 'everlit_salvage_v1_' + global.everlitAccountId(p)
}

function everlitSalvageScope(p) {
  var team = global.everlitParty(p)
  return team ? String(team.id) : 'solo'
}

function everlitSalvageRead(server, p) {
  var raw = String(server.persistentData.getString(everlitSalvageBook(p)))
  return raw ? JSON.parse(raw) : null
}

function everlitSalvageWrite(server, p, s) {
  var k = everlitSalvageBook(p)
  if (s) server.persistentData.putString(k, JSON.stringify(s))
  else server.persistentData.remove(k)
  everlitSalvageLive[String(p.uuid)] = !!s && s.phase != 'close'
}

function everlitSalvageAllowed(p) {
  return p.isAlive() && !p.isSpectator() && !p.isCreative() &&
    String(p.level.dimension) == 'minecraft:overworld' && p.stages.has('everlit_lit_ch4')
}

function everlitSalvageReceipt(server, p, key, query) {
  var Loc = Java.loadClass('net.minecraft.resources.ResourceLocation')
  var token = server.getAdvancements().getAdvancement(new Loc('everlit','salvage/' + key))
  if (!token) throw Error('Missing salvage receipt ' + key)
  var record = p.getAdvancements()
  if (record.getOrStartProgress(token).isDone()) return true
  if (query) return false
  if (!record.award(token,'record')) throw Error('Cannot record salvage/' + key)
  return true
}

function everlitSalvageStep(server, p, s, key) {
  everlitSalvageReceipt(server,p,key,false)
  s.phase = key
  everlitSalvageWrite(server,p,s)
  return key
}

function everlitSalvageD2(a,b,c,d) {
  var dx = a - c, dz = b - d
  return dx * dx + dz * dz
}

function everlitSalvageNear(entity, x, y, z, limit) {
  return everlitSalvageD2(entity.getX(),entity.getZ(),x,z) <= limit * limit && Math.abs(entity.getY() - y) <= limit
}

function everlitSalvageWater(world,x,y,z) {
  var Pos = Java.loadClass('net.minecraft.core.BlockPos')
  if (!world.isLoaded(new Pos(x,y,z))) return false
  var id = String(world.getBlock(x,y,z).id)
  return id == 'minecraft:water' || id == 'minecraft:kelp' || id == 'minecraft:kelp_plant' ||
    id == 'minecraft:seagrass' || id == 'minecraft:tall_seagrass'
}

function everlitSalvageShore(world,b) {
  var dirs = [[1,0],[-1,0],[0,1],[0,-1]]
  for (var i = 0; i < 4; i++) {
    var x = b.x + dirs[i][0], z = b.z + dirs[i][1]
    if (everlitSalvageWater(world,x,b.y,z) || everlitSalvageWater(world,x,b.y-1,z)) return true
  }
  return false
}

function everlitSalvageDeep(world,x,y,z) {
  for (var i = 1; i <= 10; i++) if (!everlitSalvageWater(world,x,y+i,z)) return false
  return true
}

function everlitSalvagePlain(stack,id) {
  return String(stack.id) == 'minecraft:' + id && stack.getCount() == 1 && stack.nbt == null
}

function everlitSalvagePart(s,kind) {
  var id = kind == 'sample' ? 'glass_bottle' : 'tripwire_hook'
  var item = Item.of('minecraft:' + id,1,{everlit_voyage: String(s.serial), everlit_part: kind})
  item.setHoverName(Text.translate('everlit.salvage.item_' + kind,String(s.serial)))
  return item
}

function everlitSalvageHas(s,stack,kind) {
  var id = kind == 'sample' ? 'glass_bottle' : 'tripwire_hook'
  var tag = stack.nbt
  return String(stack.id) == 'minecraft:' + id && stack.getCount() == 1 && tag != null &&
    String(tag.getString('everlit_voyage')) == String(s.serial) && String(tag.getString('everlit_part')) == kind
}

function everlitSalvageHands(p,main,off) {
  var Hand = Java.loadClass('net.minecraft.world.InteractionHand')
  p.setItemInHand(Hand.MAIN_HAND,main)
  p.setItemInHand(Hand.OFF_HAND,off)
}

function everlitSalvageWet(v) {
  return v != null && String(v.type) == 'alexscaves:submarine' && v.isAlive() && v.getWaterHeight() >= 1.5
}

function everlitSalvageParked(p,s) {
  if (p.getVehicle() != null || !s.hull) return null
  var id = Java.loadClass('java.util.UUID').fromString(s.hull)
  var v = p.level.getEntity(id)
  if (!everlitSalvageWet(v) || String(v.uuid) != s.hull || v.getPassengers().size() != 0) return null
  return v
}

function everlitSalvageBottom(id) {
  return id == 'minecraft:sand' || id == 'minecraft:gravel' || id == 'minecraft:clay' || id == 'minecraft:soul_sand'
}

function everlitSalvageCollect(server,p,s,b) {
  var v = everlitSalvageParked(p,s)
  if (!v || !p.isInWater() || everlitSalvageD2(v.getX(),v.getZ(),s.lx,s.lz) > 100 ||
      !everlitSalvageNear(v,b.x+0.5,b.y,b.z+0.5,8) ||
      !everlitSalvageNear(p,b.x+0.5,b.y,b.z+0.5,5) ||
      everlitSalvageD2(b.x,b.z,s.x,s.z) < 1600 || !everlitSalvageDeep(p.level,b.x,b.y,b.z)) return 'bed'
  var hook = p.getMainHandItem(), off = p.getOffhandItem()
  if (s.phase == 'sample') {
    if (!everlitSalvageHas(s,hook,'worn') || !everlitSalvageHas(s,off,'sample')) return 'cargo_missing'
    if (s.extra) return 'enough'
    if (s.bed == String(b.id) || everlitSalvageD2(s.bx,s.bz,b.x,b.z) < 16) return 'different'
    s.extra = String(b.id)
    everlitSalvageWrite(server,p,s)
    return 'extra'
  }
  if (s.phase != 'dive' || !everlitSalvagePlain(hook,'tripwire_hook') || !everlitSalvagePlain(off,'glass_bottle')) return 'kit'
  s.bx = b.x
  s.bz = b.z
  s.bed = String(b.id)
  everlitSalvageHands(p,everlitSalvagePart(s,'worn'),everlitSalvagePart(s,'sample'))
  return everlitSalvageStep(server,p,s,'sample')
}

function everlitSalvageVisit(event) {
  var p = event.player, b = event.block, server = event.server
  if (!everlitSalvageAllowed(p)) return 'locked'
  var hook = p.getMainHandItem(), off = p.getOffhandItem()
  if (String(hook.id) != 'minecraft:tripwire_hook' || p.getVehicle() != null) return 'kit'
  var s = everlitSalvageRead(server,p), barrel = String(b.id) == 'minecraft:barrel'
  if ((s && s.phase == 'close') || everlitSalvageReceipt(server,p,'close',true)) return 'done'
  if (barrel && String(off.id) == 'minecraft:paper') {
    everlitSalvageWrite(server,p,null)
    return 'cancel'
  }
  if (s && s.scope != everlitSalvageScope(p)) return 'party'
  if (!barrel) {
    if (!s || !everlitSalvageBottom(String(b.id))) return 'shore'
    return everlitSalvageCollect(server,p,s,b)
  }
  if (!everlitSalvageNear(p,b.x+0.5,b.y,b.z+0.5,5) || !everlitSalvageShore(p.level,b)) return 'shore'
  if (!s) {
    if (!everlitSalvagePlain(hook,'tripwire_hook') || !off.isEmpty()) return 'start'
    var serial = server.persistentData.getInt('everlit_salvage_serial') + 1
    s = {x:b.x,y:b.y,z:b.z,scope:everlitSalvageScope(p),serial:serial,hull:'',damage:0}
    server.persistentData.putInt('everlit_salvage_serial',serial)
    return everlitSalvageStep(server,p,s,'port')
  }
  if (s.x != b.x || s.y != b.y || s.z != b.z) return 'origin'
  if (s.phase == 'port') {
    if (!everlitSalvagePlain(hook,'tripwire_hook') || !everlitSalvagePlain(off,'glass_bottle')) return 'kit'
    return everlitSalvageStep(server,p,s,'bottle')
  }
  if (s.phase != 'home' && s.phase != 'land' && s.phase != 'ready') return s.phase
  var v = everlitSalvageParked(p,s)
  if (!v || !everlitSalvageNear(v,s.x+0.5,s.y,s.z+0.5,8)) return 'mooring'
  if (s.phase == 'home') {
    if (!everlitSalvageHas(s,hook,'worn') || !everlitSalvageHas(s,off,'sample')) return 'cargo_missing'
    everlitSalvageHands(p,hook,Item.of('minecraft:glass_bottle'))
    return everlitSalvageStep(server,p,s,'land')
  }
  if (s.phase == 'land') {
    if (!everlitSalvageHas(s,hook,'worn') || !everlitSalvagePlain(off,'copper_ingot')) return 'copper'
    everlitSalvageHands(p,everlitSalvagePart(s,'refit'),Item.of('minecraft:air'))
    return everlitSalvageStep(server,p,s,'mend')
  }
  if (!everlitSalvageHas(s,hook,'refit') || !everlitSalvagePlain(off,'glass_bottle') || v.getDamageLevel() != 0) return 'refit'
  everlitSalvageHands(p,Item.of('minecraft:tripwire_hook'),off)
  return everlitSalvageStep(server,p,s,'close')
}

function everlitSalvageWatch(server,p) {
  if (!everlitSalvageAllowed(p)) return ''
  var s = everlitSalvageRead(server,p)
  if (!s || s.phase == 'close' || s.phase == 'port' || s.phase == 'land' || s.phase == 'ready' || s.phase == 'home') return ''
  if (s.scope != everlitSalvageScope(p)) return 'party'
  var v = p.getVehicle(), uid = String(p.uuid)
  if (!v) {
    if (s.phase != 'deep' || !p.isInWater()) return ''
    var parked = everlitSalvageParked(p,s)
    if (!parked || !everlitSalvageNear(parked,p.getX(),p.getY(),p.getZ(),8) ||
        everlitSalvageD2(parked.getX(),parked.getZ(),s.lx,s.lz) > 100) return ''
    return everlitSalvageStep(server,p,s,'dive')
  }
  if (String(v.type) != 'alexscaves:submarine') return ''
  if (!everlitSalvageWet(v) || v.getPassengers().size() == 0 || String(v.getPassengers().get(0).uuid) != uid) return 'pilot'
  if (s.hull && s.hull != String(v.uuid)) return 'other'
  var damage = v.getDamageLevel()
  if (damage != s.damage && s.hull) {
    s.damage = damage
    everlitSalvageWrite(server,p,s)
  }
  if (damage >= 4) return 'repair'
  var x = v.getX(), y = v.getY(), z = v.getZ(), near = everlitSalvageNear(v,s.x+0.5,s.y,s.z+0.5,8)
  var hook = p.getMainHandItem(), off = p.getOffhandItem()
  if (s.phase == 'bottle') {
    if (!near || !everlitSalvagePlain(hook,'tripwire_hook') || !everlitSalvagePlain(off,'glass_bottle')) return 'bottle'
    s.hull = String(v.uuid)
    s.damage = damage
    return everlitSalvageStep(server,p,s,'hull')
  }
  if (s.phase == 'mend') {
    if (!near || damage != 0 || !everlitSalvageHas(s,hook,'refit') || !everlitSalvagePlain(off,'glass_bottle')) return 'refit'
    return everlitSalvageStep(server,p,s,'ready')
  }
  if (s.phase == 'hull') {
    if (!near || !v.areLightsOn()) return 'hull'
    s.lx = x
    s.lz = z
    return everlitSalvageStep(server,p,s,'light')
  }
  if (everlitSalvageD2(x,z,s.lx,s.lz) > 100) return 'gap'
  var d = everlitSalvageD2(x,z,s.x+0.5,s.z+0.5)
  if (s.phase == 'sample' || s.phase == 'cargo' || s.phase == 'inlet') {
    if (!everlitSalvageHas(s,hook,'worn') || !everlitSalvageHas(s,off,'sample')) return 'cargo_missing'
  }
  var next = '', dirty = s.lx != x || s.lz != z
  s.lx = x
  s.lz = z
  if (s.phase == 'light' && d >= 324) next = 'away'
  else if (s.phase == 'away') {
    var depth = d >= 1600 && everlitSalvageDeep(p.level,Math.floor(x),Math.floor(y),Math.floor(z))
    if (depth || s.dwell) {
      var last = everlitSalvageDepth[uid], now = server.getTickCount()
      var continuing = last && last.serial == s.serial && now - last.tick == 5
      s.dwell = depth ? (continuing ? (s.dwell || 0) + 1 : 1) : 0
      if (depth) everlitSalvageDepth[uid] = {tick:now, serial:s.serial}
      else delete everlitSalvageDepth[uid]
      dirty = true
    }
    if (s.dwell >= 4) next = 'deep'
  } else if (s.phase == 'sample') next = 'cargo'
  else if (s.phase == 'cargo' && d <= 484) next = 'inlet'
  else if (s.phase == 'inlet' && near) next = 'home'
  if (next) return everlitSalvageStep(server,p,s,next)
  if (dirty) everlitSalvageWrite(server,p,s)
  return ''
}

function everlitSalvageTell(p,code,s) {
  var key = 'everlit.salvage.' + code
  if (code == 'gap') p.tell(Text.translate(key,String(Math.floor(s.lx)),String(Math.floor(s.lz))))
  else if (code == 'origin' || code == 'port' || code == 'cargo' || code == 'inlet') {
    p.tell(Text.translate(key,String(s.x),String(s.y),String(s.z)))
  } else p.tell(Text.translate(key))
}

global.everlitSalvageVisit = everlitSalvageVisit
global.everlitSalvageRead = everlitSalvageRead

PlayerEvents.tick(function (event) {
  if (event.server.getTickCount() % 5 != 0) return
  var p = event.player, id = String(p.uuid)
  if (everlitSalvageLive[id] == null) {
    var s = everlitSalvageRead(event.server,p)
    everlitSalvageLive[id] = !!s && s.phase != 'close'
  }
  if (!everlitSalvageLive[id]) return
  var code = everlitSalvageWatch(event.server,p)
  if (code && code != everlitSalvageNotice[id]) everlitSalvageTell(p,code,everlitSalvageRead(event.server,p))
  everlitSalvageNotice[id] = code
})

PlayerEvents.loggedOut(function (event) {
  var id = String(event.player.uuid)
  delete everlitSalvageLive[id]
  delete everlitSalvageNotice[id]
  delete everlitSalvageDepth[id]
})

BlockEvents.rightClicked(function (event) {
  if (String(event.hand) != 'MAIN_HAND' || String(event.item.id) != 'minecraft:tripwire_hook' ||
      !event.player.isShiftKeyDown() || event.player.isSpectator()) return
  var id = String(event.block.id)
  if (id != 'minecraft:barrel') {
    if (!everlitSalvageBottom(id)) return
    var s = everlitSalvageRead(event.server,event.player)
    if (!s || (s.phase != 'dive' && s.phase != 'sample')) return
  }
  var result = everlitSalvageVisit(event)
  everlitSalvageTell(event.player,result,everlitSalvageRead(event.server,event.player))
  event.cancel()
})
