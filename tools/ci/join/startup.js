// 真客户端连独立服务器的测试，只在测试机的临时目录里用，由 tools/ci/join/run.sh 装进客户端。
// 一步一步走：连上、不是管理员时选不了难度、控制台给了权限以后选旅人档、右击点灯、远程交差、去旧城开箱、退出再连一次。
// 每一条记一行 [everlit-join] ok 或 bad，report.py 按清单核对，少一条也算不过。

var EVERLIT_JOIN = { step: 'title', since: Date.now(), start: 0, round: 1, opening: false, sent: false, frames: 0, shot: '' }
var EVERLIT_JOIN_BOOK = 'dev.ftb.mods.ftbquests.client.ClientQuestFile'

function everlitJoinMc() { return Java.loadClass('net.minecraft.client.Minecraft').getInstance() }

function everlitJoinCheck(name, ok, detail) {
  console.info('[everlit-join] ' + (ok ? 'ok ' : 'bad ') + name + ' | ' + (detail == null ? '' : detail))
}

function everlitJoinStep(name) {
  EVERLIT_JOIN.step = name
  EVERLIT_JOIN.since = Date.now()
  EVERLIT_JOIN.sent = false
  EVERLIT_JOIN.frames = 0
  console.info('[everlit-join] step ' + EVERLIT_JOIN.round + ' ' + name)
}

// 向服务端的测试脚本问话，回话由 client.js 放进 global.everlitJoinReply。
function everlitJoinAsk(mc, what) {
  global.everlitJoinReply = false
  mc.player.connection.sendCommand('everlit_ci ' + what)
}

// 切维度时坐标可能先到，随后才撤掉“加载地形中”。等玩家、钟和客户端画面都到位。
function everlitJoinReady(mc, dim) {
  return mc.level != null && String(mc.level.dimension) == dim && mc.player != null && mc.player.isAlive() &&
    mc.screen == null && mc.getOverlay() == null
}

function everlitJoinAtBell(mc, dim, bell) {
  if (!bell || !everlitJoinReady(mc, dim)) return false
  var p = mc.player
  return Math.abs(p.blockX - bell.x) <= 1 && Math.abs(p.blockZ - bell.z) <= 1 &&
    p.blockY >= bell.y - 2 && p.blockY <= bell.y + 1 && String(mc.level.getBlock(bell.x, bell.y, bell.z).id) == 'minecraft:bell'
}

// 蹲下，主手拿着指南针右击一口钟。
function everlitJoinBell(mc, at) {
  var Pos = Java.loadClass('net.minecraft.core.BlockPos')
  var Vec = Java.loadClass('net.minecraft.world.phys.Vec3')
  var Hit = Java.loadClass('net.minecraft.world.phys.BlockHitResult')
  var Command = Java.loadClass('net.minecraft.network.protocol.game.ServerboundPlayerCommandPacket')
  var Action = Java.loadClass('net.minecraft.network.protocol.game.ServerboundPlayerCommandPacket$Action')
  if (at.home) EVERLIT_JOIN.home = at
  mc.player.connection.send(new Command(mc.player, Action.PRESS_SHIFT_KEY))
  mc.gameMode.useItemOn(mc.player, Java.loadClass('net.minecraft.world.InteractionHand').MAIN_HAND,
    new Hit(new Vec(at.x + 0.5, at.y + 0.5, at.z + 0.5), Java.loadClass('net.minecraft.core.Direction').UP, new Pos(at.x, at.y, at.z), false))
}

// 站着空手点一下方块。先松开潜行，等一会儿服务器才知道。
function everlitJoinUse(mc, at) {
  var Pos = Java.loadClass('net.minecraft.core.BlockPos')
  var Vec = Java.loadClass('net.minecraft.world.phys.Vec3')
  var Hit = Java.loadClass('net.minecraft.world.phys.BlockHitResult')
  mc.gameMode.useItemOn(mc.player, Java.loadClass('net.minecraft.world.InteractionHand').MAIN_HAND,
    new Hit(new Vec(at.x + 0.1, at.y + 0.5, at.z + 0.5), Java.loadClass('net.minecraft.core.Direction').WEST, new Pos(at.x, at.y, at.z), false))
}

