# Actitud AI Studio

[Entrar al estudio web](https://venzulove-collab.github.io/actitud-deportiva-online/ai-studio/) · [Descargar el repositorio ZIP](https://github.com/venzulove-collab/actitud-deportiva-online/archive/refs/heads/main.zip)

## Primer proyecto sin instalar nada

1. En Video elige Cámara integrada e importa un PNG, JPEG o WebP. Selecciona el encuadre, movimiento y duración. El lienzo recorta al centro para llenar el formato.
2. En Personaje puedes animar al patinador, cambiar el casco y el traje o seleccionar Mis fotogramas e importar hasta 60 imágenes numeradas. Para animar una sola foto con IA usa Video y elige un motor de IA.
3. Ponle nombre y pulsa Guardar proyecto. Volver a guardar actualiza el proyecto abierto. Para empezar otro, entra en Proyectos y pulsa Nuevo proyecto. Guarda antes de cambiar de modo para conservar un video generado.
4. PNG captura el fotograma actual. GIF crea una animación de 480 px de lado mayor. Para MP4 usa Chrome o Edge actualizado con codificación H.264. La cámara y el patinador producen clips sin sonido. Desde Imagen, GIF y MP4 pasan a Cámara integrada. El MP4 generado por IA se descarga en su formato original.

Los proyectos se guardan en IndexedDB, separados por navegador, equipo y dirección web. Si borras los datos del sitio se perderán. Descarga tus resultados. El estudio público no envía datos a tu servidor local.

## Windows con IA

Extrae el ZIP, abre ai-studio y ejecuta INICIAR.bat con [Node.js 22 o superior](https://nodejs.org/). Se abre http://127.0.0.1:3217/ en tu navegador. Conserva la consola abierta. No abras index.html directamente. No publiques el servidor ni expongas sus puertos a internet.

### ComfyUI

Instala [ComfyUI](https://docs.comfy.org/installation/system_requirements) según tu hardware. Inícialo en http://127.0.0.1:8188. Coloca un checkpoint compatible con Stable Diffusion 1.5 en models/checkpoints de ComfyUI y reinícialo. Revisa la licencia del modelo. En Motores de IA pulsa Comprobar conexión. Selecciona el modelo en Imagen, escribe tu descripción y genera. El rendimiento y la memoria necesarios dependen del modelo y de tu equipo.

Para video se requiere un flujo de imagen a video ya probado en ComfyUI con salida MP4 en output. Instala sus modelos y nodos de confianza. Exporta el flujo en formato API, crea la carpeta %LOCALAPPDATA%\ActitudAI y guarda allí video.json en UTF-8. En el JSON sustituye el valor completo del texto positivo por "ACTITUD_PROMPT" y el nombre de archivo de LoadImage por "ACTITUD_IMAGE". Conserva los demás nodos y referencias. El flujo controla la duración. Para usar un flujo personalizado de imagen guarda image.json en esa carpeta con "ACTITUD_PROMPT". Retíralo para volver al modelo básico.

Puedes usar también los valores de cadena "ACTITUD_SEED", "ACTITUD_WIDTH" y "ACTITUD_HEIGHT" en lugar de sus números. El servidor los convierte a números. [Rutas de ComfyUI](https://docs.comfy.org/development/comfyui-server/comms_routes).

### Replicate opcional

El proveedor puede cobrar por generación. Revisa su tarifa y los permisos del material antes de enviarlo. Usa PowerShell en la carpeta ai-studio y ejecuta las líneas siguientes en lugar del lanzador. La clave se solicita oculta y se usa en el entorno del proceso.

~~~powershell
$clave = Read-Host "Token de Replicate" -AsSecureString
$env:REPLICATE_API_TOKEN = [System.Net.NetworkCredential]::new("", $clave).Password
try { node server.cjs --open } finally { Remove-Item Env:REPLICATE_API_TOKEN }
~~~

Elige Replicate en Imagen o Video y confirma cada envío. Se transmite la descripción y, para video, la imagen del lienzo. No pegues claves en el código, las descripciones ni GitHub. La detección de la variable no comprueba saldo ni validez. [FLUX Schnell](https://replicate.com/black-forest-labs/flux-schnell) · [Wan 2.2 I2V Fast](https://replicate.com/wan-video/wan-2.2-i2v-fast/api/schema).

Las bibliotecas gifenc y mp4-muxer se incluyen con sus licencias en vendor.
