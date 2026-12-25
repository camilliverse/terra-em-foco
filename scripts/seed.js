import { randomBytes } from "node:crypto";
import { openDb, hash } from "../src/db.js";
if (process.env.NODE_ENV === "production")
    throw new Error("Conta demo não é permitida em produção.");
const db = openDb(),
    email = "demo@terraemfoco.example",
    pw = randomBytes(9).toString("base64url");
db.prepare("DELETE FROM users WHERE email=? AND is_demo=1").run(email);
const { lastInsertRowid: id } = db
    .prepare("INSERT INTO users(email,password,is_demo) VALUES(?,?,1)")
    .run(email, hash(pw));
const add = db.prepare(
    "INSERT INTO regions(user_id,name,lat,lon) VALUES(?,?,?,?)",
);
add.run(id, "Sumaré, São Paulo", -22.82, -47.27);
add.run(id, "Manaus, Amazonas", -3.1, -60.02);
console.log(`CONTA DEMONSTRATIVA\n  e-mail: ${email}\n  senha:  ${pw}`);