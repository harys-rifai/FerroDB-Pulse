FerroDB Pulse — Topology Monitoring View Specification (Dynatrace-Style)Dokumen ini mendefinisikan spesifikasi lengkap Topology Monitoring View untuk FerroDB Pulse (Rust + Dioxus / Rust/UI, PostgreSQL dbmonitoring di port 5006 dengan skema master & resource, serta Redis DB 0 untuk cache/realtime state). View ini memvisualisasikan relasi antar node (Clients/Users → Gateways/Ingress → Proxy/LB → Apps/Services → APIs → Databases) dengan ikon per node, garis koneksi berwarna hijau saat online beserta pulse animation aliran data (receive/transfer), hover tooltip detail, click drawer/modal untuk melihat issue per node, serta drag-and-drop bebas yang menyimpan posisi & state terakhir ke PostgreSQL.1. Tujuan & Prinsip UXDynatrace-style Smartscape/Topology: Membaca topologi live (bukan sekadar diagram statis) dengan status kesehatan per node dan edge di atas kanvas interaktif.Sinyal Visual Instan:Garis koneksi hijau (#10B981) bila online, amber bila degraded/high latency, merah bila down/error.Pulse animation pada garis koneksi menunjukkan arah & intensitas receive/transfer (throughput/bytes per detik).Zero-Loss Layout Persistence: Setiap geseran (drag), zoom/pan, atau lock posisi node langsung tersimpan ke tabel master.topology_nodes (dengan debounce & optimistic update di UI, plus snapshot riwayat bila perlu).Progressive Disclosure:Hover: Tooltip ringkas (latency, RPS/TPS, error rate, RX/TX).Click: Panel samping/modal Node Inspector berisi daftar issue aktif, blocking/slow query, log ringkas, dan tombol Open More Detail ke grafik historis (resource.metrics_YYYY_MM).2. Jenis Node & Ikon Standarnode_typeLabel DefaultContoh TargetIkon (Rust/UI / SVG)Metadata Kunci di HoverclientClient / ChannelWeb, Mobile, POS OutletMonitorSmartphoneActive sessions, req/sgatewayAPI GatewayKong, APISIX, EnvoyShieldCheckRPS, 4xx/5xx %, p95 msproxyProxy / LBNginx, HAProxy, PgBouncerGitBranch / NetworkActive conn, RX/TX MB/sappApplicationRust/Go/Java ServicesCpu / LayersCPU %, Mem %, pod/instanceapiInternal APIgRPC / REST / GraphQLWebhookThroughput, error rate, p99dbDatabasePostgreSQL, Oracle, SQL Server, MongoDB, Redis, MariaDBDatabase (+ badge engine)TPS, QPS, locks, slow queries3. Interaksi Canvas (Hover, Click, Pulse, Drag & Save)Pan & Zoom: Scroll untuk zoom (0.25x–2.5x), drag latar kosong untuk pan, tombol Fit to Screen, Auto-Layout (ELK/Dagre), dan Reset Saved Positions.Line Pulse Animation (Receive / Transfer):Gunakan SVG <path> + animasi dashoffset / partikel dot bergerak sepanjang edge.Arah partikel mengikuti direction: outbound (TX), inbound (RX), atau bidirectional (request-response).Kecepatan & ketebalan pulse dikalibrasi dari transfer_bps / rps (di-clamp agar tetap nyaman dilihat).Bila edge status = 'offline', matikan pulse dan ubah warna dari hijau ke abu/merah putus-putus.Hover Tooltip:Muncul setelah hover 120ms, mengikuti kursor tanpa menutupi node.Menampilkan: nama node, tipe, status, latency (p95), throughput (TPS/QPS/RPS), RX/TX, dan jumlah issue aktif.Click → Issue & Detail Drawer/Modal:Membuka Node Inspector dengan 4 tab: Issues (firing/ack alerts + error terbaru), Live Metrics (CPU, Mem, Disk/Pool, TPS/QPS), Dependencies (upstream/downstream edges), dan Action (Silence, Force Probe, Open Historical Graph).Move / Drag & Persist State:Saat user men-drag node (pointerdown → pointermove → pointerup):Update koordinat di state Dioxus secara optimistic.Kirim PATCH /api/v1/topology/nodes/positions (di-debounce 300ms saat dragging, plus flush wajib saat pointerup).Simpan pos_x, pos_y, is_pinned, updated_by, updated_at ke PostgreSQL (master.topology_nodes), lalu invalidate cache Redis DB 0 (mon:v1:topo:graph:{env}).4. Skema Database PostgreSQL (dbmonitoring, Port 5006)4.1 Skema master (State Terakhir & Konfigurasi)SQLCREATE SCHEMA IF NOT EXISTS master;

CREATE TABLE IF NOT EXISTS master.topology_views (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    slug            TEXT NOT NULL UNIQUE,          -- e.g. 'prod-core', 'payment-flow'
    name            TEXT NOT NULL,
    environment     TEXT NOT NULL DEFAULT 'prod',  -- prod | staging | dr
    viewport_x      DOUBLE PRECISION NOT NULL DEFAULT 0,
    viewport_y      DOUBLE PRECISION NOT NULL DEFAULT 0,
    viewport_zoom   DOUBLE PRECISION NOT NULL DEFAULT 1.0,
    updated_by      UUID,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS master.topology_nodes (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    view_id         UUID NOT NULL REFERENCES master.topology_views(id) ON DELETE CASCADE,
    node_key        TEXT NOT NULL,                 -- unique within view, e.g. 'db-oracle-core'
    label           TEXT NOT NULL,
    node_type       TEXT NOT NULL CHECK (node_type IN ('client','gateway','proxy','app','api','db')),
    engine          TEXT,                          -- postgres | oracle | sqlserver | mongodb | redis | mariadb | null
    target_db_id    UUID,                          -- optional FK to master.databases(id)
    icon_name       TEXT NOT NULL,
    pos_x           DOUBLE PRECISION NOT NULL DEFAULT 0,
    pos_y           DOUBLE PRECISION NOT NULL DEFAULT 0,
    is_pinned       BOOLEAN NOT NULL DEFAULT TRUE,
    health_status   TEXT NOT NULL DEFAULT 'unknown' CHECK (health_status IN ('online','degraded','offline','unknown')),
    open_issues_cnt INTEGER NOT NULL DEFAULT 0,
    last_seen_at    TIMESTAMPTZ,
    metadata_json   JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_by      UUID,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (view_id, node_key)
);

CREATE TABLE IF NOT EXISTS master.topology_edges (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    view_id         UUID NOT NULL REFERENCES master.topology_views(id) ON DELETE CASCADE,
    source_node_id  UUID NOT NULL REFERENCES master.topology_nodes(id) ON DELETE CASCADE,
    target_node_id  UUID NOT NULL REFERENCES master.topology_nodes(id) ON DELETE CASCADE,
    protocol        TEXT NOT NULL DEFAULT 'tcp',   -- http | grpc | tls | tcp | sql
    direction       TEXT NOT NULL DEFAULT 'bidirectional' CHECK (direction IN ('outbound','inbound','bidirectional')),
    status          TEXT NOT NULL DEFAULT 'online' CHECK (status IN ('online','degraded','offline')),
    latency_ms      DOUBLE PRECISION,
    rps_or_tps      DOUBLE PRECISION,
    rx_bps          BIGINT NOT NULL DEFAULT 0,
    tx_bps          BIGINT NOT NULL DEFAULT 0,
    error_rate_pct  DOUBLE PRECISION NOT NULL DEFAULT 0,
    pulse_enabled   BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (view_id, source_node_id, target_node_id, protocol)
);

CREATE INDEX IF NOT EXISTS idx_topo_nodes_view ON master.topology_nodes(view_id);
CREATE INDEX IF NOT EXISTS idx_topo_edges_view ON master.topology_edges(view_id);
4.2 Skema resource (Riwayat Layout & Snapshots — Partisi Bulanan)SQLCREATE SCHEMA IF NOT EXISTS resource;

CREATE TABLE IF NOT EXISTS resource.topology_layout_history (
    id              BIGSERIAL,
    view_id         UUID NOT NULL,
    snapshot_json   JSONB NOT NULL,                -- array of {node_id, pos_x, pos_y, is_pinned}
    changed_by      UUID,
    reason          TEXT NOT NULL DEFAULT 'drag_save',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (id, created_at)
) PARTITION BY RANGE (created_at);

CREATE TABLE IF NOT EXISTS resource.topology_layout_history_default
    PARTITION OF resource.topology_layout_history DEFAULT;
5. Redis DB 0 Caching & Realtime SyncSnapshot Graph Cache: mon:v1:topo:graph:{view_slug} (TTL 5s–15s untuk metrik edge/status, di-invalidate saat posisi di-update).Node Position Lock / Optimistic Guard: mon:v1:topo:drag:{node_id} (TTL 2s, opsional untuk mencegah race condition saat 2 admin menggeser node yang sama).Pub/Sub Realtime Channel: mon:v1:topo:updates:{view_slug} → mendorong perubahan health_status, open_issues_cnt, rx_bps, tx_bps, dan pos_x/pos_y ke WebSocket/SSE client Dioxus.6. Kontrak API (Axum / Actix Backend Rust)GET /api/v1/topology/views/{slug} → Mengambil viewport, seluruh nodes (termasuk pos_x, pos_y, health_status, open_issues_cnt), dan edges (rx_bps, tx_bps, status, pulse_enabled).PATCH /api/v1/topology/nodes/positions → Batch update koordinat setelah drag:{
  "view_slug": "prod-core",
  "viewport": { "x": 0.0, "y": 0.0, "zoom": 1.0 },
  "nodes": [
    { "node_id": "uuid-1", "pos_x": 420.0, "pos_y": 180.0, "is_pinned": true }
  ]
}
GET /api/v1/topology/nodes/{node_id}/issues → Mengambil daftar issue aktif (firing/acknowledged), slow query/lock ringkas (jika node_type = 'db'), dan tautan ke /databases/{target_db_id}/metrics.POST /api/v1/topology/views/{slug}/auto-layout → Menjalankan auto-layout dan menyimpan ulang posisi bila user mengklik Auto-Layout.7. Arsitektur Komponen Dioxus / Rust/UIui/src/pages/topology.rs
 ├── TopologyToolbar        (view selector, zoom controls, auto-layout, save status badge)
 ├── TopologyCanvas         (SVG/HTML pan-zoom stage, pointer drag handler, debounce flush)
 │    ├── EdgeLayer          (green online stroke, status colors, SVG pulse/transfer particles)
 │    └── NodeLayer          (draggable cards with Rust/UI icon, health ring, issue badge)
 ├── TopologyHoverTooltip   (floating card: latency, TPS/QPS/RPS, RX/TX, errors)
 └── NodeIssueDrawer        (click handler: active issues, ack/silence, link to historical graph)
Aturan State & Error Handling di DioxusSave Status Indicator: Saved (hijau) → Saving... (amber saat request PATCH berjalan) → Unsaved / Retry (merah jika gagal, dengan tombol Retry agar posisi tidak hilang).Permission Check: Role viewer dapat melakukan pan/zoom/hover/click, namun drag-save bisa dikunci atau ditandai local preview only sesuai kebijakan RBAC.8. Checklist Verifikasi (Smoke Test)Initial Load: Buka /topology/prod-core → node tampil sesuai pos_x, pos_y terakhir di master.topology_nodes, edge online berwarna hijau dengan animasi pulse.Hover & Click: Hover node DB → tooltip muncul; click node dengan issue → drawer menampilkan issue aktif dan tombol Open More Detail.Drag & Reload: Geser 2 node → tunggu Saving... menjadi Saved → hard refresh (Ctrl+F5) → posisi tetap di koordinat baru dan tercatat di master.topology_nodes (serta Redis DB 0 ter-update).Offline Edge: Simulasikan target DB mati → status edge berubah dari online ke offline, pulse berhenti, open_issues_cnt naik.

9. Implementasi Repository FerroDB Pulse Saat Ini
Repository menggunakan UI JavaScript (`index.html`, `app.js`, `styles.css`) yang dilayani oleh Node.js (`server.js`), bukan Rust/Dioxus + Axum. Halaman topology `/topology/prod-core` menyediakan graph interaktif dengan node/edge, status/pulse, hover tooltip, inspector (Issues, Live Metrics, Dependencies, Actions), pan/zoom, fit-to-screen, auto-layout, dan route langsung. ADMIN/DBA dapat menyimpan drag/layout, sedangkan viewer hanya melihat local preview.

Graph dibaca dari `GET /api/v1/topology/views/{slug}` dan disimpan melalui `PATCH /api/v1/topology/nodes/positions`; auto-layout menggunakan `POST /api/v1/topology/views/{slug}/auto-layout`, node issues menggunakan `GET /api/v1/topology/nodes/{node_id}/issues`, dan daftar view tersedia di `GET /api/v1/topology/views`. State topology terakhir berada pada `master.topology_views`, `master.topology_nodes`, dan `master.topology_edges`; setiap penyimpanan posisi membuat snapshot di `resource.topology_layout_history`. Redis DB 0 digunakan sebagai cache graph 10 detik dan channel pub/sub untuk pembaruan layout SSE. PostgreSQL tetap sumber kebenaran dan cache Redis boleh tidak tersedia tanpa menghalangi pembacaan/penyimpanan.

Koleksi aplikasi disimpan pada tabel bertipe di schema `master`: `users`, `monitored_databases`, `database_credentials`, `alerts`, `alert_rules`, `maintenance_windows`, `audit_logs`, dan `app_settings`; `public.app_versions` menyimpan versi yang tampil di footer. Field inti memakai kolom SQL biasa. JSONB dipakai hanya untuk konfigurasi khusus-engine, nilai dinamis seperti threshold, serta field ekstensi yang belum memiliki kolom khusus. `public.app_state` lama dipertahankan sebagai sumber migrasi/backup, bukan penyimpanan aktif. Grafik CPU/memori membaca penggunaan host FerroDB dan throughput membaca counter nyata `pg_stat_database` dari PostgreSQL aplikasi. Sampel dicatat setiap 10 detik pada `resource.postgres_metric_samples` dengan retensi 90 hari.

Collector target Node.js melakukan probe read-only untuk PostgreSQL, Redis, MySQL/MariaDB, MongoDB, SQL Server, dan Oracle. Username/password target disimpan terpisah di `master.database_credentials`; password dienkripsi AES-256-GCM dengan `CREDENTIAL_ENCRYPTION_KEY` dan tidak ikut dalam respons API state. Status, connections, TPS, waktu pengecekan, dan error terakhir disimpan di `resource.database_monitoring_status`. Interval polling default 10 detik dan bisa diubah lewat `POLL_INTERVAL_SECONDS`. Target PostgreSQL yang cocok dengan `DATABASE_URL` memakai pool aplikasi; target lain membutuhkan kredensial valid yang dimasukkan lewat form database. Kegagalan konfigurasi/izin/koneksi ditampilkan sebagai degraded/down, bukan diganti metrik demo. Data monitoring per-target ini masih berupa sampel terakhir, belum berupa seri historis/partisi bulanan.

Konfigurasikan `DATABASE_URL` dan `REDIS_URL` dari environment (lihat `.env.example`), lalu jalankan `npm install` dan `npm start`. Server membuat tabel aplikasi saat startup; akun PostgreSQL memerlukan izin `CREATE` di schema `public`, `master`, dan `resource`. Tanpa Redis, server mencatat peringatan lalu tetap memakai PostgreSQL.