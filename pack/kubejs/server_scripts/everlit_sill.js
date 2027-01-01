// 两柱夹一根横木。保留斧头、花盆和种花的原版交互，下一刻再看真实结果。
var everlitSill = global.everlitTrail('sill','16FA3D5B097B1459','716413F224D79D3A',['beam','trim','pot','bloom'],function (p,s) {
  var level = p.level, a = s.at
  if (!everlitSillPosts(level, a, s.axis) || !level.isLoaded(a.above())) return everlitSill.stop(p)
  var wood = level.getBlock(a), pot = level.getBlock(a.above())
  var log = String(wood.id), top = String(pot.id), attempt = s.action
  s.action = null
  if (String(wood.properties.get('axis')) != s.axis) return everlitSill.stop(p)
  if (s.step == 0) {
    if (log != 'minecraft:oak_log' || top != 'minecraft:air') return everlitSill.stop(p)
    everlitSill.pass(p,s,'beam')
  } else if (s.step == 1) {
    if (log == 'minecraft:oak_log' && top == 'minecraft:air') return
    if (attempt != 'trim' || log != 'minecraft:stripped_oak_log' || top != 'minecraft:air') return everlitSill.stop(p)
    everlitSill.pass(p,s,'trim')
  } else if (log != 'minecraft:stripped_oak_log') {
    everlitSill.stop(p)
  } else if (s.step == 2) {
    if (top == 'minecraft:air') return
    if (attempt != 'pot' || top != 'minecraft:flower_pot') return everlitSill.stop(p)
    everlitSill.pass(p,s,'pot')
  } else if (top != 'minecraft:flower_pot') {
    if (!attempt || top != attempt) return everlitSill.stop(p)
    everlitSill.pass(p,s,'bloom')
  }
})

function everlitSillPosts(level, at, axis) {
  for (var d = -1; d <= 1; d += 2) {
    for (var h = 0; h <= 1; h++) {
      var post = at.offset(axis == 'x' ? d : 0, h, axis == 'z' ? d : 0)
      if (!level.isLoaded(post)) return false
      var b = level.getBlock(post)
      if (String(b.id) != 'minecraft:oak_log' || String(b.properties.get('axis')) != 'y') return false
    }
  }
  return true
}

BlockEvents.placed('minecraft:oak_log',function (e) {
  var p = e.player
  if (!p || p.level.isClientSide()) return
  var axis = String(e.block.properties.get('axis')), a = e.block.getPos()
  if (axis != 'x' && axis != 'z') return
  if (everlitSillPosts(p.level,a,axis)) everlitSill.begin(p,{at:a, axis:axis})
})
BlockEvents.rightClicked('minecraft:oak_log',function (e) {
  var s = everlitSill.get(e.player)
  if (s && s.step == 1 && e.block.getPos().equals(s.at) && String(e.hand) == 'MAIN_HAND' &&
      e.item.hasTag('minecraft:axes')) s.action = 'trim'
})
BlockEvents.placed('minecraft:flower_pot',function (e) {
  var s = everlitSill.get(e.player)
  if (s && s.step == 2 && e.block.getPos().equals(s.at.above())) s.action = 'pot'
})
BlockEvents.rightClicked('minecraft:flower_pot',function (e) {
  var s = everlitSill.get(e.player)
  if (!s || s.step != 3 || !e.block.getPos().equals(s.at.above()) || String(e.hand) != 'MAIN_HAND') return
  var item = String(e.item.id)
  if (item == 'minecraft:poppy' || item == 'minecraft:dandelion') s.action = item.replace(':',':potted_')
  else if (!e.item.isEmpty()) everlitSill.tell(e.player,'flower')
})
