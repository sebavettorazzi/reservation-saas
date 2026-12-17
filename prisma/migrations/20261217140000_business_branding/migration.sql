-- Logo y portada por negocio (antes estaban fijos en el CSS para todos).
ALTER TABLE "Business" ADD COLUMN "logoUrl" TEXT;
ALTER TABLE "Business" ADD COLUMN "coverImageUrl" TEXT;

-- 2 de Abril conserva su imagen de siempre.
UPDATE "Business"
SET "logoUrl" = '/brand/malvinas-silhouette.png',
    "coverImageUrl" = '/brand/football-pitch-night.jpeg'
WHERE "slug" = '2-de-abril';
