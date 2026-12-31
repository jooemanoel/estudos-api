// Servidor local (npm start / npm run dev). Na Vercel, o ponto de entrada é api/index.js.
import { criarApp } from "./app.js";
import { criarRepositoriosMemoria } from "./repositorios.js";

const memoria = process.argv.includes("--memoria");
const app = await criarApp(memoria ? { repos: criarRepositoriosMemoria() } : {});

const PORT = process.env.PORT || 3002;
app.listen(PORT, () => {
  console.log(`estudos-api rodando em http://localhost:${PORT}${memoria ? " (em memória)" : ""}`);
});
