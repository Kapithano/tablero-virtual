import { useEffect, useRef, useState } from 'react'
import { supabase, configFaltante } from '../lib/supabase.js'
import { cargarTrazos, nombreCanal } from '../lib/drawing.js'
import BoardCanvas from '../components/BoardCanvas.jsx'
import TokenLayer from '../components/TokenLayer.jsx'
import FogLayer from '../components/FogLayer.jsx'
import { procesarAvatar } from '../lib/avatar.js'
import { upsertJugador, estiloAvatar, inicial } from '../lib/jugadores.js'
import { cargarNiebla, OPACIDAD_NIEBLA_ADMIN, TAMANOS_GOMA } from '../lib/fog.js'
import { BUCKET_FONDOS, procesarFondo, urlFondo } from '../lib/fondos.js'
import { APP_VERSION } from '../lib/version.js'

const COLORES = ['#1f2937', '#2563eb', '#dc2626', '#16a34a', '#d97706', '#7c3aed']
// Columnas que se piden de la tabla players
const COLUMNAS_TOKEN = 'id, name, avatar, x, y, visible, is_npc, is_template, template_id, dead'

const GROSORES = [
  { etiqueta: 'Fino', valor: 3 },
  { etiqueta: 'Medio', valor: 6 },
  { etiqueta: 'Grueso', valor: 12 },
  { etiqueta: 'Extra', valor: 24 },
]

function IconoTacho() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v5M14 11v5" />
    </svg>
  )
}

export default function Admin() {
  const [session, setSession] = useState(null)
  const [listo, setListo] = useState(false)

  useEffect(() => {
    if (configFaltante) {
      setListo(true)
      return
    }
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setListo(true)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((_evento, s) => setSession(s))
    return () => sub.subscription.unsubscribe()
  }, [])

  if (configFaltante) {
    return (
      <main className="center-screen">
        <div className="card narrow">
          <h1>Falta configurar</h1>
          <p className="muted">
            No se encontraron las variables <code>VITE_SUPABASE_URL</code> y{' '}
            <code>VITE_SUPABASE_ANON_KEY</code>. Revisá la guía de instalación.
          </p>
        </div>
      </main>
    )
  }

  if (!listo) {
    return (
      <main className="center-screen">
        <p className="muted">Cargando…</p>
      </main>
    )
  }

  if (!session) return <Login />
  return <Panel user={session.user} />
}

function Login() {
  const [email, setEmail] = useState('')
  const [clave, setClave] = useState('')
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)

  const ingresar = async (e) => {
    e.preventDefault()
    setError('')
    setEnviando(true)
    const { error: err } = await supabase.auth.signInWithPassword({ email, password: clave })
    setEnviando(false)
    if (err) {
      const msg = (err.message || '').toLowerCase()
      if (msg.includes('invalid login credentials')) {
        setError('Email o contraseña incorrectos.')
      } else if (msg.includes('not confirmed')) {
        setError('Ese usuario no está confirmado. En Supabase: Authentication → Users → confirmá el usuario.')
      } else {
        setError('No se pudo ingresar. Detalle técnico: ' + (err.message || 'error desconocido'))
      }
    }
  }

  return (
    <main className="center-screen">
      <form className="card narrow" onSubmit={ingresar}>
        <h1>Panel del director</h1>
        <label htmlFor="email">Email</label>
        <input
          id="email"
          type="email"
          className="input"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          autoComplete="email"
          required
        />
        <label htmlFor="clave">Contraseña</label>
        <input
          id="clave"
          type="password"
          className="input"
          value={clave}
          onChange={(e) => setClave(e.target.value)}
          autoComplete="current-password"
          required
        />
        {error && <p className="error">{error}</p>}
        <button className="btn primary" type="submit" disabled={enviando}>
          {enviando ? 'Ingresando…' : 'Ingresar'}
        </button>
      </form>
    </main>
  )
}

