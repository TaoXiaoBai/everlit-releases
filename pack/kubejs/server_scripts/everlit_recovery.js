// A private, isolated four-machine bench. No commands, chunk tickets, free energy or base-grid switching.
// The player's next inspection resumes a paused job. Only the running ticket schedules callbacks.
var everlitRecoveryLive = {}
var everlitRecoveryParts = [
  [-2, 0, 'mekanism:crusher'], [2, 0, 'mekanism:energized_smelter'],
  [0, -2, 'mekanism:basic_energy_cube'], [0, 2, 'mekanismgenerators:bio_generator']
]

function everlitRecoveryScope(player) {
  var team = global.everlitParty(player)
  return team ? String(team.id) : 'solo'
}

function everlitRecoveryBook(player) {
  return 'everlit_recovery_v1_' + global.everlitAccountId(player)
}

function everlitRecoveryRead(server, player) {
  var raw = String(server.persistentData.getString(everlitRecoveryBook(player)))
  return raw ? JSON.parse(raw) : null
}

function everlitRecoveryWrite(server, player, s) {
  server.persistentData.putString(everlitRecoveryBook(player), JSON.stringify(s))
}

function everlitRecoveryStamp(server, p, key, query) {
  var Loc = Java.loadClass('net.minecraft.resources.ResourceLocation')
  var token = server.getAdvancements().getAdvancement(new Loc('everlit', 'recovery/' + key))
  if (!token) throw Error('Missing recovery receipt ' + key)
  var record = p.getAdvancements()
  if (record.getOrStartProgress(token).isDone()) return true
  if (query) return false
  if (!record.award(token, 'record')) throw Error('Cannot record recovery/' + key)
  return true
}

function everlitRecoveryAllowed(p) {
  return p && p.isAlive() && !p.isSpectator() && !p.isCreative() && String(p.level.dimension) == 'minecraft:overworld' &&
    p.stages.has('everlit_lit_ch5')
}

function everlitRecoveryNear(p, s) {
  var dx = p.getX() - s.x - 0.5, dz = p.getZ() - s.z - 0.5
  return dx * dx + dz * dz <= 64 && Math.abs(p.getY() - s.y) <= 5
}

