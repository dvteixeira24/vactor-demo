export const E2E_PORT = Number(process.env.E2E_PORT ?? 3100);
export const E2E_BASE_URL = `http://localhost:${E2E_PORT}`;

export const E2E_PASSWORD = "vactor-e2e-password";
export const E2E_MEMBERS = [
  { id: "e2e-poster", name: "Parker Poster", email: "poster@e2e.vactor.test" },
  { id: "e2e-actor", name: "Avery Actor", email: "actor@e2e.vactor.test" },
];
