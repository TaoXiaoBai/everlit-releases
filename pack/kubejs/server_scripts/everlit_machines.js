// 由 homing.csv 指定原配方和格位。只改输入，保留升级数据、配方类型、输出批量及所有旧原料种类。
ServerEvents.recipes(function (event) {
  var rows = global.everlitMachineTiers
  event.forEachRecipe({}, function (recipe) {
    var id = String(recipe.getId())
    var row = rows[id]
    if (!row) return
    var data = JSON.parse(String(recipe.json))
    var output = data.result || data.output
    var layout = data.pattern ? data.pattern.join('/') : data.type
    if (!output || output.item !== row[0] || layout !== row[3]) throw new Error('归位源配方已变化 ' + id)
    var hull = {item:'gtceu:' + row[1] + '_machine_hull'}
    var circuit = {tag:'gtceu:circuits/' + row[1]}
    var slots = row[2]
    function save(field, value) {
      recipe.json.add(field, JsonIO.parseRaw(JSON.stringify(value)))
    }
    if (data.pattern) {
      var width = data.pattern[0].length
      var chars = data.pattern.join('').split('')
      if (slots === 'widen') {
        if (width !== 1 || chars.length !== 2) throw new Error('无法拓宽 ' + id)
        chars = [chars[0], '@', chars[1], '%']
        width = 2
      } else if (slots === 'extend') {
        chars.push('@', ' ', '%')
      } else {
        chars[slots[0]] = '@'
        chars[slots[1]] = '%'
      }
      Object.keys(data.key).forEach(function (key) {
        if (chars.indexOf(key) < 0 || key === '@' || key === '%') throw new Error('归位会丢失原料 ' + id)
      })
      data.key['@'] = hull
      data.key['%'] = circuit
      var pattern = []
      for (var index = 0; index < chars.length; index += width) pattern.push(chars.slice(index, index + width).join(''))
      save('key', data.key)
      save('pattern', pattern)
    } else {
      var field = data.input ? 'input' : 'ingredients'
      var items = data[field]
      if (slots === 'add') {
        var limit = data.type === 'minecraft:crafting_shapeless' ? 9 :
          data.type === 'industrialforegoing:dissolution_chamber' ? 8 : 0
        if (items.length + 2 > limit) throw new Error('归位追加超过输入槽上限 ' + id + ' ' + limit)
        items.push(hull, circuit)
      } else {
        var old = items.slice()
        items[slots[0]] = hull
        items[slots[1]] = circuit
        var refs = items.map(function (x) { return JSON.stringify(x) })
        old.forEach(function (x) {
          if (refs.indexOf(JSON.stringify(x)) < 0) throw new Error('归位会丢失原料 ' + id)
        })
      }
      save(field, items)
    }
    recipe.save()
  })
})
