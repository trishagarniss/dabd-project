import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Activity, ArrowRight, ArrowUp, Clock, Cpu, Database, Download,
  Gauge, Globe, Layers, MapPin, Plane, RefreshCw, Route, Search,
  ShieldCheck, Sparkles, Timer, Wind,
} from 'lucide-react'
import L from 'leaflet'
import { MapContainer, TileLayer, useMap } from 'react-leaflet'

const API_BASE = 'http://localhost:8000/api/v1'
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

const FLOW_STEPS = [
  {
    icon: Database, title: 'Sumber data', text: 'OpenSky, BTS, dan OurAirports.',
    meta: '30 detik · batch harian', handoff: 'state/event',
  },
  {
    icon: Activity, title: 'Ingest', text: 'Redpanda, Bronze JSONL, quality gate, DLQ.',
    meta: 'event-time · dedup · lateness', handoff: 'valid',
  },
  {
    icon: Layers, title: 'Lakehouse', text: 'Silver tervalidasi, Gold mart, feature store.',
    meta: 'parquet berversi · lineage', handoff: 'mart',
  },
  {
    icon: Gauge, title: 'Serving', text: 'FastAPI, peta live, prediksi, metrik.',
    meta: 'RBAC · REST · observability', handoff: 'UI',
  },
]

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
      ctx.rotate(((Number.isFinite(heading) ? heading : 0) - 90) * Math.PI / 180)
      ctx.beginPath()
      ctx.moveTo(9, 0)
      ctx.lineTo(-6, 5.5)
      ctx.lineTo(-3, 0)
      ctx.lineTo(-6, -5.5)
      ctx.closePath()
      ctx.fillStyle = chosen ? '#2a6cb0' : '#1c3a57'
      ctx.fill()
      ctx.strokeStyle = 'rgba(255,255,255,0.9)'
      ctx.lineWidth = 1
      ctx.stroke()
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

function LiveMap({ flights, total, freshness, selected, onSelect }) {
  const focused = useMemo(
    () => flights.find((f) => f.icao24 === selected) || null,
    [flights, selected],
  )

  return (
    <Panel
      kicker="Pemantauan langsung"
      title="Ruang udara"
      action={<span className="badge badge-live"><StatusDot /> OPENSKY · 30 DETIK</span>}
      className="map-card"
    >
      <div className="map-wrap">
        <MapContainer center={[1, 110]} zoom={3} minZoom={2} scrollWheelZoom className="ops-map">
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <AircraftLayer flights={flights} selected={selected} onSelect={onSelect} />
          <FocusController focused={focused} />
        </MapContainer>

        {!flights.length && (
          <div className="map-empty">
            <p className="map-empty-title">Menunggu data live</p>
            <p className="map-empty-sub">Pastikan producer OpenSky dan API berjalan.</p>
          </div>
        )}

        <div className="map-legend">
          <span className="badge"><MapPin size={11} /> Seluruh dunia</span>
          <span className="badge"><Clock size={11} /> {freshness ? `${freshness} lalu` : 'sinkronisasi…'}</span>
          <span className="badge badge-count">{num(flights.length)} dari {num(total)} pesawat ditampilkan</span>
        </div>
      </div>
    </Panel>
  )
}

