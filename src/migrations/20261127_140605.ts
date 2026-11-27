import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_orders_buyer_locale" AS ENUM('id', 'en');
  ALTER TABLE "orders" ADD COLUMN "buyer_locale" "enum_orders_buyer_locale" DEFAULT 'id';`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "orders" DROP COLUMN "buyer_locale";
  DROP TYPE "public"."enum_orders_buyer_locale";`)
}
