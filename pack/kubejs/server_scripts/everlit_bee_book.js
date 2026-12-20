// 观察要求准星点到活蜂。只有图鉴里存在的进度可登记，不消耗蜂笼或望远镜。
global.everlitBeeStamp = function (event) {
  var p = event.getEntity()
  if (p.level.isClientSide() || p.isSpectator() || String(event.getHand()) !== 'MAIN_HAND') return null
  if (String(event.getItemStack().id) !== 'minecraft:spyglass') return null
  var target = event.getTarget()
  if (String(target.type) !== 'productivebees:configurable_bee' || !target.isAlive()) return null
  var name = String(target.getBeeType())
  if (!/^productivebees:[a-z0-9_]+$/.test(name)) return null
  var Id = Java.loadClass('net.minecraft.resources.ResourceLocation')
  return p.server.getAdvancements().getAdvancement(new Id('everlit', 'bee_book/' + name.split(':')[1]))
}

global.everlitObserveBee = function (event) {
  var stamp = global.everlitBeeStamp(event)
  if (stamp) event.getEntity().getAdvancements().award(stamp, 'record')
}