function everlitRecoveryRig(p, s, bind) {
  var world = p.level
  var Pos = Java.loadClass('net.minecraft.core.BlockPos')
  var cells = [], desk = new Pos(s.x, s.y, s.z)
  if (!everlitRecoveryNear(p, s) || !world.isLoaded(desk) ||
      String(world.getBlock(s.x, s.y, s.z).id) != 'minecraft:barrel') return null
  var label = 'everlit_recovery_bench'
  for (var i = 0; i < 4; i++) {
    var part = everlitRecoveryParts[i]
    var x = s.x + part[0], y = s.y, z = s.z + part[1]
    var pos = new Pos(x,y,z)
    if (!world.isLoaded(pos) || String(world.getBlock(x,y,z).id) != part[2]) return null
    var m = world.getBlockEntity(pos)
    if (!m || !m.getSecurity() || String(m.getSecurity().getOwnerUUID()) != String(p.uuid) ||
        (m.supportsUpgrades() && !m.getComponent().getInstalledTypes().isEmpty())) return null
    if (!bind && String(m.getPersistentData().getString(label)) != s.serial) return null
    var clearance = [[0,-1,0],[0,1,0],[1,0,0],[-1,0,0],[0,0,1],[0,0,-1]]
    for (var j = 0; j < clearance.length; j++) {
      var d = clearance[j], nx = x + d[0], ny = y + d[1], nz = z + d[2]
      if (!world.isLoaded(new Pos(nx,ny,nz)) || String(world.getBlock(nx,ny,nz).id) !=
          (j == 0 ? 'minecraft:stone' : 'minecraft:air')) return null
    }
    cells.push(m)
  }
  var FC = Java.loadClass('net.minecraftforge.common.capabilities.ForgeCapabilities')
  var D = Java.loadClass('net.minecraft.core.Direction')
  var sides = [D.UP,D.DOWN,D.NORTH,D.SOUTH,D.EAST,D.WEST]
  var slots = [cells[0].getInventorySlots(null), cells[1].getInventorySlots(null)]
  function power(tile) {
    for (var side = 0; side < sides.length; side++) {
      var handler = tile.getCapability(FC.ENERGY, sides[side]).orElse(null)
      if (handler) return handler.getEnergyStored()
    }
    return -1
  }
  function port(tile, n, supply) {
    for (var side = 0; side < sides.length; side++) {
      var handler = tile.getCapability(FC.ENERGY, sides[side]).orElse(null)
      if (handler && (supply ? handler.extractEnergy(n, true) : handler.receiveEnergy(n, true)) == n) return handler
    }
    return null
  }
  function send(a, b, n) {
    if (n <= 0) return true
    var src = port(cells[a], n, true), dst = port(cells[b], n, false)
    if (!src || !dst) return false
    var before = src.getEnergyStored(), after = dst.getEnergyStored()
    var received = src.extractEnergy(n, false)
    return received == n && dst.receiveEnergy(received, false) == n &&
      before - src.getEnergyStored() == n && dst.getEnergyStored() - after == n
  }
  function count(which, id) {
    var stack = slots[Math.floor(which / 2)].get(which % 2).getStack()
    return stack.isEmpty() ? 0 : (String(stack.id) == 'minecraft:' + id && stack.nbt == null ? stack.getCount() : -1)
  }
  function inventory() {
    return [count(0,'gravel'),count(1,'sand'),count(2,'sand'),count(3,'glass')]
  }
  function stock(a,b,c,d) {
    return inventory().join('/') == [a,b,c,d].join('/')
  }
  function transfer() {
    var src = slots[0].get(1), dest = slots[1].get(0)
    var old = src.getStack(), now = dest.getStack()
    var qty = count(1,'sand'), existing = count(2,'sand')
    if (qty <= 0 || existing < 0 || existing >= 64) return false
    var unit = old.copy()
    unit.setCount(1)
    var next = now.isEmpty() ? unit : now.copy()
    next.setCount(existing + 1)
    if (!dest.isItemValid(next)) return false
    var left = old.copy()
    left.shrink(1)
    src.setStack(left)
    try {
      dest.setStack(next)
    } catch (err) {
      if (count(2,'sand') == existing) src.setStack(old)
      throw err
    }
    return count(1,'sand') == qty - 1 && count(2,'sand') == existing + 1
  }
  function buffer(off) {
    if (String(off.id) != 'minecraft:sand' || off.nbt != null || off.getCount() != 64 || !stock(1,0,64,2)) return false
    var stack = off.copy()
    off.shrink(64)
    try {
      slots[0].get(1).setStack(stack)
    } catch (err) {
      if (count(1,'sand') == 0) off.grow(64)
      throw err
    }
    return stock(1,64,64,2)
  }
  function fresh() {
    for (var t = 0; t < cells.length; t++) {
      var all = cells[t].getInventorySlots(null)
      for (var i = 0; i < all.size(); i++) if (!all.get(i).getStack().isEmpty()) return false
      if (power(cells[t]) != 0) return false
    }
    return !cells[0].getOperatingTicks() && !cells[1].getOperatingTicks() &&
      cells[0].getTicksRequired() == 200 && cells[1].getTicksRequired() == 200
  }
  function sign() {
    for (var i = 0; i < cells.length; i++) {
      cells[i].getPersistentData().putString(label,s.serial)
      cells[i].setChanged()
    }
  }
  return { power: function (i) { return power(cells[i]) }, progress: function (i) { return cells[i].getOperatingTicks() },
    send: send, stock: stock, inventory: inventory, transfer: transfer, buffer: buffer, fresh: fresh, sign: sign }
}

