// 巡检档：替客户端执行一条服务端指令。
ServerEvents.tick(function (event) {
  var command = global.everlitTourCommand
  if (!command) return
  global.everlitTourCommand = ''
  console.info('[everlit-tour] command ' + command + ' -> ' + event.server.runCommandSilent(command))
})
