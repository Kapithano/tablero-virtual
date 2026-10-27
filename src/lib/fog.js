// Niebla de guerra.
// El fondo se tapa por completo con negro y la "goma de niebla" del director
// destapa zonas. Cada pasada de la goma se guarda como un trazo
// ({ id, size, points }) en las mismas coordenadas del tablero que el dibujo,
// así se ve igual en cualquier pantalla.
import { BOARD_W, BOARD_H, dibujarTrazo } from './drawing.js'

export const RESOLUCION_NIEBLA = 1 // la niebla no necesita tanta nitidez como el dibujo

// El director ve la niebla con 60 % de transparencia (= 40 % de opacidad);
// los jugadores la ven completamente negra.
export const OPACIDAD_NIEBLA_ADMIN = 0.4
export const OPACIDAD_NIEBLA_JUGADOR = 1

export const TAMANOS_GOMA = [
  { etiqueta: 'Chica', valor: 50 },
  { etiqueta: 'Media', valor: 110 },
  { etiqueta: 'Grande', valor: 220 },
  { etiqueta: 'Enorme', valor: 420 },
]

// Tapa todo con negro y destapa los trazos de la goma
export function redibujarNiebla(canvas, trazos) {
  if (!canvas) return
  const ctx = canvas.getContext('2d')
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.globalCompositeOperation = 'source-over'
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  const k = canvas.width / BOARD_W
  ctx.setTransform(k, 0, 0, k, 0, 0)
  trazos.forEach((t) => dibujarTrazo(ctx, { ...t, eraser: true, color: '#000' }))
}

// Trae los trazos de niebla de un fondo (Supabase devuelve máximo 1000 por consulta)
export async function cargarNiebla(supabase, boardId, backgroundId) {
  const todos = []
  const tam = 1000
  for (let desde = 0; ; desde += tam) {
    const { data, error } = await supabase
      .from('fog_strokes')
      .select('data')
      .eq('board_id', boardId)
      .eq('background_id', backgroundId)
      .order('id', { ascending: true })
      .range(desde, desde + tam - 1)
    if (error) throw error
    todos.push(...data.map((r) => r.data))
    if (data.length < tam) break
  }
  return todos
}

export { BOARD_W, BOARD_H }
