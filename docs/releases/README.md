# Novedades de cada release

Antes de sacar una versión, creá `docs/releases/vX.Y.Z.md` con las novedades (2 o 3 líneas, una por viñeta). El workflow de release las pone como cuerpo del release y la app las muestra en el aviso de "Actualización disponible".

```md
- Perfil del lobby con tu rango y tus últimas partidas.
- Si el estándar no tiene muestra, usa el alto elo y lo avisa.
- La actualización ahora se instala sin errores en Windows.
```

Sin archivo, el release sale con un texto genérico. Lo que va debajo de una línea `---` es el pie fijo (instalación y aviso legal) y la app no lo muestra.
