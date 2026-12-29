// 世界存档里的长记录。NBT 的一条字符串最多 65,535 字节，超过以后写盘时会变成空串，重启后就像从来没有过。
// 这里把长文本切成几片存，读的时候拼回来核对长度。两万字以内仍是一条，和以前的写法一样，旧档直接能读。
// 一个字最多占三个字节，每片两万字，怎么写都不会超。
//
// 一条长记录有：key（第一片）、key.1 key.2 …（后面的片）、key.parts（共几片）、key.size（共多少字）。
var EVERLIT_STORE_PART = 20000

// 每条记录名下带编号的片，最大到几号。开服后第一次读写时把所有键过一遍，以后只查这份名单，不再翻别人的记录。
// 残片只会从磁盘上读进来，这里自己写的、删的都对得上数，所以过一遍就够。
var EVERLIT_STORE_TAILS = null

function everlitStoreTail(data, key) {
  if (EVERLIT_STORE_TAILS == null || EVERLIT_STORE_TAILS.data !== data) {
    var last = {}
    var keys = data.getAllKeys().iterator()
    while (keys.hasNext()) {
      var hit = /^(.+)\.(\d+)$/.exec(String(keys.next()))
      if (hit) last[hit[1]] = Math.max(last[hit[1]] || 0, Number(hit[2]))
    }
    EVERLIT_STORE_TAILS = {data: data, last: last}
  }
  return EVERLIT_STORE_TAILS.last[key] || 0
}

// 缺了什么。空串是完好或从没存过。少了第一片、少了片数或字数、少了中间一片、只剩后面几片，都不能当成没存过。
function everlitStoreFault(data, key) {
  var parts = data.getInt(key + '.parts')
  var first = data.contains(key)
  if (!parts) {
    if (data.contains(key + '.size') || data.contains(key + '.1') || everlitStoreTail(data, key)) return '少了片数'
    return first && !String(data.getString(key)).length ? '有记录但内容是空的' : ''
  }
  if (!first) return '少了第 1 片'
  if (!data.contains(key + '.size')) return '少了字数'
  var size = String(data.getString(key)).length
  for (var i = 1; i < parts; i++) {
    if (!data.contains(key + '.' + i)) return '少了第 ' + (i + 1) + ' 片'
    size += String(data.getString(key + '.' + i)).length
  }
  return size == data.getInt(key + '.size') ? '' : '字数不对，' + size + '/' + data.getInt(key + '.size')
}

// 这条记录名下的所有键，按片的顺序排好
function everlitStoreKeys(data, key) {
  var out = []
  var keys = data.getAllKeys().iterator()
  while (keys.hasNext()) {
    var name = String(keys.next())
    if (name == key || name.indexOf(key + '.') == 0) out.push(name)
  }
  return out.sort(function (a, b) { return everlitStoreRank(key, a) - everlitStoreRank(key, b) })
}

// 第几片。片数和字数排在最后
function everlitStoreRank(key, name) {
  return name == key ? 0 : Number(name.substring(key.length + 1)) || 1e9
}

function everlitStoreCopy(data, from, to) {
  if (Number(data.getTagType(from)) == 8) data.putString(to, String(data.getString(from)))
  else data.putInt(to, data.getInt(from))
}

// 坏掉的记录整份挪到旁边，一片不少，连片号一起。返回挪去的名字，挪过几次就有几份，互不覆盖。
// 给了 from，就只挪这一号往后的片，前面好的不动。
function everlitStoreAside(data, key, from) {
  var name = key + '_broken'
  for (var n = 2; everlitStoreKeys(data, name).length; n++) name = key + '_broken' + n
  everlitStoreKeys(data, key).forEach(function (old) {
    var at = everlitStoreRank(key, old)
    if (from && (at < from || at == 1e9)) return
    everlitStoreCopy(data, old, name + old.substring(key.length))
    data.remove(old)
  })
  everlitStoreTail(data, key)
  delete EVERLIT_STORE_TAILS.last[key]
  return name
}

// 动笔以前先看一眼。记录是坏的，整份挪开；记录是好的，后面却多出几片，只把多出来的挪开。都不会不声不响盖掉。
function everlitStoreClear(data, key) {
  var parts = data.getInt(key + '.parts')
  var fault = everlitStoreFault(data, key)
  if (fault) console.error('[everlit] ' + key + ' 读不全，写新的以前把残片挪到了 ' + everlitStoreAside(data, key))
  else if (parts && everlitStoreTail(data, key) >= parts) console.error('[everlit] ' + key + ' 后面多出几片，挪到了 ' + everlitStoreAside(data, key, parts))
  for (var i = 1; i < parts; i++) data.remove(key + '.' + i)
  data.remove(key + '.parts')
  data.remove(key + '.size')
  data.remove(key)
  everlitStoreTail(data, key)
  delete EVERLIT_STORE_TAILS.last[key]
}

global.everlitStore = {
  // 没存过返回空串。存过却读不全就报错，由调用的地方决定怎么办，不当成没存过。
  read: function (server, key) {
    var data = server.persistentData
    var fault = everlitStoreFault(data, key)
    if (fault) throw Error(key + ' ' + fault)
    var text = String(data.getString(key))
    for (var i = 1; i < data.getInt(key + '.parts'); i++) text += String(data.getString(key + '.' + i))
    return text
  },
  write: function (server, key, value) {
    var data = server.persistentData
    var text = String(value)
    everlitStoreClear(data, key)
    if (!text.length) return
    data.putString(key, text.substring(0, EVERLIT_STORE_PART))
    if (text.length <= EVERLIT_STORE_PART) return
    var parts = Math.ceil(text.length / EVERLIT_STORE_PART)
    for (var i = 1; i < parts; i++) data.putString(key + '.' + i, text.substring(i * EVERLIT_STORE_PART, (i + 1) * EVERLIT_STORE_PART))
    data.putInt(key + '.parts', parts)
    data.putInt(key + '.size', text.length)
  },
  remove: function (server, key) { everlitStoreClear(server.persistentData, key) },
  aside: function (server, key) { return everlitStoreAside(server.persistentData, key) },
  // 还读得到的几段。前后都写满、片号也挨着，才拼在一起。空片、截短的片和缺片都是断口，两边不能接上，不然会拼出从没有过的东西。
  shards: function (server, key) {
    var data = server.persistentData
    var size = data.getInt(key + '.size')
    var parts = data.getInt(key + '.parts') || Math.ceil(size / EVERLIT_STORE_PART)
    var pieces = everlitStoreKeys(data, key).filter(function (name) { return everlitStoreRank(key, name) < 1e9 && Number(data.getTagType(name)) == 8 })
    var out = []
    var last = -2
    pieces.forEach(function (name, i) {
      var at = everlitStoreRank(key, name)
      var text = String(data.getString(name))
      var whole = text.length == EVERLIT_STORE_PART
      // 收尾的一片本来就不满。知道总字数就按总字数核对，不知道就信它是最后一片
      if (parts && size && at == parts - 1) whole = text.length == size - at * EVERLIT_STORE_PART
      else if (i == pieces.length - 1 && (at >= parts || at == parts - 1)) whole = text.length > 0
      if (whole && at == last + 1 && at != parts) out[out.length - 1] += text
      else if (text.length) out.push(text)
      last = whole ? at : -2
    })
    return out
  }
}
