// 只改源表明确列出的产出，并先核对原值。避免重建 GT 配方时丢失编号，
// 也避免把 Powah 的整数能耗重新序列化为带小数点的数。
ServerEvents.recipes(function (event) {
  var rules = global.everlitOreAdjustments
  event.forEachRecipe({}, function (recipe) {
    var id = String(recipe.getId())
    var rule = rules[id]
    if (!rule) return
    var data = JSON.parse(String(recipe.json))
    if (data.type !== rule[0]) throw new Error('矿物配方类型变化 ' + id)
    var changed = {}
    Object.keys(rule[1]).forEach(function (path) {
      var edit = rule[1][path]
      var parts = path.split('.')
      var target = data
      changed[parts[0]] = true
      for (var i = 0; i < parts.length - 1; i++) target = target[parts[i]]
      var key = parts[parts.length - 1]
      var old = target[key]
      if (edit[0] === 'remove') {
        if (!old || (old.item || (old.content && old.content.item)) !== edit[1] || !old.chance)
          throw new Error('矿物副产格变化 ' + id + ' ' + path)
        target.splice(Number(key), 1)
      } else {
        if ((old === undefined ? null : old) !== edit[0])
          throw new Error('矿物产量变化 ' + id + ' ' + path)
        target[key] = edit[1]
      }
    })
    Object.keys(changed).forEach(function (field) {
      recipe.json.add(field, JsonIO.parseRaw(JSON.stringify(data[field])))
    })
    recipe.save()
  })
})
