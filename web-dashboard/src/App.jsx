import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Activity, ArrowRight, ArrowUp, ChevronRight, Clock, Cpu, Database, Download,
  Gauge, Globe, History, Info, Layers, MapPin, Minus, Plane, Plus, RefreshCw, Route, Search,
  ShieldCheck, SlidersHorizontal, Sparkles, Timer, X,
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
  operator: 'demo-operator-key',
  admin: 'demo-admin-key',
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
    icon: Database, title: 'Sumber data', text: 'OpenSky, BTS, dan OurAirports.',
    meta: '30 detik · batch harian',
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
    icon: Gauge, title: 'Serving', text: 'FastAPI, peta live, prediksi, metrik.',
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

    map.on('move resize zoom viewreset', this.redraw, this)
    this.redraw()
  },

  onRemove(map) {
    map.off('move resize zoom viewreset', this.redraw, this)
    L.DomEvent.off(map.getContainer(), 'mousemove', this._onMove)
    L.DomEvent.off(map.getContainer(), 'click', this._onClick)
    this._tooltip?.remove()
    this._canvas?.remove()
  },

  setFlights(flights, selected, onSelect) {
    this._flights = flights
    this._selected = selected
    this._onSelect = onSelect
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
    for (const f of this._flights || []) {
      const lat = Number(f.latitude)
      const lng = Number(f.longitude)
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue
      const point = map.latLngToContainerPoint([lat, lng])
      if (point.x < -16 || point.y < -16 || point.x > size.x + 16 || point.y > size.y + 16) continue
      this._points.push({ x: point.x, y: point.y, flight: f })

      const heading = Number(f.true_track_deg)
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
    this._tooltip.style.display = 'none'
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

function AircraftDetail({ flight, airports, freshness, modelVersion, bestRmse, onOpenModel, fleet, route, routeLoading, open, onToggle }) {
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
              <p className="detail-label">Model terkait</p>
              <div className="detail-model">
                <div>
                  <b className="mono">{modelVersion}</b>
                  <p className="detail-hint">RMSE terbaik {Number.isFinite(bestRmse) ? num(bestRmse, 2) : '—'} menit</p>
                </div>
                <button type="button" className="button button-quiet" onClick={onOpenModel}>Buka model</button>
              </div>
            </div>
          </div>
        )}
    </FloatCard>
  )
}

