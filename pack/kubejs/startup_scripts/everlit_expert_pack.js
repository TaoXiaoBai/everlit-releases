// 使用 Forge 的隐藏、默认禁用的数据包，只把选择与存档一起保存。普通世界不加载标记。
ForgeModEvents.onEvent('net.minecraftforge.event.AddPackFindersEvent', function (event) {
  var Type = Java.loadClass('net.minecraft.server.packs.PackType')
  if (event.getPackType() != Type.SERVER_DATA) return
  event.addRepositorySource(function (accept) {
    var Pack = Java.loadClass('net.minecraft.server.packs.repository.Pack')
    var Info = Java.loadClass('net.minecraft.server.packs.repository.Pack$Info')
    var Position = Java.loadClass('net.minecraft.server.packs.repository.Pack$Position')
    var Source = Java.loadClass('net.minecraft.server.packs.repository.PackSource')
    var Resource = Java.loadClass('net.minecraft.server.packs.PathPackResources')
    var Component = Java.loadClass('net.minecraft.network.chat.Component')
    var Flags = Java.loadClass('net.minecraft.world.flag.FeatureFlagSet')
    var title = Component.literal('Everlit · Expert')
    var info = new Info(title, 15, 15, Flags.of(), true)
    var pack = Pack.create('everlit:artisan_expert', title, false,
      function (name) { return new Resource(name, 'kubejs/everlit-expert', true) },
      info, Type.SERVER_DATA, Position.TOP, false, Source.FEATURE)
    if (!pack || !pack.isHidden() || pack.isRequired() || pack.getPackSource().shouldAddAutomatically()) {
      throw Error('专家档标记必须隐藏且默认禁用')
    }
    accept.accept(pack)
  })
})

// /reload 会重建世界数据包清单。关服保存前按已锁定的选择校正，避免重载冲掉待生效的选择。
ForgeEvents.onEvent('net.minecraftforge.event.level.LevelEvent$Save', function (event) {
  var level = event.getLevel()
  var server = level.getServer()
  if (!server || level != server.overworld() || !global.everlitExpert) return
  global.everlitExpert.save(server)
})
