// priority: 1000
// 切档时若注册链中断，先留足够的原料和产出证据。只读取，不改配方，也不替代最终注册表检查。
ServerEvents.recipes(function (event) {
  var rules = global.everlitOreAdjustments
  var seen = 0
  var mismatches = 0
  event.forEachRecipe({}, function (recipe) {
    var id = String(recipe.getId())
    var row = rules[id]
    if (!row) return
    seen++
    var data = JSON.parse(String(recipe.json))
    if (id == 'gtceu:macerator/macerate_netherrack_sulfur_ore_to_crushed_ore') {
      console.info('[everlit-ci] world sample ' + id + ' ' + recipe.json)
    }
    Object.keys(row[1]).forEach(function (path) {
      var expected = row[1][path]
      var old = data
      path.split('.').forEach(function (key) { if (old != null) old = old[key] })
      var ok = expected[0] == 'remove' ? old && old.chance &&
        (old.item || (old.content && old.content.item)) == expected[1] :
        (old === undefined ? null : old) === expected[0]
      if (!ok || data.type !== row[0]) {
        mismatches++
        console.info('[everlit-ci] world input ' + id + ' ' + path + ' expected=' +
          JSON.stringify(expected) + ' got=' + JSON.stringify(old))
      }
    })
  })
  console.info('[everlit-ci] world inputs=' + seen + ' mismatches=' + mismatches)
})
