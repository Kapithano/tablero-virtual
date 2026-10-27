// Fondos del tablero (mapas). Las imágenes viven en Supabase Storage, en el
// bucket público "fondos", dentro de una carpeta con el id del tablero.

export const BUCKET_FONDOS = 'fondos'

const MAX_ORIGINAL = 25 * 1024 * 1024 // el archivo original, antes de reducirlo
const LADO_MAX = 2400 // lado más largo, en píxeles
const MAX_BYTES = 5 * 1024 * 1024 // el bucket acepta hasta 6 MB
const CALIDADES = [0.85, 0.75, 0.65, 0.55, 0.45]

// Dirección pública de un fondo a partir de su ubicación en Storage
export function urlFondo(supabase, path) {
  if (!path) return null
  return supabase.storage.from(BUCKET_FONDOS).getPublicUrl(path).data.publicUrl
}

function cargarImagen(archivo) {
  return new Promise((resolver, rechazar) => {
    const url = URL.createObjectURL(archivo)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      resolver(img)
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      rechazar(new Error('No se pudo leer la imagen. Probá con un JPG, PNG o WebP.'))
    }
    img.src = url
  })
}

function aBlob(canvas, calidad) {
  return new Promise((resolver) => canvas.toBlob(resolver, 'image/jpeg', calidad))
}

// Reduce la imagen (máx. 2400 px) y la convierte a JPEG para que pese poco.
export async function procesarFondo(archivo) {
  if (!archivo || !archivo.type.startsWith('image/')) {
    throw new Error('El archivo no es una imagen.')
  }
  if (archivo.size > MAX_ORIGINAL) {
    throw new Error('La imagen original es demasiado grande (máximo 25 MB).')
  }

  const img = await cargarImagen(archivo)
  const ancho = img.naturalWidth
  const alto = img.naturalHeight
  if (!ancho || !alto) throw new Error('No se pudo leer la imagen.')

  const escala = Math.min(1, LADO_MAX / Math.max(ancho, alto))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(ancho * escala)
  canvas.height = Math.round(alto * escala)
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#ffffff' // el JPEG no tiene transparencia
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height)

  for (const calidad of CALIDADES) {
    const blob = await aBlob(canvas, calidad)
    if (blob && blob.size <= MAX_BYTES) return blob
  }
  throw new Error('No se pudo reducir lo suficiente la imagen. Probá con otra más chica.')
}
