/**
 * Собирает сервер в один JS-файл для встроенного режима (APK без Termux).
 * Всё, кроме node-бьютинов, бандлится: fastify, grammy, @rpg/core, tsx не нужен.
 *
 * Запуск: pnpm embedded:bundle
 */
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';

const ROOT = process.cwd();
const OUT = path.join(ROOT, 'build/embedded/apps/api/src/server.bundle.js');

mkdirSync(path.dirname(OUT), { recursive: true });

await build({
  entryPoints: [path.join(ROOT, 'apps/api/src/index.ts')],
  outfile: OUT,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  sourcemap: false,
  minify: false,
  logLevel: 'info',
  // import.meta.dirname должен работать в бандле — esbuild сохраняет import.meta в ESM.
  banner: {
    js: [
      "import { createRequire as __cr } from 'node:module';",
      'const require = __cr(import.meta.url);',
      "import { fileURLToPath as __ftp } from 'node:url';",
      'const __filename = __ftp(import.meta.url);',
    ].join('\n'),
  },
  // grammy выносим из бандла: его рантайм-детект HTTP-клиента (node-fetch +
  // ponyfill abort-controller) esbuild ломает — бот терял связь с Telegram
  // при полностью рабочей сети. В payload ставится настоящим пакетом.
  external: ['grammy'],
});

console.log('Бандл готов:', OUT);
