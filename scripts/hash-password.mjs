import readline from "node:readline";
import { generateSessionSecret, hashPasswordScrypt } from "../server/auth.mjs";

async function promptPassword() {
  const cliArg = process.argv[2];
  if (cliArg && cliArg.trim()) return cliArg.trim();

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => {
    rl.question("Enter your new Admin password: ", (ans) => {
      rl.close();
      resolve(ans.trim());
    });
  });
}

const pwd = await promptPassword();
if (!pwd || pwd.length < 8) {
  console.error("Password must be at least 8 characters long.");
  process.exit(1);
}

const hash = hashPasswordScrypt(pwd);
const secret = generateSessionSecret();

console.log("\nCopy these into your local .env AND your Netlify Site Environment Variables:\n");
console.log(`ADMIN_USERNAME=your-admin-username`);
console.log(`ADMIN_PASSWORD_HASH=${hash}`);
console.log(`AUTH_SESSION_SECRET=${secret}`);
console.log("");
