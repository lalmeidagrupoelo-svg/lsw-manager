/* Servidor local para testar sem a Vercel: arquivos da pasta + /api/<nome> → api/<nome>.js.
   Uso: DATABASE_URL=... SESSAO_SEGREDO=... CONTAS_EMAILS_PERMITIDOS=... CONTAS_CODIGO_CONVITE=... node scripts/dev.js
   Variáveis num arquivo .env.local (não versionado) também valem: node --env-file=.env.local scripts/dev.js */
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.txt': 'text/plain; charset=utf-8' };

export function criarServidor() {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    try {
      const api = url.pathname.match(/^\/api\/([a-z-]+)$/);
      if (api) {
        const mod = await import(pathToFileURL(path.join(RAIZ, 'api', `${api[1]}.js`)).href);
        return await mod.default(req, res);
      }
      let arq = path.normalize(path.join(RAIZ, url.pathname === '/' ? 'index.html' : url.pathname));
      if (!arq.startsWith(RAIZ) || /[\\/](api|testes|scripts|node_modules)[\\/]/.test(arq.slice(RAIZ.length))) throw new Error('fora');
      const dados = await fs.readFile(arq);
      res.setHeader('Content-Type', TIPOS[path.extname(arq)] || 'application/octet-stream');
      res.end(dados);
    } catch (e) {
      if (e.code === 'ERR_MODULE_NOT_FOUND' || e.code === 'ENOENT' || e.message === 'fora') { res.statusCode = 404; return res.end('404'); }
      console.error(e); res.statusCode = 500; res.end('500');
    }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const porta = Number(process.env.PORT) || 3000;
  criarServidor().listen(porta, () => console.log(`Contas em http://localhost:${porta}`));
}
