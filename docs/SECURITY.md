# Keamanan, akses dan risiko (F-16)

## Matriks akses
| Peran | Kunci (demo) | Dapat | Tidak dapat |
|---|---|---|---|
| viewer | `demo-viewer-key` | Semua GET query/mart, quality, lineage, experiments, metrics | Inferensi model, perubahan skema/audit |
| operator | `demo-operator-key` | Semua viewer + `POST /api/v1/ml/anomaly-inference` | Akses `ops.audit_log`, DDL |
| admin | `demo-admin-key` | Semua + DDL / tabel audit | — (tetap tercatat di audit) |

Status akses: 401 untuk kunci tidak ada/salah, 403 untuk viewer pada inferensi
(`tests/unit/test_api.py`, `logs/audit.jsonl`).

## Secret & jaringan
- Template: `.env.example` (placeholder). `.env` sebenarnya ada di `.gitignore`.
- Kunci API dibaca dari `.env`/env var; tidak ada kunci produksi yang dimasukkan ke repo.
- Docker: semua port host (Postgres 5432, broker 19092/9644, API 8000, Prometheus, Alertmanager, Grafana, webhook) di-bind ke `127.0.0.1` saja; layanan aplikasi berada di network `backend`, Grafana di `frontend`.
- TLS: layanan `tls-proxy` (nginx, TLS 1.2/1.3, sertifikat self-signed dibuat otomatis) menyajikan API di `https://localhost:8443`; ganti dengan sertifikat CA untuk produksi.
- Password role database (`fdp_viewer/operator/admin`) tidak lagi ada di Git: diinjeksi dari `FDP_DB_*_PASSWORD` di `.env` oleh `config/init_db.sh`.
- Notifikasi alert Telegram memakai `TELEGRAM_BOT_TOKEN`/`TELEGRAM_CHAT_ID` dari `.env` (tidak di Git).
- Endpoint `/api/v1/metrics` dan `/api/v1/health` sengaja tanpa auth untuk scrape dan
  healthcheck, **hanya** dapat diakses melalui network internal/host lokal.

## Checklist ancaman
| Risiko | Kontrol | Status |
|---|---|---|
| Kunci terbuka di Git | `.gitignore`, `.env.example` placeholder | Mitigated |
| Viewer menjalankan aksi operator/admin | `ROLE_RANK`, 403, audit | Mitigated |
| Input inference berbahaya | Pydantic validation (422), model version dari registry | Mitigated |
| Eksposur port ke internet | Port di-bind 127.0.0.1; TLS via `tls-proxy` (self-signed); tanpa SSO | Mitigated (demo) |
| Audit dapat diubah | `logs/audit.jsonl` + `ops.audit_log` (admin only) | Mitigated |
| Password DB statis di repo | Dipindah ke `.env` (`init_db.sh`); rotasi sebelum non-lokal | Mitigated |

Catatan: konfigurasi ini **tidak** cocok untuk eksposur publik; perlu TLS, secret manager,
dan reverse-proxy sebelum produksi.
