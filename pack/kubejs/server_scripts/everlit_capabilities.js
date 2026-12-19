// priority: -100
// 仅修改归位表选定的输入，保留模组的合成类型、特殊数据和输出。
ServerEvents.recipes(function (event) {
  event.forEachRecipe({}, function (recipe) {
    var id = String(recipe.getId())
    var row = global.everlitCapabilities[id]
    if (!row) return
    var data = JSON.parse(String(recipe.json))
    var product = data.result || data.output
    var core = {item:row[1]}
    var field = row[2]
    var slot = row[3]
    var inputs = data[field]
    if (!product || product.item !== row[0] || !inputs) throw new Error('能力配方已改变 ' + id)
    function save(key, value) {
      recipe.json.add(key, JsonIO.parseRaw(JSON.stringify(value)))
    }
    if (field === 'pattern') {
      if (inputs.join('/') !== row[4] || data.key['!']) throw new Error('能力配方格位已改变 ' + id)
      var width = inputs[0].length
      var grid = inputs.join('').split('')
      var old = grid[slot]
      grid[slot] = '!'
      if (!old || (old !== ' ' && grid.indexOf(old) < 0)) throw new Error('不能替换唯一原料 ' + id)
      data.key['!'] = core
      save('key', data.key)
      for (var i = 0; i < inputs.length; i++) inputs[i] = grid.slice(i * width, (i + 1) * width).join('')
    } else if (slot === 'add') {
      inputs.push(core)
    } else {
      var original = inputs[slot]
      inputs[slot] = core
      if (!original || !inputs.some(function (x) { return JSON.stringify(x) === JSON.stringify(original) }))
        throw new Error('不能替换唯一原料 ' + id)
    }
    save(field, inputs)
    recipe.save()
  })
})