function Panel({ user }) {
  const [board, setBoard] = useState(null)
  const [trazos, setTrazos] = useState([])
  const [jugadores, setJugadores] = useState([])
  const [tool, setTool] = useState({ color: COLORES[0], size: 6, eraser: false })
  const [aviso, setAviso] = useState('')
  const [copiado, setCopiado] = useState('')
  const [npcNombre, setNpcNombre] = useState('')
  const [npcAvatar, setNpcAvatar] = useState(null)
  const [creandoNpc, setCreandoNpc] = useState(false)
  const [fondos, setFondos] = useState([])
  const [niebla, setNiebla] = useState([])
  const [borrandoNiebla, setBorrandoNiebla] = useState(false)
  const [tamGoma, setTamGoma] = useState(TAMANOS_GOMA[1].valor)
  const [subiendoFondo, setSubiendoFondo] = useState(false)
  const canalRef = useRef(null)

  // Cargar (o crear la primera vez) el tablero del administrador
  useEffect(() => {
    let cancelado = false
    ;(async () => {
      try {
        const buscar = () =>
          supabase.from('boards').select('*').eq('owner_id', user.id).maybeSingle()

        let { data, error } = await buscar()
        if (error) throw error

        if (!data) {
          const r = await supabase.from('boards').insert({ owner_id: user.id }).select().single()
          if (r.error) {
            // Puede pasar si otra carga lo creó justo antes: volvemos a buscar
            const otra = await buscar()
            if (otra.error || !otra.data) throw r.error
            data = otra.data
          } else {
            data = r.data
          }
        }

        const t = await cargarTrazos(supabase, data.id)
        const pj = await supabase
          .from('players')
          .select(COLUMNAS_TOKEN)
          .eq('board_id', data.id)
          .order('created_at', { ascending: true })
        if (pj.error) throw pj.error
        const fd = await supabase
          .from('backgrounds')
          .select('id, path, name')
          .eq('board_id', data.id)
          .order('created_at', { ascending: true })
        if (fd.error) throw fd.error
        const nb = data.background_id ? await cargarNiebla(supabase, data.id, data.background_id) : []
        if (!cancelado) {
          setBoard(data)
          setTrazos(t)
          setJugadores(pj.data || [])
          setFondos(fd.data || [])
          setNiebla(nb)
        }
      } catch (e) {
        if (!cancelado) {
          setAviso('No se pudo cargar el tablero. ¿Ejecutaste el SQL de Supabase? (' + (e.message || 'error') + ')')
        }
      }
    })()
    return () => {
      cancelado = true
    }
  }, [user.id])

  // Canal en tiempo real: cambia cuando se renueva el código
  useEffect(() => {
    if (!board) return
    const canal = supabase.channel(nombreCanal(board.id, board.access_code))
    canal
      // Un jugador creó o cambió su personaje, o movió/ocultó su token
      .on('broadcast', { event: 'player' }, ({ payload }) => {
        setJugadores((prev) => upsertJugador(prev, payload))
      })
      .on('broadcast', { event: 'move' }, ({ payload }) => {
        setJugadores((prev) =>
          prev.map((j) => (j.id === payload.id ? { ...j, x: payload.x, y: payload.y } : j))
        )
      })
      .subscribe()
    canalRef.current = canal
    return () => {
      supabase.removeChannel(canal)
      canalRef.current = null
    }
  }, [board?.id, board?.access_code])

  const enviar = (event, payload = {}) =>
    canalRef.current?.send({ type: 'broadcast', event, payload })

  const alDibujarEnVivo = (trazo) => enviar('live', trazo)

  const alTerminarTrazo = (trazo) => {
    setTrazos((prev) => [...prev, trazo])
    enviar('stroke', trazo)
    supabase
      .from('strokes')
      .insert({ board_id: board.id, data: trazo })
      .then(({ error }) => {
        if (error) setAviso('No se pudo guardar el último trazo. Los jugadores lo ven, pero se perdería al recargar.')
      })
  }

  const deshacer = async () => {
    const ultimo = trazos[trazos.length - 1]
    if (!ultimo) return
    setTrazos((prev) => prev.slice(0, -1))
    enviar('undo', { id: ultimo.id })
    const { error } = await supabase
      .from('strokes')
      .delete()
      .eq('board_id', board.id)
      .eq('data->>id', ultimo.id)
    if (error) setAviso('No se pudo deshacer en la base de datos.')
  }

  const borrarTodo = async () => {
    if (!window.confirm('¿Borrar todo el dibujo? No se puede deshacer.')) return
    setTrazos([])
    enviar('clear')
    const { error } = await supabase.from('strokes').delete().eq('board_id', board.id)
    if (error) setAviso('No se pudo borrar en la base de datos.')
  }

  const alternarActivo = async () => {
    const nuevo = !board.active
    const { error } = await supabase.from('boards').update({ active: nuevo }).eq('id', board.id)
    if (error) {
      setAviso('No se pudo cambiar el estado del tablero.')
      return
    }
    setBoard((b) => ({ ...b, active: nuevo }))
    enviar('state', { active: nuevo })
  }

  const renovarCodigo = async () => {
    if (!window.confirm('Al renovar el código, los jugadores conectados saldrán y necesitarán el nuevo. ¿Continuar?')) return
    const { data: nuevo, error } = await supabase.rpc('renew_code', { p_board: board.id })
    if (error || !nuevo) {
      setAviso('No se pudo renovar el código.')
      return
    }
    // Avisamos en el canal viejo antes de pasar al nuevo
    try {
      await canalRef.current?.send({ type: 'broadcast', event: 'closed', payload: {} })
    } catch {
      /* si falla el aviso, igual el código viejo ya no sirve */
    }
    setBoard((b) => ({ ...b, access_code: nuevo }))
  }

  // ---- tokens: el director puede mover, ocultar y mostrar el de cualquiera ----
  const guardarToken = async (id, cambios) => {
    const { error } = await supabase.from('players').update(cambios).eq('id', id).eq('board_id', board.id)
    if (error) {
      setAviso('No se pudo actualizar el token.')
      return null
    }
    return true
  }

  const alMoverEnVivo = (id, x, y) => {
    const j = jugadores.find((p) => p.id === id)
    if (j?.visible) enviar('move', { id, x, y }) // oculto: no se avisa a los jugadores
    setJugadores((prev) => prev.map((p) => (p.id === id ? { ...p, x, y } : p)))
  }

  const alSoltarToken = async (id, x, y) => {
    const j = jugadores.find((p) => p.id === id)
    if (!j) return
    const nuevo = { ...j, x, y }
    setJugadores((prev) => upsertJugador(prev, nuevo))
    if (await guardarToken(id, { x, y }) && nuevo.visible) enviar('player', nuevo)
  }

  const alternarToken = async (j) => {
    const nuevo = { ...j, visible: !j.visible }
    if (!(await guardarToken(j.id, { visible: nuevo.visible }))) return
    setJugadores((prev) => upsertJugador(prev, nuevo))
    // Al ocultar, los demás solo reciben el id (no los datos del personaje)
    enviar('player', nuevo.visible ? nuevo : { id: j.id, visible: false })
  }

  // Avisa a los jugadores del estado de un token. Si está fuera del tablero u oculto,
  // solo reciben el id (para que lo quiten) y no los datos del personaje.
  const avisarToken = (t) =>
    enviar(
      'player',
      t.visible
        ? { id: t.id, name: t.name, avatar: t.avatar, x: t.x, y: t.y, visible: true, dead: !!t.dead, is_npc: !!t.is_npc }
        : { id: t.id, visible: false, dead: !!t.dead }
    )

  const alternarMuerto = async (j) => {
    const nuevo = { ...j, dead: !j.dead }
    if (!(await guardarToken(j.id, { dead: nuevo.dead }))) return
    setJugadores((prev) => upsertJugador(prev, nuevo))
    avisarToken(nuevo)
  }

  // ---- PNJ: personajes que solo maneja el director ----
  const elegirAvatarNpc = async (e) => {
    const archivo = e.target.files?.[0]
    e.target.value = ''
    if (!archivo) return
    try {
      setNpcAvatar(await procesarAvatar(archivo))
    } catch (err) {
      setAviso(err.message || 'No se pudo usar esa imagen.')
    }
  }

  const crearNpc = async (e) => {
    e.preventDefault()
    const nombre = npcNombre.trim()
    if (!nombre) return
    setCreandoNpc(true)
    const fila = {
      id: crypto.randomUUID(),
      board_id: board.id,
      secret_hash: '', // vacío: ningún jugador puede manejar este token
      name: nombre.slice(0, 24),
      avatar: npcAvatar || null,
      is_npc: true,
      is_template: true, // vive en la lista PNJ; el director crea copias en el tablero
      visible: false,
    }
    const { data, error } = await supabase.from('players').insert(fila).select(COLUMNAS_TOKEN).single()
    setCreandoNpc(false)
    if (error || !data) {
      setAviso('No se pudo crear el PNJ. ¿Ejecutaste el SQL de la versión 0.4.0 en Supabase?')
      return
    }
    setJugadores((prev) => [...prev, data])
    setNpcNombre('')
    setNpcAvatar(null)
  }

  // Cada vez que se agrega un PNJ al tablero se crea una copia (instancia) nueva
  // con su número: "Goblin 1", "Goblin 2"... Cada una se mueve, muere y se quita sola.
  const agregarInstancia = async (plantilla) => {
    const copias = jugadores.filter((p) => p.template_id === plantilla.id)
    const ultimo = Math.max(0, ...copias.map((p) => parseInt((p.name.match(/(\d+)$/) || [])[1], 10) || 0))
    const numero = ultimo + 1
    const sufijo = ` ${numero}`
    // Lo acomoda cerca del centro, sin apilarlo sobre los que ya están
    const n = jugadores.filter((p) => p.is_npc && !p.is_template).length
    const fila = {
      id: crypto.randomUUID(),
      board_id: board.id,
      secret_hash: '',
      name: plantilla.name.slice(0, 24 - sufijo.length) + sufijo,
      avatar: plantilla.avatar || null,
      is_npc: true,
      is_template: false,
      template_id: plantilla.id,
      visible: true,
      x: 700 + (n % 8) * 50,
      y: 450 + (Math.floor(n / 8) % 4) * 50,
    }
    const { data, error } = await supabase.from('players').insert(fila).select(COLUMNAS_TOKEN).single()
    if (error || !data) {
      setAviso('No se pudo agregar el PNJ al tablero.')
      return
    }
    setJugadores((prev) => [...prev, data])
    avisarToken(data)
  }

  // Quitar un token del tablero y de "Tokens Activos". En una copia de PNJ se borra
  // ella sola (las demás y la plantilla siguen). En un jugador se borra su token y,
  // si quiere volver, lo crea de nuevo desde su pantalla.
  const quitarToken = async (j) => {
    if (!j.is_npc && !window.confirm(`¿Quitar a "${j.name}"? Va a tener que crear su token de nuevo.`)) return
    const { error } = await supabase.from('players').delete().eq('id', j.id).eq('board_id', board.id)
    if (error) {
      setAviso('No se pudo quitar el token.')
      return
    }
    setJugadores((prev) => prev.filter((p) => p.id !== j.id))
    enviar('remove', { id: j.id })
  }

  const eliminarPlantilla = async (t) => {
    const hayCopias = jugadores.some((p) => p.template_id === t.id)
    const extra = hayCopias ? ' Las copias que ya están en el tablero se quedan.' : ''
    if (!window.confirm(`¿Eliminar a "${t.name}" de la lista de PNJ?${extra} No se puede deshacer.`)) return
    const { error } = await supabase.from('players').delete().eq('id', t.id).eq('board_id', board.id)
    if (error) {
      setAviso('No se pudo eliminar el PNJ.')
      return
    }
    setJugadores((prev) =>
      prev.filter((p) => p.id !== t.id).map((p) => (p.template_id === t.id ? { ...p, template_id: null } : p))
    )
  }

  // ---- fondos y niebla de guerra ----
  const ponerFondo = async (fondo) => {
    const id = fondo ? fondo.id : null
    const { error } = await supabase.from('boards').update({ background_id: id }).eq('id', board.id)
    if (error) {
      setAviso('No se pudo cambiar el fondo del tablero.')
      return
    }
    setBorrandoNiebla(false)
    setBoard((b) => ({ ...b, background_id: id }))
    try {
      // Cada fondo recuerda su propia niebla; uno nuevo nace completamente tapado
      setNiebla(id ? await cargarNiebla(supabase, board.id, id) : [])
    } catch {
      setNiebla([])
      setAviso('No se pudo leer la niebla de ese fondo.')
    }
    enviar('background')
  }

  const subirFondo = async (e) => {
    const archivo = e.target.files?.[0]
    e.target.value = ''
    if (!archivo) return
    setSubiendoFondo(true)
    let path = null
    try {
      const blob = await procesarFondo(archivo)
      path = `${board.id}/${crypto.randomUUID()}.jpg`
      const subida = await supabase.storage
        .from(BUCKET_FONDOS)
        .upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000' })
      if (subida.error) throw subida.error
      const nombre = archivo.name.replace(/\.[^.]+$/, '').trim().slice(0, 60) || 'Fondo'
      const r = await supabase.from('backgrounds').insert({ board_id: board.id, path, name: nombre }).select('id, path, name').single()
      if (r.error) throw r.error
      setFondos((prev) => [...prev, r.data])
      await ponerFondo(r.data) // al cargarlo, queda puesto y cubierto de niebla
    } catch (err) {
      if (path) supabase.storage.from(BUCKET_FONDOS).remove([path])
      setAviso('No se pudo subir el fondo. ¿Ejecutaste el SQL de la versión 0.4.0 en Supabase? (' + (err.message || 'error') + ')')
    } finally {
      setSubiendoFondo(false)
    }
  }

  const eliminarFondo = async (f) => {
    if (!window.confirm(`¿Eliminar el fondo "${f.name}" y su niebla? No se puede deshacer.`)) return
    const { error } = await supabase.from('backgrounds').delete().eq('id', f.id).eq('board_id', board.id)
    if (error) {
      setAviso('No se pudo eliminar el fondo.')
      return
    }
    supabase.storage.from(BUCKET_FONDOS).remove([f.path])
    setFondos((prev) => prev.filter((x) => x.id !== f.id))
    if (board.background_id === f.id) {
      setBorrandoNiebla(false)
      setBoard((b) => ({ ...b, background_id: null }))
      setNiebla([])
      enviar('background')
    }
  }

  const alBorrarNieblaEnVivo = (trazo) => enviar('fog-live', trazo)

  const alTerminarBorradoNiebla = (trazo) => {
    setNiebla((prev) => [...prev, trazo])
    enviar('fog-stroke', trazo)
    supabase
      .from('fog_strokes')
      .insert({ board_id: board.id, background_id: board.background_id, data: trazo })
      .then(({ error }) => {
        if (error) setAviso('No se pudo guardar el último borrado de niebla. Los jugadores lo ven, pero se perdería al recargar.')
      })
  }

  const deshacerNiebla = async () => {
    const ultimo = niebla[niebla.length - 1]
    if (!ultimo) return
    setNiebla((prev) => prev.slice(0, -1))
    enviar('fog-undo', { id: ultimo.id })
    const { error } = await supabase
      .from('fog_strokes')
      .delete()
      .eq('board_id', board.id)
      .eq('background_id', board.background_id)
      .eq('data->>id', ultimo.id)
    if (error) setAviso('No se pudo deshacer en la base de datos.')
  }

  const cubrirTodo = async () => {
    if (!window.confirm('¿Volver a tapar todo el fondo con niebla? No se puede deshacer.')) return
    setNiebla([])
    enviar('fog-clear')
    const { error } = await supabase
      .from('fog_strokes')
      .delete()
      .eq('board_id', board.id)
      .eq('background_id', board.background_id)
    if (error) setAviso('No se pudo tapar la niebla en la base de datos.')
  }

  const copiar = async (clave, texto) => {
    try {
      await navigator.clipboard.writeText(texto)
      setCopiado(clave)
      setTimeout(() => setCopiado(''), 1800)
    } catch {
      setAviso('No se pudo copiar automáticamente. Seleccioná el texto y copialo a mano.')
    }
  }

  const cerrarSesion = () => supabase.auth.signOut()

  if (!board) {
    return (
      <main className="center-screen">
        {aviso ? (
          <div className="card narrow">
            <h1>Algo salió mal</h1>
            <p className="error">{aviso}</p>
            <button className="btn" onClick={cerrarSesion}>
              Cerrar sesión
            </button>
          </div>
        ) : (
          <p className="muted">Cargando tablero…</p>
        )}
      </main>
    )
  }

  const enlace = `${window.location.origin}/t/${board.id}`
  const herramienta = { ...tool, size: tool.eraser ? tool.size * 3 : tool.size }

  // Las plantillas de PNJ (lista "PNJ") no se dibujan ni aparecen en "Tokens Activos":
  // solo sus copias, que son independientes entre sí.
  const enTablero = jugadores.filter((j) => !j.is_template)
  const tokensActivos = [
    ...enTablero.filter((j) => !j.is_npc),
    ...enTablero.filter((j) => j.is_npc),
  ]
  const plantillas = jugadores.filter((j) => j.is_template)
  const fondoActual = fondos.find((f) => f.id === board.background_id) || null
  const fondoUrl = fondoActual ? urlFondo(supabase, fondoActual.path) : null

  return (
    <div className="admin-layout">
      <header className="topbar">
        <strong>Tablero Virtual · Director</strong>
        <div className="row gap">
          <span
            className={`pill ${board.active ? 'on' : 'off'}`}
            title={
              board.active
                ? 'Los jugadores con el enlace y el código pueden ver el tablero.'
                : 'Los jugadores no pueden entrar. Vos podés dibujar igual.'
            }
          >
            {board.active ? 'Activado' : 'Desactivado'}
          </span>
          <button className="btn small-btn" onClick={alternarActivo}>
            {board.active ? 'Desactivar' : 'Activar'}
          </button>
          <span className="version">v{APP_VERSION}</span>
          <button className="btn small-btn" onClick={cerrarSesion}>
            Cerrar sesión
          </button>
        </div>
      </header>

      <div className="admin-body">
        <aside className="sidebar">
          {aviso && (
            <p className="error boxed" onClick={() => setAviso('')}>
              {aviso} <span className="muted">(tocá para cerrar)</span>
            </p>
          )}

          <section className="panel-card">
            <h2>Dibujo</h2>
            <label>Color</label>
            <div className="swatches">
              {COLORES.map((c) => (
                <button
                  key={c}
                  className={`swatch ${!tool.eraser && tool.color === c ? 'sel' : ''}`}
                  style={{ background: c }}
                  aria-label={`Color ${c}`}
                  onClick={() => setTool((t) => ({ ...t, color: c, eraser: false }))}
                />
              ))}
            </div>
            <label>Grosor</label>
            <div className="seg">
              {GROSORES.map((g) => (
                <button
                  key={g.valor}
                  className={`seg-btn ${tool.size === g.valor ? 'sel' : ''}`}
                  onClick={() => setTool((t) => ({ ...t, size: g.valor }))}
                >
                  {g.etiqueta}
                </button>
              ))}
            </div>
            <div className="row gap">
              <button
                className={`btn grow ${tool.eraser ? 'primary' : ''}`}
                onClick={() => setTool((t) => ({ ...t, eraser: !t.eraser }))}
              >
                Borrador
              </button>
              <button className="btn grow" onClick={deshacer} disabled={trazos.length === 0}>
                Deshacer
              </button>
            </div>
            <button className="btn danger full" onClick={borrarTodo} disabled={trazos.length === 0}>
              Borrar todo
            </button>
          </section>

          <section className="panel-card">
            <h2>Fondos</h2>
            <label className="btn small-btn file-btn full-file">
              {subiendoFondo ? 'Subiendo…' : 'Subir fondo'}
              <input type="file" accept="image/*" onChange={subirFondo} disabled={subiendoFondo} hidden />
            </label>
            <p className="hint">
              El fondo aparece tapado con niebla de guerra para los jugadores. Vos lo ves con 60 % de transparencia.
            </p>

            {fondos.length > 0 && (
              <ul className="fondo-list">
                {fondos.map((f) => {
                  const enUso = f.id === board.background_id
                  return (
                    <li key={f.id} className={`fondo-item ${enUso ? 'en-uso' : ''}`}>
                      <div className="fondo-mini" style={{ backgroundImage: `url("${urlFondo(supabase, f.path)}")` }} />
                      <span className="player-name">
                        {f.name}
                        {enUso && <span className="tag-pnj en">En uso</span>}
                      </span>
                      <div className="item-actions">
                        {!enUso && (
                          <button className="btn small-btn" onClick={() => ponerFondo(f)}>
                            Usar
                          </button>
                        )}
                        <button className="btn small-btn danger" onClick={() => eliminarFondo(f)}>
                          Eliminar
                        </button>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}

            {fondoActual && (
              <>
                <label>Niebla de guerra</label>
                <div className="seg">
                  {TAMANOS_GOMA.map((g) => (
                    <button
                      key={g.valor}
                      className={`seg-btn ${tamGoma === g.valor ? 'sel' : ''}`}
                      onClick={() => setTamGoma(g.valor)}
                    >
                      {g.etiqueta}
                    </button>
                  ))}
                </div>
                <button
                  className={`btn full ${borrandoNiebla ? 'primary' : ''}`}
                  onClick={() => setBorrandoNiebla((v) => !v)}
                >
                  {borrandoNiebla ? 'Goma de niebla activada' : 'Goma de niebla'}
                </button>
                <div className="row gap">
                  <button className="btn grow" onClick={deshacerNiebla} disabled={niebla.length === 0}>
                    Deshacer
                  </button>
                  <button className="btn grow" onClick={cubrirTodo} disabled={niebla.length === 0}>
                    Tapar todo
                  </button>
                </div>
                <button className="btn full" onClick={() => ponerFondo(null)}>
                  Quitar fondo
                </button>
                <p className="hint">
                  La goma solo borra la niebla, nunca el dibujo ni el fondo. Mientras está activada no se pueden mover tokens.
                </p>
              </>
            )}
          </section>

          <section className="panel-card">
            <h2>Tokens Activos</h2>
            {tokensActivos.length === 0 ? (
              <p className="hint" style={{ marginTop: 0 }}>
                Cuando un jugador cree su personaje o agregues un PNJ al tablero, va a aparecer acá.
              </p>
            ) : (
              <ul className="player-list">
                {tokensActivos.map((j) => (
                  <li key={j.id} className={`player-item token-activo ${j.visible ? '' : 'oculto'} ${j.dead ? 'muerto' : ''}`}>
                    <div className="avatar-bg" style={estiloAvatar(j)}>
                      {!j.avatar && inicial(j.name)}
                    </div>
                    <span className="player-name">
                      {j.name}
                      {j.is_npc && <span className="tag-pnj">PNJ</span>}
                    </span>
                    <div className="item-actions">
                      {!j.is_npc && (
                        <button className="btn small-btn" onClick={() => alternarToken(j)}>
                          {j.visible ? 'Ocultar' : 'Mostrar'}
                        </button>
                      )}
                      <button className="btn small-btn danger" onClick={() => alternarMuerto(j)}>
                        {j.dead ? 'Revivir' : 'Muerto'}
                      </button>
                      <button
                        className="btn small-btn btn-quitar"
                        onClick={() => quitarToken(j)}
                        title={`Quitar a ${j.name} del tablero`}
                      >
                        <IconoTacho />
                        Quitar
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <p className="hint">Arrastrá cualquier token sobre el tablero para moverlo.</p>
          </section>

          <section className="panel-card">
            <h2>Acceso</h2>
            <label>Enlace para los jugadores</label>
            <div className="copy-row">
              <input className="input" readOnly value={enlace} onFocus={(e) => e.target.select()} />
              <button className="btn" onClick={() => copiar('enlace', enlace)}>
                {copiado === 'enlace' ? '¡Copiado!' : 'Copiar'}
              </button>
            </div>
            <label>Código de acceso</label>
            <div className="copy-row">
              <input className="input code-input" readOnly value={board.access_code} />
              <button className="btn" onClick={() => copiar('codigo', board.access_code)}>
                {copiado === 'codigo' ? '¡Copiado!' : 'Copiar'}
              </button>
            </div>
            <button className="btn full" onClick={renovarCodigo}>
              Renovar código
            </button>
          </section>
        </aside>

        <main className="stage">
          <BoardCanvas
            strokes={trazos}
            canDraw
            tool={herramienta}
            onLive={alDibujarEnVivo}
            onCommit={alTerminarTrazo}
            fondo={fondoUrl}
            clase={borrandoNiebla ? 'borrando-niebla' : ''}
          >
            {/* Capas, de abajo hacia arriba: PNJ, niebla, jugadores.
                Así la niebla tapa a los PNJ (los jugadores no los ven) pero no a los jugadores. */}
            <TokenLayer
              clase="capa-pnj"
              tokens={enTablero.filter((j) => j.is_npc)}
              canMove={() => !borrandoNiebla}
              onLive={alMoverEnVivo}
              onCommit={alSoltarToken}
            />
            {fondoUrl && (
              <FogLayer
                strokes={niebla}
                opacity={OPACIDAD_NIEBLA_ADMIN}
                canErase={borrandoNiebla}
                size={tamGoma}
                onLive={alBorrarNieblaEnVivo}
                onCommit={alTerminarBorradoNiebla}
              />
            )}
            <TokenLayer
              clase="capa-jugadores"
              tokens={enTablero.filter((j) => !j.is_npc)}
              canMove={() => !borrandoNiebla}
              onLive={alMoverEnVivo}
              onCommit={alSoltarToken}
            />
          </BoardCanvas>

          <section className="panel-card npc-card">
            <h2>PNJ</h2>
            <form className="npc-form" onSubmit={crearNpc}>
              <div
                className="avatar-bg npc-preview"
                style={npcAvatar ? estiloAvatar({ avatar: npcAvatar }) : estiloAvatar({ id: 'nuevo-pnj' })}
              >
                {!npcAvatar && inicial(npcNombre)}
              </div>
              <input
                className="input npc-name"
                value={npcNombre}
                onChange={(e) => setNpcNombre(e.target.value)}
                maxLength={24}
                placeholder="Nombre del PNJ"
                autoComplete="off"
              />
              <label className="btn small-btn file-btn">
                {npcAvatar ? 'Cambiar imagen' : 'Subir imagen'}
                <input type="file" accept="image/*" onChange={elegirAvatarNpc} hidden />
              </label>
              {npcAvatar && (
                <button type="button" className="btn small-btn" onClick={() => setNpcAvatar(null)}>
                  Quitar imagen
                </button>
              )}
              <button className="btn small-btn primary" type="submit" disabled={creandoNpc || !npcNombre.trim()}>
                {creandoNpc ? 'Creando…' : 'Crear PNJ'}
              </button>
            </form>

            {plantillas.length === 0 ? (
              <p className="hint">
                Todavía no creaste ningún PNJ. Cada vez que lo agregues al tablero se crea una copia nueva, y cada copia se maneja sola desde Tokens Activos.
              </p>
            ) : (
              <ul className="player-list npc-list">
                {plantillas.map((t) => {
                  const enMesa = jugadores.filter((p) => p.template_id === t.id).length
                  return (
                    <li key={t.id} className="player-item">
                      <div className="avatar-bg" style={estiloAvatar(t)}>
                        {!t.avatar && inicial(t.name)}
                      </div>
                      <span className="player-name">
                        <span className="nombre-txt">{t.name}</span>
                        {enMesa > 0 && <span className="tag-pnj en">{enMesa} en el tablero</span>}
                      </span>
                      <div className="item-actions">
                        <button className="btn small-btn primary" onClick={() => agregarInstancia(t)}>
                          Agregar al tablero
                        </button>
                        <button className="btn small-btn danger" onClick={() => eliminarPlantilla(t)}>
                          Eliminar
                        </button>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        </main>
      </div>
    </div>
  )
}
