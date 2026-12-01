import { DB_PATH } from "../src/lib/paths";
import { openDatabase, runMigrations } from "../src/db/migrate";

const db = openDatabase();
runMigrations(db);
const applied = db
  .prepare("SELECT COUNT(*) AS count FROM __drizzle_migrations")
  .get() as { count: number };
db.close();
console.log(`Migrations up to date at ${DB_PATH} (${applied.count} applied).`);
