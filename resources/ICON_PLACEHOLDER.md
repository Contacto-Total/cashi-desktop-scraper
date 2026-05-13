# Falta `icon.ico`

Aquí debe ir el ícono que aparece en system tray e installer NSIS.

Mínimo recomendado: `icon.ico` 256x256 multi-resolución (con escalas 16, 32, 48, 64, 128, 256).

Mientras no exista, `Tray` cae a un ícono vacío (visible pero sin imagen) y el installer usa el ícono por default de NSIS. Reemplazar antes de la primera distribución a supervisores.

Generador rápido: subir un PNG cuadrado a https://icoconvert.com/ o usar ImageMagick:
```bash
convert icon.png -define icon:auto-resize=256,128,64,48,32,16 icon.ico
```
