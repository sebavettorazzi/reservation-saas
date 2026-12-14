# Dejar un negocio en cero

Para entregarle el sistema a un negocio sin los datos de prueba.

**Se borra:** turnos, clientes, gastos y avisos de WhatsApp del negocio (todo lo que alimenta Agenda, Estadísticas y Finanzas).

**Queda igual:** el negocio, su plan, canchas, servicios y precios, horarios semanales, días especiales, el dueño, los admins extra y sus contraseñas. No toca otros negocios.

```bash
npm run business:reset -- 2-de-abril              # modo prueba: muestra cantidades, no borra nada
npm run business:reset -- 2-de-abril --confirmar  # borra de verdad (una sola transacción)
```

Usa el `DATABASE_URL` del entorno. No se puede deshacer: correr primero el modo prueba y revisar las cantidades.

## En producción (Render)

1. Servicio `reservation-saas` → **Shell**.
2. `npm run business:reset -- 2-de-abril` y revisar lo que dice "Se borra" y "Queda igual".
3. Si está bien: `npm run business:reset -- 2-de-abril --confirmar`.
4. Abrir el panel: Agenda, Estadísticas y Finanzas tienen que aparecer vacías.