// Metering and inventory checks form one bounded transaction per server tick.
// The first branch is paid at t=0, the other at t=260. A poor choice costs time only.
function everlitRecoveryStep(s, rig, mark) {
  var t = s.elapsed, job = s.job
  var a = rig.power(0), b = rig.power(1), reserve = rig.power(2), gen = rig.power(3)
  var left = rig.progress(0), right = rig.progress(1)
  function idle() { return !a && !b && !left && !right }
  function fill(limit) { return reserve <= limit && rig.send(3, 2, Math.min(140, limit - reserve)) }
  function feed(start, target) { return t < start || t >= start + 4 || rig.send(2, target, 1000) }
  function end(next, msg) {
    s.phase = next
    s.job = ''
    return msg
  }
  function failed() { return end('fault','fault') }
  function moved() {
    if (s.moved) return true
    var stock = rig.inventory()
    if (stock[1] > 0 && stock[2] >= 0 && stock[2] < 64) {
      if (!rig.transfer()) return false
      s.moved = true
      if (job == 'empty') mark('pass')
    }
    return true
  }
  if (t > 880 || Math.min(a,b,reserve,gen) < 0) return failed()
  s.elapsed++
  if (left > 0) s.crushed = true
  if (right > 0) s.melted = true
  if (job == 'prime') {
    if (t < 100 && !fill(12000)) return failed()
    if (t == 100) {
      if (!idle() || gen != 16000 || reserve != 12000 || !rig.stock(1,0,0,0)) return failed()
      mark('charge')
    }
    if (!feed(100,0)) return failed()
    if (t == 320 && !(rig.stock(0,1,0,0) && moved())) return failed()
    if (!feed(320,1)) return failed()
    if (t == 540) {
      if (!s.crushed || !s.melted || !s.moved || !idle() || reserve != 4000 || gen != 16000 || !rig.stock(0,0,0,1)) return failed()
      mark('baseline')
      return end('second','second')
    }
  } else if (job == 'isolate' || job == 'block') {
    var jam = job == 'block'
    if (jam && t < 40) {
      if (!fill(4000)) return failed()
    } else if (!idle() || reserve != 4000 || gen != (jam ? 8000 : 16000) ||
      !(jam ? rig.stock(1,64,64,2) : rig.stock(1,0,0,1))) return failed()
    if (t == (jam ? 260 : 220)) {
      mark(jam ? 'buffer' : 'dark')
      return end(jam ? 'choose_full' : 'choose_empty',jam ? 'choose_full' : 'choose_empty')
    }
  } else if (job == 'empty' || job == 'full') {
    var full = job == 'full', first = s.first, stock = full ? 64 : 0
    if (!feed(0,first) || !moved()) return failed()
    if (t == 220) {
      var good = (first == 0) != full
      if (reserve != 0 || gen != (full ? 8000 : 16000)) return failed()
      if (good) {
        if (!idle() || !s.moved || !(full ? rig.stock(1,63,64,3) : rig.stock(0,0,1,1))) return failed()
      } else if (s.moved || rig.power(first) != 4000 || rig.power(1 - first) ||
        !rig.stock(1,stock,stock,full ? 2 : 1)) return failed()
    }
    if (t >= 220 && t < 260 && !fill(4000)) return failed()
    if (!feed(260,1 - first)) return failed()
    if (t > 260 && s.crushed && s.melted && s.moved && idle() && !reserve &&
        gen == (full ? 4000 : 12000) && rig.stock(0,stock,stock,full ? 3 : 2)) {
      mark(full ? 'jam' : 'empty')
      s[full ? 'fullTime' : 'emptyTime'] = t
      return end(full ? 'unload' : 'stock',full ? 'unload' : 'stock')
    }
  } else if (job == 'short') {
    if (t < 40 && !fill(4000)) return failed()
    if (t == 40 && (gen != 0 || reserve != 4000 || !rig.send(2,0,600))) return failed()
    if (t >= 100 && (!rig.stock(1,0,0,3) || left != 30 || right || a || b || gen != 0 || reserve != 3400)) return failed()
    if (t == 280) {
      mark('stall')
      return end('fuel','fuel')
    }
  } else if (job == 'finish') {
    if (t < 3 && !rig.send(2,0,1000)) return failed()
    if (t == 3 && !rig.send(2,0,400)) return failed()
    if (t == 190 && !(rig.stock(0,1,0,3) && moved())) return failed()
    if (t >= 190 && t < 230 && !fill(4000)) return failed()
    if (!feed(230,1)) return failed()
    if (t == 450) {
      if (!s.crushed || !s.melted || !s.moved || !idle() || reserve || gen != 24000 || !rig.stock(0,0,0,4)) return failed()
      mark('resume')
    }
    if (t >= 450 && t < 550 && !fill(12000)) return failed()
    if (t == 550) {
      if (!idle() || gen != 12000 || reserve != 12000 || !rig.stock(0,0,0,4)) return failed()
      mark('reserve')
      return end('sign','sign')
    }
  } else return failed()
  return ''
}

