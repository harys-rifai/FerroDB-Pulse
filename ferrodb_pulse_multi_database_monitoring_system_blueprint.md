# FerroDB Pulse — Multi-Database Monitoring System (Rust + Dioxus + PostgreSQL + Redis)

> **Rekomendasi Judul Aplikasi:** **FerroDB Pulse** (dipadukan dari *Ferrum/Rust* + *Database* + *Real-time Heartbeat/Metrics*).
> *Alternatif nama lain:* **RustWatch DB**, **DBSentinel**, **OmniDB Lens**, **PolyDB Radar**.

Dokumen ini adalah blueprint lengkap untuk membangun **FerroDB Pulse**, sistem monitoring *multi-database* (PostgreSQL, SQL Server, Redis, MongoDB, Oracle, MariaDB/MySQL) dengan *backend* dan *collector* berbasis **Rust**, antarmuka **Dioxus Components (Rust/UI)**, penyimpanan utama **PostgreSQL** (port `5006`, skema `master` & `resource` berpartisi bulanan), serta *caching layer* **Redis DB 0**.

---

## 1. Spesifikasi Teknologi & Konfigurasi

* **Backend & Collector:** Rust (`axum`, `tokio`, `sqlx`, `redis`, `argon2`, `aes-gcm`, `jsonwebtoken`)
* **Frontend UI:** Rust Dioxus (`dioxus` + `dioxus-components` / Rust/UI style, Tailwind CSS, Lucide Icons)
* **Database Utama (Storage):** PostgreSQL
  * **Port:** `5006`
  * **User:** `postgres`
  * **Password:** `Password09!` *(khusus contoh environment lokal/dev — wajib diganti di produksi)*
  * **Database Name:** `dbmonitoring`
  * **Schema 1:** `master` (Inventory, User Management, RBAC, Audit Log, Config)
  * **Schema 2:** `resource` (Historical Metrics - *Monthly Partitioned Tables* + *Default Partition* + *Rollup*)
* **Caching & Real-time State:** Redis
  * **Database Index:** `0` (`redis://127.0.0.1:6379/0`)
* **Target Monitoring Database:**
  * PostgreSQL, SQL Server (MSSQL), Redis, MongoDB, Oracle, MariaDB/MySQL, dll.
* **Metrik yang Dimonitor:**
  * CPU Usage (%), Memory Usage (%), Disk Usage (%), Active Connections, TPS (Transactions Per Second), QPS (Queries Per Second), Slow Queries, Locking/Blocking Sessions.
* **Retensi Data:** Interval 1 menit, mendukung rentang historis 1 menit hingga 90+ hari (melalui partisi bulanan & *downsampling* 1m → 5m → 1h → 1d).

---

## 2. File Konfigurasi Environment (`.env.example`)

> **Peringatan Keamanan:** Jangan pernah melakukan *commit* file `.env` ke repositori publik. Gunakan file ini hanya sebagai template konfigurasi.

```env
# Server Config
APP_NAME=FerroDB Pulse
APP_HOST=0.0.0.0
APP_PORT=8080
JWT_SECRET=ganti_dengan_secret_key_sangat_panjang_dan_aman
JWT_TTL_MINUTES=30
REFRESH_TTL_DAYS=7

# PostgreSQL Storage (Port 5006 - Contoh Local Dev)
DATABASE_URL=postgres://postgres:Password09!@localhost:5006/dbmonitoring

# Redis Cache (DB 0)
REDIS_URL=redis://127.0.0.1:6379/0

# Envelope Encryption Key untuk menyimpan password/CA target DB (32 bytes hex / AES-256-GCM)
CREDENTIAL_ENCRYPTION_KEY=0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef

# Collector Engine Config
POLL_INTERVAL_SECONDS=60
TARGET_CONNECT_TIMEOUT_MS=5000
TARGET_QUERY_TIMEOUT_MS=8000
RETENTION_RAW_DAYS=90
```

