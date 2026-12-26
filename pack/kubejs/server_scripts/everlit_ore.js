// GT 重新建立材料表后会优先选同矿宝石。硫矿的第二格从硫粉变成热力的硫。
// 只识别实测的这组输入、主产物和 14% 追加格。第三格围岩粉照旧保留。
function everlitWarmSulfur(id, data, path, expected, bonus) {
  if (expected !== 'gtceu:sulfur_dust' || path !== 'outputs.item.1' ||
      data.type !== 'gtceu:macerator' || bonus.chance !== 1400 || bonus.item ||
      !bonus.content || bonus.content.item !== 'thermal:sulfur' || Object.keys(bonus.content).length !== 1) return false
  var ore = /^gtceu:macerator\/macerate_((?:[a-z_]+_)?sulfur)_ore_to_crushed_ore$/.exec(id)
  var input = data.inputs && data.inputs.item && data.inputs.item[0]
  var main = data.outputs.item[0]
  var src = input && input.content && input.content.ingredient
  var dst = main && main.content && main.content.ingredient
  if (!ore || !src || !dst || dst.item !== 'gtceu:crushed_sulfur_ore') return false
  return ore[1] === 'raw_sulfur' ? src.tag === 'forge:raw_materials/sulfur' : src.item === 'gtceu:' + ore[1] + '_ore'
}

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
        var actual = old && (old.item || (old.content && old.content.item))
        if (!old || !old.chance || (actual !== edit[1] && !everlitWarmSulfur(id, data, path, edit[1], old)))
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
