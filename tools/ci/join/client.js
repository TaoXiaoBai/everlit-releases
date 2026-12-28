// 联机测试的客户端收发。服务端回话是一行 JSON。离开服务器放在客户端脚本里做。
global.everlitJoinChapters = Number(JsonIO.read('kubejs/exported/everlit/quests_expected.json').get('chapters'))

NetworkEvents.dataReceived('everlit_ci', function (event) {
  global.everlitJoinReply = JSON.parse(String(event.data.getString('row')))
})

ClientEvents.tick(function () {
  if (!global.everlitJoinLeave) return
  global.everlitJoinLeave = false
  var mc = Java.loadClass('net.minecraft.client.Minecraft').getInstance()
  mc.level.disconnect()
  mc.clearLevel()
  mc.setScreen(new (Java.loadClass('net.minecraft.client.gui.screens.TitleScreen'))())
})
