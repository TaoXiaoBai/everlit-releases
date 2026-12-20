// 只装入 CI 专服。以 Forge 服务端刻的开始、结束为界，不把等下一刻的休眠计入耗时。
ForgeEvents.onEvent('net.minecraftforge.event.TickEvent$ServerTickEvent', function (event) {
  if (global.everlitMeasureTick) global.everlitMeasureTick(String(event.phase), Date.now())
})
