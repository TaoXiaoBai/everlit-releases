// 只在主动举镜时读一次玩家脚下的三维群系。取景方向与用品来源不参与判定。
// 原有的蜂种观察走 EntityInteract。这里不取消物品使用，也不消耗副手用品。
global.everlitSurvey = function (event) {
  if (event.isCanceled() || String(event.getHand()) != 'MAIN_HAND') return
  if (String(event.getItemStack().id) != 'minecraft:spyglass') return
  var p = event.getEntity()
  var level = p.level
  if (level.isClientSide() || !p.isAlive() || p.isSpectator() || !p.isShiftKeyDown()) return
  var registries = Java.loadClass('net.minecraft.core.registries.Registries')
  var registry = level.registryAccess().registryOrThrow(registries.BIOME)
  var biome = String(registry.getKey(level.getBiome(p.blockPosition()).value()))
  var rule = global.everlitSurveys[biome]
  if (!rule || String(level.dimension) != rule.dimension) {
    p.displayClientMessage(Text.translate('everlit.survey.elsewhere', biome), true)
    return
  }
  var title = Text.translate('everlit.quest.survey_' + rule.key + '.title')
  if (String(p.getOffhandItem().id) != rule.sample) {
    p.displayClientMessage(Text.translate('everlit.survey.sample', title, Item.of(rule.sample).getHoverName()), true)
    return
  }
  var Resource = Java.loadClass('net.minecraft.resources.ResourceLocation')
  var entry = p.server.getAdvancements().getAdvancement(new Resource('everlit', 'survey/' + rule.key))
  var result = 'unavailable'
  if (entry) {
    var log = p.getAdvancements()
    if (log.getOrStartProgress(entry).isDone()) result = 'again'
    else if (log.award(entry, 'record')) result = 'recorded'
  }
  p.displayClientMessage(Text.translate('everlit.survey.' + result, title), true)
}
