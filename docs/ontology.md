# Shot Me — Domain Ontology

Nguồn sự thật cho tên gọi. Sửa bằng skill `ontology`. Bản v3.

Ký hiệu privacy: **device-only** = không bao giờ rời máy · **server** = gửi lên server · **public** = broadcast cho mọi người trong phòng.

## 1. Entities

| Code name           | Tiếng Việt       | Định nghĩa                                     | Thuộc tính chính                                                                | Quan hệ                                                       | Privacy                                 |
| ------------------- | ---------------- | ---------------------------------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------- | --------------------------------------- |
| `Player`            | Người chơi       | Một người tham gia, gắn với một thiết bị       | `playerId`, `nickname`, `teamId`, `status`                                      | ∈ 1 `Team`; có 1 `AppearanceProfile`; có 1 `GeoPose` hiện tại | public (trừ profile)                    |
| `Team`              | Đội              | Nhóm người chơi cùng phe                       | `teamId` (`red`/`blue`), `color`, `score`                                       | có N `Player`                                                 | public                                  |
| `Room`              | Phòng            | Sảnh chờ trước trận, vào bằng mã               | `roomCode`, `hostId`, `settings: MatchSettings`                                 | có N `Player`; tạo ra 1 `Match`                               | public                                  |
| `Match`             | Trận đấu         | Một lượt tử chiến đồng đội                     | `matchId`, `state: MatchState`, `startedAt`, `endsAt`                           | thuộc 1 `Room`; có N `Kill`                                   | public                                  |
| `Weapon`            | Súng             | Loại vũ khí với chỉ số cố định                 | `weaponId`, `damage`, `fireRateMs`, `magazine`, `reloadMs`, `maxRangeM`, `zoom` | —                                                             | public                                  |
| `AppearanceProfile` | Hồ sơ ngoại hình | Tập embedding re-ID của một người, quét ở sảnh | `playerId`, `embeddings: Embedding[]`, `embedderVersion`, `scannedBy`           | thuộc 1 `Player`                                              | server-only, không broadcast (ADR 0003) |

## 2. Value objects

| Code name         | Tiếng Việt        | Định nghĩa                                                                             | Trường                                                                                                            | Privacy                     |
| ----------------- | ----------------- | -------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | --------------------------- |
| `MatchSettings`   | Cài đặt trận      | Luật của phòng                                                                         | `killTarget`, `durationSec`, `respawnSec`, `detectionMode: 'fusion' \| 'apriltag'`                                | public                      |
| `GeoPose`         | Vị trí & hướng    | GPS + la bàn tại một thời điểm                                                         | `lat`, `lng`, `accuracyM`, `headingDeg`, `headingAccuracyDeg`, `t`                                                | server (không lưu sau trận) |
| `HitZone`         | Vùng trúng        | Phần cơ thể bị trúng theo pose                                                         | `'head' \| 'torso' \| 'limb'`                                                                                     | server                      |
| `Embedding`       | Vector ngoại hình | Vector re-ID đã chuẩn hoá L2 (không phải ảnh)                                          | `number[]` / `Float32Array`                                                                                       | server                      |
| `FusionCandidate` | Ứng viên          | Người chơi còn sống (trừ người bắn, **gồm cả đồng đội**) được xét cho một phát bắn     | `playerId`, `isEnemy`, `profile`, `geoPose`                                                                       | server                      |
| `FusionScore`     | Điểm ứng viên     | Kết quả chấm điểm một ứng viên                                                         | `playerId`, `isEnemy`, `reid`, `geo`, `fused`                                                                     | server                      |
| `RejectReason`    | Lý do trượt       | Vì sao server không tính trúng                                                         | `no-candidates`, `out-of-view`, `low-confidence`, `ambiguous`, `friendly`                                         | server → shooter            |
| `FusionParams`    | Tham số fusion    | Ngưỡng hiệu chỉnh từ dữ liệu Phase 0                                                   | `temperature`, `minFused`, `minMargin`, `minReid`, `gpsMaxAccuracyM`, `defaultHeadingAccuracyDeg`, `maxPoseAgeMs` | server                      |
| `ScanAssignment`  | Nhiệm vụ quét     | Ai quét ai trong `scanning`: mỗi người quét đúng một người khác và được một người quét | `scannerId`, `subjectId`                                                                                          | public                      |
| `PlayerVitals`    | Chỉ số            | Trạng thái sống của người chơi                                                         | `hp`, `ammo`, `kills`, `deaths`, `respawnAt?`                                                                     | public                      |

