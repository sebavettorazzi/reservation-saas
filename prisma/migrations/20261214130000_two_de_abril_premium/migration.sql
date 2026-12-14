-- El plan vive en "Business"."plan" y todo el sistema lo lee de ahí.
-- 2 de Abril usa la confirmación por WhatsApp, así que queda en Premium.
-- Si el negocio no existe (base nueva o local vacía), no hace nada.
UPDATE "Business" SET "plan" = 'PREMIUM' WHERE "slug" = '2-de-abril';
