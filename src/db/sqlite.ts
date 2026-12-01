import type Database from "better-sqlite3";

type RunResult = { success: true; meta: { changes: number } };

/**
 * The subset of the D1 statement API the budget guards use, over
 * better-sqlite3. Keeping the same shape lets the atomic SQL stay untouched.
 */
class SqliteStatement {
  #params: unknown[] = [];

  constructor(
    private readonly db: Database.Database,
    private readonly sql: string,
  ) {}

  bind(...params: unknown[]) {
    this.#params = params;
    return this;
  }

  /** better-sqlite3 binds ?1-style placeholders by name, not position. */
  #args(): unknown[] {
    if (!/\?\d/.test(this.sql)) return this.#params;
    return [
      Object.fromEntries(this.#params.map((value, index) => [String(index + 1), value])),
    ];
  }

  async first<T>(column?: string): Promise<T | null> {
    const row = this.db.prepare(this.sql).get(...this.#args()) as
      | Record<string, unknown>
      | undefined;
    if (!row) return null;
    return (column ? row[column] : row) as T;
  }

  async all<T>(): Promise<{ success: true; results: T[] }> {
    return {
      success: true,
      results: this.db.prepare(this.sql).all(...this.#args()) as T[],
    };
  }

  run(): RunResult {
    return {
      success: true,
      meta: { changes: this.db.prepare(this.sql).run(...this.#args()).changes },
    };
  }
}

export type Sqlite = ReturnType<typeof createSqlite>;

export function createSqlite(db: Database.Database) {
  const prepare = (sql: string) => new SqliteStatement(db, sql);

  async function batch(statements: SqliteStatement[]): Promise<RunResult[]> {
    return db.transaction(() => statements.map((statement) => statement.run()))();
  }

  return {
    prepare,
    batch,
  };
}
