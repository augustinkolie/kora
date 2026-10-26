import { defineConfig } from 'prisma/config';

/** Prisma 7 : l'adresse de la base vient de l'environnement (voir .env.example). */
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: {
    url: process.env.DATABASE_URL ?? 'postgresql://licenses:licenses@127.0.0.1:55432/licenses',
  },
});
