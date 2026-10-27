import { useEffect, useRef, useState } from 'react'
import { BOARD_W, BOARD_H, RESOLUCION_NIEBLA, redibujarNiebla } from '../lib/fog.js'

const SIN_TRAZOS = []

/**
 * Capa de niebla de guerra: va encima del fondo y del dibujo.
 * - strokes: trazos de la goma ya terminados (zonas destapadas)
 * - live: trazos en curso (para ver destapar en vivo)
 * - opacity: 1 para los jugadores; menos para el director (se ve a través)
 * - canErase: solo el director puede usar la goma
 * - size: grosor de la goma, en unidades del tablero
 * - onLive(trazo): mientras se borra (limitado en frecuencia)
 * - onCommit(trazo): al soltar
 */
export default function FogLayer({
  strokes,
  live = SIN_TRAZOS,
  opacity = 1,
  canErase = false,
  size = 100,
  onLive,
  onCommit,
}) {
  const canvasRef = useRef(null)
  const actual = useRef(null)
  const ultimoEnvio = useRef(0)
  const strokesRef = useRef(strokes)
  const liveRef = useRef(live)
  const [cursor, setCursor] = useState(null) // { x, y } en % del tablero, para el aro de la goma
  strokesRef.current = strokes
  liveRef.current = live

  const pintar = () => {
    const extra = actual.current ? [actual.current] : []
    redibujarNiebla(canvasRef.current, [...strokesRef.current, ...liveRef.current, ...extra])
  }

  useEffect(pintar, [strokes, live])

  const aPunto = (e) => {
    const r = canvasRef.current.getBoundingClientRect()
    const x = ((e.clientX - r.left) * BOARD_W) / r.width
    const y = ((e.clientY - r.top) * BOARD_H) / r.height
    return [Math.round(x * 10) / 10, Math.round(y * 10) / 10]
  }

  const moverAro = (e) => {
    const [x, y] = aPunto(e)
    setCursor({ x: (x / BOARD_W) * 100, y: (y / BOARD_H) * 100 })
  }

  const alPresionar = (e) => {
    if (!canErase) return
    e.preventDefault()
    canvasRef.current.setPointerCapture(e.pointerId)
    actual.current = { id: crypto.randomUUID(), size, eraser: true, points: [aPunto(e)] }
    moverAro(e)
    pintar()
  }

  const alMover = (e) => {
    if (canErase) moverAro(e)
    if (!actual.current) return
    actual.current.points.push(aPunto(e))
    pintar()
    const ahora = performance.now()
    if (onLive && ahora - ultimoEnvio.current > 70) {
      ultimoEnvio.current = ahora
      onLive({ ...actual.current, points: [...actual.current.points] })
    }
  }

  const alSoltar = () => {
    if (!actual.current) return
    const trazo = actual.current
    actual.current = null
    onCommit?.(trazo)
  }

  return (
    <>
      <canvas
        ref={canvasRef}
        className={`fog-layer ${canErase ? 'borrando' : ''}`}
        style={{ opacity }}
        width={BOARD_W * RESOLUCION_NIEBLA}
        height={BOARD_H * RESOLUCION_NIEBLA}
        onPointerDown={alPresionar}
        onPointerMove={alMover}
        onPointerUp={alSoltar}
        onPointerCancel={alSoltar}
        onPointerLeave={() => setCursor(null)}
      />
      {canErase && cursor && (
        <div
          className="fog-aro"
          style={{
            left: `${cursor.x}%`,
            top: `${cursor.y}%`,
            width: `${(size / BOARD_W) * 100}%`,
          }}
        />
      )}
    </>
  )
}