function everlitJoinStand(mc) {
  var Command = Java.loadClass('net.minecraft.network.protocol.game.ServerboundPlayerCommandPacket')
  var Action = Java.loadClass('net.minecraft.network.protocol.game.ServerboundPlayerCommandPacket$Action')
  mc.player.connection.send(new Command(mc.player, Action.RELEASE_SHIFT_KEY))
}

// 身边四格内那个有名字的村民
function everlitJoinPerson(mc) {
  var folk = mc.level.getEntitiesOfClass(Java.loadClass('net.minecraft.world.entity.npc.Villager'), mc.player.getBoundingBox().inflate(4))
  for (var i = 0; i < folk.size(); i++) if (folk.get(i).hasCustomName()) return folk.get(i)
  return null
}

function everlitJoinTalk(mc, who) {
  mc.gameMode.interact(mc.player, who, Java.loadClass('net.minecraft.world.InteractionHand').MAIN_HAND)
}

function everlitJoinConnect(mc) {
  var Connect = Java.loadClass('net.minecraft.client.gui.screens.ConnectScreen')
  var Address = Java.loadClass('net.minecraft.client.multiplayer.resolver.ServerAddress')
  var Data = Java.loadClass('net.minecraft.client.multiplayer.ServerData')
  EVERLIT_JOIN.start = Date.now()
  EVERLIT_JOIN.opening = false
  Connect.startConnecting(mc.screen, mc, Address.parseString('127.0.0.1:25565'), new Data('Everlit', '127.0.0.1:25565', false), false)
}

function everlitJoinTask(code) {
  var file = Java.loadClass(EVERLIT_JOIN_BOOK).INSTANCE
  var quest = file.getQuest(file.getID(code))
  return {file: file, quest: quest, task: new (Java.loadClass('java.util.ArrayList'))(quest.getTasks()).get(0)}
}

