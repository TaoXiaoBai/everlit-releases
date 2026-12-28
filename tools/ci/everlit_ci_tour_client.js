// 巡检档：退出世界要等单人服停下，只能在客户端脚本里做，理由见 everlit_ci_world_switch.js。
ClientEvents.tick(function () {
  if (!global.everlitTourLeave) return
  global.everlitTourLeave = false
  var mc = Java.loadClass('net.minecraft.client.Minecraft').getInstance()
  var Dirt = Java.loadClass('net.minecraft.client.gui.screens.GenericDirtMessageScreen')
  mc.level.disconnect()
  mc.clearLevel(new Dirt(Text.of('Everlit CI')))
  mc.setScreen(new (Java.loadClass('net.minecraft.client.gui.screens.TitleScreen'))())
})
