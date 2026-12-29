// 世界存档里的长记录。NBT 的一条字符串最多 65,535 字节，超过以后写盘时会变成空串，重启后就像从来没有过。
// 这里把长文本切成几片存，读的时候拼回来核对长度。两万字以内仍是一条，和以前的写法一样，旧档直接能读。
// 一个字最多占三个字节，每片两万字，怎么写都不会超。
var EVERLIT_STORE_PART = 20000

function everlitStoreDrop(data, key) {
  var parts = data.getInt(key + '.parts')
  for (var i = 1; i < parts; i++) data.remove(key + '.' + i)
  data.remove(key + '.parts')
  data.remove(key + '.size')
}

global.everlitStore = {
  // 没存过返回空串。存过却读不全就报错，由调用的地方决定怎么办，不当成没存过。
  read: function (server, key) {
    var data = server.persistentData
    if (!data.contains(key)) return ''
    var parts = data.getInt(key + '.parts')
    var text = String(data.getString(key))
    for (var i = 1; i < parts; i++) text += String(data.getString(key + '.' + i))
    if (!text.length) throw Error(key + ' 有记录但内容是空的')
    if (parts && text.length != data.getInt(key + '.size')) throw Error(key + ' 少了一截，' + text.length + '/' + data.getInt(key + '.size'))
    return text
  },
  write: function (server, key, value) {
    var data = server.persistentData
    var text = String(value)
    everlitStoreDrop(data, key)
    if (!text.length) return data.remove(key)
    data.putString(key, text.substring(0, EVERLIT_STORE_PART))
    if (text.length <= EVERLIT_STORE_PART) return
    var parts = Math.ceil(text.length / EVERLIT_STORE_PART)
    for (var i = 1; i < parts; i++) data.putString(key + '.' + i, text.substring(i * EVERLIT_STORE_PART, (i + 1) * EVERLIT_STORE_PART))
    data.putInt(key + '.parts', parts)
    data.putInt(key + '.size', text.length)
  },
  remove: function (server, key) {
    everlitStoreDrop(server.persistentData, key)
    server.persistentData.remove(key)
  }
}