---

## 3. Desain Database PostgreSQL (`dbmonitoring`)

Jalankan skrip SQL berikut pada PostgreSQL di port `5006`.

### A. Inisialisasi Skema

```sql
CREATE SCHEMA IF NOT EXISTS master;
CREATE SCHEMA IF NOT EXISTS resource;
```

### B. Skema `master` (Inventory, RBAC & Audit Log)

```sql
-- Enum untuk tipe database
CREATE TYPE master.db_engine_type AS ENUM (
    'POSTGRES', 'SQLSERVER', 'REDIS', 'MONGODB', 'ORACLE', 'MARIADB', 'MYSQL'
);

-- Tabel User Management & RBAC
CREATE TABLE master.users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    username VARCHAR(100) UNIQUE NOT NULL,
    email VARCHAR(150) UNIQUE NOT NULL,
    password_hash TEXT NOT NULL, -- Argon2id
    role VARCHAR(20) NOT NULL DEFAULT 'VIEWER' CHECK (role IN ('ADMIN', 'DBA', 'VIEWER')),
    is_active BOOLEAN DEFAULT TRUE,
    last_login_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Tabel Inventory Database yang dimonitor
CREATE TABLE master.monitored_databases (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(100) NOT NULL,
    db_type master.db_engine_type NOT NULL,
    host VARCHAR(255) NOT NULL,
    port INT NOT NULL,
    db_name VARCHAR(100), -- Bisa null untuk Redis
    username VARCHAR(100),
    password_encrypted TEXT, -- Dienkripsi AES-256-GCM (nonce + ciphertext + tag)
    ca_cert_encrypted TEXT,  -- Dienkripsi AES-256-GCM jika ada CA/Wallet
    is_saas BOOLEAN DEFAULT FALSE,
    is_active BOOLEAN DEFAULT TRUE,      -- Enabled/Disabled di inventory
    health_status VARCHAR(20) DEFAULT 'UNKNOWN' CHECK (health_status IN ('UP', 'DOWN', 'DEGRADED', 'UNKNOWN')),
    last_seen_at TIMESTAMPTZ,
    last_error_code VARCHAR(50),
    last_error_message TEXT,
    
    /* 
      connection_config JSONB menampung atribut spesifik per tipe DB (divalidasi di backend):
      - Oracle: {"service_name": "ORCL", "sid": null, "tns": "..."}
      - MongoDB: {"auth_source": "admin", "replica_set": "rs0", "use_srv": false}
      - Postgres/MariaDB/MySQL: {"ssl_mode": "require"}
      - SQLServer: {"instance_name": null, "encrypt": true, "trust_server_cert": false}
      - Redis: {"db_index": 0, "tls": false}
    */
    connection_config JSONB DEFAULT '{}'::jsonb,
    
    created_by UUID REFERENCES master.users(id),
    updated_by UUID REFERENCES master.users(id),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Audit Log untuk melacak perubahan inventory DB & user
CREATE TABLE master.audit_logs (
    id BIGSERIAL PRIMARY KEY,
    user_id UUID REFERENCES master.users(id),
    action VARCHAR(50) NOT NULL, -- 'CREATE_DB', 'UPDATE_DB', 'DELETE_DB', 'LOGIN', 'CREATE_USER', dll
    target_type VARCHAR(50) NOT NULL,
    target_id UUID,
    metadata JSONB DEFAULT '{}'::jsonb, -- Jangan pernah simpan password asli di sini
    ip_address VARCHAR(50),
    created_at TIMESTAMPTZ DEFAULT NOW()
);
```

### C. Skema `resource` (Historical Data, Partisi Bulanan & Default Partition)

Menggunakan `RANGE PARTITION` per bulan berdasarkan `recorded_at` ditambah **DEFAULT PARTITION** agar collector tidak pernah gagal menulis data saat pergantian bulan.