function everlitJoinTick(mc) {
  var state = EVERLIT_JOIN
  var name = mc.screen == null ? '' : String(mc.screen.getClass().getName())
  var waited = Date.now() - state.since
  if (state.step == 'done') return
  if (waited > 240000) throw Error('timeout')
  // 查完以后 run.sh 会把整个客户端冻住一分钟，看服务器多久认定它离线。醒来、掉线或等太久都收工，结果由 report.py 从服务器日志里判。
  if (state.step == 'freeze') {
    var clock = Date.now()
    var woke = clock - state.beat > 30000
    state.beat = clock
    if (!woke && waited < 120000 && name != 'net.minecraft.client.gui.screens.DisconnectedScreen') return
    everlitJoinStep('done')
    return mc.stop()
  }
  if (name == 'net.minecraft.client.gui.screens.DisconnectedScreen') throw Error('disconnected ' + mc.screen.getNarrationMessage().getString())
  if (mc.player != null && global.everlitOpeningPhase() == 'play') state.opening = true

  if (state.step == 'title') {
    if (name.indexOf('TitleScreen') < 0 || mc.getOverlay() != null || waited < 2000) return
    everlitJoinConnect(mc)
    return everlitJoinStep('connect')
  }
  if (state.step == 'connect') {
    if (mc.player == null || mc.level == null || mc.screen != null) return
    everlitJoinCheck('第 ' + state.round + ' 次连上', !mc.hasSingleplayerServer(), (Date.now() - state.start) + ' 毫秒')
    return everlitJoinStep('settle')
  }
  if (state.step == 'settle') {
    if (!Java.loadClass('dev.emi.emi.runtime.EmiReloadManager').isLoaded() || global.everlitOpeningPhase() != 'none' || waited < 12000) return
    var book = Java.loadClass(EVERLIT_JOIN_BOOK).INSTANCE
    var chapters = book == null ? 0 : Number(book.getAllChapters().size())
    everlitJoinCheck('第 ' + state.round + ' 次收到任务书', chapters == global.everlitJoinChapters, chapters + ' 页')
    everlitJoinCheck('第 ' + state.round + ' 次没有弹出难度选择', global.everlitTierView() == null, '')
    if (state.round == 1) {
      everlitJoinCheck('首次进服放了片头', state.opening, '')
      return everlitJoinStep('guest')
    }
    everlitJoinCheck('重连不再放片头', !state.opening, '')
    return everlitJoinStep('again')
  }
  if (state.step == 'guest') {
    if (!state.sent) {
      state.sent = true
      mc.player.connection.sendCommand('everlit_tier')
      return
    }
    if (waited < 4000) return
    everlitJoinCheck('不是管理员打不开难度选择', global.everlitTierView() == null, '')
    // run.sh 看到这一步的记录，才从服务器控制台给管理权限
    return everlitJoinStep('op')
  }
  if (state.step == 'op') {
    if (!mc.player.hasPermissions(2)) return
    if (!state.sent) {
      state.sent = true
      mc.player.connection.sendCommand('everlit_tier')
      return
    }
    var view = global.everlitTierView()
    if (view == null || view.frames < 6) return
    everlitJoinCheck('管理员用指令打开难度选择', view.page == 'pick' && !view.single, '')
    state.shot = 'join-tier-pick'
    return everlitJoinStep('traveler')
  }
  if (state.step == 'traveler') {
    if (state.shot) return
    var page = global.everlitTierView()
    if (page == null) throw Error('tier screen closed')
    if (page.page == 'pick') return page.buttons.traveler.onPress()
    if (++state.frames < 12) return
    if (state.frames == 12) {
      state.shot = 'join-tier-traveler'
      return
    }
    page.buttons.go.onPress()
    return everlitJoinStep('locked')
  }
  if (state.step == 'locked') {
    if (waited < 3000) return
    if (!state.sent) {
      state.sent = true
      return everlitJoinAsk(mc, 'state')
    }
    if (!global.everlitJoinReply) return
    everlitJoinCheck('服务器锁定旅人档', global.everlitJoinReply.tier == 'traveler' && global.everlitTierView() == null, JSON.stringify(global.everlitJoinReply))
    state.beforeLight = global.everlitJoinReply.played
    everlitJoinAsk(mc, 'tower')
    return everlitJoinStep('tower')
  }
  if (state.step == 'tower') {
    var at = global.everlitJoinReply
    if (!at || waited < 3000) return
    if (!state.sent) {
      state.sent = true
      var Pos = Java.loadClass('net.minecraft.core.BlockPos')
      var Vec = Java.loadClass('net.minecraft.world.phys.Vec3')
      var Hit = Java.loadClass('net.minecraft.world.phys.BlockHitResult')
      var Side = Java.loadClass('net.minecraft.core.Direction')
      var Hand = Java.loadClass('net.minecraft.world.InteractionHand')
      state.core = at
      console.info('[everlit-join] core ' + JSON.stringify(at) + ' client=' + mc.level.getBlockState(new Pos(at.x, at.y, at.z)))
      mc.gameMode.useItemOn(mc.player, Hand.MAIN_HAND, new Hit(new Vec(at.x + 0.5, at.y + 0.5, at.z + 1), Side.SOUTH, new Pos(at.x, at.y, at.z), false))
      return
    }
    if (waited < 6000) return
    everlitJoinAsk(mc, 'state')
    return everlitJoinStep('lit')
  }
  if (state.step == 'lit') {
    if (!global.everlitJoinReply) return
    everlitJoinCheck('隔着网络右击点亮灯塔', global.everlitJoinReply.lit == 1 && global.everlitJoinReply.award, JSON.stringify(global.everlitJoinReply))
    state.afterLight = global.everlitJoinReply.played
    everlitJoinAsk(mc, 'tribute')
    return everlitJoinStep('credit')
  }
  if (state.step == 'credit') {
    if (!global.everlitJoinReply) return
    var row = everlitJoinTask(global.everlitJoinReply.quest)
    var progress = Number(row.file.selfTeamData.getProgress(row.task))
    if (progress == 0 && waited < 20000) return
    everlitJoinCheck('旅人档的一半同步到客户端', progress == 8, progress + '/16')
    state.quest = global.everlitJoinReply.quest
    new (Java.loadClass('dev.ftb.mods.ftbquests.net.SubmitTaskMessage'))(row.task.id).sendToServer()
    return everlitJoinStep('submit')
  }
  if (state.step == 'submit') {
    var now = everlitJoinTask(state.quest)
    if (!now.file.selfTeamData.isCompleted(now.quest) && waited < 20000) return
    everlitJoinCheck('再交八个就完成', now.file.selfTeamData.isCompleted(now.quest), '背包还剩 ' + mc.player.getInventory().countItem(Item.of('everlit:kindling_artisan_t1').getItem()))
    everlitJoinAsk(mc, 'bell')
    return everlitJoinStep('board')
  }
  // 坐末班车去旧城，再坐回来。两次都是隔着网络蹲下右击钟。
  if (state.step == 'board' || state.step == 'return') {
    var bell = global.everlitJoinReply
    if (!bell || state.shot || waited < 3000) return
    if (state.step == 'return' && !everlitJoinAtBell(mc, 'lostcities:lostcity', bell)) return
    if (state.step == 'return' && !state.boxed) {
      everlitJoinStand(mc)
      everlitJoinAsk(mc, 'box')
      return everlitJoinStep('box')
    }
    everlitJoinBell(mc, bell)
    return everlitJoinStep(state.step == 'board' ? 'oldtown' : 'back')
  }
  // 上面压着石头的箱子点三下打不开，再让漏斗在底下把它抽空，都不能算开过。
  if (state.step == 'box') {
    var box = global.everlitJoinReply
    if (!box || waited < 3000 + state.frames * 1000) return
    if (state.frames < 3) {
      state.frames++
      return everlitJoinUse(mc, box)
    }
    state.shut = mc.screen == null && box.box && !box.looted && box.opened == 0 && box.notes == 0
    everlitJoinAsk(mc, 'drain')
    return everlitJoinStep('drain')
  }
  if (state.step == 'drain') {
    if (!global.everlitJoinReply || waited < 3000) return
    if (!state.sent) {
      state.sent = true
      return everlitJoinAsk(mc, 'notes')
    }
    state.blocked = state.shut && global.everlitJoinReply.box && global.everlitJoinReply.looted && global.everlitJoinReply.opened == 0 && global.everlitJoinReply.notes == 0
    state.boxes = 0
    everlitJoinAsk(mc, 'fresh')
    return everlitJoinStep('open')
  }
  // 换上没人动过的，亲手打开六只，每一只都要看到箱子界面。
  if (state.step == 'open') {
    var fresh = global.everlitJoinReply
    if (!fresh || waited < 1500) return
    if (state.frames == 0) {
      state.frames = 1
      // 新箱子带着战利品表，服务端的进度应当恰好对应上一只。第一、三、六只才出字条。
      state.blocked = state.blocked && fresh.box && !fresh.looted && fresh.opened == state.boxes &&
        fresh.notes == [0, 1, 1, 2, 2, 2][state.boxes]
      return everlitJoinUse(mc, fresh)
    }
    if (name.indexOf('ContainerScreen') >= 0 && !state.sent) {
      var Close = Java.loadClass('net.minecraft.network.protocol.game.ServerboundContainerClosePacket')
      mc.player.connection.send(new Close(mc.player.containerMenu.containerId))
      mc.setScreen(null)
      if (++state.boxes < 6) {
        everlitJoinAsk(mc, 'fresh')
        return everlitJoinStep('open')
      }
      state.sent = true
      return everlitJoinAsk(mc, 'notes')
    }
    if (!state.sent && waited < 12000) return
    everlitJoinCheck('堵住和抽空的箱子不算，亲手打开六只出三张字条', state.blocked && fresh.box && fresh.looted && state.boxes == 6 && fresh.opened == 6 && fresh.notes == 3,
      '不该算的没算 ' + state.blocked + '，看到箱子界面 ' + state.boxes + ' 次，' + JSON.stringify(fresh))
    if (fresh.notes != 3) throw Error('no notes')
    everlitJoinAsk(mc, 'power')
    return everlitJoinStep('power')
  }
  if (state.step == 'power') {
    if (!global.everlitJoinReply) return
    console.info('[everlit-join] power ' + JSON.stringify(global.everlitJoinReply))
    state.prepared = global.everlitJoinReply.charge > 0
    state.helped = state.eager = 0
    everlitJoinAsk(mc, 'visit')
    return everlitJoinStep('visit')
  }
  // 到楼里等人出现，先空口说一次，再照他要的办。没办就肯走的不对。
  if (state.step == 'visit') {
    if (!global.everlitJoinReply || waited < 3000) return
    var who = everlitJoinPerson(mc)
    if (who == null && waited < 40000) return
    if (who == null) throw Error('nobody ' + JSON.stringify(global.everlitJoinReply))
    everlitJoinTalk(mc, who)
    state.tries = 0
    return everlitJoinStep('ask')
  }
  if (state.step == 'ask') {
    if (waited < 1500) return
    everlitJoinAsk(mc, 'prep')
    return everlitJoinStep('talk')
  }
  if (state.step == 'talk') {
    var need = global.everlitJoinReply
    if (!need || waited < 1500) return
    if (need.done) {
      console.info('[everlit-join] helped ' + need.k + ' ' + state.tries)
      if (state.tries == 0) state.eager++
      state.prepared = state.prepared && need.k == ['meal', 'stairs', 'call'][state.helped] &&
        (need.k != 'meal' || need.fed == 3)
      state.helped++
      everlitJoinAsk(mc, need.more ? 'visit' : 'gather')
      return everlitJoinStep(need.more ? 'visit' : 'gather')
    }
    if (++state.tries > 6) throw Error('will not go ' + JSON.stringify(need))
    var again = everlitJoinPerson(mc)
    if (again != null) everlitJoinTalk(mc, again)
    return everlitJoinStep('ask')
  }
  // 回月台等几秒，看三个人自己坐过来
  if (state.step == 'gather') {
    if (!global.everlitJoinReply || waited < 8000) return
    everlitJoinCheck('三个人各按要求办妥才肯走', state.prepared && state.helped == 3 && state.eager == 0,
      '充电、求助顺序和三份饭 ' + state.prepared + '，办妥 ' + state.helped + ' 个，没办就走的 ' + state.eager + ' 个')
    state.boxed = true
    everlitJoinAsk(mc, 'platform')
    return everlitJoinStep('return')
  }
  if (state.step == 'oldtown' || state.step == 'back') {
    var want = state.step == 'oldtown'
    var dim = want ? 'lostcities:lostcity' : 'minecraft:overworld'
    if (waited < 8000) return
    if (want && !state.sent && waited < 150000 && everlitJoinReady(mc, dim)) {
      state.sent = true
      return everlitJoinAsk(mc, 'platform')
    }
    var target = want ? state.sent && global.everlitJoinReply : state.home
    var ready = everlitJoinAtBell(mc, dim, target)
    if (!ready && waited < 150000) return
    var where = mc.player == null || mc.level == null ? '玩家或世界未就绪' :
      String(mc.level.dimension) + ' ' + mc.player.blockX + ' ' + mc.player.blockY + ' ' + mc.player.blockZ
    everlitJoinCheck(want ? '坐末班车到旧城' : '从月台回到原来的钟', ready, waited + ' 毫秒，' + where)
    if (!ready) {
      everlitJoinStep('done')
      return mc.stop()
    }
    if (want) {
      state.shot = 'join-oldtown'
      return everlitJoinStep('return')
    }
    everlitJoinAsk(mc, 'crew')
    return everlitJoinStep('crew')
  }
  if (state.step == 'crew') {
    var crew = global.everlitJoinReply
    if (!crew) return
    var checked = Array.isArray(crew.passengers) && crew.passengers.length == 3 && crew.passengers.every(function (one) {
      return one && one.distinct && one.found && one.alive && one.home && one.landedNear &&
        Array.isArray(one.offset) && one.offset.length == 3 && one.offset.every(function (n) { return typeof n == 'number' && isFinite(n) })
    }) && crew.passengers.map(function (one) { return one.kind }).sort().join() == 'call,meal,stairs'
    everlitJoinCheck('月台通了电，三个人跟末班车到家', checked && crew.folk == 3 && crew.runs == 1 &&
      crew.notes == 0 && crew.power && crew.last && !crew.ticket, JSON.stringify(crew))
    var seats = crew.placed.filter(function (at) { return at.seat }).map(function (at) { return at.up }).sort()
    var rooms = crew.placed.filter(function (at) { return !at.seat })
    everlitJoinCheck('楼里和月台的三个人都站在实处', seats.join() == '0,0.0625,0.1875' && rooms.length >= 3 && rooms.some(function (at) { return at.up == 0.0625 }) &&
      crew.placed.every(function (at) { return at.clear && at.stands }), JSON.stringify(crew.placed))
    everlitJoinCheck('钟边顶太矮，玩家落得下，三个人换到站得直的地方', crew.low && crew.landed.length == 3 &&
      crew.landed.every(function (at) { return at.clear && at.beside && at.tall > 1.9 }), JSON.stringify(crew.landed))
    global.everlitJoinLeave = true
    state.round = 2
    return everlitJoinStep('title')
  }
  if (state.step == 'again') {
    if (!state.sent) {
      state.sent = true
      mc.player.connection.sendCommand('everlit_tier')
      return everlitJoinAsk(mc, 'state')
    }
    if (!global.everlitJoinReply || waited < 5000) return
    var kept = everlitJoinTask(state.quest)
    everlitJoinCheck('重连后档位、灯塔和交差都在', global.everlitJoinReply.tier == 'traveler' && global.everlitJoinReply.lit == 1 &&
      kept.file.selfTeamData.isCompleted(kept.quest), JSON.stringify(global.everlitJoinReply))
    everlitJoinCheck('锁定后打不开难度选择', global.everlitTierView() == null, '')
    state.early = global.everlitJoinReply.race
    everlitJoinAsk(mc, 'light')
    return everlitJoinStep('race')
  }
  // 上一次在线时点的灯，前置任务现在才补完。上榜的要是点灯那一刻的时间，不是现在的。
  if (state.step == 'race') {
    if (!global.everlitJoinReply || waited < 9000) return
    if (!state.sent) {
      state.sent = true
      return everlitJoinAsk(mc, 'state')
    }
    var row = global.everlitJoinReply
    var inWindow = typeof state.beforeLight == 'number' && typeof state.afterLight == 'number' &&
      row.race >= state.beforeLight && row.race <= state.afterLight
    everlitJoinCheck('先点灯后补前置，榜上是点灯那一刻', state.early == -1 && row.race > 0 && row.race < row.played - 15000 && inWindow,
      '点灯区间 ' + state.beforeLight + '–' + state.afterLight + '，补完前 ' + state.early + '，榜上 ' + row.race + '，现在 ' + row.played + ' 毫秒')
    state.beat = Date.now()
    console.info('[everlit-join] complete')
    return everlitJoinStep('freeze')
  }
}

