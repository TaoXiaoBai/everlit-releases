// 只认服务器当前的 FTB 队伍。玩家名、队名、计分板队伍、盟友关系都不能取得成员权限。
global.everlitParty = function (player) {
  var api = Java.loadClass('dev.ftb.mods.ftbteams.api.FTBTeamsAPI')
  var opt = api.api().getManager().getTeamForPlayer(player)
  if (!opt.isPresent()) return null
  var team = opt.get()
  if (!team.isPartyTeam()) return null
  var uuid = Java.loadClass('java.util.UUID')
  var members = team.getMembers()
  var id = global.everlitAccountId(player)
  if (!members.contains(uuid.fromString(id))) return null
  return {
    id: String(team.getTeamId()),
    owner: String(team.getOwner()) == id,
    has: function (account) { return members.contains(uuid.fromString(account)) }
  }
}

// 旧档的一次性报酬按玩家 UUID 保存。新规则下标记已领，不补发、不清任务。
// 只补一次性经济奖励。可重复委托和商店按当前实际交付结算，不回放历史交易。
global.everlitLegacyClaims = function (claims) {
  var result = {}
  var keys = claims.getAllKeys().iterator()
  while (keys.hasNext()) {
    var key = String(keys.next())
    if (!/^[0-9a-f]{32}:[0-9a-f]{1,16}$/i.test(key) || key.slice(0, 32) == '00000000000000000000000000000000') continue
    result[key.slice(33).toUpperCase()] = Number(claims.getLong(key))
  }
  return result
}

global.everlitMigrateClaims = function (player, data, old) {
  var file = Java.loadClass('dev.ftb.mods.ftbquests.quest.ServerQuestFile').INSTANCE
  var ids = global.everlitLegacyClaims(old)
  var targets = {}
  var wanted = global.everlitOldSharedRewards
  var count = 0
  for (var i = 0; i < wanted.length; i++) {
    if (ids[wanted[i]]) targets[wanted[i]] = ids[wanted[i]]
  }
  if (!Object.keys(targets).length) return 0
  var chapters = file.getAllChapters()
  for (var ci = 0; ci < chapters.size(); ci++) {
    var quests = chapters.get(ci).getQuests()
    for (var qi = 0; qi < quests.size(); qi++) {
      var rewards = quests.get(qi).getRewards()
      for (var ri = 0; ri < rewards.size(); ri++) {
        var reward = rewards.get(ri)
        var when = targets[String(reward.getCodeString()).toUpperCase()]
        if (when && reward.isTeamReward() && !data.isRewardClaimed(player.uuid, reward)) {
          if (data.markRewardAsClaimed(player.uuid, reward, when)) count++
        }
      }
    }
  }
  return count
}

PlayerEvents.loggedIn(function (event) {
  var TeamData = Java.loadClass('dev.ftb.mods.ftbquests.quest.TeamData')
  var player = event.player
  var data = TeamData.get(player)
  if (data == null) return
  var key = 'everlit_receipts_v1_' + String(data.getTeamId())
  var bank = event.server.persistentData
  if (bank.getBoolean(key) || data.areRewardsBlocked()) return
  var old = data.serializeNBT().getCompound('claimed_rewards')
  global.everlitMigrateClaims(player, data, old)
  bank.putBoolean(key, true)
})

global.everlitCrewStamp = function (server, player, key) {
  var Location = Java.loadClass('net.minecraft.resources.ResourceLocation')
  var stamp = server.getAdvancements().getAdvancement(new Location('everlit', 'crew/' + key))
  if (stamp) player.getAdvancements().award(stamp, 'record')
}