## 3. States

### `MatchState`

`lobby` → `scanning` (quét AppearanceProfile) → `countdown` → `live` → `ended`

### `PlayerStatus`

`joined` → `profiled` (đã có AppearanceProfile) → `alive` ⇄ `dead` (chờ `respawnAt`); `left` khi rời phòng giữa trận
(giữ lại để tính bảng điểm). Trong sảnh, "sẵn sàng" là cờ `ready: boolean`, không phải một trạng thái.

### Chuyển trạng thái `MatchState`

| Từ          | Sang        | Khi nào                                                                |
| ----------- | ----------- | ---------------------------------------------------------------------- |
| `lobby`     | `scanning`  | Chủ phòng `StartMatch`; mỗi đội ≥ 1 người, mọi người `ready`           |
| `scanning`  | `countdown` | Mọi người `profiled` (chế độ `apriltag`: mọi người đã có `TagBinding`) |
| `countdown` | `live`      | Hết `COUNTDOWN_SEC`                                                    |
| `live`      | `ended`     | Một đội đạt `killTarget` hoặc hết `durationSec`                        |
| `scanning`  | `lobby`     | Chủ phòng `ReturnToLobby`, hoặc một đội không còn ai (người chơi rời)  |
| `countdown` | `lobby`     | Chủ phòng `ReturnToLobby`                                              |
| `ended`     | `lobby`     | Chủ phòng `ReturnToLobby` (bắt đầu ván mới)                            |

## 4. Events (socket messages)

Tên event Socket.IO trùng tên trong bảng. Schema: `packages/shared/src/protocol.ts`.

### Lệnh client → server (có ack `{ ok: true, … } | { ok: false, error: ErrorCode }`)

| Lệnh               | Payload                                                                    | Ack          | Hiệu ứng                                                                                                                      |
| ------------------ | -------------------------------------------------------------------------- | ------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| `CreateRoom`       | `nickname`                                                                 | `RoomJoined` | tạo `Room`, người tạo là chủ phòng                                                                                            |
| `JoinRoom`         | `roomCode`, `nickname`                                                     | `RoomJoined` | thêm `Player` vào đội ít người hơn                                                                                            |
| `ResumeSession`    | `roomCode`, `playerToken`                                                  | `RoomJoined` | gắn lại kết nối cho `Player` cũ                                                                                               |
| `LeaveRoom`        | —                                                                          | —            | rời phòng; chủ phòng chuyển cho người kế tiếp                                                                                 |
| `SetTeam`          | `teamId`                                                                   | —            | đổi đội (chỉ trong `lobby`)                                                                                                   |
| `SetReady`         | `ready`                                                                    | —            | bật/tắt sẵn sàng (chỉ trong `lobby`)                                                                                          |
| `UpdateSettings`   | `Partial<MatchSettings>`                                                   | —            | chỉ chủ phòng, chỉ trong `lobby`                                                                                              |
| `StartMatch`       | —                                                                          | —            | `lobby` → `scanning`                                                                                                          |
| `ProfileSubmitted` | `subjectId`, `embeddings`, `embedderVersion`                               | —            | lưu `AppearanceProfile` của `subjectId` (người gửi là người quét), `subjectId` → `profiled`; ai cũng `profiled` → `countdown` |
| `ReturnToLobby`    | —                                                                          | —            | chỉ chủ phòng; `scanning`/`countdown`/`ended` → `lobby`, xoá mọi `AppearanceProfile`                                          |
| `GeoPoseUpdate`    | `GeoPose`                                                                  | —            | cập nhật vị trí (≈1 Hz, Phase 3)                                                                                              |
| `ShotClaim`        | `shotId`, `weaponId`, `t`, `targetEmbedding`, `bbox`, `hitZone`, `geoPose` | —            | server đánh giá (Phase 3)                                                                                                     |

