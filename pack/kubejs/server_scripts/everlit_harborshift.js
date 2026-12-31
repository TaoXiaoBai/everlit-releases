// 月台还在等。个人运单跨重启，开桶和签收之间的短记数只活在本次会话。
// 仅普通木桶。纸不代替羽毛货单，不移动物品，也不把任务书的团队进度当成签收凭证。
var everlitHarborScales = {}

function everlitHarborShiftRoute(dim, key) {
  var routes = global.everlitFreightRoutes
  for (var i = 0; i < routes.length; i++) {
    var route = routes[i]
    if (route.key != 'ch6_freight_1' && route.key != 'ch6_freight_2') continue
    if (key ? key == route.key : dim == route.dim) return route
  }
  return null
}

function everlitHarborShiftProof(p, name) {
  var Loc = Java.loadClass('net.minecraft.resources.ResourceLocation')
  var entry = p.server.getAdvancements().getAdvancement(new Loc('everlit', 'harborshift/' + name))
  if (!entry) throw Error('Missing harborshift/' + name)
  var book = p.getAdvancements()
  if (!book.getOrStartProgress(entry).isDone() && !book.award(entry, 'record')) {
    throw Error('Cannot record harborshift/' + name)
  }
}

function everlitHarborShiftCount(barrel, route) {
  var count = 0
  for (var i = 0; i < barrel.getContainerSize(); i++) {
    var stack = barrel.getItem(i)
    if (String(stack.id) == route.item && stack.nbt == null) count += stack.getCount()
  }
  return count
}

function everlitHarborShiftLive(note, now, interval) {
  return now >= note.since && now - note.since < interval
}

function everlitHarborShiftVisit(p, b, id) {
  var server = p.server, dim = String(p.level.dimension), data = server.persistentData
  var origin = everlitHarborShiftRoute(dim, '')
  if (!origin && dim != 'minecraft:overworld') return ''
  var key = 'everlit_harborshift_v1_' + id
  var raw = String(data.getString(key)), line = raw ? JSON.parse(raw) : null
  if (line && line.signed == 3) return ''
  var now = global.everlitBeacon.now(server)
  if (line && !everlitHarborShiftLive(line, now, 24000)) {
    data.remove(key)
    delete everlitHarborScales[id]
    line = null
    if (!origin) return 'expired'
  }
  var route = line ? everlitHarborShiftRoute('', line.route) : origin
  if (!route) return ''
  var off = p.getOffhandItem()
  var cargo = String(off.id) == route.item && off.nbt == null && off.getCount() == route.count
  var at = [b.x,b.y,b.z].join(', ')
  if (origin) {
    if (route.key != origin.key) return 'line'
    if (line && line.from != at) return 'source'
    if (line && line.loaded) return 'aboard'
    if (!cargo) return 'cargo'
    if (!line) line = {route:route.key,from:at,since:now,signed:0,floor:0}
    everlitHarborShiftProof(p, 'book')
    line.loaded = true
    data.putString(key, JSON.stringify(line))
    return 'book'
  }
  if (!line || !line.loaded) return 'depart'
  if (line.home && line.home != at) return 'desk'
  if (!global.everlitBeacon.covers(server,dim,b.x+0.5,b.z+0.5)) return 'light'
  var Pos = Java.loadClass('net.minecraft.core.BlockPos'), pos = new Pos(b.x,b.y,b.z)
  if (!p.level.isLoaded(pos)) return 'sealed'
  var tile = p.level.getBlockEntity(pos)
  if (!tile || tile.getLootTable() != null || !tile.canOpen(p)) return 'sealed'
  var mark = everlitHarborScales[id]
  if (mark && (!everlitHarborShiftLive(mark, now, 2400) || mark.at != at || !mark.tile.equals(tile))) {
    delete everlitHarborScales[id]
    return 'again'
  }
  if (!mark) {
    if (!cargo) return 'cargo'
    // 同一次卸货只允许一位签收人开表。等另一个人交完后，必须重新记录库存。
    for (var peer in everlitHarborScales) {
      var other = everlitHarborScales[peer]
      if (other.at == at && other.tile.equals(tile) && everlitHarborShiftLive(other, now, 2400)) return 'busy'
    }
    var prior = everlitHarborShiftCount(tile,route)
    if (prior < line.floor) return 'stock'
    everlitHarborScales[id] = {since:now,at:at,tile:tile,prior:prior}
    return 'unload'
  }
  if (!off.isEmpty()) return 'unload'
  if (everlitHarborShiftCount(tile,route) < mark.prior + route.count) return 'short'
  var name = ['first','next','finish'][line.signed]
  everlitHarborShiftProof(p, name)
  line.signed++
  line.loaded = false
  line.home = at
  line.since = now
  line.floor = mark.prior + route.count
  data.putString(key,JSON.stringify(line))
  delete everlitHarborScales[id]
  return name
}

BlockEvents.rightClicked('minecraft:barrel', function (event) {
  if (String(event.hand) != 'MAIN_HAND' || String(event.item.id) != 'minecraft:paper') return
  var p = event.player
  if (p.level.isClientSide() || !p.isShiftKeyDown() || p.isSpectator() || p.isCreative() || !p.isAlive() ||
      !p.stages.has('everlit_lit_ch5')) return
  var id = global.everlitAccountId(p), result = everlitHarborShiftVisit(p, event.block, id)
  if (!result) return
  var title = 'everlit.harborshift.' + result
  if (result == 'source' || result == 'desk' || result == 'aboard' || result == 'book') {
    var line = JSON.parse(String(p.server.persistentData.getString('everlit_harborshift_v1_' + id)))
    var left = Math.ceil((24000 - (global.everlitBeacon.now(p.server) - line.since)) / 20)
    var extra = result == 'source' ? line.from : result == 'desk' ? line.home : String(line.signed + 1)
    p.tell(Text.translate(title, extra, String(left)))
  } else p.tell(Text.translate(title))
  event.cancel()
})

ServerEvents.tick(function (event) {
  if (event.server.getTickCount() % 100 != 0) return
  for (var id in everlitHarborScales) {
    if (!everlitHarborShiftLive(everlitHarborScales[id], global.everlitBeacon.now(event.server), 2400)) {
      delete everlitHarborScales[id]
    }
  }
})

PlayerEvents.loggedOut(function (e) { delete everlitHarborScales[global.everlitAccountId(e.player)] })
EntityEvents.death('minecraft:player', function (e) { delete everlitHarborScales[global.everlitAccountId(e.entity)] })
