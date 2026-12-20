import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Activity, ArrowRight, ArrowUp, ChevronRight, Clock, Cpu, Database, Download,
  Gauge, Globe, History, Info, Layers, MapPin, Minus, Plane, Plus, RefreshCw, Route, Search,
  ShieldCheck, SlidersHorizontal, Timer, X,
} from 'lucide-react'
import L from 'leaflet'
import { MapContainer, Polyline, TileLayer, ZoomControl, useMap } from 'react-leaflet'

const API_BASE = 'http://localhost:8000/api/v1'
const SERVICE_LINKS = [
  { label: 'Prometheus', href: 'http://localhost:9090/targets', hint: 'Target scrape aktif' },
  { label: 'Grafana', href: 'http://localhost:3000/', hint: 'Dashboard visual metrik' },
  { label: 'API docs', href: 'http://localhost:8000/docs', hint: 'Swagger OpenAPI' },
  { label: 'Metrik', href: `${API_BASE}/metrics`, hint: 'Endpoint metrik Prometheus' },
]
const DEMO_KEYS = {
  viewer: 'demo-viewer-key',
}

const num = (value, digits = 0) => {
  const n = Number(value)
  if (!Number.isFinite(n)) return '—'
  return n.toLocaleString('id-ID', { minimumFractionDigits: digits, maximumFractionDigits: digits })
}

const MAX_MARKERS = 250

const haversineKm = (lat1, lon1, lat2, lon2) => {
  const toRad = (v) => v * Math.PI / 180
  const dLat = toRad(lat2 - lat1)
  const dLon = toRad(lon2 - lon1)
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

const downloadCsv = (rows, columns, filename) => {
  const escape = (value) => `"${String(value ?? '').replaceAll('"', '""')}"`
  const lines = [columns.map((c) => c.label).join(','),
    ...rows.map((row) => columns.map((c) => escape(row[c.key])).join(','))]
  const blob = new Blob([`\uFEFF${lines.join('\n')}`], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
}

const onActivate = (handler) => (event) => {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    handler()
  }
}

const FLOW_STEPS = [
  {
    icon: Database, title: 'Sumber data', text: 'OpenSky global, difilter ke ruang udara Indonesia.',
    meta: 'polling 30 detik · archive snapshot per jam · riwayat bandara harian',
  },
  {
    icon: Activity, title: 'Ingest', text: 'Redpanda, Bronze JSONL, quality gate, DLQ.',
    meta: 'event-time · dedup · lateness',
  },
  {
    icon: Layers, title: 'Lakehouse', text: 'Silver tervalidasi, Gold mart, feature store.',
    meta: 'parquet berversi · lineage',
  },
  {
    icon: Gauge, title: 'Serving', text: 'FastAPI, peta live, dan metrik.',
    meta: 'RBAC · REST · observability',
  },
]

// Path ikon Plane dari lucide-react—sama seperti ikon di header—dipakai untuk marker canvas.
const planeIconPath = new Path2D(
  'M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z',
)

// Canvas renderer: ratusan pesawat digambar sekali per frame, bukan marker DOM.
// Arah mengikuti true_track_deg; tooltip memakai textContent (bukan HTML mentah).
const FleetLayer = L.Layer.extend({
  onAdd(map) {
    this._map = map
    this._canvas = L.DomUtil.create('canvas', 'fleet-canvas')
    Object.assign(this._canvas.style, {
      position: 'absolute', top: '0', left: '0', pointerEvents: 'none', zIndex: 450,
    })
    map.getPanes().overlayPane.appendChild(this._canvas)

    this._tooltip = L.DomUtil.create('div', 'fleet-tooltip')
    this._tooltip.style.display = 'none'
    map.getContainer().appendChild(this._tooltip)

    const pointFrom = (event) => L.DomEvent.getMousePosition(event, map.getContainer())
    const hitAt = (position) => position
      ? (this._points || []).find(
        (point) => Math.hypot(point.x - position.x, point.y - position.y) < 12,
      )
      : null

    this._onMove = (event) => {
      const position = pointFrom(event)
      const hit = hitAt(position)
      if (!hit) {
        this._tooltip.style.display = 'none'
        return
      }
      const f = hit.flight
      const title = document.createElement('strong')
      title.textContent = f.callsign?.trim() || f.icao24
      const country = document.createTextNode(f.origin_country || 'asal tidak diketahui')
      const stats = document.createTextNode(
        `Ketinggian ${num(f.altitude_m)} m · ${num(f.velocity_kmh)} km/jam · arah ${num(f.true_track_deg)}°`,
      )
      this._tooltip.replaceChildren(title, document.createElement('br'), country,
        document.createElement('br'), stats)
      this._tooltip.style.left = `${Math.min(position.x + 14, map.getSize().x - 240)}px`
      this._tooltip.style.top = `${position.y + 14}px`
      this._tooltip.style.display = 'block'
    }
    this._onClick = (event) => {
      const hit = hitAt(pointFrom(event))
      if (hit && this._onSelect) this._onSelect(hit.flight.icao24)
    }
    // Pasang handler di container peta, bukan canvas: canvas tidak menangkap
    // mouse, jadi drag/zoom Leaflet tetap bekerja.
    L.DomEvent.on(map.getContainer(), 'mousemove', this._onMove)
    L.DomEvent.on(map.getContainer(), 'click', this._onClick)

    this._onMoveReset = () => {
      if (this._tooltip) this._tooltip.style.display = 'none'
      this.redraw()
    }
    map.on('move resize zoom viewreset', this._onMoveReset, this)
    this._lastPositions = new Map()
    this._flightsUpdatedAt = performance.now()
    const tick = () => {
      this.redraw()
      this._rafId = requestAnimationFrame(tick)
    }
    this._rafId = requestAnimationFrame(tick)
  },

  onRemove(map) {
    if (this._rafId) cancelAnimationFrame(this._rafId)
    map.off('move resize zoom viewreset', this._onMoveReset, this)
    L.DomEvent.off(map.getContainer(), 'mousemove', this._onMove)
    L.DomEvent.off(map.getContainer(), 'click', this._onClick)
    this._tooltip?.remove()
    this._canvas?.remove()
  },

  setFlights(flights, selected, onSelect) {
    this._flights = flights
    this._selected = selected
    this._onSelect = onSelect
    this._flightsUpdatedAt = performance.now()
    this.redraw()
  },

  redraw() {
    const map = this._map
    const canvas = this._canvas
    if (!map || !canvas) return
    const size = map.getSize()
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    canvas.width = Math.round(size.x * dpr)
    canvas.height = Math.round(size.y * dpr)
    canvas.style.width = `${size.x}px`
    canvas.style.height = `${size.y}px`
    L.DomUtil.setPosition(canvas, map.containerPointToLayerPoint([0, 0]))

    const ctx = canvas.getContext('2d')
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, size.x, size.y)
    this._points = []
    const now = performance.now()
    const dt = Math.min(Math.max((now - (this._flightsUpdatedAt || now)) / 1000, 0), 45)
    const blend = Math.min(dt / 1.2, 1)
    const nextPositions = new Map()
    for (const f of this._flights || []) {
      const baseLat = Number(f.latitude)
      const baseLng = Number(f.longitude)
      if (!Number.isFinite(baseLat) || !Number.isFinite(baseLng)) continue
      const speedMs = (Number(f.velocity_kmh) || 0) / 3.6
      const heading = Number(f.true_track_deg)
      let targetLat = baseLat
      let targetLng = baseLng
      if (speedMs > 5 && Number.isFinite(heading)) {
        const rad = (heading * Math.PI) / 180
        const dist = speedMs * dt
        targetLat = baseLat + (dist * Math.cos(rad)) / 111320
        const cosLat = Math.max(Math.cos((baseLat * Math.PI) / 180), 0.1)
        targetLng = baseLng + (dist * Math.sin(rad)) / (111320 * cosLat)
      }
      const prev = this._lastPositions?.get(f.icao24)
      const lat = prev && blend < 1 ? prev.lat + (targetLat - prev.lat) * blend : targetLat
      const lng = prev && blend < 1 ? prev.lng + (targetLng - prev.lng) * blend : targetLng
      nextPositions.set(f.icao24, { lat, lng })
      const point = map.latLngToContainerPoint([lat, lng])
      if (point.x < -16 || point.y < -16 || point.x > size.x + 16 || point.y > size.y + 16) continue
      this._points.push({ x: point.x, y: point.y, flight: f })

      const chosen = f.icao24 === this._selected
      ctx.save()
      ctx.translate(point.x, point.y)
      if (chosen) {
        ctx.beginPath()
        ctx.arc(0, 0, 13, 0, Math.PI * 2)
        ctx.strokeStyle = '#2a6cb0'
        ctx.lineWidth = 2
        ctx.stroke()
      }
      // Ikon lucide menghadap kanan-atas; geser 45° supaya nol derajat menghadap utara.
      ctx.rotate(((Number.isFinite(heading) ? heading : 0) - 45) * Math.PI / 180)
      ctx.scale(0.8, 0.8)
      ctx.translate(-12, -12)
      ctx.lineJoin = 'round'
      ctx.strokeStyle = 'rgba(255,255,255,0.95)'
      ctx.lineWidth = 3.4
      ctx.stroke(planeIconPath)
      ctx.fillStyle = chosen ? '#17466f' : '#2a6cb0'
      ctx.fill(planeIconPath)
      ctx.strokeStyle = chosen ? '#17466f' : '#2a6cb0'
      ctx.lineWidth = 0.8
      ctx.stroke(planeIconPath)
      ctx.restore()
    }
    this._lastPositions = nextPositions
  },
})

