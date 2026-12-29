// 两张图之间。保存测点，不保存半趟脚步。只在主动验过路后观察这五格。
var EVERLIT_SKY_FOREST = 'twilightforest:twilight_forest'
var EVERLIT_SKY_ISLAND = 'aether:the_aether'
var everlitSkyWalks = {}

function everlitSkyKey(p) {
  return 'everlit_skypath_1_' + global.everlitAccountId(p)
}

function everlitSkyRead(p) {
  var raw = String(p.server.persistentData.getString(everlitSkyKey(p)))
  return raw ? JSON.parse(raw) : null
}

function everlitSkySave(p, path, part) {
  var Loc = Java.loadClass('net.minecraft.resources.ResourceLocation')
  var proof = p.server.getAdvancements().getAdvancement(new Loc('everlit', 'skypath/' + part))
  if (!proof) throw Error('Missing skypath/' + part)
  var book = p.getAdvancements()
  if (!book.getOrStartProgress(proof).isDone() && !book.award(proof, 'record')) {
    throw Error('Cannot record skypath/' + part)
  }
  path.step = part
  p.server.persistentData.putString(everlitSkyKey(p), JSON.stringify(path))
}

function everlitSkyTell(p, key) {
  p.tell(Text.translate('everlit.skypath.' + key))
}

function everlitSkyWhere(p, path) {
  p.tell(Text.translate('everlit.skypath.where', String(path.x), String(path.y), String(path.z),
    String(path.x + 4 * path.dx), String(path.y), String(path.z + 4 * path.dz)))
}

function everlitSkyEligible(p) {
  return p.isAlive() && !p.isSpectator() && !p.isCreative() && p.stages.has('everlit_lit_ch2')
}

function everlitSkyOnFoot(p) {
  return p.onGround() && !p.isPassenger() && !p.isFallFlying() && !p.getAbilities().flying
}

// 每列只读已加载的方块。脚下查完整碰撞面，不能把活板门或栅栏当路面。
function everlitSkyCell(level, x, y, z) {
  var Pos = Java.loadClass('net.minecraft.core.BlockPos')
  var at = new Pos(x, y, z)
  if (y < level.getMinBuildHeight() || y + 2 >= level.getMaxBuildHeight() || !level.isLoaded(at)) return 'unknown'
  var state = level.getBlockState(at)
  if (!state.getFluidState().isEmpty() || !state.isCollisionShapeFullBlock(level, at)) return 'floor'
  var block = level.getBlock(x, y, z)
  if (['minecraft:magma_block', 'minecraft:cactus', 'minecraft:powder_snow', 'minecraft:campfire',
      'minecraft:soul_campfire'].indexOf(String(block.id)) >= 0 || block.hasTag('minecraft:fire')) return 'floor'
  for (var j = 1; j <= 2; j++) {
    var space = level.getBlockState(new Pos(x, y + j, z))
    if (!space.isAir() || !space.getFluidState().isEmpty()) return 'head'
  }
  return ''
}

function everlitSkyDrop(level, path, side) {
  var x = path.x + path.dz * side, z = path.z - path.dx * side
  var Pos = Java.loadClass('net.minecraft.core.BlockPos')
  if (path.y - 1 < level.getMinBuildHeight() || !level.isLoaded(new Pos(x, path.y, z))) return false
  // 崖壁在侧面，不让人踏进悬空的一格。地表上也要露天，埋在土下的洞不算。
  for (var j = -1; j <= 2; j++) {
    if (!level.getBlockState(new Pos(x, path.y + j, z)).isAir()) return false
  }
  return true
}

function everlitSkyCheck(p, path) {
  for (var i = 0; i <= 4; i++) {
    var x = path.x + path.dx * i, z = path.z + path.dz * i
    var error = everlitSkyCell(p.level, x, path.y, z)
    if (error) {
      p.tell(Text.translate('everlit.skypath.' + error, String(x), String(path.y), String(z)))
      return false
    }
  }
  return true
}

