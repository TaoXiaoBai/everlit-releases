// 仅由带此处理器的拼图池使用。Forge 先平移/旋转，再把实体数据交给
// processEntity。模板由多个区块共用，不能把某次放置的世界坐标写回原件。
StartupEvents.registry('minecraft:worldgen/structure_processor', function (event) {
  var prefix = 'net.minecraft.world.level.levelgen.structure.templatesystem.'
  var Processor = Java.loadClass(prefix + 'StructureProcessor')
  var Type = Java.loadClass(prefix + 'StructureProcessorType')
  var EntityInfo = Java.loadClass(prefix + 'StructureTemplate$StructureEntityInfo')
  var BlockInfo = Java.loadClass(prefix + 'StructureTemplate$StructureBlockInfo')
  var Codec = Java.loadClass('com.mojang.serialization.Codec')

  // JavaAdapter 覆写 1.20.1 Forge 运行时方法名。两个 Forge 扩展回调不混淆。
  var type
  var processor = new JavaAdapter(Processor, {
    m_6953_: function () { return type }, // StructureProcessor.getType
    processEntity: function (level, origin, source, current, settings, template) {
      var tag = current.nbt
      var id = String(tag.getString('id'))
      if (id != 'minecraft:item_frame' && id != 'minecraft:glow_item_frame' && id != 'minecraft:painting') return current
      var pos = current.blockPos
      var copy = tag.copy()
      copy.putInt('TileX', pos.getX())
      copy.putInt('TileY', pos.getY())
      copy.putInt('TileZ', pos.getZ())
      return new EntityInfo(current.pos, pos, copy)
    },
    process: function (level, origin, pivot, source, current, settings, template) {
      var tag = current.nbt()
      if (tag == null || tag.getString('id') != 'minecraft:sculk_sensor' || !tag.contains('listener', 10)) return current
      // 旧模板保存了建造地点的振动源，缺少 1.20.1 的 selector。
      // 只让游戏重建旧监听器，保留方块状态、上次频率和已有的新格式数据。
      var listener = tag.getCompound('listener')
      if (listener.contains('selector') || !listener.contains('source')) return current
      var copy = tag.copy()
      copy.remove('listener')
      return new BlockInfo(current.pos(), current.state(), copy)
    }
  })
  var codec = Codec.unit(processor)
  type = new JavaAdapter(Type, {m_74481_: function () { return codec }}) // StructureProcessorType.codec
  event.createCustom('everlit:structure_anchors', function () { return type })
})
