import { spawn, spawnSync } from 'node:child_process';
import { checkPortAvailable, validateEnv, validateRuntime } from './lib.mjs';

const isWindows = process.platform === 'win32';
const children = [];
let stopping = false;

/**
 * Encerra a árvore inteira de cada filho. `pnpm run` abre outros processos (nest --watch, vite); matar só o
 * `pnpm` deixava a API órfã segurando a porta 3002, e o próximo `pnpm dev` recusava subir.
 */
function stopChildren() {
  if (stopping) return;
  stopping = true;
  for (const child of children) {
    if (child.exitCode !== null || child.pid === undefined) continue;
    try {
      if (isWindows) spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
      else process.kill(-child.pid, 'SIGTERM'); // o filho é líder do próprio grupo (detached)
    } catch {
      // O processo já tinha saído.
    }
  }
}

function start(label, script, env) {
  // No POSIX, `detached` põe o filho num grupo próprio, para encerrar a árvore toda de uma vez. Sem stdin: um
  // processo fora do grupo do terminal que tenta ler o teclado é suspenso (SIGTTIN), e nenhum dos dois precisa dele.
  const child = spawn('pnpm', ['run', script], {
    stdio: ['ignore', 'inherit', 'inherit'],
    env,
    shell: isWindows,
    detached: !isWindows,
  });
  child.on('exit', (code, signal) => {
    if (stopping) return;
    console.error(`[dev] ${label} parou (${signal ?? `código ${code}`}); encerrando o resto.`);
    stopChildren();
    process.exit(code || 1);
  });
  children.push(child);
}

try {
  validateRuntime();
  const env = validateEnv();

  await checkPortAvailable(Number(env.API_PORT), 'API');
  await checkPortAvailable(Number(env.WEB_PORT), 'frontend');

  const childEnv = { ...env, ...process.env };
  start('API', 'api:dev', childEnv);
  start('frontend', 'web:dev', childEnv);

  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
    process.on(signal, () => {
      stopChildren();
      process.exit(0);
    });
  }
  process.on('exit', stopChildren);
  console.log(`[dev] API em ${env.API_BASE_URL} e módulo em ${env.WEB_BASE_URL} (Ctrl+C encerra os dois).`);
} catch (error) {
  console.error(error.message);
  stopChildren();
  process.exit(1);
}
