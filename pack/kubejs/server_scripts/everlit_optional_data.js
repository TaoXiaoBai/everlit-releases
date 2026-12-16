// 此版本的 IDAS 大银行普通箱只含 quark:abacus。两个可选模组均缺席时没有这座银行，
// 注册无掉落的普通箱，避免解析不存在的物品。金库和其他村庄的掉落保持原样。
if (!Platform.isLoaded('idas') && !Platform.isLoaded('quark')) {
  ServerEvents.highPriorityData(function (event) {
    event.addJson('lightmanscurrency:loot_tables/chest/village/idas_taiga_large_bank', {
      type: 'minecraft:chest',
      pools: []
    })
  })
}
