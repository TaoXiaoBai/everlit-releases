// 从仓库根目录运行：node tools/ci/test_script_engine.cjs
// 包里的 rhino-forge 2001.2.3-build.10 登记了 Math 的八个常数，按名字却查不到，读出来是 undefined。
// Node 里一切正常，进了游戏算式变成 NaN，还不报错。凡是交给 KubeJS 跑的脚本都不许用。
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const files = []
function walk(dir) {
  for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walk(full)
    else if (entry.name.endsWith('.js')) files.push(full)
  }
}
walk('pack/kubejs')
for (const name of fs.readdirSync('tools/ci')) if (/^everlit_ci_.*\.js$/.test(name)) files.push('tools/ci/' + name)
assert(files.length > 50, '脚本没有找全')
const missing = /\bMath\s*(?:\.\s*|\[\s*['"])(?:E|PI|LN10|LN2|LOG2E|LOG10E|SQRT1_2|SQRT2)\b/
const bad = files.filter(file => fs.readFileSync(file, 'utf8').split('\n')
  .some(line => missing.test(line.replace(/\/\/.*$/, ''))))
assert.deepEqual(bad, [], '这版脚本引擎没有 Math 常数，直接写数字')
console.log(`脚本引擎限制：${files.length} 个脚本没有用到缺失的 Math 常数`)