function LiveWorkspace({ tracks, allCount, freshness, selected, onSelect, airports,
  modelVersion, bestRmse, onOpenModel, selectedTrack, trackLoading }) {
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
    const top = sorted.slice(0, MAX_MARKERS)
    if (selected && !top.some((f) => f.icao24 === selected)) {
      const chosen = tracks.find((f) => f.icao24 === selected)
      if (chosen) top.push(chosen)
    }
    return top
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
        <LiveTable flights={sorted.slice(0, 40)} allCount={filtered.length}
          selected={selected} onSelect={selectFlight}
          open={panels.table} onToggle={() => togglePanel('table')} />

        {selectedFlight && (
          <AircraftDetail flight={selectedFlight} airports={airports} freshness={freshness}
            modelVersion={modelVersion} bestRmse={bestRmse} onOpenModel={onOpenModel} fleet={tracks}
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

function ServingStrip({ items }) {
  return (
    <section className="serving-strip" aria-label="Ringkasan serving">
      {items.map((item) => (
        <div className="serving-item" key={item.endpoint}>
          <span className="serving-icon"><item.icon size={14} /></span>
          <div className="serving-copy">
            <span>{item.label}</span>
            <b className="mono">{item.value}</b>
          </div>
          <code className="serving-endpoint mono">{item.endpoint}</code>
        </div>
      ))}
    </section>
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
  const [role, setRole] = useState('operator')
  const [flights, setFlights] = useState([])
  const [liveFlights, setLiveFlights] = useState([])
  const [experiments, setExperiments] = useState([])
  const [champion, setChampion] = useState(null)
  const [modelVersion, setModelVersion] = useState('—')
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
  const [predictionCount, setPredictionCount] = useState(0)
  const [refreshing, setRefreshing] = useState(false)
  const [apiError, setApiError] = useState('')
  const [prediction, setPrediction] = useState(null)
  const [predictionError, setPredictionError] = useState(null)
  const [predictions, setPredictions] = useState([])
  const [lineageRuns, setLineageRuns] = useState([])
  const [lineage, setLineage] = useState(null)
  const [metrics, setMetrics] = useState(null)
  const [detail, setDetail] = useState(null)
  const [form, setForm] = useState({
    input_record_id: 'FL_2024_00001', distance_km: 820.5, hour_of_day: 14,
    day_of_week: 2, month: 1, dep_delay_min: 5, taxi_out_min: 18, crs_elapsed_min: 140,
  })

  const headers = useMemo(() => ({ 'x-api-key': DEMO_KEYS[role] }), [role])

  const fetchData = useCallback(async (manual = false) => {
    if (manual) setRefreshing(true)
    try {
      const [mart, live, exp, healthRes, qualityRes, densityRes, airportRes,
        predictionRes, lineageRes, metricsRes] = await Promise.all([
        fetch(`${API_BASE}/flights/date-range?start=${dateStart}&end=${dateEnd}&limit=200`, { headers }),
        fetch(`${API_BASE}/flights/active?limit=20000`, { headers }),
        fetch(`${API_BASE}/ml/experiments`, { headers }),
        fetch(`${API_BASE}/health`),
        fetch(`${API_BASE}/quality/report`, { headers }),
        fetch(`${API_BASE}/marts/airspace-density`, { headers }),
        fetch(`${API_BASE}/marts/airport-dimension?limit=500`, { headers }),
        fetch(`${API_BASE}/ml/predictions?limit=500`, { headers }),
        fetch(`${API_BASE}/lineage/runs?limit=20`, { headers }),
        fetch(`${API_BASE}/metrics`),
      ])
      if (!mart.ok || !live.ok) {
        setApiError('Data belum tersedia. Pastikan API dan pipeline berjalan.')
      } else {
        setApiError('')
      }
      if (mart.ok) {
        const json = await mart.json()
        setFlights(json.data || [])
        setReconciliation(json)
      }
      if (live.ok) {
        const json = await live.json()
        setLiveFlights(json.data || [])
        setFreshness(json.freshness || null)
      }
      if (exp.ok) {
        const json = await exp.json()
        setExperiments(json.experiments || [])
        setChampion(json.champion || null)
      }
      if (healthRes.ok) {
        const json = await healthRes.json()
        setHealth(json)
        setModelVersion(json.model_version || '—')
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
      if (predictionRes.ok) {
        const json = await predictionRes.json()
        setPredictionCount(json.count || 0)
        setPredictions((json.data || []).slice(-8))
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
          inference: value(find('fdp_inference_total{', 'status="SUCCESS"')),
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
  }, [dateStart, dateEnd, headers])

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

  const loadExample = () => {
    const row = flights.find((f) => Number.isFinite(Number(f.distance_km)))
    if (!row) return
    setForm({
      input_record_id: row.flight_record_id,
      distance_km: Number(row.distance_km),
      hour_of_day: Number(row.hour_of_day),
      day_of_week: Number(row.day_of_week),
      month: Number(row.month),
      dep_delay_min: Number(row.dep_delay_min),
      taxi_out_min: Number(row.taxi_out_min),
      crs_elapsed_min: Number(row.crs_elapsed_min),
    })
  }

  const openFlightDetail = (title, sub, rows) => setDetail({
    kicker: 'Detail penerbangan', title, sub, columns: flightColumns, rows,
  })

  const openExperiment = (exp) => setDetail({
    kicker: 'Detail eksperimen',
    title: `${exp.model_version} · ${exp.model_type}`,
    sub: `${exp.run_id} · ${exp.tracking_tool}`,
    facts: [
      ['RMSE', num(exp.metrics?.RMSE, 4)],
      ['MAE', num(exp.metrics?.MAE, 4)],
      ['R²', num(exp.metrics?.R2_Score, 4)],
      ['Dataset version', exp.dataset_version],
      ['Baris dataset', num(exp.dataset_rows)],
      ['Split', `${num(Number(exp.test_size) * 100, 0)}% uji · seed ${exp.split_seed}`],
      ['Dicatat', exp.logged_at ? new Date(exp.logged_at).toLocaleString('id-ID') : '—'],
      ['Hyperparameter', Object.entries(exp.hyperparameters || {}).map(([k, v]) => `${k}=${v}`).join(' · ') || '—'],
      ['Artefak', exp.artifact_path?.split('/').at(-1) || '—'],
    ],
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
      ['Contoh gagal', (report.failed_examples || []).slice(0, 3).join(' · ') || '—'],
    ],
  })

  const handlePredict = async (event) => {
    event.preventDefault()
    setPredictionError(null)
    try {
      const response = await fetch(`${API_BASE}/ml/predict-delay`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.detail || 'Prediksi gagal')
      setPrediction(data)
    } catch (error) {
      setPredictionError(error.message || String(error))
      setPrediction(null)
    }
  }

  const championVersion = champion?.model_version || experiments[0]?.model_version || '—'
  const worstRmse = Math.max(...experiments.map((exp) => Number(exp.metrics?.RMSE || 0)), 1)
  const bestRmse = experiments.length
    ? Math.min(...experiments.map((exp) => Number(exp.metrics?.RMSE)).filter(Number.isFinite))
    : NaN

  const qualityLatest = useMemo(() => {
    const latest = new Map()
    quality.forEach((report) => {
      const current = latest.get(report.dataset)
      if (!current || String(report.checked_at) > String(current.checked_at)) latest.set(report.dataset, report)
    })
    return [...latest.values()]
  }, [quality])

  const topCountries = useMemo(
    () => [...airspace]
      .sort((a, b) => Number(b.total_active_flights || 0) - Number(a.total_active_flights || 0))
      .slice(0, 5),
    [airspace],
  )

  const servingItems = useMemo(() => [
    { icon: Globe, label: 'Negara ruang udara', value: num(airspace.length), endpoint: '/marts/airspace-density' },
    { icon: MapPin, label: 'Bandara referensi', value: num(airportCount), endpoint: `/marts/airport-dimension · ${num(airportLoaded)} dimuat` },
    { icon: Cpu, label: 'Prediksi tersimpan', value: num(predictionCount), endpoint: '/ml/predictions' },
    { icon: ShieldCheck, label: 'Dataset quality gate', value: num(qualityLatest.length), endpoint: '/quality/report' },
  ], [airspace.length, airportCount, airportLoaded, predictionCount, qualityLatest.length])

  const tabs = [
    { id: 'live', label: 'Live', icon: Plane },
    { id: 'batch', label: 'Data batch', icon: Database },
    { id: 'ml', label: 'Model', icon: Cpu },
    { id: 'architecture', label: 'Arsitektur', icon: Layers },
    { id: 'quality', label: 'Kualitas', icon: ShieldCheck },
  ]

  const heading = {
    live: { kicker: 'Live stream · OpenSky', title: 'Penerbangan langsung', sub: 'Posisi pesawat diperbarui tiap 30 detik dari sumber terbuka.' },
    batch: { kicker: 'Batch · BTS', title: 'Data penerbangan historis', sub: 'Jelajahi pola delay, kepadatan jam, dan rute tersibuk.' },
    ml: { kicker: 'Machine learning', title: 'Prediksi keterlambatan', sub: 'Bandingkan eksperimen dan uji model juara langsung dari sini.' },
    architecture: { kicker: 'Alur platform', title: 'Dari sumber data ke keputusan', sub: 'Empat lapis pengolahan yang dipakai dashboard ini, dari sumber terbuka sampai layanan.' },
    quality: { kicker: 'Governance', title: 'Kualitas & kesehatan data', sub: 'Hasil quality gate terakhir dan status layanan yang sedang berjalan.' },
  }[tab]

  const fieldLabels = {
    input_record_id: 'ID rekaman',
    distance_km: 'Jarak (km)',
    hour_of_day: 'Jam (0–23)',
    day_of_week: 'Hari (0–6)',
    month: 'Bulan (1–12)',
    dep_delay_min: 'Delay berangkat (mnt)',
    taxi_out_min: 'Taxi out (mnt)',
    crs_elapsed_min: 'Durasi terjadwal (mnt)',
  }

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
              <span className="badge"><span className="meta-label">MODEL</span> {modelVersion}</span>
              <span className="badge"><span className="meta-label">DATA</span> {freshness ? `${freshness} lalu` : 'menunggu'}</span>
            </div>
          </div>
        )}


        {tab === 'architecture' && <ServingStrip items={servingItems} />}

        {tab === 'batch' && (
          <section className="stat-strip">
            <Stat icon={Database} label="Baris terfilter" value={num(stats.total)} unit="baris" hint="Sampel BTS · maks. 200" />
            <Stat icon={Timer} label="Rata-rata delay" value={num(stats.avgDelay, 1)} unit="mnt" hint="Label asli BTS" />
            <Stat icon={ShieldCheck} label="Tepat waktu" value={stats.onTime} hint="Delay tiba ≤ 15 menit" />
            <Stat icon={Route} label="Jarak rute" value={num(stats.avgDistance)} unit="km" hint="Haversine bandara" />
          </section>
        )}

        {tab === 'live' && (
          <LiveWorkspace tracks={liveTracks} allCount={liveTracks.length} freshness={freshness}
            selected={selectedIcao} onSelect={setSelectedIcao} airports={airportRows}
            modelVersion={modelVersion} bestRmse={bestRmse} onOpenModel={() => setTab('ml')}
            selectedTrack={selectedTrack} trackLoading={trackLoading} />
        )}

        {tab === 'batch' && (
          <div className="stack">
            <Panel kicker="Eksplorasi" title="Penerbangan historis BTS"
              action={<div className="panel-actions">
                <button type="button" className="button button-quiet" onClick={resetBatch}><RefreshCw size={13} /> Reset filter</button>
                <button type="button" className="button button-quiet" onClick={exportCsv}><Download size={13} /> Ekspor CSV</button>
              </div>}>
              <div className="filter-grid">
                <SearchBox value={searchTerm} onChange={setSearchTerm}
                  placeholder="Cari ID penerbangan atau tujuan" label="Cari penerbangan"
                  suggestions={batchSuggestions} />
                <label className="field">
                  <span>Jam hingga</span>
                  <input type="range" min="0" max="23" value={hourMax}
                    onChange={(e) => setHourMax(Number(e.target.value))} />
                  <b className="mono">{String(hourMax).padStart(2, '0')}:00</b>
                </label>
                <label className="field">
                  <span>Tujuan</span>
                  <select className="select-field" value={destination} onChange={(e) => setDestination(e.target.value)}>
                    {airports.map((code) => <option key={code}>{code}</option>)}
                  </select>
                </label>
                <div className="field date-field">
                  <span>Rentang tanggal</span>
                  <div className="date-pair">
                    <input type="date" value={dateStart} onChange={(e) => setDateStart(e.target.value)} aria-label="Tanggal mulai" />
                    <ArrowRight size={12} />
                    <input type="date" value={dateEnd} onChange={(e) => setDateEnd(e.target.value)} aria-label="Tanggal akhir" />
                  </div>
                </div>
              </div>
              <div className="recon-row">
                <Globe size={13} />
                <span>Rekonsiliasi SQL <b className="mono">{dateStart} → {dateEnd}</b> · {num(reconciliation?.count)} baris · rata-rata delay {num(reconciliation?.avg_arr_delay_min, 2)} mnt</span>
                <span className="recon-extra">Sampel {num(dataCoverage.sample)} baris · {num(dataCoverage.routes)} rute · {num(dataCoverage.carriers)} maskapai · {dataCoverage.min} sampai {dataCoverage.max}</span>
              </div>
            </Panel>

            <div className="grid-three">
              <Panel kicker="Ketepatan" title="Distribusi delay tiba">
                <div className="bars">
                  {buckets.map((bucket) => (
                    <div key={bucket.label} className="bar-row tip clickable" role="button" tabIndex={0}
                      aria-label={`Lihat detail delay ${bucket.label}`}
                      data-tip={`${bucket.count} penerbangan · ${bucket.pct}% dari sampel · klik untuk detail`}
                      onClick={() => openFlightDetail(`Delay tiba ${bucket.label}`,
                        `${bucket.count} penerbangan · ${bucket.pct}% dari sampel terfilter`,
                        filteredFlights.filter((f) => bucket.test(Number(f.arr_delay_min))))}
                      onKeyDown={onActivate(() => openFlightDetail(`Delay tiba ${bucket.label}`,
                        `${bucket.count} penerbangan · ${bucket.pct}% dari sampel terfilter`,
                        filteredFlights.filter((f) => bucket.test(Number(f.arr_delay_min)))))}>
                      <span className="bar-label mono">{bucket.label}</span>
                      <div className="bar-track"><div className="bar-fill" style={{ width: `${Math.max(bucket.count ? 3 : 0, bucket.pct)}%`, background: bucket.tone }} /></div>
                      <span className="bar-value mono">{bucket.count}</span>
                    </div>
                  ))}
                </div>
                <p className="panel-foot">{num(filteredFlights.length)} penerbangan terfilter · {stats.onTime} tepat waktu · klik batang untuk melihat penerbangannya</p>
              </Panel>

              <Panel kicker="Kepadatan" title="Penerbangan per jam">
                <div className="hour-chart">
                  {hourly.counts.map((count, hour) => {
                    const open = () => openFlightDetail(`Keberangkatan jam ${String(hour).padStart(2, '0')}.00`,
                      `${count} penerbangan pada filter ini`,
                      filteredFlights.filter((f) => Number(f.hour_of_day) === hour))
                    return (
                      <div key={hour} className="hour-col tip clickable" role="button" tabIndex={0}
                        aria-label={`Lihat detail penerbangan jam ${String(hour).padStart(2, '0')}`}
                        data-tip={`${String(hour).padStart(2, '0')}.00 · ${count} penerbangan · klik untuk detail`}
                        onClick={open} onKeyDown={onActivate(open)}>
                        <div className="hour-bar" style={{ height: `${Math.max(count ? 4 : 1, (count / hourly.max) * 100)}%`, background: hour === hourly.peak && count ? '#2a6cb0' : '#a9bfd2' }} />
                      </div>
                    )
                  })}
                </div>
                <div className="hour-axis"><span>00</span><span>06</span><span>12</span><span>18</span><span>23</span></div>
                <p className="panel-foot">{filteredFlights.length ? `Puncak ${String(hourly.peak).padStart(2, '0')}.00 · ${hourly.counts[hourly.peak]} penerbangan` : 'Belum ada data pada filter ini'}</p>
              </Panel>

              <Panel kicker="Tujuan" title="Rute tersibuk">
                <div className="route-list">
                  {topRoutes.map((route) => {
                    const open = () => openFlightDetail(`Rute tujuan ${route.code}`,
                      `${route.count} penerbangan · rata-rata delay ${num(route.avg, 1)} mnt`,
                      filteredFlights.filter((f) => (f.dest_airport || f.dest) === route.code))
                    return (
                    <div key={route.code} className="route-row tip clickable" role="button" tabIndex={0}
                      aria-label={`Lihat detail rute ${route.code}`}
                      data-tip={`${route.count} penerbangan · rata-rata delay ${num(route.avg, 1)} mnt · klik untuk detail`}
                      onClick={open} onKeyDown={onActivate(open)}>
                      <span className="route-code mono">{route.code}</span>
                      <div className="route-main">
                        <div className="route-meta"><span>{route.count} penerbangan</span>
                          <b className="mono" style={{ color: route.avg > 15 ? '#9a5b12' : '#147a5b' }}>{num(route.avg, 1)} mnt</b></div>
                        <div className="bar-track"><div className="bar-fill" style={{ width: `${(route.count / (topRoutes[0]?.count || 1)) * 100}%` }} /></div>
                      </div>
                    </div>
                    )
                  })}
                  {!topRoutes.length && <p className="empty-note">Belum ada rute pada filter ini.</p>}
                </div>
                <p className="panel-foot">Klik rute untuk melihat penerbangan yang menyusunnya.</p>
              </Panel>
            </div>

            <Panel kicker="Detail" title="Data penerbangan"
              action={<span className="badge">{num(filteredFlights.length)} baris</span>}>
              <div className="table-wrap">
                <table className="data-table">
                  <thead><tr>
                    <th>Penerbangan</th><th>Rute</th><th>Jarak</th><th>Jam</th><th>Delay berangkat</th><th>Delay tiba</th>
                  </tr></thead>
                  <tbody>
                    {filteredFlights.slice(0, 80).map((f) => {
                      const late = Number(f.arr_delay_min) > 15
                      return (
                        <tr key={f.flight_record_id}>
                          <td className="mono dim">{f.flight_record_id}</td>
                          <td><b className="mono">{f.origin}</b><ArrowRight size={11} className="inline-arrow" /><b className="mono">{f.dest_airport || f.dest}</b></td>
                          <td className="mono">{num(f.distance_km)} km</td>
                          <td className="mono">{num(f.hour_of_day)}</td>
                          <td className="mono">{num(f.dep_delay_min, 1)} mnt</td>
                          <td><span className={`delay-pill ${late ? 'delay-late' : 'delay-ok'}`}>{Number(f.arr_delay_min) > 0 ? '+' : ''}{num(f.arr_delay_min, 1)} mnt</span></td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
                {!filteredFlights.length && (
                  <div className="empty-note">
                    <p>Tidak ada baris yang cocok dengan filter ini.</p>
                    <button type="button" className="button button-quiet" onClick={resetBatch}><RefreshCw size={12} /> Reset filter</button>
                  </div>
                )}
              </div>
            </Panel>
          </div>
        )}

        {tab === 'ml' && (
          <section className="stat-strip">
            <Stat icon={Cpu} label="Model juara" value={championVersion} hint="Dari model_registry.json" />
            <Stat icon={Gauge} label="RMSE terbaik" value={num(bestRmse, 2)} unit="mnt" hint="Semakin kecil semakin baik" />
            <Stat icon={Layers} label="Eksperimen" value={num(experiments.length)} hint="Tracking lokal sepadan MLflow" />
            <Stat icon={History} label="Prediksi tersimpan" value={num(predictionCount)} hint="Audit inference di Gold" />
          </section>
        )}

        {tab === 'ml' && (
          <div className="stack">
            <div className="grid-two">
            <Panel kicker="Model juara" title="Perbandingan eksperimen"
              action={<span className="badge badge-accent"><Cpu size={11} /> {championVersion}</span>}>
              <div className="experiment-list">
                {experiments.map((exp) => {
                  const rmse = Number(exp.metrics?.RMSE || 0)
                  const isChampion = exp.model_version === championVersion
                  return (
                    <div key={exp.run_id || exp.model_version} className={`experiment tip clickable ${isChampion ? 'experiment-champion' : ''}`}
                      role="button" tabIndex={0} aria-label={`Lihat detail eksperimen ${exp.model_version}`}
                      data-tip="Klik untuk hyperparameter, seed, dan artefak"
                      onClick={() => openExperiment(exp)} onKeyDown={onActivate(() => openExperiment(exp))}>
                      <div className="experiment-head">
                        <div><b className="mono">{exp.model_version}</b><span>{exp.model_type}</span>
                          {isChampion && <span className="badge badge-accent">JUARA</span>}</div>
                        <div className="experiment-metrics mono">
                          <span>RMSE <b>{num(rmse, 2)}</b></span>
                          <span>MAE <b>{num(exp.metrics?.MAE, 2)}</b></span>
                          <span>R² <b>{num(exp.metrics?.R2_Score, 3)}</b></span>
                        </div>
                      </div>
                      <div className="bar-track"><div className="bar-fill" style={{ width: `${Math.max(6, (rmse / worstRmse) * 100)}%` }} /></div>
                    </div>
                  )
                })}
                {!experiments.length && <p className="empty-note">Belum ada hasil eksperimen. Jalankan retraining lebih dulu.</p>}
              </div>
              <p className="panel-foot">Juara dipilih dari RMSE terkecil, dicatat di data/gold/model_registry.json. Klik eksperimen untuk melihat detailnya.</p>
            </Panel>

            <Panel kicker="Inference" title="Coba prediksi delay">
              <form onSubmit={handlePredict} className="predict-form">
                <label className="field">
                  <span>Hak akses demo</span>
                  <select className="select-field" value={role} onChange={(e) => setRole(e.target.value)}>
                    <option value="viewer">viewer (hanya lihat)</option>
                    <option value="operator">operator (boleh prediksi)</option>
                    <option value="admin">admin</option>
                  </select>
                </label>
                {Object.entries(form).map(([key, value]) => (
                  <label key={key} className={`field ${key === 'input_record_id' ? 'field-wide' : ''}`}>
                    <span>{fieldLabels[key] || key.replaceAll('_', ' ')}</span>
                    <input type={typeof value === 'number' ? 'number' : 'text'} step="any" value={value}
                      onChange={(e) => setForm((prev) => ({ ...prev, [key]: typeof value === 'number' ? Number(e.target.value) : e.target.value }))} />
                  </label>
                ))}
                <button type="button" className="button button-quiet field-wide" onClick={loadExample}>
                  <Info size={13} /> Isi contoh dari data batch
                </button>
                <button type="submit" className="button button-primary field-wide"><Sparkles size={14} /> Prediksi delay</button>
              </form>

              <div className="predict-result">
                {prediction && (() => {
                  const value = Number(prediction.predicted_delay_min)
                  const late = value > 15
                  return (
                    <div className={`result-box ${late ? 'result-warn' : 'result-ok'}`}>
                      <p className="kicker">Perkiraan keterlambatan</p>
                      <div className="result-value"><span className="mono">{num(value, 1)}</span> menit
                        <span className={`badge ${late ? 'badge-warn' : 'badge-ok'}`}>{late ? 'terlambat' : 'tepat waktu'}</span></div>
                      <p className="panel-foot">model {prediction.model_version} · nilai model {num(prediction.score, 2)} mnt dibatasi minimum 0 · rekaman {prediction.input_record_id}</p>
                    </div>
                  )
                })()}
                {predictionError && <div className="notice notice-error">Ditolak API: {predictionError}</div>}
                {!prediction && !predictionError && <p className="empty-note">Prediksi memakai kunci operator/admin. Pilih <b>viewer</b> jika ingin melihat penolakan 403 sebagai bukti RBAC.</p>}
              </div>
            </Panel>
          </div>

          <div className="grid-two">
            <Panel kicker="Audit inference" title="Riwayat prediksi"
              action={<span className="badge">{num(predictionCount)} tersimpan</span>}>
              <div className="table-wrap table-short">
                <table className="data-table">
                  <thead><tr><th>ID rekaman</th><th>Model</th><th>Waktu</th><th>Peran</th><th>Hasil</th></tr></thead>
                  <tbody>
                    {predictions.map((row, index) => (
                      <tr key={`${row.input_record_id}-${row.predicted_at}-${index}`}>
                        <td className="mono dim">{row.input_record_id}</td>
                        <td className="mono">{row.model_version}</td>
                        <td className="mono dim">{row.predicted_at ? new Date(row.predicted_at).toLocaleString('id-ID') : '—'}</td>
                        <td><span className="badge">{row.role}</span></td>
                        <td className="mono">{num(row.predicted_delay_min, 1)} mnt</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!predictions.length && <p className="empty-note">Belum ada inference. Isi form lalu klik “Prediksi delay”.</p>}
              </div>
              <p className="panel-foot">8 prediksi terakhir dari /api/v1/ml/predictions; total {num(predictionCount)} rekaman.</p>
            </Panel>

            <Panel kicker="Kontrak input" title="Fitur yang dikirim ke model">
              <dl className="kv-list">
                {['distance_km', 'hour_of_day', 'day_of_week', 'month', 'dep_delay_min', 'taxi_out_min', 'crs_elapsed_min'].map((key) => (
                  <div key={key}>
                    <dt>{fieldLabels[key]}</dt>
                    <dd className="mono">{num(form[key], ['distance_km', 'dep_delay_min', 'taxi_out_min'].includes(key) ? 1 : 0)}</dd>
                  </div>
                ))}
              </dl>
              <p className="panel-foot">Urutan fitur mengikuti FEATURES di src/ml/prepare_features.py. ID rekaman hanya penanda, bukan fitur.</p>
            </Panel>
          </div>
          </div>
        )}

        {tab === 'architecture' && (
          <section className="stat-strip">
            <Stat icon={Globe} label="State live" value={num(liveTracks.length)} unit="pesawat" hint="OpenSky lewat consumer" />
            <Stat icon={Database} label="Baris BTS" value={num(reconciliation?.count)} unit="baris" hint="Rentang tanggal terpilih" />
            <Stat icon={MapPin} label="Bandara" value={num(airportCount)} hint="OurAirports · dimensi Gold" />
            <Stat icon={Cpu} label="Prediksi" value={num(predictionCount)} hint="Inference tersimpan di Gold" />
          </section>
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
              <p className="flow-caption">Paket biru bergerak tiap 1,5 detik; tahap yang menerima data ikut menyala.</p>
            </Panel>

            <div className="grid-two">
              <Panel kicker="Kontrak" title="Apa yang dikirim tiap tahap">
                <div className="table-wrap">
                  <table className="data-table">
                    <thead><tr><th>Dari</th><th>Ke</th><th>Grain</th><th>Field utama</th></tr></thead>
                    <tbody>
                      <tr><td>OpenSky</td><td>Bronze</td><td>state / icao24</td><td className="mono dim">lat, lon, baro_altitude, on_ground</td></tr>
                      <tr><td>Bronze</td><td>Silver</td><td>event tervalidasi</td><td className="mono dim">event_time, ingest_time, dedup</td></tr>
                      <tr><td>Silver</td><td>Gold</td><td>state terakhir + mart</td><td className="mono dim">active_flights, airspace_density</td></tr>
                      <tr><td>Gold</td><td>Serving</td><td>baris siap pakai</td><td className="mono dim">REST JSON, peta, prediksi</td></tr>
                    </tbody>
                  </table>
                </div>
                <p className="panel-foot">Grain mengikuti kontrak di src/common/lineage.py dan skema Gold mart.</p>
              </Panel>

              <Panel kicker="Gold mart" title="Negara dengan pesawat terbanyak"
                action={<span className="badge">{num(airspace.length)} negara</span>}>
                <div className="country-list">
                  {topCountries.map((country) => (
                    <div key={country.origin_country} className="country-row">
                      <span>{country.origin_country}</span>
                      <div className="bar-track"><div className="bar-fill" style={{ width: `${(Number(country.total_active_flights || 0) / Number(topCountries[0]?.total_active_flights || 1)) * 100}%` }} /></div>
                      <b className="mono">{num(country.total_active_flights)}</b>
                    </div>
                  ))}
                  {!topCountries.length && <p className="empty-note">Mart kepadatan belum tersedia.</p>}
                </div>
                <p className="panel-foot">Dari airspace_density_mart. Kosong berarti field kecepatan tidak ada pada state terakhir.</p>
              </Panel>
            </div>
          </div>
        )}

        {tab === 'quality' && (
          <section className="stat-strip">
            <Stat icon={ShieldCheck} label="Status API" value={health?.status || '—'} hint="Endpoint /health" />
            <Stat icon={Database} label="Dataset lolos" value={num(qualityLatest.filter((r) => r.status === 'PASS').length)} unit={`/${num(qualityLatest.length)}`} hint="Quality gate terakhir" />
            <Stat icon={Activity} label="Penolakan 403" value={num(metrics?.errors403)} hint="RBAC tercatat di Prometheus" />
            <Stat icon={Cpu} label="Inference sukses" value={num(metrics?.inference)} hint="Metrik layanan serving" />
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

            <Panel kicker="Tren" title="Pass ratio quality gate"
              action={<span className="badge">{num(quality.length)} laporan</span>}>
              <div className="quality-trend">
                {quality.slice(-12).map((report, index) => (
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
              <p className="panel-foot">Klik batang untuk membuka laporan lengkap, termasuk peringatan lintas dataset.</p>
            </Panel>

            <Panel kicker="Quality gate" title="Hasil validasi terakhir"
              action={<span className="badge">{qualityLatest.length} dataset</span>}>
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
                {!qualityLatest.length && <p className="empty-note">Laporan kualitas belum tersedia. Jalankan pipeline batch dulu.</p>}
              </div>
              <p className="panel-foot">Sumber: endpoint /api/v1/quality/report dan /api/v1/health, diambil langsung dari layanan yang berjalan.</p>
            </Panel>
          </div>
        )}

      </main>

      <DetailDrawer detail={detail} onClose={() => setDetail(null)} />
    </div>
  )
}