function FlightStrip({ flights, allCount, selected, onSelect }) {
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState('altitude')

  const suggestions = useMemo(() => {
    const term = query.trim().toLowerCase()
    const seen = new Set()
    const out = []
    for (const flight of flights) {
      const callsign = String(flight.callsign || '').trim()
      const country = String(flight.origin_country || '')
      const icao = String(flight.icao24 || '')
      for (const item of [
        callsign && { value: callsign, kind: 'Callsign', hint: country },
        country && { value: country, kind: 'Negara' },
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
  }, [flights, query])

  const rows = useMemo(() => {
    const term = query.trim().toLowerCase()
    const list = flights.filter((f) => !term
      || String(f.callsign || '').toLowerCase().includes(term)
      || String(f.icao24 || '').toLowerCase().includes(term)
      || String(f.origin_country || '').toLowerCase().includes(term))
    const key = sort === 'speed' ? 'velocity_kmh' : 'altitude_m'
    return [...list].sort((a, b) => Number(b[key] || 0) - Number(a[key] || 0)).slice(0, 40)
  }, [flights, query, sort])

  const avgSpeed = useMemo(() => {
    const values = flights.map((f) => Number(f.velocity_kmh)).filter(Number.isFinite)
    return values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0
  }, [flights])
  const avgAlt = useMemo(() => {
    const values = flights.map((f) => Number(f.altitude_m)).filter(Number.isFinite)
    return values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0
  }, [flights])

  return (
    <Panel kicker="Daftar pesawat" title="Flight strip" action={<span className="badge">40 dari {num(allCount)}</span>}>
      <div className="strip-tools">
        <SearchBox value={query} onChange={setQuery}
          placeholder="Cari callsign, ICAO24, atau negara" label="Cari pesawat"
          suggestions={suggestions} />
        <select className="select-field" value={sort} onChange={(e) => setSort(e.target.value)}
          aria-label="Urutkan pesawat">
          <option value="altitude">Ketinggian</option>
          <option value="speed">Kecepatan</option>
        </select>
      </div>

      <div className="strip-summary">
        <div><Wind size={12} /> Rata-rata <b className="mono">{num(avgSpeed)}</b> km/jam</div>
        <div><ArrowUp size={12} /> Rata-rata <b className="mono">{num(avgAlt)}</b> m</div>
      </div>

      <div className="strip-list">
        {rows.map((f) => (
          <button key={f.icao24} type="button"
            className={`strip-row ${selected === f.icao24 ? 'strip-row-active' : ''}`}
            onClick={() => onSelect(f.icao24)}>
            <span className="strip-callsign mono">{f.callsign?.trim() || f.icao24}</span>
            <span className="strip-country">{f.origin_country || 'asal tidak diketahui'}</span>
            <span className="strip-metrics mono">{num(f.altitude_m)} m · {num(f.velocity_kmh)} km/j</span>
          </button>
        ))}
        {!rows.length && <p className="empty-note">Tidak ada pesawat yang cocok dengan pencarian.</p>}
      </div>
      <p className="strip-foot">40 teratas dari seluruh pesawat aktif, termasuk yang masih di darat. Cari callsign/negara untuk melihat yang lain.</p>
    </Panel>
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
  const [predictionCount, setPredictionCount] = useState(0)
  const [refreshing, setRefreshing] = useState(false)
  const [apiError, setApiError] = useState('')
  const [prediction, setPrediction] = useState(null)
  const [predictionError, setPredictionError] = useState(null)
  const [form, setForm] = useState({
    input_record_id: 'FL_2024_00001', distance_km: 820.5, hour_of_day: 14,
    day_of_week: 2, month: 1, dep_delay_min: 5, taxi_out_min: 18, crs_elapsed_min: 140,
  })

  const headers = useMemo(() => ({ 'x-api-key': DEMO_KEYS[role] }), [role])

  const fetchData = useCallback(async (manual = false) => {
    if (manual) setRefreshing(true)
    try {
      const [mart, live, exp, healthRes, qualityRes, densityRes, airportRes, predictionRes] = await Promise.all([
        fetch(`${API_BASE}/flights/date-range?start=${dateStart}&end=${dateEnd}&limit=200`, { headers }),
        fetch(`${API_BASE}/flights/active?limit=20000`, { headers }),
        fetch(`${API_BASE}/ml/experiments`, { headers }),
        fetch(`${API_BASE}/health`),
        fetch(`${API_BASE}/quality/report`, { headers }),
        fetch(`${API_BASE}/marts/airspace-density`, { headers }),
        fetch(`${API_BASE}/marts/airport-dimension?limit=500`, { headers }),
        fetch(`${API_BASE}/ml/predictions?limit=500`, { headers }),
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
      }
      if (predictionRes.ok) {
        const json = await predictionRes.json()
        setPredictionCount(json.count || 0)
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

  const liveTracks = useMemo(
    () => liveFlights.filter((f) => Number.isFinite(f.latitude) && Number.isFinite(f.longitude)),
    [liveFlights],
  )
  const liveStats = useMemo(() => {
    const mean = (key) => {
      const values = liveTracks.map((f) => Number(f[key])).filter(Number.isFinite)
      return values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0
    }
    return {
      speed: Math.round(mean('velocity_kmh')),
      altitude: Math.round(mean('altitude_m')),
    }
  }, [liveTracks])

  const visibleFlights = useMemo(() => {
    const top = [...liveTracks]
      .sort((a, b) => Number(b.altitude_m || 0) - Number(a.altitude_m || 0))
      .slice(0, MAX_MARKERS)
    // Pesawat yang dipilih dari daftar tetap digambar walau bukan yang tertinggi.
    if (selectedIcao && !top.some((f) => f.icao24 === selectedIcao)) {
      const chosen = liveTracks.find((f) => f.icao24 === selectedIcao)
      if (chosen) top.push(chosen)
    }
    return top
  }, [liveTracks, selectedIcao])

  const airports = useMemo(() => {
    const values = new Set(flights.map((f) => f.dest_airport || f.dest).filter(Boolean))
    return ['ALL', ...Array.from(values).slice(0, 40).sort()]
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

  const exportCsv = () => {
    const columns = ['flight_record_id', 'origin', 'dest', 'distance_km', 'hour_of_day', 'dep_delay_min', 'arr_delay_min']
    const escape = (value) => `"${String(value ?? '').replaceAll('"', '""')}"`
    const lines = [columns.join(','), ...filteredFlights.map((row) => columns.map((c) => escape(row[c])).join(','))]
    const blob = new Blob([`\uFEFF${lines.join('\n')}`], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `bts-delay-${dateStart}-${dateEnd}.csv`
    anchor.click()
    URL.revokeObjectURL(url)
  }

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
    architecture: { kicker: 'Alur platform', title: 'Dari sumber data ke keputusan', sub: 'Ikuti paket data bergerak dari sumber → ingest → lakehouse → serving.' },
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

      <main className="main">
        {apiError && <div className="notice notice-warn">{apiError}</div>}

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

        {tab === 'live' && (
          <section className="stat-strip">
            <Stat icon={Plane} label="Pesawat live" value={num(liveTracks.length)} unit="pesawat" hint="OpenSky · pembaruan 30 detik" />
            <Stat icon={Gauge} label="Kecepatan rata-rata" value={num(liveStats.speed)} unit="km/j" hint="Seluruh pesawat terdeteksi" />
            <Stat icon={ArrowUp} label="Ketinggian rata-rata" value={num(liveStats.altitude)} unit="m" hint="Posisi terakhir" />
            <Stat icon={Clock} label="Umur data" value={freshness || '—'} hint="Sejak update terakhir" />
          </section>
        )}

        {tab === 'batch' && (
          <section className="stat-strip">
            <Stat icon={Database} label="Baris terfilter" value={num(stats.total)} unit="baris" hint="Sampel BTS · maks. 200" />
            <Stat icon={Timer} label="Rata-rata delay" value={num(stats.avgDelay, 1)} unit="mnt" hint="Label asli BTS" />
            <Stat icon={ShieldCheck} label="Tepat waktu" value={stats.onTime} hint="Delay tiba ≤ 15 menit" />
            <Stat icon={Route} label="Jarak rute" value={num(stats.avgDistance)} unit="km" hint="Haversine bandara" />
          </section>
        )}

        {tab === 'live' && (
          <div className="layout-live">
            <LiveMap flights={visibleFlights} total={liveTracks.length} freshness={freshness}
              selected={selectedIcao} onSelect={setSelectedIcao} />
            <FlightStrip flights={liveTracks} allCount={liveTracks.length}
              selected={selectedIcao} onSelect={setSelectedIcao} />
          </div>
        )}

        {tab === 'batch' && (
          <div className="stack">
            <Panel kicker="Eksplorasi" title="Penerbangan historis BTS"
              action={<button type="button" className="button button-quiet" onClick={exportCsv}><Download size={13} /> Ekspor CSV</button>}>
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
              </div>
            </Panel>

            <div className="grid-three">
              <Panel kicker="Ketepatan" title="Distribusi delay tiba">
                <div className="bars">
                  {buckets.map((bucket) => (
                    <div key={bucket.label} className="bar-row tip" data-tip={`${bucket.count} penerbangan · ${bucket.pct}% dari sampel`}>
                      <span className="bar-label mono">{bucket.label}</span>
                      <div className="bar-track"><div className="bar-fill" style={{ width: `${Math.max(bucket.count ? 3 : 0, bucket.pct)}%`, background: bucket.tone }} /></div>
                      <span className="bar-value mono">{bucket.count}</span>
                    </div>
                  ))}
                </div>
                <p className="panel-foot">{num(filteredFlights.length)} penerbangan terfilter · {stats.onTime} tepat waktu</p>
              </Panel>

              <Panel kicker="Kepadatan" title="Penerbangan per jam">
                <div className="hour-chart">
                  {hourly.counts.map((count, hour) => (
                    <div key={hour} className="hour-col tip" data-tip={`${String(hour).padStart(2, '0')}.00 · ${count} penerbangan`}>
                      <div className="hour-bar" style={{ height: `${Math.max(count ? 4 : 1, (count / hourly.max) * 100)}%`, background: hour === hourly.peak && count ? '#2a6cb0' : '#a9bfd2' }} />
                    </div>
                  ))}
                </div>
                <div className="hour-axis"><span>00</span><span>06</span><span>12</span><span>18</span><span>23</span></div>
                <p className="panel-foot">{filteredFlights.length ? `Puncak ${String(hourly.peak).padStart(2, '0')}.00 · ${hourly.counts[hourly.peak]} penerbangan` : 'Belum ada data pada filter ini'}</p>
              </Panel>

              <Panel kicker="Tujuan" title="Rute tersibuk">
                <div className="route-list">
                  {topRoutes.map((route) => (
                    <div key={route.code} className="route-row tip"
                      data-tip={`${route.count} penerbangan · rata-rata delay ${num(route.avg, 1)} mnt`}>
                      <span className="route-code mono">{route.code}</span>
                      <div className="route-main">
                        <div className="route-meta"><span>{route.count} penerbangan</span>
                          <b className="mono" style={{ color: route.avg > 15 ? '#9a5b12' : '#147a5b' }}>{num(route.avg, 1)} mnt</b></div>
                        <div className="bar-track"><div className="bar-fill" style={{ width: `${(route.count / (topRoutes[0]?.count || 1)) * 100}%` }} /></div>
                      </div>
                    </div>
                  ))}
                  {!topRoutes.length && <p className="empty-note">Belum ada rute pada filter ini.</p>}
                </div>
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
                {!filteredFlights.length && <p className="empty-note">Tidak ada baris yang cocok. Ubah filter atau jalankan pipeline batch.</p>}
              </div>
            </Panel>
          </div>
        )}

        {tab === 'ml' && (
          <div className="grid-two">
            <Panel kicker="Model juara" title="Perbandingan eksperimen"
              action={<span className="badge badge-accent"><Cpu size={11} /> {championVersion}</span>}>
              <div className="experiment-list">
                {experiments.map((exp) => {
                  const rmse = Number(exp.metrics?.RMSE || 0)
                  const isChampion = exp.model_version === championVersion
                  return (
                    <div key={exp.run_id || exp.model_version} className={`experiment ${isChampion ? 'experiment-champion' : ''}`}>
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
              <p className="panel-foot">Juara dipilih dari RMSE terkecil, dicatat di data/gold/model_registry.json.</p>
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
                      <p className="panel-foot">model {prediction.model_version} · rekaman {prediction.input_record_id}</p>
                    </div>
                  )
                })()}
                {predictionError && <div className="notice notice-error">Ditolak API: {predictionError}</div>}
                {!prediction && !predictionError && <p className="empty-note">Prediksi memakai kunci operator/admin. Pilih <b>viewer</b> jika ingin melihat penolakan 403 sebagai bukti RBAC.</p>}
              </div>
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
                        <ArrowRight size={13} className="flow-arrow" />
                        <span className="flow-packet" />
                        <span className="flow-handoff mono">{step.handoff}</span>
                      </div>
                    )}
                  </Fragment>
                ))}
              </div>
              <p className="flow-caption">Paket bergerak tiap 1,5 detik; ikon tahap menyala saat menerima data.</p>
              <div className="badge-row">
                <span className="badge">{num(liveTracks.length)} state live</span>
                <span className="badge">{num(reconciliation?.count)} baris BTS</span>
                <span className="badge">{num(airportCount)} bandara</span>
                <span className="badge">{num(predictionCount)} prediksi</span>
              </div>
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
          <div className="stack">
            <div className="grid-two">
              <Panel kicker="Status layanan" title="API dan model"
                action={<span className={`badge ${health?.status === 'HEALTHY' ? 'badge-ok' : 'badge-warn'}`}>{health?.status || 'menunggu'}</span>}>
                <dl className="kv-list">
                  <div><dt>Model aktif</dt><dd className="mono">{health?.model_version || '—'}</dd></div>
                  <div><dt>Artefak termuat</dt><dd>{health?.model_loaded ? 'Ya' : 'Tidak'}</dd></div>
                  <div><dt>Dataset</dt><dd className="mono">{health?.dataset_version || '—'}</dd></div>
                  <div><dt>Diperiksa</dt><dd className="mono">{health?.timestamp ? new Date(health.timestamp).toLocaleString('id-ID') : '—'}</dd></div>
                  <div><dt>Run</dt><dd className="mono">{health?.run_id || '—'}</dd></div>
                </dl>
              </Panel>

              <Panel kicker="Cakupan" title="Data yang tersaji">
                <div className="fact-grid">
                  <div><span>Pesawat live</span><b className="mono">{num(liveTracks.length)}</b></div>
                  <div><span>Baris BTS · rentang</span><b className="mono">{num(reconciliation?.count)}</b></div>
                  <div><span>Sampel dimuat</span><b className="mono">{num(flights.length)}</b></div>
                  <div><span>Umur data</span><b className="mono">{freshness || '—'}</b></div>
                </div>
              </Panel>
            </div>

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
                          <td><b className="mono">{report.dataset}</b></td>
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

        <ServingStrip items={servingItems} />
      </main>

      <footer className="footer">
        <div className="footer-inner">
          <span><Plane size={12} className="footer-plane" /> Desain Aplikasi Big Data</span>
          <div className="footer-links">
            <a href="http://localhost:8000/docs" target="_blank" rel="noreferrer">Dokumentasi API</a>
            <a href="http://localhost:3000" target="_blank" rel="noreferrer">Grafana</a>
            <a href="http://localhost:9090" target="_blank" rel="noreferrer">Prometheus</a>
          </div>
        </div>
      </footer>
    </div>
  )
}
