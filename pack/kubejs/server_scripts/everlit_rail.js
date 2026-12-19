// 仅在组车人查验时读车载容器。两端都验货，不接触玩家背包、站旁容器或燃料槽。
global.everlitRailCargo = function (carriages, manifest) {
  var missing = {}
  var left = manifest.length
  for (var m = 0; m < manifest.length; m++) missing[manifest[m][0]] = manifest[m][1]
  for (var i = 0; i < carriages.size(); i++) {
    var store = carriages.get(i).storage
    if (!store) continue
    var inventory = store.getMountedItems()
    if (!inventory) continue
    var slots = inventory.getSlots()
    for (var j = 0; j < slots; j++) {
      var stack = inventory.getStackInSlot(j)
      var id = String(stack.id)
      if (stack.isEmpty() || !(missing[id] > 0)) continue
      missing[id] -= stack.getCount()
      if (missing[id] <= 0 && --left == 0) return true
    }
  }
  return false
}

function everlitRailVisit(event, cancel) {
  var p = event.player
  var account = global.everlitAccountId(p)
  var ledger = event.server.persistentData
  var key = 'everlit_rail_' + account
  if (cancel) {
    ledger.remove(key)
    return 'cancel'
  }
  if (!p.stages.has('everlit_lit_ch1')) return 'locked'
  var block = event.block.getEntity()
  var station = block && block.getStation()
  var train = station && station.getPresentTrain()
  if (!train || String(train.owner) != account || !train.id || !station.getId()) return 'train'
  var records = p.getAdvancements()
  var Location = Java.loadClass('net.minecraft.resources.ResourceLocation')
  var routes = global.everlitRailFreight
  for (var i = 0; i < routes.length; i++) {
    var route = routes[i]
    var proof = event.server.getAdvancements().getAdvancement(new Location('everlit', 'rail/' + route.key))
    if (!proof) return 'cargo'
    if (records.getOrStartProgress(proof).isDone()) continue
    if (!p.stages.has(route.stage)) return 'cargo'
    var shipment = route.key + '/' + String(train.id) + '/'
    var origin = String(ledger.getString(key))
    if (origin && origin.indexOf(shipment) != 0) return 'other'
    var here = shipment + String(station.getId())
    if (origin == here) return 'same'
    if (!global.everlitRailCargo(train.carriages, route.cargo)) return 'cargo'
    if (!origin) {
      ledger.putString(key, here)
      return 'sent'
    }
    if (!records.award(proof, 'record')) return 'cargo'
    ledger.remove(key)
    return 'arrived'
  }
  return 'done'
}

BlockEvents.rightClicked('create:track_station', function (event) {
  if (String(event.hand) != 'MAIN_HAND' || String(event.item.id) != 'minecraft:paper') return
  var p = event.player
  if (!p.isShiftKeyDown() || p.isSpectator()) return
  var off = p.getOffhandItem()
  var cancel = String(off.id) == 'create:wrench'
  if (!off.isEmpty() && !cancel) return
  p.tell(Text.translate('everlit.rail.' + everlitRailVisit(event, cancel)))
  event.cancel()
})
