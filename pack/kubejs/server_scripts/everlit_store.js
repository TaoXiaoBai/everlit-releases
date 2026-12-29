// 世界存档里的长记录。NBT 的一条字符串最多 65,535 字节，超过以后写盘时会变成空串，重启后就像从来没有过。
// 这里把长文本切成几片存，读的时候拼回来核对长度。两万字以内仍是一条，和以前的写法一样，旧档直接能读。
// 一个字最多占三个字节，每片两万字，怎么写都不会超。
//
// 一条长记录有：key（第一片）、key.1 key.2 …（后面的片）、key.parts（共几片）、key.size（共多少字）。
var EVERLIT_STORE_PART = 20000

// 缺了什么。空串是完好或从没存过。少了第一片、少了片数或字数、少了中间一片，都不能当成没存过。
function everlitStoreFault(data, key) {
  var parts = data.getInt(key + '.parts')
  var first = data.contains(key)
  if (!parts) {
    if (data.contains(key + '.size') || data.contains(key + '.1')) return '少了片数'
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
  var rank = function (name) { return name == key ? 0 : Number(name.substring(key.length + 1)) || 1e9 }
  return out.sort(function (a, b) { return rank(a) - rank(b) })
}

function everlitStoreCopy(data, from, to) {
  if (Number(data.getTagType(from)) == 8) data.putString(to, String(data.getString(from)))
  else data.putInt(to, data.getInt(from))
}

// 坏掉的记录整份挪到旁边，一片不少，连片号一起。返回挪去的名字，挪过几次就有几份，互不覆盖。
function everlitStoreAside(data, key) {
  var name = key + '_broken'
  for (var n = 2; everlitStoreKeys(data, name).length; n++) name = key + '_broken' + n
  everlitStoreKeys(data, key).forEach(function (old) {
    everlitStoreCopy(data, old, name + old.substring(key.length))
    data.remove(old)
  })
  return name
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
  // 原来那份要是坏的，先整份挪开再写，不会不声不响盖掉。
  write: function (server, key, value) {
    var data = server.persistentData
    var text = String(value)
    if (everlitStoreFault(data, key)) console.error('[everlit] ' + key + ' 读不全，写新的以前把残片挪到了 ' + everlitStoreAside(data, key))
    global.everlitStore.remove(server, key)
    if (!text.length) return
    data.putString(key, text.substring(0, EVERLIT_STORE_PART))
    if (text.length <= EVERLIT_STORE_PART) return
    var parts = Math.ceil(text.length / EVERLIT_STORE_PART)
    for (var i = 1; i < parts; i++) data.putString(key + '.' + i, text.substring(i * EVERLIT_STORE_PART, (i + 1) * EVERLIT_STORE_PART))
    data.putInt(key + '.parts', parts)
    data.putInt(key + '.size', text.length)
  },
  remove: function (server, key) {
    var data = server.persistentData
    var parts = data.getInt(key + '.parts')
    for (var i = 1; i < parts; i++) data.remove(key + '.' + i)
    data.remove(key + '.parts')
    data.remove(key + '.size')
    data.remove(key)
  },
  aside: function (server, key) { return everlitStoreAside(server.persistentData, key) },
  // 还读得到的几段。连着的片拼在一起，缺片的地方断开。
  shards: function (server, key) {
    var data = server.persistentData
    var out = []
    var last = -2
    everlitStoreKeys(data, key).forEach(function (name) {
      var at = name == key ? 0 : Number(name.substring(key.length + 1))
      if (Number(data.getTagType(name)) != 8 || !(at >= 0)) return
      if (at == last + 1) out[out.length - 1] += String(data.getString(name))
      else out.push(String(data.getString(name)))
      last = at
    })
    return out
  }
}
