// 限时目标只在出货和到站时判断。按实际玩家记录，队友不能拼接往返或凑产量。
var EVERLIT_TRIAL_ROUTES = {
  nether: [60, 'minecraft:the_nether', 'minecraft:overworld'],
  sky: [180, 'twilightforest:twilight_forest', 'aether:the_aether', 'minecraft:overworld'],
  end: [300, 'undergarden:undergarden', 'deeperdarker:otherside', 'minecraft:the_end', 'minecraft:overworld']
}

function everlitTrialMessage(p, id, arg) {
  var key = 'everlit.trial.' + id
  p.tell(arg == null ? Text.translate(key) : Text.translate(key, String(arg)))
}

function everlitTrialProgress(p, key) {
  var Id = Java.loadClass('net.minecraft.resources.ResourceLocation')
  var stamp = p.server.getAdvancements().getAdvancement(new Id('everlit', 'trial/' + key))
  if (!stamp) throw Error('missing trial ' + key)
  var book = p.getAdvancements()
  if (book.getOrStartProgress(stamp).isDone()) return null
  return function () {
    if (book.award(stamp, 'record')) everlitTrialMessage(p, 'done')
  }
}

function everlitTrialEligible(p) {
  return !p.isCreative() && !p.isSpectator() && p.stages.has('everlit_lit_ch5')
}

global.everlitTrialProduction = function (p, plan, batches, now) {
  if (!everlitTrialEligible(p) || batches < 1 || batches > 4 || batches % 1 !== 0) return
  var match = /^everlit_master_(artisan|nexus|arcane|expedition|harvest|builder)_/.exec(plan.stage)
  if (!match) return
  var finish = everlitTrialProgress(p, 'rate_' + match[1])
  if (!finish) return
  var prefix = 'everlit_rate_' + global.everlitAccountId(p) + '_' + match[1] + '_'
  var data = p.server.persistentData
  var start = data.getLong(prefix + 'start')
  var count = data.getInt(prefix + 'count')
  if (String(data.getString(prefix + 'recipe')) !== plan.stage || now < start || now - start > 60000) {
    data.putString(prefix + 'recipe', plan.stage)
    data.putLong(prefix + 'start', now)
    count = 0
  }
  count += batches
  data.putInt(prefix + 'count', count)
  if (count >= 16) finish()
  else everlitTrialMessage(p, 'rate', count)
}

function everlitTrialStart(p, key, now) {
  var route = EVERLIT_TRIAL_ROUTES[key]
  if (!route || !everlitTrialEligible(p) || String(p.level.dimension) !== 'minecraft:overworld') {
    everlitTrialMessage(p, 'locked')
    return 0
  }
  if (!everlitTrialProgress(p, 'race_' + key)) {
    everlitTrialMessage(p, 'done')
    return 0
  }
  var data = p.server.persistentData
  var prefix = 'everlit_race_' + global.everlitAccountId(p) + '_'
  data.putString(prefix + 'route', key)
  data.putLong(prefix + 'start', now)
  data.putInt(prefix + 'next', 1)
  everlitTrialMessage(p, 'start', route[0])
  return 1
}

global.everlitTrialTravel = function (event) {
  var p = event.getEntity()
  if (p.level.isClientSide()) return
  var data = p.server.persistentData
  var prefix = 'everlit_race_' + global.everlitAccountId(p) + '_'
  var key = String(data.getString(prefix + 'route'))
  var route = EVERLIT_TRIAL_ROUTES[key]
  if (!route) return
  var elapsed = Date.now() - data.getLong(prefix + 'start')
  if (elapsed < 0 || elapsed > route[0] * 1000 || !everlitTrialEligible(p)) {
    data.remove(prefix + 'route')
    everlitTrialMessage(p, 'late')
    return
  }
  var next = data.getInt(prefix + 'next')
  if (String(event.getTo().location()) !== route[next]) return
  if (next < route.length - 1) {
    data.putInt(prefix + 'next', next + 1)
    everlitTrialMessage(p, 'progress', next)
    return
  }
  var finish = everlitTrialProgress(p, 'race_' + key)
  data.remove(prefix + 'route')
  if (finish) finish()
}

ServerEvents.commandRegistry(function (event) {
  var c = event.commands
  var root = c.literal('everlit_race').executes(function (ctx) {
    everlitTrialMessage(ctx.getSource().getPlayerOrException(), 'help')
    return 1
  })
  Object.keys(EVERLIT_TRIAL_ROUTES).forEach(function (key) {
    root.then(c.literal(key).executes(function (ctx) {
      return everlitTrialStart(ctx.getSource().getPlayerOrException(), key, Date.now())
    }))
  })
  event.register(root)
})

global.everlitTrialEligible = everlitTrialEligible
global.everlitTrialProgress = everlitTrialProgress