```sql
-- 1. Tabel Utama Metrik (Per 1 Menit)
CREATE TABLE resource.db_metrics (
    db_id UUID NOT NULL,
    recorded_at TIMESTAMPTZ NOT NULL,
    cpu_usage_pct NUMERIC(5,2) DEFAULT 0,
    mem_usage_pct NUMERIC(5,2) DEFAULT 0,
    disk_usage_pct NUMERIC(5,2) DEFAULT 0,
    active_connections INT DEFAULT 0,
    tps NUMERIC(12,2) DEFAULT 0,
    qps NUMERIC(12,2) DEFAULT 0,
    slow_query_count INT DEFAULT 0,
    locking_count INT DEFAULT 0,
    extra_metrics JSONB DEFAULT '{}'::jsonb, -- Redis hit rate, Mongo ops, dll
    PRIMARY KEY (db_id, recorded_at)
) PARTITION BY RANGE (recorded_at);

-- Default partition (jaring pengaman jika partisi bulan baru belum dibuat)
CREATE TABLE resource.db_metrics_default PARTITION OF resource.db_metrics DEFAULT;

-- Contoh Partisi Bulanan
CREATE TABLE resource.db_metrics_2026_12 PARTITION OF resource.db_metrics
    FOR VALUES FROM ('2026-12-01 00:00:00+00') TO ('2027-01-01 00:00:00+00');

CREATE TABLE resource.db_metrics_2027_01 PARTITION OF resource.db_metrics
    FOR VALUES FROM ('2027-01-01 00:00:00+00') TO ('2027-02-01 00:00:00+00');

CREATE INDEX idx_db_metrics_time ON resource.db_metrics (recorded_at DESC);

-- 2. Tabel Detail Slow Queries (Partitioned per bulan)
CREATE TABLE resource.slow_queries (
    id BIGSERIAL,
    db_id UUID NOT NULL,
    recorded_at TIMESTAMPTZ NOT NULL,
    duration_ms NUMERIC(12,2),
    query_digest TEXT, -- Query yang sudah disamarkan nilainya
    client_ip VARCHAR(50),
    wait_event VARCHAR(100),
    PRIMARY KEY (id, recorded_at)
) PARTITION BY RANGE (recorded_at);

CREATE TABLE resource.slow_queries_default PARTITION OF resource.slow_queries DEFAULT;

CREATE TABLE resource.slow_queries_2026_12 PARTITION OF resource.slow_queries
    FOR VALUES FROM ('2026-12-01 00:00:00+00') TO ('2027-01-01 00:00:00+00');

-- 3. Tabel Snapshot Locking / Blocking Sessions (Terpisah agar tabel metrik tetap ramping)
CREATE TABLE resource.locking_snapshots (
    id BIGSERIAL,
    db_id UUID NOT NULL,
    recorded_at TIMESTAMPTZ NOT NULL,
    blocked_pid VARCHAR(50),
    blocking_pid VARCHAR(50),
    lock_type VARCHAR(50),
    wait_duration_ms NUMERIC(12,2),
    blocking_tree JSONB DEFAULT '{}'::jsonb,
    PRIMARY KEY (id, recorded_at)
) PARTITION BY RANGE (recorded_at);

CREATE TABLE resource.locking_snapshots_default PARTITION OF resource.locking_snapshots DEFAULT;

-- 4. Fungsi Otomatis Pembuatan Partisi Bulan Berikutnya (Dipanggil via Cron/Tokio Job)
CREATE OR REPLACE FUNCTION resource.ensure_next_month_partitions()
RETURNS void AS $$
DECLARE
    next_month_start TIMESTAMPTZ := date_trunc('month', NOW() + interval '1 month');
    next_month_end   TIMESTAMPTZ := next_month_start + interval '1 month';
    suffix           TEXT := to_char(next_month_start, 'YYYY_MM');
BEGIN
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS resource.db_metrics_%s PARTITION OF resource.db_metrics FOR VALUES FROM (%L) TO (%L)',
        suffix, next_month_start, next_month_end
    );
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS resource.slow_queries_%s PARTITION OF resource.slow_queries FOR VALUES FROM (%L) TO (%L)',
        suffix, next_month_start, next_month_end
    );
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS resource.locking_snapshots_%s PARTITION OF resource.locking_snapshots FOR VALUES FROM (%L) TO (%L)',
        suffix, next_month_start, next_month_end
    );
END;
$$ LANGUAGE plpgsql;
```

