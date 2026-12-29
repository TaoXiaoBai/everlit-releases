// 第一次进世界时替玩家改一次默认设置，做过就记下来，以后不再动，玩家改回去也不会被还原。
// 不放进整合包的 config，是因为更新整合包时那里的文件会盖掉玩家自己的设置。
var EVERLIT_DEFAULTS_DONE = 'kubejs/config/everlit_client.json'

ClientEvents.loggedIn(function (event) {
  var done = JsonIO.read(EVERLIT_DEFAULTS_DONE)
  if ((done && done.get('profile_bar')) || !Platform.isLoaded('inventoryprofilesnext')) return
  try {
    // 背包整理模组会在背包下面画一条存档栏，没建存档时是红色的 NONE，还压在 EMI 的搜索框上。
    Java.loadClass('org.anti_ad.mc.ipnext.config.GuiSettings').INSTANCE.getENABLE_PROFILES_UI().setValue(false)
    Java.loadClass('org.anti_ad.mc.ipnext.config.SaveLoadManager').INSTANCE.save()
    JsonIO.write(EVERLIT_DEFAULTS_DONE, {profile_bar: 1})
  } catch (error) {
    console.warn('[everlit] 没能收起背包下面的存档栏: ' + error)
  }
})
