// 四阶首证查个人阶段。FTB 任务或背包物品都不能写这个阶段。
function everlitVolcanoPresent(p, boss) {
  if (!p.isAlive() || p.isCreative() || p.isSpectator() || !p.stages.has('everlit_lit_ch3') ||
      String(p.level.dimension) != 'minecraft:overworld') return false
  var dx = p.x - boss.x, dy = p.y - boss.y, dz = p.z - boss.z
  return dx * dx + dy * dy + dz * dz <= 64 * 64
}

// 只在实际造成伤害时记录参战者和当时在场的正式队员，名单随首领存档。
global.everlitVolcanoDamage = function (event) {
  var boss = event.getEntity()
  if (String(boss.type) != 'alexscaves:luxtructosaurus' || boss.level.isClientSide() ||
      String(boss.level.dimension) != 'minecraft:overworld' || !(event.getAmount() > 0)) return
  var p = event.getSource().getActual()
  var players = boss.server.players
  if (!p || !p.isPlayer() || !players.contains(p) || !everlitVolcanoPresent(p, boss)) return
  var data = boss.persistentData
  var id = global.everlitAccountId(p)
  data.putBoolean('everlit_volcano_hit_' + id, true)
  var party = global.everlitParty(p)
  if (!party) return
  data.putString('everlit_volcano_party_' + id, party.id)
  for (var i = 0; i < players.size(); i++) {
    var member = players.get(i)
    if (!everlitVolcanoPresent(member, boss)) continue
    var account = global.everlitAccountId(member)
    if (party.has(account)) data.putString('everlit_volcano_support_' + account, party.id)
  }
}

global.everlitInVolcano = function (level, pos) {
  var Registries = Java.loadClass('net.minecraft.core.registries.Registries')
  var Location = Java.loadClass('net.minecraft.resources.ResourceLocation')
  var registry = level.registryAccess().registryOrThrow(Registries.STRUCTURE)
  var volcano = registry.get(new Location('alexscaves', 'volcano'))
  return volcano && level.structureManager().getStructureAt(pos, volcano).isValid()
}

EntityEvents.death('alexscaves:luxtructosaurus', function (event) {
  var boss = event.entity
  var data = boss.persistentData
  if (boss.level.isClientSide() || data.getBoolean('everlit_volcano_done')) return
  data.putBoolean('everlit_volcano_done', true)
  if (String(boss.level.dimension) != 'minecraft:overworld' || !global.everlitInVolcano(boss.level, boss.blockPosition())) return
  var players = boss.server.players
  var present = [], parties = {}
  for (var i = 0; i < players.size(); i++) {
    var p = players.get(i)
    if (!everlitVolcanoPresent(p, boss)) continue
    var id = global.everlitAccountId(p)
    var hit = data.getBoolean('everlit_volcano_hit_' + id)
    var party = global.everlitParty(p)
    if (hit && party && party.id == data.getString('everlit_volcano_party_' + id)) parties[party.id] = true
    present.push({player: p, hit: hit, id: id, party: party})
  }
  // 击杀时仍须有同队参战者在场。单人或直接参战者不要求组队。
  var Location = Java.loadClass('net.minecraft.resources.ResourceLocation')
  var stamp = boss.server.getAdvancements().getAdvancement(new Location('everlit', 'expedition/volcano'))
  present.forEach(function (entry) {
    var team = entry.party
    if (!entry.hit && !(team && parties[team.id] &&
        team.id == data.getString('everlit_volcano_support_' + entry.id))) return
    var player = entry.player
    if (!player.stages.has('everlit_volcano_hunt')) player.stages.add('everlit_volcano_hunt')
    if (stamp) player.getAdvancements().award(stamp, 'record')
  })
})
