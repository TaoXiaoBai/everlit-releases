// 序章：仅接收服务端给本人的开场通知。切换世界后不沿用上一个存档的状态。
NetworkEvents.dataReceived('everlit_opening', function (event) {
  global.everlitRequestOpening()
})