function everlitRecoveryStart(s, job, choice) {
  s.elapsed = 0
  s.crushed = false
  s.melted = false
  s.moved = false
  s.job = job
  s.first = choice == 1 ? 1 : 0
  return 'running'
}

function everlitRecoveryAction(s, rig, off, mark) {
  var hand = off.isEmpty() ? '' : String(off.id)
  var quiet = !rig.power(0) && !rig.power(1) && !rig.progress(0) && !rig.progress(1)
  var cube = rig.power(2), gen = rig.power(3)
  if (s.job) return 'running'
  if (s.phase == 'fault') return 'fault'
  if (s.phase == 'choose_empty' || s.phase == 'choose_full') {
    if (hand != 'minecraft:redstone' && hand != 'minecraft:coal') return s.phase
    var full = s.phase == 'choose_full', n = full ? 64 : 0
    if (!quiet || cube != 4000 || gen != (full ? 8000 : 16000) ||
        !rig.stock(1,n,n,full ? 2 : 1)) return 'changed'
    return everlitRecoveryStart(s, full ? 'full' : 'empty',hand == 'minecraft:coal' ? 1 : 0)
  }
  if (s.phase == 'stock') {
    if (!quiet || cube || gen != 12000 || !rig.buffer(off)) return 'need_stock'
    return everlitRecoveryStart(s,'block')
  }
  if (hand) return 'empty_hand'
  if (s.phase == 'load') {
    if (!quiet || cube || gen != 28000 || !rig.stock(1,0,0,0)) return 'load'
    return everlitRecoveryStart(s,'prime')
  }
  if (s.phase == 'second') {
    if (!quiet || cube != 4000 || gen != 16000 || !rig.stock(1,0,0,1)) return 'second'
    return everlitRecoveryStart(s,'isolate')
  }
  if (s.phase == 'unload') {
    if (!quiet || cube || gen != 4000 || !rig.stock(1,0,0,3)) return 'clear'
    mark('clear')
    return everlitRecoveryStart(s,'short')
  }
  if (s.phase == 'fuel') {
    if (rig.progress(0) != 30 || rig.progress(1) || rig.power(0) || rig.power(1) ||
        cube != 3400 || gen != 28000 || !rig.stock(1,0,0,3)) return 'fuel'
    return everlitRecoveryStart(s,'finish')
  }
  if (s.phase == 'sign') {
    if (!quiet || cube != 12000 || gen != 12000 || !rig.stock(0,0,0,4)) return 'changed'
    mark('close')
    s.phase = 'done'
    return 'closed'
  }
  return 'done'
}

function everlitRecoveryTell(p, code, s) {
  if (code == 'stock') p.tell(Text.translate('everlit.recovery.stock', String(s.emptyTime)))
  else if (code == 'unload') {
    p.tell(Text.translate('everlit.recovery.' + code, String(s.emptyTime), String(s.fullTime || 0)))
  } else p.tell(Text.translate('everlit.recovery.' + code))
}