### D. Kebijakan Retensi & Rollup Data (90+ Hari)
* **0–7 Hari:** Data mentah interval `1 menit` (`resource.db_metrics`).
* **7–30 Hari:** Agregasi/downsampling interval `5 menit` (`AVG`, `MAX`).
* **30–90+ Hari:** Agregasi/downsampling interval `1 jam` atau `1 hari` agar browser tidak menerima jutaan titik data sekaligus.
* **Pembersihan:** Partisi yang melewati batas retensi di-`DROP TABLE resource.db_metrics_YYYY_MM;` (jauh lebih cepat dibanding `DELETE`).

---

## 4. Keamanan, Kredensial & RBAC

| Role | Melihat Dashboard & Graph | Test/CRUD Target DB | Manajemen User | Audit Log |
| :--- | :---: | :---: | :---: | :---: |
| **ADMIN** | ✅ | ✅ | ✅ | ✅ |
| **DBA** | ✅ | ✅ | ❌ | ❌ |
| **VIEWER** | ✅ | ❌ | ❌ | ❌ |

* **Password Hashing:** Menggunakan `Argon2id` untuk akun user aplikasi.
* **Enkripsi Target DB:** `password_encrypted` dan `ca_cert_encrypted` dienkripsi menggunakan **AES-256-GCM** dengan *key* dari `CREDENTIAL_ENCRYPTION_KEY`.
* **Secret Masking di UI:** Saat modal *Edit Database* dibuka, field password/CA **tidak pernah** dikirim dalam bentuk *plaintext* ke frontend. Tampilkan indikator `"•••••••• (Tersimpan — kosongkan jika tidak diubah)"`.

---

## 5. Strategi Caching Redis (DB 0) & Proteksi Stampede

Redis DB 0 digunakan agar tabel utama dan dashboard tidak membebani PostgreSQL setiap kali di-refresh.

| Redis Key Pattern | Tipe Data | TTL | Kegunaan |
| :--- | :--- | :--- | :--- |
| `mon:v1:inv:list` | `JSON` | `30s` | Cache daftar tabel utama (host, port, db_type, name, active, tps, health_status). |
| `mon:v1:latest:{db_id}` | `JSON` | `120s` | Snapshot metrik terakhir untuk modal popup detail. |
| `mon:v1:chart:{db_id}:{range}` | `JSON` | `60s` | Cache grafik historis (`15m`, `1h`, `24h`, `7d`, `30d`, `90d`). |
| `mon:v1:lock:{key}` | `STRING` | `5s` | *Single-flight lock* (`SET NX EX`) untuk mencegah *cache stampede* saat cache miss. |
| `auth:session:{jti}` | `STRING` | `30m` | Validasi sesi login / revokasi JWT saat logout. |

* **Cache Invalidation:** Setiap kali ada operasi `POST/PUT/DELETE` pada `/api/v1/databases`, backend langsung memanggil `DEL mon:v1:inv:list` dan `DEL mon:v1:latest:{db_id}`.

---

## 6. Kontrak API & Format Error Standar

Semua endpoint (kecuali `/api/v1/auth/login`) wajib menyertakan header `Authorization: Bearer <token>`.

