// A single click checks the eight sites. No ticking, chunk tickets or block changes.
global.everlitExhibit = function (event, key) {
  var Location = Java.loadClass('net.minecraft.resources.ResourceLocation')
  var proof = event.server.getAdvancements().getAdvancement(new Location('everlit', 'exhibit/' + key))
  if (!proof) return false
  var book = event.player.getAdvancements()
  return book.getOrStartProgress(proof).isDone() || book.award(proof, 'record')
}

function everlitObservatory(event) {
  var b = event.block
  var p = event.player
  var level = p.level
  var dim = String(level.dimension)
  if (!p.stages.has('everlit_lit_final') || !p.getOffhandItem().isEmpty() ||
      dim != 'minecraft:overworld' || !global.everlitBeacon.covers(event.server, dim, b.x + 0.5, b.z + 0.5)) return false
  var Pos = Java.loadClass('net.minecraft.core.BlockPos')
  for (var dx = -3; dx <= 3; dx += 3) {
    for (var dz = -3; dz <= 3; dz += 3) {
      if (dx == 0 && dz == 0) continue
      var x = b.x + dx
      var z = b.z + dz
      if (!level.isLoaded(new Pos(x, b.y, z))) return false
      var base = dx == 0 || dz == 0 ? 'minecraft:purpur_pillar' : 'minecraft:amethyst_block'
      if (String(level.getBlock(x, b.y, z).id) != base ||
          String(level.getBlock(x, b.y + 1, z).id) != 'minecraft:sea_lantern') return false
    }
  }
  return global.everlitExhibit(event, 'observatory')
}

BlockEvents.rightClicked('minecraft:lodestone', function (event) {
  var p = event.player
  if (String(event.hand) != 'MAIN_HAND' || String(event.item.id) != 'everlit:dock_star' ||
      !p.isShiftKeyDown() || p.isSpectator()) return
  p.tell(Text.translate('everlit.work.' + (everlitObservatory(event) ? 'sky' : 'dome')))
  event.cancel()
})
