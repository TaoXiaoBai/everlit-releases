// 导出文件归服主管理。玩家没有上传、改路径、指定 UUID 或任意阶段的入口。
var EVERLIT_CYCLE_KEY = 'everlit_cycle_rule'
function everlitCyclePath(id) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id)) throw Error('Invalid Everlit account')
  return 'local/kubejs/export/everlit-cycle-' + id + '.json'
}

function everlitCycleSnapshot(p) {
  var owned = global.everlitMasteryStages.filter(function (name) { return p.stages.has(name) })
  return {version: 1, owner: global.everlitAccountId(p), nodes: owned}
}

function everlitCycleValid(snapshot, id) {
  if (!snapshot || snapshot.version !== 1 || snapshot.owner !== id || !Array.isArray(snapshot.nodes) ||
      snapshot.nodes.length < 1 || snapshot.nodes.length > global.everlitMasteryStages.length) return false
  for (var i = 0; i < snapshot.nodes.length; i++) {
    var node = snapshot.nodes[i]
    if (global.everlitMasteryStages.indexOf(node) < 0 || snapshot.nodes.indexOf(node) != i) return false
  }
  return true
}

function everlitCycleRead(id) {
  var raw = JsonIO.readString(everlitCyclePath(id))
  if (raw == null || raw.length > 16384) return null
  var record = JSON.parse(String(raw))
  return everlitCycleValid(record, id) ? record : null
}

// 不改 FTB 任务和已购记录。新世界仅在还未取得精通和点灯时接收一次。
function everlitCycleApply(p, data, record) {
  var id = global.everlitAccountId(p)
  var key = 'everlit_cycle_inherited_' + id
  if (!data.getInt(EVERLIT_CYCLE_KEY) || data.getInt(key) || p.stages.has('everlit_lit_ch1') ||
      p.stages.has('everlit_lit_final') || everlitCycleSnapshot(p).nodes.length) return 'late'
  if (!everlitCycleValid(record, id)) return 'bad'
  var complete = false
  try {
    for (var i = 0; i < record.nodes.length; i++) {
      var node = record.nodes[i]
      p.stages.add(node)
      if (!p.stages.has(node)) return 'bad'
    }
    data.putInt(key, record.nodes.length)
    complete = true
    return 'received'
  } finally {
    if (!complete) {
      for (var j = 0; j < record.nodes.length; j++) {
        if (p.stages.has(record.nodes[j])) p.stages.remove(record.nodes[j])
      }
    }
  }
}

function everlitCycleStart(source) {
  var p = source.getPlayerOrException()
  var server = p.server
  if (!source.hasPermission(2) && !server.isSingleplayerOwner(p.getGameProfile())) return 'owner'
  if (server.persistentData.getInt(EVERLIT_CYCLE_KEY) || global.everlitBeacon.now(server) >= 24000 ||
      global.everlitBeacon.load(server).length || p.stages.has('everlit_lit_ch1') || p.stages.has('everlit_lit_final')) return 'late'
  var rule = Math.random() < 0.5 ? 1 : 2
  server.persistentData.putInt(EVERLIT_CYCLE_KEY, rule)
  return rule == 1 ? 'harvest' : 'builder'
}

function everlitCycleRun(source, action) {
  var p = source.getPlayerOrException()
  var data = p.server.persistentData
  var id = global.everlitAccountId(p)
  function tell(key, arg) {
    var name = 'everlit.cycle.' + key
    p.tell(arg == null ? Text.translate(name) : Text.translate(name, String(arg)))
    return ['saved', 'received', 'harvest', 'builder', 'help'].indexOf(key) >= 0 ? 1 : 0
  }
  if (action == 'start') return tell(everlitCycleStart(source))
  if (action == 'show') {
    var rule = data.getInt(EVERLIT_CYCLE_KEY)
    if (rule) tell(rule == 1 ? 'harvest' : 'builder')
    return tell('help', data.getInt('everlit_cycle_inherited_' + id))
  }
  if (p.isSpectator()) return tell('late')
  try {
    if (action == 'export') {
      var snapshot = everlitCycleSnapshot(p)
      if (!p.stages.has('everlit_lit_final') || !snapshot.nodes.length) return tell('empty')
      JsonIO.write(everlitCyclePath(id), snapshot)
      var check = everlitCycleRead(id)
      if (!check || check.nodes.join(',') !== snapshot.nodes.join(',')) return tell('bad')
      return tell('saved', snapshot.nodes.length)
    }
    if (!data.getInt(EVERLIT_CYCLE_KEY)) return tell('late')
    var record = everlitCycleRead(id)
    var result = everlitCycleApply(p, data, record)
    return tell(result, result == 'received' ? record.nodes.length : null)
  } catch (error) {
    console.warn('[everlit] 周目文件或精通读写失败 ' + error)
    return tell('bad')
  }
}

ServerEvents.commandRegistry(function (event) {
  var c = event.commands
  var root = c.literal('everlit_cycle').executes(function (ctx) { return everlitCycleRun(ctx.getSource(), 'show') })
  ;['start', 'export', 'inherit'].forEach(function (action) {
    root.then(c.literal(action).executes(function (ctx) { return everlitCycleRun(ctx.getSource(), action) }))
  })
  event.register(root)
})
global.everlitCycle = {apply: everlitCycleApply, snapshot: everlitCycleSnapshot, read: everlitCycleRead}
