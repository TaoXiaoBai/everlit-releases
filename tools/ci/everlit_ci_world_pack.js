// 隔离原型。按 Forge 标准接口注册可选的测试数据包。默认不开，不触碰任何玩家存档。
ForgeModEvents.onEvent('net.minecraftforge.event.AddPackFindersEvent', function(ev) {
  var T = Java.loadClass('net.minecraft.server.packs.PackType')
  if (ev.getPackType() != T.SERVER_DATA) return
  ev.addRepositorySource(function(acceptor) {
    var Pack = Java.loadClass('net.minecraft.server.packs.repository.Pack')
    var Position = Java.loadClass('net.minecraft.server.packs.repository.Pack$Position')
    var Source = Java.loadClass('net.minecraft.server.packs.repository.PackSource')
    var Resource = Java.loadClass('net.minecraft.server.packs.PathPackResources')
    var Component = Java.loadClass('net.minecraft.network.chat.Component')
    var id = 'everlit_test:optional_expert'
    var selected = Pack.readMetaAndCreate(id, Component.literal('Everlit optional fixture'), false,
      function(name) { return new Resource(name, 'kubejs/everlit-expert-fixture', true) },
      T.SERVER_DATA, Position.TOP, Source.FEATURE)
    if (selected == null) throw Error('metadata')
    if (selected.isRequired() || selected.getPackSource().shouldAddAutomatically()) throw Error('auto selection')
    acceptor.accept(selected)
    console.info('[everlit-ci] optional pack registered, default off')
  })
})
