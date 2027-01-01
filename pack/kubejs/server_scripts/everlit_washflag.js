// 只比较底色和两道纹样，不把旗名或整份物品标签存进现场。
function everlitWashLayers(tag) {
  if (!tag) return []
  var rows = tag.getList('Patterns',10), result = []
  if (rows.size() > 2) return result
  for (var i=0; i<rows.size(); i++) {
    var row = rows.getCompound(i)
    result.push(String(row.getString('Pattern')) + '/' + row.getInt('Color'))
  }
  return result
}
function everlitWashFlag(stack) {
  var id = String(stack.id)
  if (!/^minecraft:[a-z_]+_banner$/.test(id) || stack.getCount() != 1) return null
  return {base:id, layers:everlitWashLayers(stack.getTagElement('BlockEntityTag'))}
}
function everlitWashSame(flag,s,count) {
  return flag && flag.base == s.base && flag.layers.length == count &&
    flag.layers[0] == s.layers[0] && (count == 1 || flag.layers[1] == s.layers[1])
}

var everlitWash = global.everlitTrail('washflag','390FC9D58989DBE2','5004798E69F99D7A',['basin','fill','rinse','fly'],function (p,s) {
  var level = p.level, basin = level.getBlock(s.at), action = s.action
  s.action = null
  var water = String(basin.id) == 'minecraft:water_cauldron' ? Number(basin.properties.get('level')) : -1
  if (s.step == 1) {
    if (String(basin.id) == 'minecraft:cauldron') return
    if (action != 'fill' || water != 3 || String(p.getMainHandItem().id) != 'minecraft:bucket') return everlitWash.stop(p)
    everlitWash.pass(p,s,'fill')
  } else if (s.step == 2) {
    if (water == 3) return
    if (action != 'rinse' || water != 2 || !everlitWashSame(everlitWashFlag(p.getMainHandItem()),s,1)) return everlitWash.stop(p)
    everlitWash.pass(p,s,'rinse')
  } else if (s.step == 3 && s.raised) {
    var a = s.raised
    s.raised = null
    if (!level.isLoaded(a)) return
    var block = level.getBlock(a), base = String(block.id).replace('_wall_banner','_banner')
    if (base != s.base) return everlitWash.tell(p,'place')
    var be = level.getBlockEntity(a)
    if (be && everlitWashSame({base:base,layers:everlitWashLayers(be.saveWithoutMetadata())},s,1)) everlitWash.pass(p,s,'fly')
    else everlitWash.tell(p,'place')
  }
})

BlockEvents.rightClicked('minecraft:cauldron',function (e) {
  var p = e.player
  if (p.level.isClientSide() || String(e.hand) != 'MAIN_HAND') return
  var a = e.block.getPos()
  if (String(e.item.id) == 'minecraft:water_bucket') {
    var s = everlitWash.get(p)
    if (s && s.step == 1 && s.at.equals(a) && !p.isShiftKeyDown()) s.action = 'fill'
    return
  }
  if (!p.isShiftKeyDown()) return
  var flag = everlitWashFlag(e.item)
  if (!flag || flag.layers.length != 2) return
  flag.at = a
  if (everlitWash.begin(p,flag)) {
    everlitWash.pass(p,flag,'basin')
    e.cancel()
  }
})
BlockEvents.rightClicked('minecraft:water_cauldron',function (e) {
  var s = everlitWash.get(e.player)
  if (!s || s.step != 2 || !s.at.equals(e.block.getPos()) || String(e.hand) != 'MAIN_HAND' ||
      e.player.isShiftKeyDown() || Number(e.block.properties.get('level')) != 3) return
  var flag = everlitWashFlag(e.item)
  if (everlitWashSame(flag,s,2)) s.action = 'rinse'
  else if (flag) everlitWash.tell(e.player,'wrong')
})
BlockEvents.placed(function (e) {
  var s = everlitWash.get(e.player)
  if (!s || s.step != 3 || !/^minecraft:[a-z_]+_banner$/.test(String(e.block.id))) return
  var a = e.block.getPos()
  var x = a.getX()-s.at.getX(), y = a.getY()-s.at.getY(), z = a.getZ()-s.at.getZ()
  if (x*x+y*y+z*z <= 36) s.raised = a
  else everlitWash.tell(e.player,'place')
})
