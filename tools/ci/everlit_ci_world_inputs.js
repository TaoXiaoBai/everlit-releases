// priority: 1000
// 先留各世界原始粉碎配方，下面的期望值独立计算。只改内存里的副本，不写回事件。
ServerEvents.recipes(function (event) {
  var rules = global.everlitOreAdjustments
  var expected = {}, count = 0, sulfur = 0
  event.forEachRecipe({}, function (recipe) {
    var id = String(recipe.getId())
    var row = rules[id]
    if (!row || row[0] !== 'gtceu:macerator') return
    var rule = row[1]['outputs.item.1']
    var data = JSON.parse(String(recipe.json))
    var bonus = data.outputs.item[1]
    var actual = bonus.content.item
    var warm = rule[1] === 'gtceu:sulfur_dust' && actual === 'thermal:sulfur'
    if (expected[id] || data.type !== row[0] || rule[0] !== 'remove' ||
        bonus.chance !== 1400 || (actual !== rule[1] && !warm)) {
      throw Error('unexpected ore input ' + id + ' ' + JSON.stringify(bonus))
    }
    if (warm) sulfur++
    data.outputs.item.splice(1, 1)
    expected[id] = data
    count++
  })
  if (count !== 176 || (sulfur !== 0 && sulfur !== 16)) throw Error('incomplete ore inputs ' + count + '/' + sulfur)
  global.everlitCiWorldOres = JSON.stringify(expected)
  console.info('[everlit-ci] world inputs=' + count + ' thermal_sulfur=' + sulfur)
})
