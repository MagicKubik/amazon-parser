const fs = require('node:fs');
const path = require('node:path');

const dbTargets = ['postgres', 'mongo'];

for (const db of dbTargets) {
  const sourceDir = path.resolve(
    process.cwd(),
    'src',
    'infrastructure',
    'persistence',
    db,
    'generated',
  );
  const targetDir = path.resolve(
    process.cwd(),
    'dist',
    'infrastructure',
    'persistence',
    db,
    'generated',
  );

  if (!fs.existsSync(sourceDir)) {
    throw new Error(`Prisma generated source directory was not found: ${sourceDir}`);
  }

  fs.rmSync(targetDir, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(targetDir), { recursive: true });
  fs.cpSync(sourceDir, targetDir, { recursive: true });
}

console.log('Copied Prisma generated clients to dist/');