### Sự kiện server → client

| Event               | Tới       | Payload                                                                                           | Ý nghĩa                               |
| ------------------- | --------- | ------------------------------------------------------------------------------------------------- | ------------------------------------- |
| `RoomSnapshot`      | cả phòng  | `RoomSnapshot` (danh sách `PublicPlayer`, settings, trạng thái, mốc thời gian, `scanAssignments`) | gửi lại sau mỗi thay đổi              |
| `MatchStateChanged` | cả phòng  | `state`, `countdownEndsAt`, `endsAt`                                                              | chuyển `MatchState`                   |
| `Hit`               | cả phòng  | `shooterId`, `targetId`, `damage`, `hitZone`                                                      | trừ `hp` (Phase 3)                    |
| `Kill`              | cả phòng  | `killerId`, `victimId`, `weaponId`                                                                | victim `dead`, cộng `score` (Phase 3) |
| `Respawned`         | cả phòng  | `playerId`                                                                                        | `dead` → `alive` (Phase 3)            |
| `ShotRejected`      | người bắn | `shotId`, `reason: RejectReason`                                                                  | không có hiệu ứng (Phase 3)           |

### Value objects của giao thức

- `RoomJoined` — `roomCode`, `playerId`, `playerToken` (bí mật, chỉ người đó giữ, lưu trong sessionStorage).
- `PublicPlayer` — `playerId`, `nickname`, `teamId`, `status`, `ready`, `connected`, `isHost`. Không chứa token, không chứa profile.
- `ErrorCode` — `invalid`, `room-not-found`, `room-full`, `team-full`, `not-in-room`, `not-host`, `bad-state`, `not-ready`, `teams-unbalanced`, `bad-token`, `bad-profile` (embedding sai số chiều, sai `embedderVersion`, hoặc vector rỗng).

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
- I10. Mỗi đội tối đa `MAX_PLAYERS_PER_TEAM` (4) người; `nickname` là duy nhất trong phòng.
- I11. Phòng luôn có đúng một chủ phòng khi còn người; phòng trống thì bị xoá.
- I12. `playerToken` không bao giờ xuất hiện trong `RoomSnapshot`.
- I13. `AppearanceProfile` bị xoá khi `Match` sang `ended` hoặc `lobby`, và khi phòng bị xoá.
- I14. Không ai tự gửi `AppearanceProfile` cho chính mình (`scannerId ≠ subjectId`). Ai cũng quét được bất kỳ người
  nào khác chưa xong (`ScanAssignment` chỉ là gợi ý), quét lại thì ghi đè.
- I15. Mỗi `AppearanceProfile` có từ `PROFILE_MIN_EMBEDDINGS` đến `PROFILE_MAX_EMBEDDINGS` embedding, cùng số chiều,
  đã chuẩn hoá L2 ở server.

## Changelog

- 2026-12-20 — v0 khởi tạo từ ý tưởng ban đầu và ADR 0001.
- 2026-12-20 — v1: `Candidate` tách thành `FusionCandidate`/`FusionScore` khớp `packages/shared/src/fusion.ts`; thêm `Embedding`, `RejectReason`, `FusionParams`; `ShotClaim` gửi `targetEmbedding` thay vì `candidates`; `modelVersion` → `embedderVersion`; thêm I8, I9 (ADR 0003).
- 2026-12-20 — v2 (Phase 1): bảng chuyển `MatchState`; `ready` thành cờ, bỏ khỏi `PlayerStatus`; thêm lệnh phòng (`CreateRoom`, `JoinRoom`, `ResumeSession`, `LeaveRoom`, `SetTeam`, `SetReady`, `UpdateSettings`, `StartMatch`), `RoomSnapshot`, `RoomJoined`, `PublicPlayer`, `ErrorCode`; I10–I12.
- 2026-12-20 — v3 (Phase 2): `ScanAssignment`; `ProfileSubmitted` có ack; lệnh `ReturnToLobby`; `scanning`/`countdown`/`ended` → `lobby`; `RoomSnapshot.scanAssignments`; `AppearanceProfile.scannedBy`; lỗi `bad-profile`; I13–I15.
