// FTB Quests 2001.4.22 在 TeamData.markTaskCompleted 中会再次检查队员背包。
// 外层 detect 尚未返回，内层会把物品追加到同一份统计，导致持有数量翻倍。
// TASK 在内层扫描前触发。只丢弃监听器的临时索引，不动 ItemStack、背包或队伍进度。
function everlitClearQuestSnapshot(listener) {
  var stacks = listener.getAllNonEmptyStacksForPlayer()
  if (stacks.isEmpty()) return
  var it = stacks.iterator()
  while (it.hasNext()) {
    var entries = listener.getStacksForPlayerOfType(it.next().getItem())
    if (!entries.isEmpty()) entries.clear()
  }
  stacks.clear()
}

function everlitInstallQuestSnapshotFix() {
  var listener = Java.loadClass('dev.ftb.mods.ftbquests.util.FTBQuestsInventoryListener')
  var completed = Java.loadClass('dev.ftb.mods.ftbquests.events.ObjectCompletedEvent')
  var actor = Java.loadClass('dev.architectury.event.EventActor')
  var result = Java.loadClass('dev.architectury.event.EventResult')
  completed.TASK.register(new JavaAdapter(actor, {
    act: function (event) {
      everlitClearQuestSnapshot(listener)
      return result.pass()
    }
  }))
}

everlitInstallQuestSnapshotFix()
