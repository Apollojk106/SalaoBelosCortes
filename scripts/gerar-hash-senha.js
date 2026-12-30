// Gera o hash bcrypt da senha do administrador.
// Uso: npm run hash-senha  -> digite a senha; copie a linha ADMIN_PASSWORD_HASH para o .env
const readline = require("readline");
const bcrypt = require("bcryptjs");

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
rl.question("Digite a nova senha do painel (mínimo 12 caracteres): ", async (senha) => {
  rl.close();
  if (!senha || senha.length < 12) {
    console.error("Senha muito curta. Use pelo menos 12 caracteres.");
    process.exit(1);
  }
  const hash = await bcrypt.hash(senha, 12);
  console.log("\nCopie esta linha para o arquivo .env:\n");
  console.log("ADMIN_PASSWORD_HASH=" + hash);
});