### A. Daftar Endpoint Utama
* **Auth:**
  * `POST /api/v1/auth/login` → Mengembalikan `access_token`, `refresh_token`, dan profil user.
  * `POST /api/v1/auth/refresh` → Memperbarui `access_token`.
  * `POST /api/v1/auth/logout` → Merevokasi `jti` di Redis DB 0.
  * `GET /api/v1/auth/me` → Profil user aktif.
* **User Management (ADMIN):**
  * `GET /api/v1/users`, `POST /api/v1/users`, `PUT /api/v1/users/:id`, `DELETE /api/v1/users/:id`
* **Database Inventory (CRUD):**
  * `GET /api/v1/databases` → Daftar ringkas untuk tabel utama (dari Redis cache).
  * `POST /api/v1/databases` → Tambah DB baru (validasi `connection_config` sesuai `db_type`).
  * `PUT /api/v1/databases/:id` → Update DB (password/CA opsional saat edit).
  * `DELETE /api/v1/databases/:id` → Hapus DB dari inventory.
  * `POST /api/v1/databases/test-connection` → Uji koneksi sebelum disimpan.
* **Metrics & Drill-down:**
  * `GET /api/v1/databases/:id/latest` → Metrik terakhir untuk **Modal Popup**.
  * `GET /api/v1/databases/:id/metrics?range=1m|15m|1h|24h|7d|30d|90d&from=...&to=...` → Data grafik *downsampled* untuk halaman **Open More Detail**.
  * `GET /api/v1/databases/:id/slow-queries?range=...` → Daftar *slow query digest*.
  * `GET /api/v1/databases/:id/lockings?range=...` → Daftar *blocking tree*.

### B. Format Error Standar
```json
{
  "error": {
    "code": "INVALID_DB_CONFIG",
    "message": "Field 'service_name' wajib diisi untuk tipe database ORACLE.",
    "request_id": "req_01JXYZ..."
  }
}
```

---

## 7. Struktur Proyek Rust (Workspace)

```text
ferrodb-pulse/
├── Cargo.toml
├── .env.example
├── shared/                     # Struct & DTO bersama (Backend & Frontend)
│   ├── Cargo.toml
│   └── src/
│       ├── lib.rs
│       ├── models.rs           # DbEngineType, DatabaseInventory, MetricPoint
│       └── api.rs              # Request/Response payloads & ErrorResponse
├── backend/                    # Axum API + Background Collector Engine
│   ├── Cargo.toml
│   └── src/
│       ├── main.rs
│       ├── config.rs
│       ├── db.rs               # Postgres Pool (5006) & Redis Pool (DB 0)
│       ├── crypto.rs           # AES-256-GCM Enkripsi/Dekripsi
│       ├── auth.rs             # Argon2id + JWT + RBAC Middleware
│       ├── routes/
│       │   ├── auth.rs
│       │   ├── users.rs
│       │   └── databases.rs
│       └── collector/          # Engine pengumpul metrik terisolasi per engine
│           ├── mod.rs          # Scheduler + timeout guard + partition maintenance
│           ├── postgres.rs
│           ├── sqlserver.rs
│           ├── redis.rs
│           ├── mongodb.rs
│           ├── oracle.rs
│           └── mariadb.rs
└── frontend/                   # Dioxus Web App (Rust/UI Components)
    ├── Cargo.toml
    ├── Dioxus.toml
    ├── assets/
    │   └── tailwind.css
    └── src/
        ├── main.rs
        ├── components/         # Komponen bergaya Dioxus Components (Rust/UI)
        │   ├── navbar.rs
        │   ├── modal.rs
        │   ├── icons.rs        # Icon modern (Postgres, Oracle, Redis, dll)
        │   ├── dynamic_form.rs # Form CRUD dinamis + secret masking
        │   └── charts.rs       # Grafik sinkron CPU, Mem, TPS, QPS, Locking
        └── pages/
            ├── login.rs
            ├── dashboard.rs    # Tabel Utama Ringkas + Modal Popup Detail
            ├── detail_graph.rs # Route: /databases/{id}/metrics?range=...
            ├── db_manage.rs    # Management Database (Modal CRUD)
            └── user_manage.rs  # Management User (Modal CRUD)
```

