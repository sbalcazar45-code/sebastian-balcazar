# Ground support LED 26 × 6 m · Expo Center, Espacio Riesco

Propuesta estructural (rev. A, 7 dic 2026): 6 torres de truss 50×50 de aluminio, motores de 2 t, header frontal de 28 m y 8 vientos a IBC con agua.

| Carpeta | Contenido |
| --- | --- |
| `web/` | Presentación con visor 3D, memoria de cálculo y procedimientos (abrir `index.html` con un servidor local) |
| `blender/ground_support_led.blend` | Modelo nativo de Blender, con la textura del LED incluida |
| `blender/build_scene.py` | Script que genera el modelo, los renders y el modelo glTF del visor (modelo.json) |
| `render/` | Renders Cycles en 1920×1080 |

Regenerar el modelo (Blender 4.2+ o `pip install bpy`):

```bash
cd proyecto-led-riesco/blender
python3 led_content.py led_placeholder.png
python3 build_scene.py -- --hz 8.65 --blend ground_support_led.blend --glb ../web/modelo.json --out ../render --cams hero,front,side,rear,detail
```

`--hz` es la altura del eje del header. Con 8,65 m el LED queda entre 2,0 y 8,0 m.

Ver la presentación en local:

```bash
cd proyecto-led-riesco/web && python3 -m http.server 8000
```

Este cálculo es preliminar. Lo debe validar un ingeniero estructural con las fichas reales del truss, el LED y los motores.