function everlitSkyMeasure(p, block, forest, s) {
  if (s && !forest && s.step != 'bank' && String(p.getOffhandItem().id) != 'minecraft:paper') {
    return everlitSkyWhere(p, s)
  }
  var x = Math.floor(p.x), z = Math.floor(p.z)
  var path = {x:block.x, y:block.y, z:block.z, dx:block.x - x, dz:block.z - z}
  if (!everlitSkyOnFoot(p) || Math.abs(path.dx) + Math.abs(path.dz) != 1 ||
      Math.abs(p.y - path.y - 1) > 0.01 || everlitSkyCell(p.level, x, path.y, z) ||
      everlitSkyCell(p.level, path.x, path.y, path.z)) return everlitSkyTell(p, 'stand')
  if (!everlitSkyDrop(p.level, path, 1) && !everlitSkyDrop(p.level, path, -1)) return everlitSkyTell(p, 'edge')
  if (forest) {
    everlitSkySave(p, {}, 'bank')
    return everlitSkyTell(p, 'bank')
  }
  delete everlitSkyWalks[String(p.uuid)]
  everlitSkySave(p, path, 'ridge')
  everlitSkyWhere(p, path)
}

// 只按水平相邻格移动。起步可站在测量时的原位，也可以站在起点本身。
function everlitSkyIndex(p, path) {
  var x = Math.floor(p.x) - path.x, z = Math.floor(p.z) - path.z
  if (Math.abs(p.y - path.y - 1) > 0.01 || x * path.dz != z * path.dx) return null
  return x * path.dx + z * path.dz
}

function everlitSkyArm(p, b, path) {
  if (b.x != path.x || b.y != path.y || b.z != path.z) return everlitSkyWhere(p, path)
  var i = everlitSkyIndex(p, path)
  if (!everlitSkyOnFoot(p) || (i !== -1 && i !== 0)) return everlitSkyTell(p, 'start')
  if (!everlitSkyCheck(p, path)) return
  if (path.step != 'pave') everlitSkySave(p, path, 'pave')
  everlitSkyWalks[String(p.uuid)] = {path:path, last:i, back:false}
  everlitSkyTell(p, 'walk')
}

BlockEvents.rightClicked(function (event) {
  if (String(event.hand) != 'MAIN_HAND') return
  var item = String(event.item.id)
  if (item != 'minecraft:compass' && item != 'minecraft:paper') return
  var p = event.player, level = p.level, dim = String(level.dimension)
  var forest = dim == EVERLIT_SKY_FOREST
  if ((!forest && dim != EVERLIT_SKY_ISLAND) || level.isClientSide() || !p.isShiftKeyDown() ||
      !everlitSkyEligible(p) || String(event.facing).toLowerCase() != 'up') return
  var b = event.block
  // 普通指南针查驿站、旧城救援和原版磁石仍走原入口。
  if (['minecraft:barrel', 'minecraft:bell', 'minecraft:lodestone'].indexOf(String(b.id)) >= 0) return
  var s = everlitSkyRead(p)
  if (forest && (s || item != 'minecraft:compass')) return
  if (s && s.step == 'return') return
  if (item == 'minecraft:paper' && (!s || s.step == 'bank')) return
  if (!forest && !s) everlitSkyTell(p, 'first')
  else if (item == 'minecraft:compass') everlitSkyMeasure(p, b, forest, s)
  else everlitSkyArm(p, b, s)
  event.cancel()
})

PlayerEvents.tick(function (event) {
  var p = event.player, id = String(p.uuid), w = everlitSkyWalks[id]
  if (!w) return
  var path = w.path, i = everlitSkyIndex(p, path)
  if (String(p.level.dimension) != EVERLIT_SKY_ISLAND || !everlitSkyEligible(p) || !everlitSkyOnFoot(p) ||
      i === null || i > 4 || i < (w.last == -1 ? -1 : 0) || Math.abs(i - w.last) > 1) {
    delete everlitSkyWalks[id]
    return everlitSkyTell(p, 'retry')
  }
  if (i == w.last) return
  w.last = i
  if ((i == 4 && !w.back) || (i == 0 && w.back)) {
    if (!everlitSkyCheck(p, path)) {
      delete everlitSkyWalks[id]
      return
    }
    if (!w.back) {
      w.back = true
      return everlitSkyTell(p, 'turn')
    }
    delete everlitSkyWalks[id]
    everlitSkySave(p, {}, 'return')
    everlitSkyTell(p, 'home')
  }
})

PlayerEvents.loggedOut(function (event) { delete everlitSkyWalks[String(event.player.uuid)] })
EntityEvents.death('minecraft:player', function (event) { delete everlitSkyWalks[String(event.entity.uuid)] })