---

## 8. Desain UI/UX & Alur Komponen (Dioxus Components / Rust/UI)

Semua antarmuka menggunakan pola **Dioxus Components (Rust/UI)** dengan sudut membulat (`rounded-lg`), bayangan halus (`shadow-sm`), skema warna netral modern (`slate`/`zinc`), serta dukungan *empty/loading/error state* yang jelas.

### A. Login Page
* Card terpusat dengan logo **FerroDB Pulse**, input `Username` / `Email`, `Password`, dan tombol `Sign In` dengan *loading spinner*.

### B. Navbar & Navigasi
* **Kiri:** Logo & Nama Aplikasi (**FerroDB Pulse**).
* **Tengah:** Menu `Dashboard`, `Databases`, `Users` (khusus role `ADMIN`).
* **Kanan:** Status koneksi Redis/Backend, Nama User & Badge Role, Tombol `Logout`.

### C. Halaman Utama (Dashboard Table)
Sesuai kebutuhan, tabel utama dibuat **ringkas (simple data)** agar mudah dipindai:

| Icon DB (Klik untuk Detail) | Host | Port | DB Type | DB Name | Active Conn | TPS | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `[PG Icon]` | `10.0.1.15` | `5432` | `POSTGRES` | `core_banking` | `42` | `1,250` | `● UP` |
| `[Redis Icon]` | `10.0.1.20` | `6379` | `REDIS` | `db-0` | `118` | `18,400` | `● UP` |
| `[Oracle Icon]` | `10.0.1.30` | `1521` | `ORACLE` | `ORCLPROD` | `85` | `640` | `● UP` |

* **Interaksi Klik Icon DB:** Membuka **Modal Popup Detail** yang menampilkan ringkasan *real-time* (CPU %, Memory %, Disk %, Slow Query count, Locking count, QPS, `last_seen_at`, dan mini sparkline chart).
* **Tombol di dalam Modal Popup:** Terdapat tombol **`Open More Detail ->`** yang mengarahkan ke route `/databases/{id}/metrics?range=1h` dengan filter waktu: `1m`, `15m`, `1h`, `24h`, `7d`, `30d`, `90d`, hingga `Custom Date Range`, lengkap dengan sinkronisasi *hover/zoom* antar grafik, daftar *Slow Query*, dan *Locking Sessions*.

### D. Form CRUD Dinamis di Modal (Management Database)
Saat menekan tombol `+ Add Database` atau `Edit`, modal menampilkan *Dropdown* `Database Type`. **Saat `db_type` diubah, state field spesifik otomatis di-reset** agar data tidak tercampur:
1. **Common Fields:** Alias Name, Host, Port (auto-fill default port), Toggle `Is SaaS / Cloud?`, Toggle `Active Monitoring`.
2. **PostgreSQL / MariaDB / MySQL:** DB Name, Username, Password (masked saat edit), SSL Mode (`disable`, `require`, `verify-full`), Textarea `CA Certificate (PEM)`.
3. **SQL Server:** DB Name, Instance Name (Opsional), Username, Password, Toggle `Trust Server Certificate`.
4. **Oracle:** Service Name / SID, Username, Password, TNS Alias (Opsional).
5. **MongoDB:** DB Name, Username, Password, Auth Source (`admin`), Replica Set, Toggle `Use SRV (mongodb+srv://)`.
6. **Redis:** Database Index (`0` - `15`), Password / ACL Username, Toggle `Enable TLS`.

---

## 9. Contoh Implementasi Komponen Modal Dinamis (Dioxus)

