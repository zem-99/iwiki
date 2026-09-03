// 探针脚本：验证 sqlite-vec 在当前环境能否加载并执行 KNN 检索
// 用途：判断是否可引入 sqlite-vec 替换 cosine 全量扫描（RAG 向量索引需求）
// 运行：node apps/iwiki-api/scripts/probe-sqlite-vec.mjs
import Database from 'better-sqlite3';

function section(title) {
  console.log(`\n========== ${title} ==========`);
}

section('1. 环境信息');
console.log('Node.js :', process.version);
console.log('平台     :', process.platform, process.arch);

const db = new Database(':memory:');
const sqliteVersion = db.prepare('select sqlite_version() as v').get().v;
console.log('better-sqlite3 内置 SQLite :', sqliteVersion);

section('2. 加载 sqlite-vec 模块');
let vec;
try {
  vec = await import('sqlite-vec');
  console.log('OK: sqlite-vec 模块已加载');
} catch (e) {
  console.error('FAIL: sqlite-vec 未安装或无法加载');
  console.error('  原因:', e.message);
  console.error('');
  console.error('请先手动安装（二选一）：');
  console.error('  A. npm 方式（会自动下载对应平台的预编译二进制）:');
  console.error('     npm install sqlite-vec -w iwiki-api');
  console.error('  B. 手动下载: https://github.com/asg017/sqlite-vec/releases');
  process.exit(1);
}

section('3. 加载扩展并探针 vec_version()');
let loaded = false;

// 方式 1：sqliteVec.load(db)
try {
  vec.load(db);
  const v = db.prepare('select vec_version() as v').get().v;
  console.log('OK: sqliteVec.load(db) + vec_version() =', v);
  loaded = true;
} catch (e) {
  console.warn('WARN: 方式1 sqliteVec.load(db) 失败:', e.message);
}

// 方式 2：db.loadExtension(getLoadablePath())
if (!loaded) {
  try {
    const path = vec.getLoadablePath();
    console.log('  getLoadablePath() =', path);
    db.loadExtension(path);
    const v = db.prepare('select vec_version() as v').get().v;
    console.log('OK: loadExtension 后 vec_version() =', v);
    loaded = true;
  } catch (e) {
    console.error('FAIL: 方式2 也失败:', e.message);
  }
}

if (!loaded) {
  console.error('');
  console.error('结论: sqlite-vec 在当前环境【无法加载】。');
  console.error('      可能原因：预编译二进制与 better-sqlite3 内置 SQLite 版本不匹配（Windows 常见）。');
  console.error('      应对：回退 cosine 全量方案，或升级/降级依赖后重试。');
  process.exit(1);
}

section('4. 功能验证（vec0 建表 + 插入 + KNN 查询）');
try {
  db.exec('CREATE VIRTUAL TABLE v USING vec0(embedding float[4])');
  const ins = db.prepare('INSERT INTO v(rowid, embedding) VALUES (?, ?)');
  const toVec = (arr) => new Float32Array(arr);

  ins.run(BigInt(1), toVec([1, 0, 0, 0]));
  ins.run(BigInt(2), toVec([0, 1, 0, 0]));
  ins.run(BigInt(3), toVec([0, 0, 1, 0]));

  const rows = db
    .prepare('SELECT rowid, distance FROM v WHERE embedding MATCH ? ORDER BY distance LIMIT 3')
    .all(toVec([1, 0, 0, 0]));

  console.log('KNN 查询结果（期望 rowid=1 距离最小）:');
  for (const r of rows) {
    console.log('  rowid =', r.rowid, ', distance =', r.distance);
  }
  console.log('');
  console.log('结论: sqlite-vec 加载 + KNN 功能【验证通过】');
  console.log('      -> 可推进「RAG 向量索引 sqlite-vec」实现。');
} catch (e) {
  console.error('FAIL: 功能验证失败:', e.message);
  console.error('      扩展已加载，但向量绑定/序列化方式不匹配，需调整。');
  process.exit(1);
}
