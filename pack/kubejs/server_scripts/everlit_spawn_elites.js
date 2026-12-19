// 只拦截新增的自然、结构、巡逻和区块生成。玩家召唤、袭击、已存实体和跨维旅行不在此处处理。
var everlitEliteReg = Java.loadClass('net.minecraftforge.registries.ForgeRegistries').ENTITY_TYPES
var everlitEliteTag = everlitEliteReg.tags()
var everlitEliteId = Java.loadClass('net.minecraft.resources.ResourceLocation')
var everlitEliteKey = everlitEliteTag.createTagKey(
  new everlitEliteId('everlit:spawn_elites'))

global.everlitSpawnElite = function (event) {
  var reason = String(event.getSpawnType())
  if (reason !== 'NATURAL' && reason !== 'CHUNK_GENERATION' &&
      reason !== 'STRUCTURE' && reason !== 'PATROL') return false
  var mob = event.getEntity()
  if (!mob) return false
  var type = everlitEliteReg.getValue(new everlitEliteId(String(mob.type)))
  if (type == null || !everlitEliteTag.getTag(everlitEliteKey).contains(type)) return false
  var level = event.getLevel().getLevel()
  if (String(level.dimension) !== 'minecraft:overworld') return false
  var data = level.getLevelData()
  var dx = event.getX() - data.getXSpawn()
  var dz = event.getZ() - data.getZSpawn()
  if (dx * dx + dz * dz > 500 * 500) return false
  event.setSpawnCancelled(true)
  return true
}