```rust
use dioxus::prelude::*;
use shared::models::DbEngineType;

#[component]
pub fn DatabaseFormModal(
    show: Signal<bool>,
    is_edit: bool,
    on_save: EventHandler<()>,
) -> Element {
    let mut db_type = use_signal(|| DbEngineType::Postgres);
    let mut host = use_signal(String::new);
    let mut port = use_signal(|| "5432".to_string());
    let mut is_saas = use_signal(|| false);
    
    // Field spesifik dinamis (akan di-reset saat db_type berubah)
    let mut db_name = use_signal(String::new);
    let mut service_name = use_signal(String::new); // Oracle
    let mut ca_cert = use_signal(String::new);      // SSL/TLS
    let mut username = use_signal(String::new);
    let mut password = use_signal(String::new);

    if !show() {
        return rsx! {};
    }

    let password_placeholder = if is_edit {
        "•••••••• (Tersimpan — kosongkan jika tidak diubah)"
    } else {
        "Masukkan password target DB"
    };

    rsx! {
        div { class: "fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm",
            div { class: "w-full max-w-2xl rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-950",
                // Header
                div { class: "mb-4 flex items-center justify-between",
                    h2 { class: "text-lg font-semibold",
                        if is_edit { "Edit Database Monitoring" } else { "Tambah Database Monitoring" }
                    }
                    button {
                        class: "rounded-md p-1 text-slate-500 hover:bg-slate-100",
                        onclick: move |_| show.set(false),
                        "✕"
                    }
                }

                // Selector Tipe Database + Reset Field Spesifik
                div { class: "mb-4 grid grid-cols-2 gap-4",
                    div {
                        label { class: "mb-1 block text-sm font-medium", "Database Type" }
                        select {
                            class: "w-full rounded-md border border-slate-300 px-3 py-2 text-sm",
                            onchange: move |e| {
                                // Reset field spesifik agar tidak ada sisa state antar engine
                                db_name.set(String::new());
                                service_name.set(String::new());
                                match e.value().as_str() {
                                    "POSTGRES" => { db_type.set(DbEngineType::Postgres); port.set("5432".into()); }
                                    "ORACLE" => { db_type.set(DbEngineType::Oracle); port.set("1521".into()); }
                                    "REDIS" => { db_type.set(DbEngineType::Redis); port.set("6379".into()); }
                                    "MONGODB" => { db_type.set(DbEngineType::MongoDb); port.set("27017".into()); }
                                    "SQLSERVER" => { db_type.set(DbEngineType::SqlServer); port.set("1433".into()); }
                                    "MARIADB" => { db_type.set(DbEngineType::MariaDb); port.set("3306".into()); }
                                    _ => {}
                                }
                            },
                            option { value: "POSTGRES", "PostgreSQL" }
                            option { value: "SQLSERVER", "SQL Server" }
                            option { value: "ORACLE", "Oracle" }
                            option { value: "MARIADB", "MariaDB / MySQL" }
                            option { value: "MONGODB", "MongoDB" }
                            option { value: "REDIS", "Redis" }
                        }
                    }
                    div { class: "flex items-center pt-6",
                        input {
                            r#type: "checkbox",
                            class: "mr-2 h-4 w-4 rounded border-slate-300",
                            checked: "{is_saas}",
                            onchange: move |e| is_saas.set(e.checked())
                        }
                        label { class: "text-sm font-medium", "Cloud / SaaS Instance" }
                    }
                }

                // Host & Port
                div { class: "mb-4 grid grid-cols-3 gap-4",
                    div { class: "col-span-2",
                        label { class: "mb-1 block text-sm font-medium", "Host / Endpoint" }
                        input { class: "w-full rounded-md border px-3 py-2 text-sm", value: "{host}", oninput: move |e| host.set(e.value()) }
                    }
                    div {
                        label { class: "mb-1 block text-sm font-medium", "Port" }
                        input { class: "w-full rounded-md border px-3 py-2 text-sm", value: "{port}", oninput: move |e| port.set(e.value()) }
                    }
                }

                // Input Spesifik Berdasarkan Tipe DB
                match db_type() {
                    DbEngineType::Oracle => rsx! {
                        div { class: "mb-4",
                            label { class: "mb-1 block text-sm font-medium", "Service Name / SID" }
                            input { class: "w-full rounded-md border px-3 py-2 text-sm", placeholder: "e.g. ORCLPROD", value: "{service_name}", oninput: move |e| service_name.set(e.value()) }
                        }
                    },
                    DbEngineType::Redis => rsx! {
                        div { class: "mb-4",
                            label { class: "mb-1 block text-sm font-medium", "Redis DB Index (0-15)" }
                            input { r#type: "number", class: "w-full rounded-md border px-3 py-2 text-sm", placeholder: "0" }
                        }
                    },
                    _ => rsx! {
                        div { class: "mb-4",
                            label { class: "mb-1 block text-sm font-medium", "Database Name" }
                            input { class: "w-full rounded-md border px-3 py-2 text-sm", value: "{db_name}", oninput: move |e| db_name.set(e.value()) }
                        }
                    }
                }

                // Credentials (Masked saat Edit)
                div { class: "mb-4 grid grid-cols-2 gap-4",
                    div {
                        label { class: "mb-1 block text-sm font-medium", "Username" }
                        input { class: "w-full rounded-md border px-3 py-2 text-sm", value: "{username}", oninput: move |e| username.set(e.value()) }
                    }
                    div {
                        label { class: "mb-1 block text-sm font-medium", "Password" }
                        input {
                            r#type: "password",
                            class: "w-full rounded-md border px-3 py-2 text-sm",
                            placeholder: "{password_placeholder}",
                            value: "{password}",
                            oninput: move |e| password.set(e.value())
                        }
                    }
                }

                // CA Certificate jika SaaS atau butuh SSL
                if is_saas() {
                    div { class: "mb-4",
                        label { class: "mb-1 block text-sm font-medium", "CA Certificate (PEM)" }
                        textarea {
                            class: "h-20 w-full rounded-md border px-3 py-2 font-mono text-xs",
                            placeholder: "-----BEGIN CERTIFICATE-----",
                            value: "{ca_cert}",
                            oninput: move |e| ca_cert.set(e.value())
                        }
                    }
                }

                // Footer Actions
                div { class: "mt-6 flex justify-end gap-2",
                    button {
                        class: "rounded-md border px-4 py-2 text-sm font-medium hover:bg-slate-100",
                        onclick: move |_| show.set(false),
                        "Cancel"
                    }
                    button {
                        class: "rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800",
                        onclick: move |_| on_save.call(()),
                        "Save & Test Connection"
                    }
                }
            }
        }
    }
}
```

---

## 10. Runbook Operasional & Smoke Test

1. **Verifikasi PostgreSQL Port `5006` & Partisi:**
   ```bash
   psql "postgres://postgres:Password09!@localhost:5006/dbmonitoring" -c "\dt+ resource.*"
   ```
2. **Verifikasi Redis DB `0`:**
   ```bash
   redis-cli -n 0 PING
   redis-cli -n 0 KEYS "mon:v1:*"
   ```
3. **Jalankan Backend API + Collector:**
   ```bash
   cargo run -p backend
   ```
4. **Jalankan Frontend Dioxus:**
   ```bash
   cd frontend && dx serve --platform web
   ```
5. **Uji Coba End-to-End:**
   * Login dengan akun `ADMIN`.
   * Tambahkan 1 target PostgreSQL & 1 target Redis melalui modal dinamis, lalu pastikan status berubah menjadi `● UP`.
   * Klik ikon DB pada tabel utama → pastikan **Modal Popup** muncul cepat (dari cache Redis `mon:v1:latest:{db_id}`).
   * Klik **`Open More Detail ->`** → verifikasi filter `15m`, `1h`, `24h`, dan `90d`.


   