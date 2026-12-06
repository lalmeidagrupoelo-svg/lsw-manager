/* Gera a "impressão digital" (scrypt) de uma senha, para criar usuário com senha provisória direto no banco:
   node scripts/hash-senha.js 'senha'   →  scrypt$...
   insert into usuarios (email, nome, senha_hash, trocar_senha) values ('0525', 'Nome', 'scrypt$...', true); */
import { gerarHash } from '../api/_lib/auth.js';
if (!process.argv[2]) { console.error('Uso: node scripts/hash-senha.js <senha>'); process.exit(1); }
console.log(gerarHash(process.argv[2]));
