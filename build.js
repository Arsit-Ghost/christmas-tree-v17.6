// 构建脚本：把 three.js 与后处理模块内联进 index.src.html，产出零外部依赖的 index.html
// 用法：node build.js
const fs = require('fs');
const path = require('path');
const dir = __dirname;

const tpl = fs.readFileSync(path.join(dir, 'index.src.html'), 'utf8');
const three = fs.readFileSync(path.join(dir, 'assets', 'three.min.js'), 'utf8');
const exOrder = ['Pass.js', 'CopyShader.js', 'LuminosityHighPassShader.js', 'FXAAShader.js',
  'ShaderPass.js', 'RenderPass.js', 'EffectComposer.js', 'UnrealBloomPass.js', 'Reflector.js'];
const examples = exOrder.map(f => fs.readFileSync(path.join(dir, 'assets', f), 'utf8')).join('\n');
const app = fs.readFileSync(path.join(dir, 'app.js'), 'utf8');

let out = tpl
  .replace('/*__THREE_MIN__*/', three)
  .replace('/*__THREE_EXAMPLES__*/', examples)
  .replace('/*__APP__*/', app);

if (out.indexOf('__THREE_MIN__') >= 0 || out.indexOf('__APP__') >= 0) {
  console.error('构建失败：存在未替换的占位符');
  process.exit(1);
}
fs.writeFileSync(path.join(dir, 'index.html'), out);
console.log('built index.html:', (out.length / 1024).toFixed(1), 'KB');
