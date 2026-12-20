# Shot Me — Domain Ontology

Nguồn sự thật cho tên gọi. Sửa bằng skill `ontology`. Bản v1.

Ký hiệu privacy: **device-only** = không bao giờ rời máy · **server** = gửi lên server · **public** = broadcast cho mọi người trong phòng.

## 1. Entities

| Code name           | Tiếng Việt       | Định nghĩa                                     | Thuộc tính chính                                                                | Quan hệ                                                       | Privacy                                 |
| ------------------- | ---------------- | ---------------------------------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------- | --------------------------------------- |
| `Player`            | Người chơi       | Một người tham gia, gắn với một thiết bị       | `playerId`, `nickname`, `teamId`, `status`                                      | ∈ 1 `Team`; có 1 `AppearanceProfile`; có 1 `GeoPose` hiện tại | public (trừ profile)                    |
| `Team`              | Đội              | Nhóm người chơi cùng phe                       | `teamId` (`red`/`blue`), `color`, `score`                                       | có N `Player`                                                 | public                                  |
| `Room`              | Phòng            | Sảnh chờ trước trận, vào bằng mã               | `roomCode`, `hostId`, `settings: MatchSettings`                                 | có N `Player`; tạo ra 1 `Match`                               | public                                  |
| `Match`             | Trận đấu         | Một lượt tử chiến đồng đội                     | `matchId`, `state: MatchState`, `startedAt`, `endsAt`                           | thuộc 1 `Room`; có N `Kill`                                   | public                                  |
| `Weapon`            | Súng             | Loại vũ khí với chỉ số cố định                 | `weaponId`, `damage`, `fireRateMs`, `magazine`, `reloadMs`, `maxRangeM`, `zoom` | —                                                             | public                                  |
| `AppearanceProfile` | Hồ sơ ngoại hình | Tập embedding re-ID của một người, quét ở sảnh | `playerId`, `embeddings: Embedding[]`, `embedderVersion`                        | thuộc 1 `Player`                                              | server-only, không broadcast (ADR 0003) |

## 2. Value objects

| Code name         | Tiếng Việt        | Định nghĩa                                                                         | Trường                                                                                                            | Privacy                     |
| ----------------- | ----------------- | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | --------------------------- |
| `MatchSettings`   | Cài đặt trận      | Luật của phòng                                                                     | `killTarget`, `durationSec`, `respawnSec`, `detectionMode: 'fusion' \| 'apriltag'`                                | public                      |
| `GeoPose`         | Vị trí & hướng    | GPS + la bàn tại một thời điểm                                                     | `lat`, `lng`, `accuracyM`, `headingDeg`, `headingAccuracyDeg`, `t`                                                | server (không lưu sau trận) |
| `HitZone`         | Vùng trúng        | Phần cơ thể bị trúng theo pose                                                     | `'head' \| 'torso' \| 'limb'`                                                                                     | server                      |
| `Embedding`       | Vector ngoại hình | Vector re-ID đã chuẩn hoá L2 (không phải ảnh)                                      | `number[]` / `Float32Array`                                                                                       | server                      |
| `FusionCandidate` | Ứng viên          | Người chơi còn sống (trừ người bắn, **gồm cả đồng đội**) được xét cho một phát bắn | `playerId`, `isEnemy`, `profile`, `geoPose`                                                                       | server                      |
| `FusionScore`     | Điểm ứng viên     | Kết quả chấm điểm một ứng viên                                                     | `playerId`, `isEnemy`, `reid`, `geo`, `fused`                                                                     | server                      |
| `RejectReason`    | Lý do trượt       | Vì sao server không tính trúng                                                     | `no-candidates`, `out-of-view`, `low-confidence`, `ambiguous`, `friendly`                                         | server → shooter            |
| `FusionParams`    | Tham số fusion    | Ngưỡng hiệu chỉnh từ dữ liệu Phase 0                                               | `temperature`, `minFused`, `minMargin`, `minReid`, `gpsMaxAccuracyM`, `defaultHeadingAccuracyDeg`, `maxPoseAgeMs` | server                      |
| `PlayerVitals`    | Chỉ số            | Trạng thái sống của người chơi                                                     | `hp`, `ammo`, `kills`, `deaths`, `respawnAt?`                                                                     | public                      |

## 3. States

### `MatchState`

`lobby` → `scanning` (quét AppearanceProfile) → `countdown` → `live` → `ended`

### `PlayerStatus`

`joined` → `profiled` → `ready` → `alive` ⇄ `dead` (chờ `respawnAt`) → `left`

## 4. Events (socket messages)

| Event               | Producer → Consumer | Payload                                                                    | Hiệu ứng                    |
| ------------------- | ------------------- | -------------------------------------------------------------------------- | --------------------------- |
| `RoomJoined`        | server → client     | `roomCode`, `players`                                                      | Player `joined`             |
| `ProfileSubmitted`  | client → server     | `subjectId`, `embeddings`, `embedderVersion`                               | người được quét `profiled`  |
| `GeoPoseUpdate`     | client → server     | `GeoPose`                                                                  | cập nhật vị trí (≈1 Hz)     |
| `ShotClaim`         | client → server     | `shotId`, `weaponId`, `t`, `targetEmbedding`, `bbox`, `hitZone`, `geoPose` | server đánh giá             |
| `Hit`               | server → public     | `shooterId`, `targetId`, `damage`, `hitZone`                               | trừ `hp`                    |
| `Kill`              | server → public     | `killerId`, `victimId`, `weaponId`                                         | victim `dead`, cộng `score` |
| `Respawned`         | server → public     | `playerId`                                                                 | `dead` → `alive`            |
| `MatchStateChanged` | server → public     | `state`, `endsAt?`                                                         | chuyển `MatchState`         |
| `ShotRejected`      | server → shooter    | `shotId`, `reason: RejectReason`                                           | không có hiệu ứng (debug)   |

## 5. Invariants

- I1. Chỉ server phát `Hit`/`Kill`; client không tự trừ máu.
- I2. Không thể bắn hoặc bị bắn khi `PlayerStatus` ≠ `alive`.
- I3. Không có friendly fire: `shooter.teamId ≠ target.teamId`.
- I4. `ShotClaim` trùng `shotId` hoặc vượt `fireRateMs` bị loại.
- I5. Ảnh/khung hình camera không xuất hiện trong bất kỳ payload nào.
- I6. `hp` ∈ [0, maxHp]; `hp = 0` ⇔ phát `Kill` đúng một lần.
- I7. `GeoPose` bị xoá khi `Match` chuyển sang `ended`.
- I8. `AppearanceProfile` không bao giờ được gửi tới client khác.
- I9. Mọi `Embedding` trong một phòng có cùng `embedderVersion`.

## Changelog

- 2026-12-20 — v0 khởi tạo từ ý tưởng ban đầu và ADR 0001.
- 2026-12-20 — v1: `Candidate` tách thành `FusionCandidate`/`FusionScore` khớp `packages/shared/src/fusion.ts`; thêm `Embedding`, `RejectReason`, `FusionParams`; `ShotClaim` gửi `targetEmbedding` thay vì `candidates`; `modelVersion` → `embedderVersion`; thêm I8, I9 (ADR 0003).
