// 难度选择的客户端收发。界面在 startup_scripts/everlit_tier_screen.js。
// 重进世界要等单人服完全停下，不能放在启动脚本的回调里等，会和服务端每刻的回调互相卡住。
NetworkEvents.dataReceived('everlit_tier', function (event) {
  var data = event.data
  if (data.getInt('open')) {
    global.everlitTierNotice({left: data.getInt('left'), single: data.getInt('single') == 1})
    return
  }
  // 服务端确认锁定专家档以后才离开。没选“重进”或者服务端没同意，都留在世界里。
  if (global.everlitTierReenter && String(data.getString('done')) == 'started') global.everlitTierLeave = 3
  global.everlitTierReenter = false
})

// 存档列表里按名字和刚才的保存时间认回同一个世界。目录名和世界名可能不同，路径又不让脚本读。
function everlitTierFind(rows, name, since) {
  var best = null
  for (var i = 0; i < rows.size(); i++) {
    var row = rows.get(i)
    if (String(row.getLevelName()) != name || Number(row.getLastPlayed()) < since - 5000) continue
    if (best == null || Number(row.getLastPlayed()) > Number(best.getLastPlayed())) best = row
  }
  return best
}

function everlitTierReturn(mc) {
  var server = mc.getSingleplayerServer()
  if (server == null || mc.level == null) return
  var name = String(server.getWorldData().getLevelName())
  var since = Date.now()
  var Dirt = Java.loadClass('net.minecraft.client.gui.screens.GenericDirtMessageScreen')
  var Title = Java.loadClass('net.minecraft.client.gui.screens.TitleScreen')
  var Select = Java.loadClass('net.minecraft.client.gui.screens.worldselection.SelectWorldScreen')
  var List = Java.loadClass('java.util.ArrayList')
  mc.level.disconnect()
  mc.clearLevel(new Dirt(Text.translate('menu.savingLevel')))
  var home = new Title()
  var row = null
  try {
    var store = mc.getLevelSource()
    row = everlitTierFind(new List(store.loadLevelSummaries(store.findLevelCandidates()).join()), name, since)
  } catch (error) {
    console.error('[everlit-tier] 找不回刚才的世界 ' + error)
  }
  if (row == null) {
    // 世界已经存好，专家档也已经登记。放到存档列表，最近玩的就在最上面。
    console.info('[everlit-tier] reopen=manual')
    mc.setScreen(new Select(home))
    return
  }
  console.info('[everlit-tier] reopen=' + name)
  mc.createWorldOpenFlows().loadLevel(home, row.getLevelId())
}

ClientEvents.tick(function () {
  if (!global.everlitTierLeave) return
  global.everlitTierLeave--
  if (global.everlitTierLeave == 0) everlitTierReturn(Java.loadClass('net.minecraft.client.Minecraft').getInstance())
})