function everlitRecoveryRun(server, p, s) {
  var account = everlitRecoveryBook(p), uid = p.uuid
  if (!s.job || everlitRecoveryLive[account] == s.serial) return
  everlitRecoveryLive[account] = s.serial
  function tick() {
    if (everlitRecoveryLive[account] != s.serial) return
    var player = server.getPlayerList().getPlayer(uid)
    if (!everlitRecoveryAllowed(player) || !everlitRecoveryNear(player,s)) {
      delete everlitRecoveryLive[account]
      return
    }
    var code = ''
    try {
      var state = everlitRecoveryRead(server,player)
      if (!state || state.serial != s.serial || !state.job) {
        delete everlitRecoveryLive[account]
        return
      }
      var rig = state.scope == everlitRecoveryScope(player) ? everlitRecoveryRig(player,state,false) : null
      if (!rig) {
        delete everlitRecoveryLive[account]
        everlitRecoveryTell(player,'station',state)
        return
      }
      code = everlitRecoveryStep(state,rig,function (key) { everlitRecoveryStamp(server,player,key,false) })
      everlitRecoveryWrite(server,player,state)
      if (state.job) {
        server.scheduleInTicks(1,tick)
        return
      }
      delete everlitRecoveryLive[account]
      if (code) everlitRecoveryTell(player,code,state)
    } catch (error) {
      delete everlitRecoveryLive[account]
      s.phase = 'fault'
      s.job = ''
      everlitRecoveryWrite(server,player,s)
      everlitRecoveryTell(player,'fault',s)
      throw error
    }
  }
  server.scheduleInTicks(1,tick)
}

function everlitRecoveryVisit(event) {
  var p = event.player, server = event.server, b = event.block
  if (!everlitRecoveryAllowed(p)) return 'locked'
  if (String(b.id) != 'minecraft:barrel') return 'station'
  var off = p.getOffhandItem(), account = everlitRecoveryBook(p)
  var s = everlitRecoveryRead(server,p)
  if ((s && s.phase == 'done') || everlitRecoveryStamp(server,p,'close',true)) return 'done'
  if (String(off.id) == 'minecraft:paper') {
    delete everlitRecoveryLive[account]
    server.persistentData.remove(account)
    return 'cancel'
  }
  var rig
  if (!s) {
    if (!off.isEmpty()) return 'empty_hand'
    var serial = server.persistentData.getInt('everlit_recovery_counter') + 1
    s = { x: b.x, y: b.y, z: b.z, serial: account + '/' + serial,
      scope: everlitRecoveryScope(p), phase: 'load', job: '' }
    rig = everlitRecoveryRig(p,s,true)
    if (!rig) return 'station'
    if (!rig.fresh()) return 'cold'
    server.persistentData.putInt('everlit_recovery_counter',serial)
    rig.sign()
    everlitRecoveryStamp(server,p,'desk',false)
    everlitRecoveryWrite(server,p,s)
    return 'load'
  }
  if (s.x != b.x || s.y != b.y || s.z != b.z || s.scope != everlitRecoveryScope(p)) return 'station'
  rig = everlitRecoveryRig(p,s,false)
  if (!rig) return 'station'
  var result = everlitRecoveryAction(s,rig,off,function (key) { everlitRecoveryStamp(server,p,key,false) })
  everlitRecoveryWrite(server,p,s)
  if (s.job) everlitRecoveryRun(server,p,s)
  return result
}

global.everlitRecoveryVisit = everlitRecoveryVisit
global.everlitRecoveryRead = everlitRecoveryRead

BlockEvents.rightClicked('minecraft:barrel', function (event) {
  if (String(event.hand) != 'MAIN_HAND' || String(event.item.id) != 'minecraft:clock' ||
      !event.player.isShiftKeyDown() || event.player.isSpectator()) return
  var result = everlitRecoveryVisit(event)
  everlitRecoveryTell(event.player,result,everlitRecoveryRead(event.server,event.player))
  event.cancel()
})
