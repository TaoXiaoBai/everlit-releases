// Forge 47.4.10 原生结构候选检查。保留原结构的盐、间距、互斥区和 /locate 算法。
// 原版出生搜索会在初选区块的正负五个区块内选落脚点。
// 另留八个区块给跨区块生成的结构，不在生成线程载入区块。
function everlitNearSpawn(x, z, sx, sz, searching) {
  var extra = 128 + (searching ? 88 : 0)
  var dx = Math.max(0, Math.abs(x * 16 + 7.5 - sx) - 7.5 - extra)
  var dz = Math.max(0, Math.abs(z * 16 + 7.5 - sz) - 7.5 - extra)
  return dx * dx + dz * dz <= 500 * 500
}

var everlitSpawnWorld = null
ForgeEvents.onEvent('net.minecraftforge.event.level.LevelEvent$Load', function (event) {
  var level = event.getLevel()
  if (level.isClientSide() || String(level.dimension) !== 'minecraft:overworld') return
  everlitSpawnWorld = {data: level.getLevelData(), state: level.getChunkSource().getGeneratorState()}
})
ForgeEvents.onEvent('net.minecraftforge.event.server.ServerStoppedEvent', function () {
  everlitSpawnWorld = null
})

StartupEvents.registry('minecraft:worldgen/structure_placement', function (event) {
  var base = 'net.minecraft.world.level.levelgen.structure.placement.'
  var Placement = Java.loadClass(base + 'StructurePlacement')
  var Spread = Java.loadClass(base + 'RandomSpreadStructurePlacement')
  var Type = Java.loadClass(base + 'StructurePlacementType')
  var originals = Java.loadClass('java.util.Collections').synchronizedMap(new (Java.loadClass('java.util.WeakHashMap'))())
  var type
  var codec = Placement.CODEC.fieldOf('original').xmap(function (original) {
    var guarded = new JavaAdapter(Spread, {
      m_255071_: function (state, x, z) {
        if (!original.isStructureChunk(state, x, z)) return false
        var world = everlitSpawnWorld
        return !world || !state.equals(world.state) ||
          !everlitNearSpawn(x, z, world.data.getXSpawn(), world.data.getZSpawn(), !world.data.isInitialized())
      },
      m_227008_: function (seed, x, z) { return original.getPotentialStructureChunk(seed, x, z) },
      m_227039_: function (chunk) { return original.getLocatePos(chunk) },
      m_203443_: function () { return type }
    }, original.spacing(), original.separation(), original.spreadType(), 0)
    originals.put(guarded, original)
    return guarded
  }, function (guarded) { return originals.get(guarded) }).codec()
  type = new JavaAdapter(Type, {m_205049_: function () { return codec }})
  event.createCustom('everlit:spawn_zone', function () { return type })
})