ForgeEvents.onEvent('net.minecraftforge.event.TickEvent$ClientTickEvent', function (event) {
  if (String(event.phase) != 'END' || EVERLIT_JOIN.step == 'done') return
  var mc = everlitJoinMc()
  try {
    everlitJoinTick(mc)
  } catch (error) {
    everlitJoinCheck('走到底', false, EVERLIT_JOIN.round + ' ' + EVERLIT_JOIN.step + ' ' + error)
    EVERLIT_JOIN.step = 'done'
    mc.stop()
  }
})

ForgeEvents.onEvent('net.minecraftforge.event.TickEvent$RenderTickEvent', function (event) {
  if (String(event.phase) != 'END' || !EVERLIT_JOIN.shot) return
  if (EVERLIT_JOIN.shot == 'join-oldtown') {
    if (!everlitJoinAtBell(everlitJoinMc(), 'lostcities:lostcity', global.everlitJoinReply)) {
      EVERLIT_JOIN.frames = 0
      return
    }
    if (++EVERLIT_JOIN.frames < 3) return
  }
  Java.loadClass('net.minecraft.client.Screenshot').grab('.', EVERLIT_JOIN.shot + '.png', everlitJoinMc().getMainRenderTarget(), function (text) {})
  EVERLIT_JOIN.shot = ''
})