function AircraftLayer({ flights, selected, onSelect }) {
  const map = useMap()
  const layerRef = useRef(null)

  useEffect(() => {
    const layer = new FleetLayer()
    layerRef.current = layer
    layer.addTo(map)
    return () => {
      layer.remove()
      layerRef.current = null
    }
  }, [map])

  useEffect(() => {
    layerRef.current?.setFlights(flights, selected, onSelect)
  }, [flights, selected, onSelect])

  return null
}

function FocusController({ focused }) {
  const map = useMap()
  const lat = Number(focused?.latitude)
  const lng = Number(focused?.longitude)
  useEffect(() => {
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return
    map.flyTo([lat, lng], Math.max(map.getZoom(), 5), { duration: 0.8 })
  }, [map, lat, lng])
  return null
}

function StatusDot({ tone = 'ok' }) {
  return <span className={`status-dot status-${tone}`} />
}

function Panel({ title, kicker, action, children, className = '' }) {
  return (
    <section className={`card ${className}`}>
      {(title || kicker || action) && (
        <div className="card-head">
          <div>
            {kicker && <p className="kicker">{kicker}</p>}
            {title && <h2 className="card-title">{title}</h2>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  )
}

function FloatCard({ title, kicker, action, className = '', compact = false, open = true, onToggle, toggleSide = 'right', collapsedIcon: CollapsedIcon, children }) {
  const toggle = (
    <button type="button" className="float-toggle" onClick={onToggle}
      aria-expanded
      aria-label={`Minimalkan ${title}`} title="Minimalkan">
      <Minus size={12} />
    </button>
  )
  const reopen = (
    <button type="button" className="float-toggle float-toggle-icon" onClick={onToggle}
      aria-expanded={false} aria-label={`Buka ${title}`} title="Buka">
      {CollapsedIcon ? <CollapsedIcon size={19} className="float-collapsed-icon" /> : <Plus size={16} />}
    </button>
  )
  return (
    <section className={`float-card ${compact ? 'float-card-compact' : ''} ${open ? '' : 'float-card-collapsed'} ${className}`}>
      <div className="float-card-head">
        {open ? <>
          {toggleSide === 'left' && <span className="float-card-toggle-left">{toggle}</span>}
          <div className="float-card-text">
            {kicker && <p className="kicker">{kicker}</p>}
            <h2 className="float-card-title">{title}</h2>
          </div>
          <div className="float-card-actions">
            {action}
            {toggleSide !== 'left' && toggle}
          </div>
        </> : <div className="float-collapsed-button">{reopen}</div>}
      </div>
      {open && <div className="float-card-body">{children}</div>}
    </section>
  )
}

function Stat({ icon: Icon, label, value, unit, hint }) {
  return (
    <div className="stat">
      <div className="stat-top">
        <span className="stat-label">{label}</span>
        <Icon size={14} className="stat-icon" />
      </div>
      <div className="stat-value">
        <span className="mono">{value}</span>
        {unit && <span className="stat-unit">{unit}</span>}
      </div>
      <p className="stat-hint">{hint}</p>
    </div>
  )
}

function SearchBox({ value, onChange, placeholder, label, suggestions = [] }) {
  const [open, setOpen] = useState(false)
  const items = suggestions.slice(0, 8)
  const choose = (next) => {
    onChange(next)
    setOpen(false)
  }
  return (
    <div className="search-wrap">
      <label className="search-field">
        <Search size={14} />
        <input
          value={value}
          onChange={(event) => { onChange(event.target.value); setOpen(true) }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 120)}
          onKeyDown={(event) => { if (event.key === 'Escape') setOpen(false) }}
          placeholder={placeholder}
          aria-label={label}
          autoComplete="off"
        />
      </label>
      {open && items.length > 0 && (
        <div className="suggest-list" role="listbox" aria-label={`Saran ${label}`}>
          {items.map((item) => (
            <button key={`${item.kind}-${item.value}`} type="button" className="suggest-item"
              onMouseDown={(event) => { event.preventDefault(); choose(item.value) }}>
              <span className="suggest-kind">{item.kind}</span>
              <span className="suggest-value mono">{item.value}</span>
              {item.hint && <span className="suggest-hint">{item.hint}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function LiveMap({ flights, total, freshness, selected, onSelect, route }) {
  const focused = useMemo(
    () => flights.find((f) => f.icao24 === selected) || null,
    [flights, selected],
  )
  const routePositions = useMemo(
    () => (route?.path || [])
      .map((p) => [Number(p.latitude), Number(p.longitude)])
      .filter(([lat, lon]) => Number.isFinite(lat) && Number.isFinite(lon)),
    [route],
  )

  return (
    <div className="live-map-canvas">
      <MapContainer center={[-2.5, 118]} zoom={5} minZoom={4} scrollWheelZoom
        zoomControl={false} className="ops-map">
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        {routePositions.length > 1 && (
          <Polyline
            positions={routePositions}
            pathOptions={{ color: '#2a6cb0', weight: 3, opacity: 0.8, dashArray: '6 8' }}
          />
        )}
        <AircraftLayer flights={flights} selected={selected} onSelect={onSelect} />
        <FocusController focused={focused} />
        <ZoomControl position="bottomleft" />
      </MapContainer>

      {!flights.length && (
        <div className="map-empty">
          <p className="map-empty-title">Menunggu data live Indonesia</p>
          <p className="map-empty-sub">Pastikan producer OpenSky dan API berjalan.</p>
        </div>
      )}

      <div className="live-reticle" aria-hidden="true" />
      <div className="map-legend">
        <span className="badge badge-live"><StatusDot /> OPENSKY · INDONESIA</span>
        <span className="badge"><Clock size={11} /> {freshness ? `${freshness} lalu` : 'sinkronisasi…'}</span>
        <span className="badge badge-count">{num(flights.length)} dari {num(total)} pesawat ditampilkan</span>
        {route?.available && <span className="badge">Rute {num(routePositions.length)} titik</span>}
      </div>
    </div>
  )
}

function LiveFilterRail({ countries, query, setQuery, country, setCountry, status, setStatus,
  sort, setSort, counts, suggestions, onReset, open, onToggle }) {
  return (
    <FloatCard kicker="Kontrol" title="Filter" compact open={open} onToggle={onToggle}
      collapsedIcon={SlidersHorizontal} className="float-filter"
      action={<span className="badge mono">{num(counts.filtered)}</span>}>
        <div className="rail-controls">
          <div className="rail-field">
            <span>Cari pesawat</span>
            <SearchBox value={query} onChange={setQuery}
              placeholder="Callsign, ICAO24, negara" label="Cari pesawat" suggestions={suggestions} />
          </div>
          <label className="rail-field">
            <span>Negara</span>
            <select className="select-field" value={country} onChange={(e) => setCountry(e.target.value)}>
              <option value="ALL">Semua negara</option>
              {countries.map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
          </label>
          <label className="rail-field">
            <span>Kondisi</span>
            <select className="select-field" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="ALL">Semua kondisi</option>
              <option value="air">Perkiraan di udara</option>
              <option value="ground">Perkiraan di darat</option>
            </select>
          </label>
          <label className="rail-field">
            <span>Urutkan</span>
            <select className="select-field" value={sort} onChange={(e) => setSort(e.target.value)}>
              <option value="altitude">Ketinggian tertinggi</option>
              <option value="speed">Kecepatan tertinggi</option>
            </select>
          </label>
        </div>
        <div className="rail-counts">
          <div><span>Lolos filter</span><b className="mono">{num(counts.filtered)}</b></div>
          <div><span>Di udara</span><b className="mono">{num(counts.airborne)}</b></div>
          <div><span>Negara</span><b className="mono">{num(counts.countries)}</b></div>
        </div>
        <p className="rail-note">Kondisi diturunkan dari altitude dan kecepatan state OpenSky, bukan kolom <code>on_ground</code>.</p>
        <button type="button" className="button button-quiet rail-reset" onClick={onReset}>
          <RefreshCw size={12} /> Reset filter
        </button>
    </FloatCard>
  )
}

function LiveTable({ flights, allCount, selected, onSelect, open, onToggle }) {
  return (
    <FloatCard kicker="Daftar pesawat" title="Flight strip" compact open={open} onToggle={onToggle}
      collapsedIcon={Route} toggleSide="left" className="float-table"
      action={<span className="badge">{num(flights.length)} dari {num(allCount)}</span>}>
      <div className="table-wrap live-table-wrap">
        <table className="data-table live-table">
          <thead>
            <tr>
              <th>Callsign</th><th>ICAO24</th><th>Negara</th><th>Ketinggian</th><th>Kecepatan</th><th>Arah</th>
            </tr>
          </thead>
          <tbody>
            {flights.map((f) => (
              <tr key={f.icao24}
                className={selected === f.icao24 ? 'live-row-active' : ''}
                tabIndex={0}
                onClick={() => onSelect(f.icao24)}
                onKeyDown={onActivate(() => onSelect(f.icao24))}>
                <td><b className="mono">{f.callsign?.trim() || '—'}</b></td>
                <td className="mono dim">{f.icao24}</td>
                <td className="col-country">{f.origin_country || '—'}</td>
                <td className="mono">{num(f.altitude_m)} m</td>
                <td className="mono">{num(f.velocity_kmh)} km/j</td>
                <td className="mono">{Number.isFinite(Number(f.true_track_deg)) ? `${num(f.true_track_deg)}°` : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!flights.length && <p className="empty-note">Tidak ada pesawat yang cocok dengan filter ini.</p>}
      </div>
      <p className="strip-foot">40 baris teratas dari hasil filter. Klik baris untuk membuka detail pesawat di bawah dan memusatkan peta.</p>
    </FloatCard>
  )
}

function AircraftDetail({ flight, airports, freshness, onOpenModel, fleet, route, routeLoading, open, onToggle }) {
  const nearest = useMemo(() => {
    const lat = Number(flight?.latitude)
    const lon = Number(flight?.longitude)
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null
    return airports
      .map((a) => ({ ...a, km: haversineKm(lat, lon, Number(a.latitude), Number(a.longitude)) }))
      .filter((a) => Number.isFinite(a.km))
      .sort((a, b) => a.km - b.km)[0] || null
  }, [flight, airports])

  const completeness = useMemo(() => {
    if (!flight) return { score: 0, filled: 0, total: 8 }
    const values = [flight.callsign, flight.origin_country, flight.latitude, flight.longitude,
      flight.altitude_m, flight.velocity_kmh, flight.true_track_deg, flight.last_updated]
    const filled = values.filter((v) => v !== null && v !== undefined && v !== '').length
    return { score: Math.round((filled / values.length) * 100), filled, total: values.length }
  }, [flight])

  const speedPct = useMemo(() => {
    const max = Math.max(...fleet.map((f) => Number(f.velocity_kmh) || 0), 1)
    return Math.min(100, Math.round((Number(flight?.velocity_kmh) || 0) / max * 100))
  }, [flight, fleet])

  const airborne = Number(flight?.altitude_m) > 0 && Number(flight?.velocity_kmh) > 20

  return (
    <FloatCard kicker="Pesawat dipilih"
      title={flight ? (flight.callsign?.trim() || flight.icao24) : 'Belum ada pilihan'}
      compact className="float-detail" open={open} onToggle={onToggle} toggleSide="left"
      collapsedIcon={Plane}
      action={flight ? <span className="badge mono">{flight.icao24}</span> : null}>
        {!flight ? (
          <p className="empty-note">Klik baris di flight strip atau pesawat di peta untuk melihat detail.</p>
        ) : (
          <div className="detail-body">
            <div className="detail-hero">
              <div className="detail-ident">
                <b>{flight.callsign?.trim() || flight.icao24}</b>
                <span>{flight.origin_country || 'Asal tidak diketahui'}</span>
              </div>
              <span className={`detail-status ${airborne ? 'detail-status-air' : 'detail-status-ground'}`}>
                <StatusDot tone={airborne ? 'ok' : 'warn'} />
                {airborne ? 'Perkiraan di udara' : 'Perkiraan di darat'}
              </span>
            </div>

            <div className="detail-section">
              <p className="detail-label">Posisi & bandara terdekat</p>
              <div className="detail-grid">
                <div><span>Latitude</span><b className="mono">{num(Number(flight.latitude), 3)}</b></div>
                <div><span>Longitude</span><b className="mono">{num(Number(flight.longitude), 3)}</b></div>
                <div><span>Bandara</span><b>{nearest ? `${nearest.iata_code || nearest.icao_code} · ${nearest.name}` : '-'}</b></div>
                <div><span>Jarak</span><b className="mono">{nearest ? `${num(nearest.km, 1)} km` : '-'}</b></div>
              </div>
              <p className="detail-hint">Dari {num(airports.length)} bandara yang dimuat · update {freshness ? `${freshness} lalu` : 'menunggu'}</p>
            </div>

            <div className="detail-section">
              <p className="detail-label">Rute / jejak penerbangan</p>
              <div className="detail-grid">
                <div><span>Status rute</span><b>{routeLoading ? 'Memuat…' : (route?.available ? 'Tersedia' : 'Belum tersedia')}</b></div>
                <div><span>Titik jejak</span><b className="mono">{route?.path?.length ? num(route.path.length) : '—'}</b></div>
                <div><span>Mulai jejak</span><b className="mono">{route?.startTime ? new Date(route.startTime * 1000).toLocaleTimeString('id-ID') : '—'}</b></div>
                <div><span>Akhir jejak</span><b className="mono">{route?.endTime ? new Date(route.endTime * 1000).toLocaleTimeString('id-ID') : '—'}</b></div>
              </div>
              <p className="detail-hint">
                {route?.available
                  ? 'Garis putus-putus biru di peta menunjukkan jejak OpenSky untuk pesawat ini.'
                  : 'OpenSky tidak selalu menyediakan jejak untuk semua pesawat.'}
              </p>
            </div>

            <div className="detail-section">
              <p className="detail-label">Kecepatan & arah</p>
              <div className="detail-grid">
                <div><span>Kecepatan</span><b className="mono">{num(flight.velocity_kmh)} km/j</b></div>
                <div><span>Ketinggian</span><b className="mono">{num(flight.altitude_m)} m</b></div>
                <div><span>Arah</span><b className="mono">{Number.isFinite(Number(flight.true_track_deg)) ? `${num(flight.true_track_deg)}°` : '—'}</b></div>
                <div><span>Vertikal</span><b className="mono">{Number.isFinite(Number(flight.vertical_rate_ms)) ? `${num(flight.vertical_rate_ms, 1)} m/s` : '—'}</b></div>
              </div>
              <div className="detail-bar"><i style={{ width: `${speedPct}%` }} /></div>
              <p className="detail-hint">{speedPct}% dari kecepatan tertinggi pada armada terpantau</p>
            </div>

            <div className="detail-section">
              <p className="detail-label">Kelengkapan state</p>
              <div className="detail-model">
                <b className="mono">{completeness.score}%</b>
                <span className="detail-hint">{completeness.filled} dari {completeness.total} field terisi</span>
              </div>
              <div className="detail-bar"><i style={{ width: `${completeness.score}%` }} /></div>
            </div>

            <div className="detail-section">
              <p className="detail-label">Prediksi delay Indonesia</p>
              <div className="detail-model">
                <div>
                  <b>Belum tersedia</b>
                  <p className="detail-hint">Belum ada label jadwal dan waktu aktual untuk melatih model Indonesia.</p>
                </div>
                <button type="button" className="button button-quiet" onClick={onOpenModel}>Lihat kesiapan</button>
              </div>
            </div>
          </div>
        )}
    </FloatCard>
  )
}

function LiveWorkspace({ tracks, allCount, freshness, selected, onSelect, airports,
  onOpenModel, selectedTrack, trackLoading }) {
  const [query, setQuery] = useState('')
  const [country, setCountry] = useState('ALL')
  const [status, setStatus] = useState('ALL')
  const [sort, setSort] = useState('altitude')
  const [panels, setPanels] = useState({ filter: true, stats: true, table: true, detail: true })
  const togglePanel = (key) => setPanels((current) => ({ ...current, [key]: !current[key] }))
  const selectFlight = (icao) => {
    onSelect(icao)
    if (icao) setPanels((current) => ({ ...current, detail: true }))
  }

  const countries = useMemo(() => {
    const counts = new Map()
    for (const flight of tracks) {
      const name = flight.origin_country
      if (name) counts.set(name, (counts.get(name) || 0) + 1)
    }
    return ['ALL', ...[...counts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 30)
      .map(([name]) => name)]
  }, [tracks])

  const suggestions = useMemo(() => {
    const term = query.trim().toLowerCase()
    const seen = new Set()
    const out = []
    for (const flight of tracks) {
      const callsign = String(flight.callsign || '').trim()
      const origin = String(flight.origin_country || '')
      const icao = String(flight.icao24 || '')
      for (const item of [
        callsign && { value: callsign, kind: 'Callsign', hint: origin },
        origin && { value: origin, kind: 'Negara' },
        icao && { value: icao, kind: 'ICAO24' },
      ]) {
        if (!item || seen.has(`${item.kind}:${item.value}`)) continue
        if (term && !item.value.toLowerCase().includes(term)) continue
        seen.add(`${item.kind}:${item.value}`)
        out.push(item)
        if (out.length >= 8) return out
      }
    }
    return out
  }, [tracks, query])

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase()
    return tracks.filter((f) => {
      if (term && !String(f.callsign || '').toLowerCase().includes(term)
        && !String(f.icao24 || '').toLowerCase().includes(term)
        && !String(f.origin_country || '').toLowerCase().includes(term)) return false
      if (country !== 'ALL' && f.origin_country !== country) return false
      const airborne = Number(f.altitude_m) > 0 && Number(f.velocity_kmh) > 20
      if (status === 'air' && !airborne) return false
      if (status === 'ground' && airborne) return false
      return true
    })
  }, [tracks, query, country, status])

  const sorted = useMemo(() => {
    const key = sort === 'speed' ? 'velocity_kmh' : 'altitude_m'
    return [...filtered].sort((a, b) => Number(b[key] || 0) - Number(a[key] || 0))
  }, [filtered, sort])

  const mapFlights = useMemo(() => {
    return sorted
  }, [sorted, selected, tracks])

  const stats = useMemo(() => {
    const mean = (key) => {
      const values = filtered.map((f) => Number(f[key])).filter(Number.isFinite)
      return values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0
    }
    return {
      speed: Math.round(mean('velocity_kmh')),
      altitude: Math.round(mean('altitude_m')),
      airborne: filtered.filter((f) => Number(f.altitude_m) > 0 && Number(f.velocity_kmh) > 20).length,
      countries: new Set(filtered.map((f) => f.origin_country).filter(Boolean)).size,
    }
  }, [filtered])

  const selectedFlight = useMemo(
    () => tracks.find((f) => f.icao24 === selected) || null,
    [tracks, selected],
  )

  const reset = () => {
    setQuery('')
    setCountry('ALL')
    setStatus('ALL')
    setSort('altitude')
    onSelect(null)
  }

  return (
    <div className="live-stage">
      <LiveMap flights={mapFlights} total={filtered.length} freshness={freshness}
        selected={selected} onSelect={selectFlight} route={selectedTrack} />

      <div className="live-dock live-left-dock">
        <LiveTable flights={sorted} allCount={filtered.length}
          selected={selected} onSelect={selectFlight}
          open={panels.table} onToggle={() => togglePanel('table')} />

        {selectedFlight && (
          <AircraftDetail flight={selectedFlight} airports={airports} freshness={freshness}
            onOpenModel={onOpenModel} fleet={tracks}
            route={selectedTrack} routeLoading={trackLoading}
            open={panels.detail} onToggle={() => togglePanel('detail')} />
        )}
      </div>

      <div className="live-dock">
        <LiveFilterRail countries={countries} query={query} setQuery={setQuery}
          country={country} setCountry={setCountry} status={status} setStatus={setStatus}
          sort={sort} setSort={setSort} suggestions={suggestions} onReset={reset}
          counts={{ filtered: filtered.length, airborne: stats.airborne, countries: stats.countries }}
          open={panels.filter} onToggle={() => togglePanel('filter')} />

        <FloatCard kicker="Telemetri" title="Live" className="float-stats" compact
          collapsedIcon={Activity} open={panels.stats} onToggle={() => togglePanel('stats')}>
          <div className="telemetry-row">
            <span title={`Dari ${num(allCount)} state aktif`}><Plane size={11} /><b className="mono">{num(filtered.length)}</b><i>pesawat</i></span>
            <span title="Kecepatan rata-rata hasil filter"><Gauge size={11} /><b className="mono">{num(stats.speed)}</b><i>km/j</i></span>
            <span title="Ketinggian rata-rata posisi terakhir"><ArrowUp size={11} /><b className="mono">{num(stats.altitude)}</b><i>m</i></span>
            <span title="Sejak update terakhir"><Clock size={11} /><b className="mono">{freshness || '—'}</b><i>umur data</i></span>
          </div>
        </FloatCard>
      </div>
    </div>
  )
}

function ObservabilityLinks() {
  return (
    <div className="observability-links">
      {SERVICE_LINKS.map((link) => (
        <a key={link.label} className="observability-link" href={link.href}
          target="_blank" rel="noreferrer" title={link.hint}>
          <span className="observability-dot" />
          <span className="observability-copy"><b>{link.label}</b><small>{link.hint}</small></span>
          <span aria-hidden="true">↗</span>
        </a>
      ))}
    </div>
  )
}

function ServiceFooter() {
  return (
    <footer className="service-footer" aria-label="Tautan layanan">
      <div className="footer-inner">
        <span className="footer-label">Observability</span>
        <div className="footer-links">
          {SERVICE_LINKS.map((link) => (
            <a key={link.label} className="footer-link" href={link.href}
              target="_blank" rel="noreferrer" title={link.hint}>
              <span className="footer-dot" /> {link.label} <span aria-hidden="true">↗</span>
            </a>
          ))}
        </div>
        <span className="footer-note">
          Lihat panel <b>Observability</b> di tab Kualitas untuk ringkasan lengkap.
        </span>
      </div>
    </footer>
  )
}

function DetailDrawer({ detail, onClose }) {
  useEffect(() => {
    if (!detail) return undefined
    const onKey = (event) => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [detail, onClose])

  if (!detail) return null
  const columns = detail.columns || []
  return (
    <div className="drawer-backdrop" onMouseDown={onClose}>
      <aside className="drawer" role="dialog" aria-modal="true" aria-label={detail.title}
        onMouseDown={(event) => event.stopPropagation()}>
        <div className="drawer-head">
          <div>
            <p className="kicker">{detail.kicker || 'Detail data'}</p>
            <h2>{detail.title}</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Tutup detail">
            <X size={15} />
          </button>
        </div>
        {detail.sub && <p className="drawer-sub">{detail.sub}</p>}
        {detail.facts?.length > 0 && (
          <dl className="kv-list drawer-facts">
            {detail.facts.map(([label, value]) => (
              <div key={label}><dt>{label}</dt><dd className="mono">{value ?? '—'}</dd></div>
            ))}
          </dl>
        )}
        {columns.length > 0 && (
          <>
            <div className="table-wrap table-short">
              <table className="data-table">
                <thead><tr>{columns.map((c) => <th key={c.key}>{c.label}</th>)}</tr></thead>
                <tbody>
                  {(detail.rows || []).map((row, index) => (
                    <tr key={row.flight_record_id || `${row.input_record_id || 'row'}-${index}`}>
                      {columns.map((c) => (
                        <td key={c.key} className={c.mono ? 'mono dim' : ''}>
                          {c.format ? c.format(row[c.key]) : String(row[c.key] ?? '—')}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {detail.rows?.length > 0 && (
              <button type="button" className="button button-quiet drawer-export"
                onClick={() => downloadCsv(detail.rows, columns, `${detail.title.replace(/[^\w-]+/g, '-').toLowerCase()}.csv`)}>
                <Download size={13} /> Ekspor {num(detail.rows.length)} baris
              </button>
            )}
          </>
        )}
        {columns.length === 0 && !detail.facts?.length && (
          <p className="empty-note">Detail tidak tersedia.</p>
        )}
      </aside>
    </div>
  )
}

export default function App() {
  const [tab, setTab] = useState('live')
  const [flights, setFlights] = useState([])
  const [historicalFlights, setHistoricalFlights] = useState([])
  const [liveFlights, setLiveFlights] = useState([])
  const [snapshotArchive, setSnapshotArchive] = useState({ snapshot_count: 0, snapshots: [], latest_data: [], latest_snapshot: null })
  const [anomalyReport, setAnomalyReport] = useState({ status: 'NOT_RUN', anomalies: [], transition_count: 0 })
  const [modelLiveSummary, setModelLiveSummary] = useState({ count: 0, freshness: null })
  const [freshness, setFreshness] = useState(null)
  const [selectedIcao, setSelectedIcao] = useState(null)
  const [selectedTrack, setSelectedTrack] = useState(null)
  const [trackLoading, setTrackLoading] = useState(false)
  const [searchTerm, setSearchTerm] = useState('')
  const [hourMax, setHourMax] = useState(23)
  const [destination, setDestination] = useState('ALL')
  const [dateStart, setDateStart] = useState('2024-01-01')
  const [dateEnd, setDateEnd] = useState('2024-01-14')
  const [reconciliation, setReconciliation] = useState(null)
  const [quality, setQuality] = useState([])
  const [health, setHealth] = useState(null)
  const [airspace, setAirspace] = useState([])
  const [airportCount, setAirportCount] = useState(0)
  const [airportLoaded, setAirportLoaded] = useState(0)
  const [airportRows, setAirportRows] = useState([])
  const [refreshing, setRefreshing] = useState(false)
  const [apiError, setApiError] = useState('')
  const [lineageRuns, setLineageRuns] = useState([])
  const [lineage, setLineage] = useState(null)
  const [metrics, setMetrics] = useState(null)
  const [detail, setDetail] = useState(null)
  const headers = useMemo(() => ({ 'x-api-key': DEMO_KEYS.viewer }), [])

  const fetchData = useCallback(async (manual = false) => {
    if (manual) setRefreshing(true)
    try {
      const [historyRes, live, snapshotsRes, healthRes, qualityRes, densityRes, airportRes,
        lineageRes, metricsRes, modelOverviewRes] = await Promise.all([
        fetch(`${API_BASE}/flights/opensky-history?limit=10000`, { headers }),
        fetch(`${API_BASE}/flights/active?limit=20000`, { headers }),
        fetch(`${API_BASE}/flights/snapshots?limit=168`, { headers }),
        fetch(`${API_BASE}/health`),
        fetch(`${API_BASE}/quality/report`, { headers }),
        fetch(`${API_BASE}/marts/airspace-density`, { headers }),
        fetch(`${API_BASE}/marts/airport-dimension?limit=500`, { headers }),
        fetch(`${API_BASE}/lineage/runs?limit=20`, { headers }),
        fetch(`${API_BASE}/metrics`),
        fetch(`${API_BASE}/ml/overview`, { headers }),
      ])
      if (!live.ok) {
        setApiError('Data belum tersedia. Pastikan API dan pipeline berjalan.')
      } else {
        setApiError('')
      }
      if (live.ok) {
        const json = await live.json()
        setLiveFlights(json.data || [])
        setFreshness(json.freshness || null)
      }
      if (historyRes.ok) setHistoricalFlights((await historyRes.json()).data || [])
      if (snapshotsRes.ok) setSnapshotArchive(await snapshotsRes.json())
      if (modelOverviewRes.ok) {
        const overview = await modelOverviewRes.json()
        setAnomalyReport(overview.batch || {})
        setModelLiveSummary(overview.live || { count: 0, freshness: null })
      }
      if (healthRes.ok) {
        const json = await healthRes.json()
        setHealth(json)
      }
      if (qualityRes.ok) {
        const json = await qualityRes.json()
        setQuality(json.reports || [])
      }
      if (densityRes.ok) {
        const json = await densityRes.json()
        setAirspace(json.data || [])
      }
      if (airportRes.ok) {
        const json = await airportRes.json()
        setAirportCount(json.count || 0)
        setAirportLoaded(json.returned || 0)
        setAirportRows(json.data || [])
      }
      if (lineageRes.ok) {
        const json = await lineageRes.json()
        const unique = [...new Set(json.runs || [])]
        setLineageRuns(unique)
        if (unique[0]) {
          const detailRes = await fetch(`${API_BASE}/lineage/${encodeURIComponent(unique[0])}`, { headers })
          if (detailRes.ok) setLineage(await detailRes.json())
        }
      }
      if (metricsRes.ok) {
        const lines = (await metricsRes.text()).split('\n').filter((line) => line.startsWith('fdp_'))
        const find = (...parts) => lines.find((line) => parts.every((part) => line.includes(part)))
        const value = (line) => (line ? Number(line.trim().split(/\s+/).at(-1)) : null)
        setMetrics({
          errors403: value(find('fdp_api_errors_total{', 'status_code="403"')),
          cpu: value(find('fdp_cpu_percent ')),
          memory: value(find('fdp_memory_mb ')),
          disk: value(find('fdp_disk_free_mb ')),
        })
      }
    } catch (error) {
      console.warn('Backend API not available:', error)
      setApiError('API tidak dapat dihubungi. Cek container fdp-api.')
    } finally {
      setRefreshing(false)
    }
  }, [headers])

  useEffect(() => {
    // Microtask menjaga setState tidak terjadi sinkron di dalam effect.
    queueMicrotask(() => fetchData())
    const timer = setInterval(fetchData, 15000)
    return () => clearInterval(timer)
  }, [fetchData])

  useEffect(() => {
    if (!selectedIcao) {
      setSelectedTrack(null)
      setTrackLoading(false)
      return
    }
    const controller = new AbortController()
    setTrackLoading(true)
    fetch(`${API_BASE}/flights/${encodeURIComponent(selectedIcao)}/track?time=0`, {
      headers, signal: controller.signal,
    })
      .then((res) => res.ok ? res.json() : null)
      .then((json) => { if (!controller.signal.aborted) setSelectedTrack(json) })
      .catch((err) => { if (err?.name !== 'AbortError') setSelectedTrack(null) })
      .finally(() => { if (!controller.signal.aborted) setTrackLoading(false) })
    return () => controller.abort()
  }, [selectedIcao, headers])

  const liveTracks = useMemo(
    () => liveFlights.filter((f) => Number.isFinite(f.latitude) && Number.isFinite(f.longitude)),
    [liveFlights],
  )
  const airports = useMemo(() => {
    const values = new Set(flights.map((f) => f.dest_airport || f.dest).filter(Boolean))
    return ['ALL', ...Array.from(values).slice(0, 40).sort()]
  }, [flights])

  const dataCoverage = useMemo(() => {
    const dates = flights.map((f) => f.flight_date).filter(Boolean).sort()
    const routes = new Set(flights.map((f) => `${f.origin}-${f.dest_airport || f.dest}`))
    const carriers = new Set(flights.map((f) => f.carrier).filter(Boolean))
    return {
      min: dates[0] || '—',
      max: dates.at(-1) || '—',
      routes: routes.size,
      carriers: carriers.size,
      sample: flights.length,
    }
  }, [flights])

  const batchSuggestions = useMemo(() => {
    const term = searchTerm.trim().toLowerCase()
    const out = []
    const codes = [...new Set(flights.map((f) => f.dest_airport || f.dest).filter(Boolean))]
    for (const code of codes) {
      if (term && !String(code).toLowerCase().includes(term)) continue
      out.push({ value: code, kind: 'Tujuan' })
      if (out.length >= 6) break
    }
    for (const id of flights.map((f) => f.flight_record_id).filter(Boolean)) {
      if (out.length >= 8) break
      if (term && !String(id).toLowerCase().includes(term)) continue
      out.push({ value: id, kind: 'ID' })
    }
    return out
  }, [flights, searchTerm])

  const filteredFlights = useMemo(() => flights.filter((f) => {
    const hour = Number(f.hour_of_day ?? 0)
    const code = String(f.dest_airport || f.dest || '')
    const term = searchTerm.toLowerCase()
    return hour <= hourMax
      && (destination === 'ALL' || code === destination)
      && (!term || String(f.flight_record_id || '').toLowerCase().includes(term) || code.toLowerCase().includes(term))
  }), [flights, hourMax, destination, searchTerm])

  const stats = useMemo(() => {
    const values = (key) => filteredFlights
      .map((row) => Number(row[key])).filter(Number.isFinite)
    const delays = values('arr_delay_min')
    const distances = values('distance_km')
    const mean = (arr) => arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0
    return {
      total: filteredFlights.length,
      avgDelay: mean(delays).toFixed(1),
      avgDistance: mean(distances).toFixed(0),
      onTime: delays.length ? `${Math.round((delays.filter((d) => d <= 15).length / delays.length) * 100)}%` : '—',
    }
  }, [filteredFlights])

  const buckets = useMemo(() => {
    const groups = [
      { label: '≤ -15 mnt', tone: '#1d6f96', test: (d) => d <= -15 },
      { label: '-15 – 15 mnt', tone: '#147a5b', test: (d) => d > -15 && d <= 15 },
      { label: '15 – 60 mnt', tone: '#b07a1e', test: (d) => d > 15 && d <= 60 },
      { label: '60 – 120 mnt', tone: '#a95518', test: (d) => d > 60 && d <= 120 },
      { label: '> 120 mnt', tone: '#b42318', test: (d) => d > 60 && d <= 120 ? false : d > 120 },
    ]
    const delays = filteredFlights.map((f) => Number(f.arr_delay_min)).filter(Number.isFinite)
    const total = delays.length || 1
    return groups.map((group) => {
      const count = delays.filter(group.test).length
      return { ...group, count, pct: Math.round((count / total) * 100) }
    })
  }, [filteredFlights])

  const hourly = useMemo(() => {
    const counts = Array(24).fill(0)
    filteredFlights.forEach((f) => {
      const hour = Number(f.hour_of_day)
      if (Number.isInteger(hour) && hour >= 0 && hour <= 23) counts[hour] += 1
    })
    const peak = counts.indexOf(Math.max(...counts))
    return { counts, max: Math.max(...counts, 1), peak }
  }, [filteredFlights])

  const topRoutes = useMemo(() => {
    const map = new Map()
    filteredFlights.forEach((f) => {
      const code = f.dest_airport || f.dest
      if (!code) return
      const entry = map.get(code) || { code, count: 0, delaySum: 0, delayN: 0 }
      entry.count += 1
      const delay = Number(f.arr_delay_min)
      if (Number.isFinite(delay)) { entry.delaySum += delay; entry.delayN += 1 }
      map.set(code, entry)
    })
    return [...map.values()].sort((a, b) => b.count - a.count).slice(0, 5)
      .map((entry) => ({ ...entry, avg: entry.delayN ? entry.delaySum / entry.delayN : NaN }))
  }, [filteredFlights])

  const batchColumns = [
    { key: 'flight_record_id', label: 'ID penerbangan' },
    { key: 'origin', label: 'Dari' },
    { key: 'dest_airport', label: 'Ke' },
    { key: 'distance_km', label: 'Jarak km' },
    { key: 'hour_of_day', label: 'Jam' },
    { key: 'dep_delay_min', label: 'Delay berangkat mnt' },
    { key: 'arr_delay_min', label: 'Delay tiba mnt' },
  ]

  const flightColumns = [
    { key: 'flight_record_id', label: 'ID', mono: true },
    { key: 'origin', label: 'Dari', mono: true },
    { key: 'dest_airport', label: 'Ke', mono: true },
    { key: 'distance_km', label: 'Jarak', format: (v) => `${num(v)} km` },
    { key: 'arr_delay_min', label: 'Delay tiba', format: (v) => `${num(v, 1)} mnt` },
  ]

  const exportCsv = () => downloadCsv(filteredFlights, batchColumns, `bts-delay-${dateStart}-${dateEnd}.csv`)

  const resetBatch = () => {
    setSearchTerm('')
    setHourMax(23)
    setDestination('ALL')
    setDateStart('2024-01-01')
    setDateEnd('2024-01-14')
  }

  const openFlightDetail = (title, sub, rows) => setDetail({
    kicker: 'Detail penerbangan', title, sub, columns: flightColumns, rows,
  })

  const openQualityDetail = (report) => setDetail({
    kicker: 'Detail quality gate',
    title: report.dataset,
    sub: report.checked_at ? new Date(report.checked_at).toLocaleString('id-ID') : '—',
    facts: [
      ['Status', report.status],
      ['Lolos', `${num(report.passed_records)} / ${num(report.total_records)}`],
      ['Pass ratio', `${num(Number(report.pass_ratio) * 100, 2)}%`],
      ['Ambang', `${num(Number(report.threshold) * 100, 0)}%`],
      ['Gagal', num(report.failed_records)],
      ['Peringatan', (report.warnings || []).join(' · ') || '—'],
      ['Cross dataset', (report.cross_dataset_findings || []).join(' · ') || '—'],
      ['Contoh gagal', (report.failed_examples || []).slice(0, 3).map((item) => typeof item === 'string'
        ? item : `${item.event_id || 'record'}: ${(item.reasons || []).join(', ')}`).join(' · ') || '—'],
    ],
  })

  const qualityLatest = useMemo(() => {
    const latest = new Map()
    quality.forEach((report) => {
      const current = latest.get(report.dataset)
      if (!current || String(report.checked_at) > String(current.checked_at)) latest.set(report.dataset, report)
    })
    return [...latest.values()]
  }, [quality])

  const modelAirportRows = useMemo(() => {
    const grouped = new Map()
    historicalFlights.forEach((flight) => {
      const code = flight.airport_icao || '—'
      const row = grouped.get(code) || { airport: code, arrivals: 0, departures: 0 }
      if (flight.movement === 'arrival') row.arrivals += 1
      if (flight.movement === 'departure') row.departures += 1
      grouped.set(code, row)
    })
    return [...grouped.values()]
      .map((row) => ({ ...row, total: row.arrivals + row.departures }))
      .sort((a, b) => b.total - a.total)
  }, [historicalFlights])

  const tabs = [
    { id: 'live', label: 'Live', icon: Plane },
    { id: 'snapshots', label: 'Arsip posisi', icon: History },
    { id: 'ml', label: 'Model', icon: Cpu },
    { id: 'architecture', label: 'Arsitektur', icon: Layers },
    { id: 'quality', label: 'Kualitas', icon: ShieldCheck },
  ]

  const heading = {
    live: { kicker: 'Live stream · OpenSky', title: 'Penerbangan langsung', sub: 'Posisi pesawat diperbarui tiap 30 detik dari sumber terbuka.' },
    snapshots: { kicker: 'Arsip per jam · OpenSky', title: 'Riwayat posisi Indonesia', sub: 'Snapshot posisi pesawat yang diarsipkan setiap jam; histori mulai saat job aktif.' },
    batch: { kicker: 'Arsip sekunder · OpenSky Indonesia', title: 'Riwayat penerbangan bandara', sub: 'Ringkasan arrival dan departure dari bandara utama Indonesia.' },
    ml: { kicker: 'Machine learning · Indonesia', title: 'Prototipe deteksi anomali', sub: 'Mencari transisi posisi yang jarang dari state stream OpenSky Indonesia.' },
    architecture: { kicker: 'Alur platform', title: 'Dari sumber data ke keputusan', sub: 'Empat lapis pengolahan yang dipakai dashboard ini, dari sumber terbuka sampai layanan.' },
    quality: { kicker: 'Governance · Indonesia', title: 'Kualitas & kesehatan data', sub: 'Validasi live stream dan arsip OpenSky yang tercakup wilayah Indonesia.' },
  }[tab]

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-sky" aria-hidden="true" />
        <div className="topbar-inner">
          <button type="button" className="brand" onClick={() => setTab('live')}>
            <span className="brand-mark"><Plane size={18} /></span>
            <span className="brand-text">
              <span className="brand-name">SkyPulse</span>
              <span className="brand-sub">Platform data penerbangan</span>
            </span>
          </button>

          <nav className="nav" aria-label="Navigasi utama">
            {tabs.map((item) => (
              <button key={item.id} type="button"
                className={`nav-link ${tab === item.id ? 'nav-link-active' : ''}`}
                onClick={() => setTab(item.id)}>
                <item.icon size={14} /> {item.label}
              </button>
            ))}
          </nav>

          <div className="topbar-actions">
            <span className="status-chip status-chip-live">
              <span className="pulse" /> <b>{num(liveTracks.length)}</b> live
            </span>
            <span className="status-chip">
              <Clock size={12} /> <span>{freshness ? `Diperbarui ${freshness} lalu` : 'Menunggu data'}</span>
            </span>
            <button type="button" className="icon-button" onClick={() => fetchData(true)}
              disabled={refreshing} title="Perbarui data" aria-label="Perbarui data">
              <RefreshCw size={15} className={refreshing ? 'spin' : ''} />
            </button>
          </div>
        </div>
      </header>

      <main className={`main ${tab === 'live' ? 'main-live' : ''}`}>
        {apiError && <div className="notice notice-warn">{apiError}</div>}

        {tab !== 'live' && (
          <div className="page-heading">
            <div>
              <p className="kicker">{heading.kicker}</p>
              <h1>{heading.title}</h1>
              <p className="page-sub">{heading.sub}</p>
            </div>
            <div className="page-meta">
              <span className="badge"><span className="meta-label">{tab === 'ml' ? 'MODEL BATCH' : 'MODEL INDONESIA'}</span> {tab === 'ml'
                ? anomalyReport.status === 'PROTOTYPE_READY' ? 'Isolation Forest · prototipe' : 'menunggu batch'
                : tab === 'batch' ? 'arsip sekunder' : 'prediksi delay belum tersedia'}</span>
              <span className="badge"><span className="meta-label">DATA</span> {freshness ? `${freshness} lalu` : 'menunggu'}</span>
              {tab === 'batch' && <button type="button" className="button button-quiet" onClick={() => setTab('snapshots')}>Kembali ke arsip posisi</button>}
            </div>
          </div>
        )}


        {tab === 'snapshots' && (
          <div className="stack">
            <section className="stat-strip">
              <Stat icon={History} label="Snapshot tersimpan" value={num(snapshotArchive.snapshot_count)} unit="jam" hint="Arsip Bronze mulai saat service aktif" />
              <Stat icon={Plane} label="Pesawat di snapshot terbaru" value={num(snapshotArchive.latest_snapshot?.aircraft_count || 0)} unit="pesawat" hint="Posisi dalam geofence Indonesia" />
              <Stat icon={Clock} label="Snapshot terbaru" value={snapshotArchive.latest_snapshot?.snapshot_time ? new Date(snapshotArchive.latest_snapshot.snapshot_time).toLocaleString('id-ID') : 'Belum ada'} hint="Waktu UTC dari OpenSky" />
              <Stat icon={MapPin} label="Cakupan" value="Indonesia" hint="Posisi difilter dengan polygon wilayah" />
            </section>
            <Panel kicker="Jumlah state per jam" title="Detail kelengkapan arsip posisi">
              {snapshotArchive.snapshots.length ? (
                <>
                  <div className="table-wrap table-short">
                    <table className="data-table">
                      <thead><tr><th>Waktu snapshot (lokal)</th><th>State tersimpan</th><th>Jeda dari sebelumnya</th></tr></thead>
                      <tbody>{snapshotArchive.snapshots.slice(-48).map((snapshot, index, rows) => {
                        const previousTime = index > 0 ? Date.parse(rows[index - 1].snapshot_time) : NaN
                        const currentTime = Date.parse(snapshot.snapshot_time)
                        const gapHours = Number.isFinite(previousTime) && Number.isFinite(currentTime)
                          ? Math.max(0, Math.round((currentTime - previousTime) / 3600000) - 1)
                          : null
                        return <tr key={`detail-${snapshot.snapshot_id}`}>
                          <td>{snapshot.snapshot_time ? new Date(snapshot.snapshot_time).toLocaleString('id-ID') : '—'}</td>
                          <td className="mono">{num(snapshot.aircraft_count)} state</td>
                          <td>{gapHours === null ? '—' : gapHours === 0 ? 'Tidak ada slot terlewat' : `${num(gapHours)} jam terlewat`}</td>
                        </tr>
                      })}</tbody>
                    </table>
                  </div>
                  <p className="panel-foot">Tabel menampilkan maksimal 48 snapshot terbaru. Jumlah state adalah posisi yang berhasil tersimpan pada tiap jam; slot waktu yang hilang ditandai dari jarak antar snapshot.</p>
                </>
              ) : <p className="empty-note">Belum ada snapshot. Job mengarsipkan satu snapshot per jam setelah OAuth OpenSky berhasil.</p>}
            </Panel>
            <Panel kicker="Cuplikan terbaru" title="Posisi yang tersimpan">
              {snapshotArchive.latest_data.length ? <div className="table-wrap"><table className="data-table">
                <thead><tr><th>Callsign</th><th>ICAO24</th><th>Negara registrasi</th><th>Lat</th><th>Lon</th><th>Alt (m)</th><th>Kecepatan (m/s)</th></tr></thead>
                <tbody>{snapshotArchive.latest_data.map((flight) => <tr key={flight.event_id}>
                  <td>{flight.callsign || '—'}</td><td className="mono">{flight.icao24}</td><td>{flight.origin_country || '—'}</td>
                  <td className="mono">{num(flight.latitude, 3)}</td><td className="mono">{num(flight.longitude, 3)}</td>
                  <td className="mono">{num(flight.baro_altitude)}</td><td className="mono">{num(flight.velocity, 1)}</td>
                </tr>)}</tbody>
              </table></div> : <p className="empty-note">Belum ada posisi yang diarsipkan.</p>}
            </Panel>
            <Panel kicker="Arsip sekunder" title="Riwayat penerbangan per bandara"
              action={<button type="button" className="button button-quiet" onClick={() => setTab('batch')}>Buka riwayat <ArrowRight size={13} /></button>}>
              <div className="recon-row"><Database size={13} /><span>{num(historicalFlights.length)} ringkasan kedatangan/keberangkatan dari {num(new Set(historicalFlights.map((flight) => flight.airport_icao)).size)} bandara. Data ini melengkapi arsip posisi, tetapi tidak berisi lintasan.</span></div>
            </Panel>
          </div>
        )}

        {tab === 'batch' && <section className="stat-strip batch-stat-strip">
          <Stat icon={Database} label="Penerbangan historis" value={num(historicalFlights.length)} unit="baris" hint="OpenSky arrivals dan departures" />
          <Stat icon={Plane} label="Bandara terlibat" value={num(new Set(historicalFlights.map((f) => f.airport_icao)).size)} unit="bandara" hint="Bandara utama Indonesia" />
          <Stat icon={Clock} label="Tanggal data" value={historicalFlights.at(-1)?.service_date_utc || '—'} hint="Tanggal UTC layanan" />
        </section>}

        {tab === 'live' && (
          <LiveWorkspace tracks={liveTracks} allCount={liveTracks.length} freshness={freshness}
            selected={selectedIcao} onSelect={setSelectedIcao} airports={airportRows}
            onOpenModel={() => setTab('ml')}
            selectedTrack={selectedTrack} trackLoading={trackLoading} />
        )}

        {tab === 'batch' && <div className="stack"><Panel kicker="OpenSky REST · Indonesia" title="Riwayat penerbangan bandara utama" action={<button type="button" className="button button-quiet" onClick={() => downloadCsv(historicalFlights, [{key:'service_date_utc',label:'Tanggal UTC'},{key:'movement',label:'Pergerakan'},{key:'airport_icao',label:'Bandara'},{key:'icao24',label:'ICAO24'},{key:'callsign',label:'Callsign'},{key:'firstSeen',label:'First seen epoch'},{key:'lastSeen',label:'Last seen epoch'}], 'opensky-indonesia-historical-flights.csv')}><Download size={13}/> Ekspor CSV</button>}>
          <div className="recon-row"><Globe size={13}/><span>OpenSky /flights/arrival + /departure · {num(historicalFlights.length)} penerbangan historis tersimpan. First/last seen adalah waktu epoch, bukan label delay.</span></div>
          {historicalFlights.length ? <div className="table-wrap"><table className="data-table"><thead><tr><th>Tanggal</th><th>Jenis</th><th>Bandara</th><th>ICAO24</th><th>Callsign</th><th>First seen</th><th>Last seen</th></tr></thead><tbody>{historicalFlights.map((row) => <tr key={row.event_id}><td>{row.service_date_utc}</td><td>{row.movement}</td><td className="mono">{row.airport_icao}</td><td className="mono">{row.icao24}</td><td>{row.callsign || '—'}</td><td className="mono">{row.firstSeen}</td><td className="mono">{row.lastSeen}</td></tr>)}</tbody></table></div> : <p className="empty-note">Arsip penerbangan historis belum berisi data. Job OpenSky perlu sukses mengumpulkan hasil; lihat log service opensky-history.</p>}
        </Panel></div>}

        {tab === 'ml' && (
          <section className="stat-strip">
            <Stat icon={Activity} label="Pesawat live" value={num(modelLiveSummary.count)} unit="pesawat" hint={modelLiveSummary.freshness ? `Data terbaru ${modelLiveSummary.freshness} lalu` : 'Status dari stream Indonesia'} />
            <Stat icon={Database} label="Transisi batch" value={num(anomalyReport.transition_count)} hint="Dibentuk dari state berurutan di Bronze" />
            <Stat icon={ShieldCheck} label="Pola ditandai" value={num(anomalyReport.anomaly_count)} hint="Kandidat untuk ditinjau; bukan alarm keselamatan" />
            <Stat icon={Clock} label="Batch" value={anomalyReport.status === 'PROTOTYPE_READY' ? 'Siap' : anomalyReport.status === 'NOT_RUN' ? 'Menunggu' : 'Data kurang'} hint={anomalyReport.batch_finished_at ? `Terakhir ${new Date(anomalyReport.batch_finished_at).toLocaleString('id-ID')}` : 'Jadwal harian'} />
          </section>
        )}

        {tab === 'ml' && (
          <div className="stack">
            <Panel kicker="OpenSky stream · Indonesia" title="Transisi yang perlu ditinjau"
              action={anomalyReport.anomalies?.length ? <button type="button" className="button button-quiet" onClick={() => downloadCsv(anomalyReport.anomalies, [
                { key: 'event_time', label: 'Waktu UTC' }, { key: 'icao24', label: 'ICAO24' },
                { key: 'callsign', label: 'Callsign' }, { key: 'anomaly_score', label: 'Skor anomali' },
                { key: 'speed_gap_kmh', label: 'Selisih kecepatan km/jam' },
                { key: 'altitude_rate_mps', label: 'Laju altitude m/s' },
                { key: 'turn_rate_deg_s', label: 'Laju belok derajat/s' },
              ], 'opensky-indonesia-anomali.csv')}><Download size={13} /> Ekspor CSV</button> : null}>
              <div className="recon-row"><Info size={13} /><span>{anomalyReport.notice || anomalyReport.message || 'Isolation Forest tanpa label membandingkan perubahan posisi, kecepatan, ketinggian, dan arah.'} {anomalyReport.reported_count < anomalyReport.anomaly_count ? `Ditampilkan ${num(anomalyReport.reported_count)} skor tertinggi dari ${num(anomalyReport.anomaly_count)} kandidat.` : ''}</span></div>
              {anomalyReport.parameters && <div className="anomaly-method" aria-label="Parameter deteksi anomali">
                <b>Parameter model</b>
                <span>{anomalyReport.parameters.n_estimators} pohon</span>
                <span>kontaminasi {num(anomalyReport.parameters.contamination * 100, 0)}%</span>
                <span>{num(anomalyReport.parameters.max_samples)} sampel per pohon</span>
                <span>minimal {num(anomalyReport.parameters.minimum_transitions)} transisi</span>
                <span>jarak state 5–600 detik</span>
                <details><summary>Fitur yang dianalisis</summary><p>Kecepatan hasil posisi, kecepatan yang dilaporkan, selisih keduanya, laju perubahan ketinggian, laju vertikal, dan laju perubahan arah.</p></details>
              </div>}
              {anomalyReport.anomalies?.length ? (
                <div className="table-wrap"><table className="data-table"><thead><tr>
                  <th>Waktu UTC</th><th>ICAO24</th><th>Callsign</th><th>Skor</th>
                  <th>Selisih kecepatan</th><th>Laju ketinggian</th><th>Laju belok</th><th>Kenapa ditandai</th>
                </tr></thead><tbody>{anomalyReport.anomalies.map((row, index) => <tr key={`${row.icao24}-${row.event_time}-${index}`}>
                  <td>{row.event_time ? new Date(row.event_time).toLocaleString('id-ID') : '—'}</td>
                  <td className="mono">{row.icao24}</td><td>{row.callsign || '—'}</td>
                  <td className="mono">{num(row.anomaly_score, 4)}</td>
                  <td className="mono">{num(row.speed_gap_kmh, 1)} km/jam</td>
                  <td className="mono">{num(row.altitude_rate_mps, 1)} m/s</td>
                  <td className="mono">{num(row.turn_rate_deg_s, 3)}°/s</td>
                  <td className="anomaly-reasons">{row.reasons?.length ? row.reasons.slice(0, 2).map((reason) => <span key={reason.feature} title={`Median batch: ${num(reason.batch_median, 2)}; jarak dari median: ${num(reason.distance_from_typical_band, 1)} unit IQR`}>
                    {reason.label}: <b>{num(reason.value, 2)}</b>
                  </span>) : 'Alasan belum tersedia pada laporan lama'}</td>
                </tr>)}</tbody></table></div>
              ) : <p className="empty-note">{anomalyReport.status === 'NOT_RUN'
                ? 'Batch menunggu dijalankan oleh service scheduler dari arsip Bronze.'
                : anomalyReport.status === 'INSUFFICIENT_DATA'
                  ? 'Belum terkumpul cukup pasangan state berurutan untuk analisis.'
                  : 'Belum ada kandidat anomali pada hasil analisis.'}</p>}
              <p className="panel-foot">Stream memberi status terkini; batch membaca ulang arsip Bronze dan dijalankan terjadwal setiap {num((anomalyReport.batch_interval_sec || 86400) / 3600, 0)} jam. Kedua hasil disajikan berdampingan.</p>
            </Panel>

            <Panel kicker="OpenSky · Indonesia" title="Aktivitas arsip per bandara">
              <div className="recon-row"><Info size={13} /><span>Ini ringkasan kedatangan dan keberangkatan yang terdeteksi OpenSky, bukan jadwal, rute lengkap, atau indikator keterlambatan.</span></div>
              {modelAirportRows.length ? (
                <div className="table-wrap">
                  <table className="data-table">
                    <thead><tr><th>Bandara ICAO</th><th>Kedatangan</th><th>Keberangkatan</th><th>Total teramati</th></tr></thead>
                    <tbody>{modelAirportRows.map((row) => (
                      <tr key={row.airport}><td className="mono">{row.airport}</td><td className="mono">{num(row.arrivals)}</td><td className="mono">{num(row.departures)}</td><td className="mono">{num(row.total)}</td></tr>
                    ))}</tbody>
                  </table>
                </div>
              ) : <p className="empty-note">Belum ada arsip penerbangan OpenSky Indonesia.</p>}
              <p className="panel-foot">Jumlah mengikuti hasil yang tersedia dari bandara besar/menengah Indonesia. OpenSky tidak menjamin seluruh penerbangan tercatat.</p>
            </Panel>
          </div>
        )}

        {tab === 'architecture' && (
          <div className="stack">
            <Panel kicker="Empat lapis" title="Alur data berjalan"
              action={<span className="badge badge-live"><span className="pulse" /> ALUR AKTIF</span>}>
              <div className="flow-grid">
                {FLOW_STEPS.map((step, index) => (
                  <Fragment key={step.title}>
                    <div className="flow-node" style={{ '--stage': String(index) }}>
                      <div className="flow-node-head"><step.icon size={18} /><span className="mono">0{index + 1}</span></div>
                      <h3>{step.title}</h3>
                      <p>{step.text}</p>
                      <p className="flow-node-meta mono">{step.meta}</p>
                    </div>
                    {index < FLOW_STEPS.length - 1 && (
                      <div className="flow-link" style={{ '--stage': String(index) }} aria-hidden="true">
                        <span className="flow-rail" />
                        <span className="flow-packet" />
                      </div>
                    )}
                  </Fragment>
                ))}
              </div>
                <p className="flow-caption">Stream polling OpenSky tiap 30 detik; consumer memproses event, snapshot diarsipkan tiap jam, dan riwayat bandara dikumpulkan harian.</p>
            </Panel>

            <div className="grid-two">
              <Panel kicker="Kontrak" title="Apa yang dikirim tiap tahap">
                <div className="table-wrap">
                  <table className="data-table">
                    <thead><tr><th>Dari</th><th>Ke</th><th>Grain</th><th>Field utama</th></tr></thead>
                    <tbody>
                      <tr><td>OpenSky /states/all</td><td>Bronze + Redpanda</td><td>state pesawat / poll 30 dtk*</td><td className="mono dim">icao24, lat, lon, baro_altitude, velocity, on_ground</td></tr>
                      <tr><td>Filter geofence</td><td>Stream Indonesia</td><td>state dengan koordinat di polygon Indonesia</td><td className="mono dim">latitude, longitude; negara asal bisa beragam</td></tr>
                      <tr><td>Consumer stream</td><td>Silver / Gold</td><td>event tervalidasi lalu state aktif per pesawat</td><td className="mono dim">event_time, ingest_time, dedup, active_flights</td></tr>
                      <tr><td>OpenSky /states/all</td><td>Bronze arsip</td><td>snapshot Indonesia / pesawat / jam</td><td className="mono dim">snapshot_time, icao24, lat, lon, altitude, velocity</td></tr>
                      <tr><td>OpenSky /flights/*</td><td>Bronze arsip historis</td><td>arrival/departure / bandara utama / hari</td><td className="mono dim">icao24, airport_icao, movement, firstSeen, lastSeen, callsign</td></tr>
                      <tr><td>FastAPI</td><td>Dashboard</td><td>live, snapshot, dan riwayat bandara Indonesia</td><td className="mono dim">/flights/active, /flights/snapshots, /flights/opensky-history</td></tr>
                    </tbody>
                  </table>
                </div>
                <p className="panel-foot">Geofence membatasi lokasi pesawat; pesawat asing yang sedang berada di ruang udara Indonesia tetap masuk. *Interval polling mengikuti konfigurasi lokal.</p>
              </Panel>

              <Panel kicker="OpenSky · Indonesia" title="Ringkasan data yang disajikan"
                action={<span className="badge">Cakupan Indonesia</span>}>
                <div className="fact-grid">
                  <div><span>Pesawat live</span><b className="mono">{num(liveTracks.length)}</b></div>
                  <div><span>Snapshot tersimpan</span><b className="mono">{num(snapshotArchive.snapshot_count)}</b></div>
                  <div><span>Riwayat penerbangan</span><b className="mono">{num(historicalFlights.length)}</b></div>
                  <div><span>Bandara batch terpakai</span><b className="mono">{num(new Set(historicalFlights.map((row) => row.airport_icao)).size)}</b></div>
                </div>
                <p className="panel-foot">Live dan snapshot memakai posisi di dalam geofence Indonesia. Riwayat batch mengambil arrival/departure dari bandara utama Indonesia. Katalog OurAirports tetap global sebagai referensi; model delay lama belum mewakili Indonesia. Quality gate pada tab Kualitas hanya menilai stream dan arsip OpenSky Indonesia.</p>
              </Panel>
            </div>
          </div>
        )}

        {tab === 'quality' && (
          <section className="stat-strip">
            <Stat icon={ShieldCheck} label="Status API" value={health?.status || '—'} hint="Endpoint /health" />
            <Stat icon={Database} label="Dataset Indonesia lolos" value={num(qualityLatest.filter((r) => r.status === 'PASS').length)} unit={`/${num(qualityLatest.length)}`} hint="Stream dan arsip OpenSky" />
            <Stat icon={Activity} label="Penolakan 403" value={num(metrics?.errors403)} hint="RBAC tercatat di Prometheus" />
            <Stat icon={Globe} label="Sumber Indonesia" value={num(qualityLatest.length)} unit="dataset" hint="Live, snapshot, riwayat bandara" />
          </section>
        )}

        {tab === 'quality' && (
          <div className="stack">
            <div className="grid-two">
              <Panel kicker="Observability" title="Prometheus, Grafana, dan API"
                action={<span className={`badge ${health?.status === 'HEALTHY' ? 'badge-ok' : 'badge-warn'}`}>{health?.status === 'HEALTHY' ? 'TERHUBUNG' : health?.status || 'MENUNGGU'}</span>}>
                <ObservabilityLinks />
                <div className="fact-grid">
                  <div><span>CPU</span><b className="mono">{num(metrics?.cpu, 1)}%</b></div>
                  <div><span>Memori</span><b className="mono">{num(metrics?.memory)} MB</b></div>
                  <div><span>Disk bebas</span><b className="mono">{num(metrics?.disk)} MB</b></div>
                  <div><span>Error 403</span><b className="mono">{num(metrics?.errors403)}</b></div>
                </div>
                <p className="panel-foot">Angka dibaca langsung dari /api/v1/metrics; tautan layanan dibuka di tab baru.</p>
              </Panel>

              <Panel kicker="Lineage" title="Run pipeline terakhir"
                action={<span className={`badge ${lineage?.status === 'SUCCESS' ? 'badge-ok' : 'badge-warn'}`}>{lineage?.status || '—'}</span>}>
                <dl className="kv-list">
                  <div><dt>Job</dt><dd className="mono">{lineage?.job || '—'}</dd></div>
                  <div><dt>Run ID</dt><dd className="mono">{lineage?.run_id || '—'}</dd></div>
                  <div><dt>Diterima / DLQ</dt><dd className="mono">{num(lineage?.row_counts?.accepted)} / {num(lineage?.row_counts?.dead_letter)}</dd></div>
                  <div><dt>Dicatat</dt><dd className="mono">{lineage?.recorded_at ? new Date(lineage.recorded_at).toLocaleString('id-ID') : '—'}</dd></div>
                </dl>
                <div className="lineage-io">
                  <div><span>Input</span>{(lineage?.inputs || []).map((name) => <code key={name}>{name}</code>)}</div>
                  <div><span>Output</span>{(lineage?.outputs || []).map((name) => <code key={name}>{name}</code>)}</div>
                </div>
                <div className="panel-action-foot">
                  <button type="button" className="button button-quiet"
                    onClick={() => setDetail({
                      kicker: 'Lineage pipeline', title: lineage?.job || 'Run pipeline', sub: lineage?.run_id,
                      facts: [
                        ['Status', lineage?.status],
                        ['Input', (lineage?.inputs || []).join(' · ')],
                        ['Output', (lineage?.outputs || []).join(' · ')],
                        ['Konsumen', (lineage?.consumers || []).join(' · ')],
                        ['Diterima', num(lineage?.row_counts?.accepted)],
                        ['Dead letter', num(lineage?.row_counts?.dead_letter)],
                        ['Dicatat', lineage?.recorded_at ? new Date(lineage.recorded_at).toLocaleString('id-ID') : '—'],
                      ],
                    })}>
                    Lihat detail lineage <ChevronRight size={12} />
                  </button>
                </div>
                <p className="panel-foot">{num(lineageRuns.length)} run unik dari 20 entri terakhir.</p>
              </Panel>
            </div>

            <Panel kicker="Indonesia · OpenSky" title="Tren pass ratio quality gate"
              action={<span className="badge">{num(quality.length)} laporan</span>}>
              <div className="quality-trend">
                {quality.slice(-18).map((report, index) => (
                  <button key={`${report.checked_at}-${index}`} type="button" className="trend-col tip"
                    aria-label={`Detail laporan ${report.dataset} ${report.checked_at}`}
                    data-tip={`${report.dataset} · ${num(Number(report.pass_ratio) * 100, 1)}% · ${num(report.total_records)} baris`}
                    onClick={() => openQualityDetail(report)}>
                    <div className="trend-bar" style={{
                      height: `${Math.max(4, Number(report.pass_ratio) * 100)}%`,
                      background: report.status === 'PASS' ? 'var(--green)' : 'var(--amber)',
                    }} />
                  </button>
                ))}
              </div>
              <div className="hour-axis"><span>lebih lama</span><span>terbaru</span></div>
              <p className="panel-foot">Hanya validasi stream dan arsip OpenSky Indonesia. Data katalog bandara global dan BTS tidak masuk tren ini. Klik batang untuk membuka detail.</p>
            </Panel>

            <Panel kicker="Quality gate · Indonesia" title="Hasil validasi terakhir"
              action={<span className="badge">{qualityLatest.length} dataset Indonesia</span>}>
              <div className="table-wrap">
                <table className="data-table">
                  <thead><tr>
                    <th>Dataset</th><th>Diperiksa</th><th>Lolos</th><th>Rasio</th><th>Ambang</th><th>Status</th><th>Catatan</th>
                  </tr></thead>
                  <tbody>
                    {qualityLatest.map((report) => {
                      const note = [...(report.warnings || []), ...(report.cross_dataset_findings || [])]
                      return (
                        <tr key={report.dataset}>
                          <td><button type="button" className="link-button mono" onClick={() => openQualityDetail(report)}>{report.dataset}</button></td>
                          <td className="mono dim">{report.checked_at ? new Date(report.checked_at).toLocaleString('id-ID') : '—'}</td>
                          <td className="mono">{num(report.passed_records)} / {num(report.total_records)}</td>
                          <td className="mono">{num(Number(report.pass_ratio) * 100, 2)}%</td>
                          <td className="mono dim">{num(Number(report.threshold) * 100, 0)}%</td>
                          <td><span className={`badge ${report.status === 'PASS' ? 'badge-ok' : 'badge-warn'}`}>{report.status || '—'}</span></td>
                          <td className="dim">{note.length ? note.join(' · ') : '—'}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
                {!qualityLatest.length && <p className="empty-note">Belum ada data OpenSky Indonesia untuk divalidasi. Tunggu stream atau arsip posisi dan penerbangan mengumpulkan data.</p>}
              </div>
              <p className="panel-foot">Sumber: state Silver yang sudah lolos geofence, arsip snapshot posisi, dan riwayat penerbangan dari bandara utama Indonesia.</p>
            </Panel>
          </div>
        )}

      </main>

      <DetailDrawer detail={detail} onClose={() => setDetail(null)} />
    </div>
  )
}
