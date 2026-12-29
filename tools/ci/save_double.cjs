// 世界存档的替身。写盘按 NBT 的真规矩：一条字符串超过 65,535 字节就写成空串，重启后读到的也是空串。
// 字节数按 Java 的 writeUTF 算：ASCII 一个字节，常用汉字三个，代理对的两半各三个。
const bytes = text => { let n = 0; for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); n += c > 0 && c < 0x80 ? 1 : c < 0x800 ? 2 : 3 } return n }
function bank(start = {}) {
  let data = new Map(Object.entries(start))
  const number = k => typeof data.get(k) === 'number' ? data.get(k) : 0
  const put = (k, v) => { data.set(k, v) }
  return {
    contains: k => data.has(k), getTagType: k => !data.has(k) ? 0 : typeof data.get(k) === 'string' ? 8 : 3, remove: k => { data.delete(k) },
    getString: k => typeof data.get(k) === 'string' ? data.get(k) : '', putString: (k, v) => put(k, String(v)),
    getInt: number, putInt: put, getLong: number, putLong: put, getBoolean: k => !!data.get(k), putBoolean: put,
    listed: 0,
    getAllKeys() { this.listed++; const keys = [...data.keys()]; keys.iterator = () => { let i = 0; return {hasNext: () => i < keys.length, next: () => keys[i++]} }; return keys },
    // 存盘、关服、再开服
    restart() {
      const lost = []
      data = new Map([...data].map(([k, v]) => {
        if (typeof v !== 'string' || bytes(v) <= 65535) return [k, v]
        lost.push(k)
        return [k, '']
      }))
      return lost
    },
    keys: () => [...data.keys()].sort()
  }
}
module.exports = {bank, bytes}
