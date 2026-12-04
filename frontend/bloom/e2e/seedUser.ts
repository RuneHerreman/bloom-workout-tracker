/**
 * The development user created by DomainDbSeeder.SeedDevelopmentData
 * (src/Bloom.Infrastructure/Persistence/EntityFramework/Seeders/DomainDbSeeder.cs).
 * Only exists in a Development database; override with E2E_EMAIL / E2E_PASSWORD.
 */
export const seedUser = {
    email: process.env.E2E_EMAIL ?? "frans.appelmans@gmail.com",
    password: process.env.E2E_PASSWORD ?? "test",
};

/** A user with every feature turned off; e2e/global-setup.ts registers it on first run and sets its preferences. */
export const allOffUser = {
    email: "e2e-all-off@bloom.test",
    password: "e2e-all-off-password",
};
