// 每个目标方块只有一张巡检卡。只在主动交互时读取已加载方块，不读容器和方块实体。
function everlitInspectionFixture(level, b, fixture) {
  var Pos = Java.loadClass('net.minecraft.core.BlockPos')
  var missing = false
  function matches(dx, dy, dz) {
    var x = b.x + dx, y = b.y + dy, z = b.z + dz
    if (!level.isLoaded(new Pos(x, y, z))) {
      missing = true
      return false
    }
    return String(level.getBlock(x, y, z).id) == fixture.block
  }
  if (fixture.at == 'side') {
    if (matches(1, 0, 0) || matches(-1, 0, 0) || matches(0, 0, 1) || matches(0, 0, -1)) return ''
  } else if (fixture.at == 'near') {
    for (var dx = -2; dx <= 2; dx++) {
      for (var dz = -2; dz <= 2; dz++) {
        for (var dy = -1; dy <= 1; dy++) {
          if ((dx || dy || dz) && matches(dx, dy, dz)) return ''
        }
      }
    }
  } else {
    var height = { up: 1, down: -1, over: 2, under: -2 }[fixture.at]
    if (height && matches(0, height, 0)) return ''
  }
  return missing ? 'unloaded' : 'fixture'
}

function everlitInspectionCheck(event, rule) {
  var p = event.player
  var b = event.block
  if (rule.sample && String(p.getOffhandItem().id) != rule.sample) return 'sample'
  if (rule.state) {
    var props = b.getProperties()
    for (var prop in rule.state) {
      if (String(props.get(prop)) != rule.state[prop]) return 'state'
    }
  }
  var fixtures = rule.fixtures || []
  for (var i = 0; i < fixtures.length; i++) {
    var problem = everlitInspectionFixture(p.level, b, fixtures[i])
    if (problem) return problem
  }
  var Resource = Java.loadClass('net.minecraft.resources.ResourceLocation')
  var entry = event.server.getAdvancements().getAdvancement(new Resource('everlit', 'inspection/' + rule.key))
  if (!entry) return 'unavailable'
  var log = p.getAdvancements()
  if (log.getOrStartProgress(entry).isDone()) return 'again'
  return log.award(entry, 'record') ? 'recorded' : 'unavailable'
}

BlockEvents.rightClicked(function (event) {
  if (String(event.hand) != 'MAIN_HAND' || String(event.item.id) != 'minecraft:flint') return
  var p = event.player
  if (!p.isShiftKeyDown() || p.isSpectator() || p.level.isClientSide()) return
  var rule = global.everlitInspections[String(event.block.id)]
  if (!rule) return
  // 只有明确选择巡检的交互才拦截，避免触发开关或用掉副手样品。
  p.tell(Text.translate('everlit.inspection.' + everlitInspectionCheck(event, rule),
    Text.translate('everlit.quest.inspection_' + rule.key + '.title')))
  event.cancel()
})
