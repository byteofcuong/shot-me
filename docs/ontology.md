# Shot Me — Domain Ontology

Nguồn sự thật cho tên gọi. Sửa bằng skill `ontology`. Bản v5.

Ký hiệu privacy: **device-only** = không bao giờ rời máy · **server** = gửi lên server · **public** = broadcast cho mọi người trong phòng.

## 1. Entities

| Code name           | Tiếng Việt       | Định nghĩa                                     | Thuộc tính chính                                                                | Quan hệ                                                                                              | Privacy                                 |
| ------------------- | ---------------- | ---------------------------------------------- | ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | --------------------------------------- |
| `Player`            | Người chơi       | Một người tham gia, gắn với một thiết bị       | `playerId`, `nickname`, `teamId`, `status`                                      | ∈ 1 `Team`; có 1 `AppearanceProfile`; có 1 `TagBinding` (chế độ `apriltag`); có 1 `GeoPose` hiện tại | public (trừ profile)                    |
| `Team`              | Đội              | Nhóm người chơi cùng phe                       | `teamId` (`red`/`blue`), `color`, `score`                                       | có N `Player`                                                                                        | public                                  |
| `Room`              | Phòng            | Sảnh chờ trước trận, vào bằng mã               | `roomCode`, `hostId`, `settings: MatchSettings`                                 | có N `Player`; tạo ra 1 `Match`                                                                      | public                                  |
| `Match`             | Trận đấu         | Một lượt tử chiến đồng đội                     | `matchId`, `state: MatchState`, `startedAt`, `endsAt`                           | thuộc 1 `Room`; có N `Kill`                                                                          | public                                  |
| `Weapon`            | Súng             | Loại vũ khí với chỉ số cố định                 | `weaponId`, `damage`, `fireRateMs`, `magazine`, `reloadMs`, `maxRangeM`, `zoom` | —                                                                                                    | public                                  |
| `AppearanceProfile` | Hồ sơ ngoại hình | Tập embedding re-ID của một người, quét ở sảnh | `playerId`, `embeddings: Embedding[]`, `embedderVersion`, `scannedBy`           | thuộc 1 `Player`                                                                                     | server-only, không broadcast (ADR 0003) |

## 2. Value objects

| Code name         | Tiếng Việt        | Định nghĩa                                                                                                      | Trường                                                                                                                      | Privacy                                                       |
| ----------------- | ----------------- | --------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `MatchSettings`   | Cài đặt trận      | Luật của phòng                                                                                                  | `killTarget`, `durationSec`, `respawnSec`, `detectionMode: 'fusion' \| 'apriltag'`                                          | public                                                        |
| `GeoPose`         | Vị trí & hướng    | GPS + la bàn tại một thời điểm                                                                                  | `lat`, `lng`, `accuracyM`, `headingDeg`, `headingAccuracyDeg`, `t`                                                          | server (không lưu sau trận)                                   |
| `HitZone`         | Vùng trúng        | Phần cơ thể bị trúng theo pose                                                                                  | `'head' \| 'torso' \| 'limb'`                                                                                               | server                                                        |
| `Embedding`       | Vector ngoại hình | Vector re-ID đã chuẩn hoá L2 (không phải ảnh)                                                                   | `number[]` / `Float32Array`                                                                                                 | server                                                        |
| `FusionCandidate` | Ứng viên          | Người chơi còn sống (trừ người bắn, **gồm cả đồng đội**) được xét cho một phát bắn                              | `playerId`, `isEnemy`, `profile`, `geoPose`                                                                                 | server                                                        |
| `FusionScore`     | Điểm ứng viên     | Kết quả chấm điểm một ứng viên                                                                                  | `playerId`, `isEnemy`, `reid`, `geo`, `fused`                                                                               | server                                                        |
| `RejectReason`    | Lý do trượt       | Vì sao server không tính trúng                                                                                  | `no-target` (không có ai trong tâm ngắm), `no-candidates`, `out-of-view`, `low-confidence`, `ambiguous`, `friendly`         | server → shooter                                              |
| `FusionParams`    | Tham số fusion    | Ngưỡng hiệu chỉnh từ dữ liệu Phase 0                                                                            | `temperature`, `minFused`, `minMargin`, `minReid`, `gpsMaxAccuracyM`, `defaultHeadingAccuracyDeg`, `maxPoseAgeMs`, `minGeo` | server                                                        |
| `ScanAssignment`  | Nhiệm vụ quét     | Ai quét ai trong `scanning`: mỗi người quét đúng một người khác và được một người quét                          | `scannerId`, `subjectId`                                                                                                    | public                                                        |
| `PlayerVitals`    | Chỉ số            | Trạng thái sống của người chơi (phần công khai, trong `PublicPlayer.vitals`)                                    | `hp`, `kills`, `deaths`, `respawnAt: number \| null`                                                                        | public                                                        |
| `AmmoState`       | Băng đạn          | Đạn của một `Weapon` của một người; server giữ, chỉ gửi cho chính người đó (qua ack)                            | `weaponId`, `ammo`, `reloadEndsAt: number \| null`                                                                          | server → chủ súng                                             |
| `TagBinding`      | Mã dán áo         | Một AprilTag in sẵn (họ 36h11) gắn với một người chơi trong chế độ `apriltag`; quét ở `scanning`, dùng hết trận | `playerId`, `tagId` (0…`TAG_ID_MAX`), người quét                                                                            | public (`PublicPlayer.tagId`): mã in trên áo vốn ai cũng thấy |

## 3. States

### `MatchState`

`lobby` → `scanning` (quét AppearanceProfile) → `countdown` → `live` → `ended`

### `PlayerStatus`

`joined` → `profiled` (đã có `AppearanceProfile`, hoặc `TagBinding` ở chế độ `apriltag`) → `alive` ⇄ `dead` (chờ `respawnAt`); `left` khi rời phòng giữa trận
(giữ lại để tính bảng điểm). Trong sảnh, "sẵn sàng" là cờ `ready: boolean`, không phải một trạng thái.

### Chuyển trạng thái `MatchState`

| Từ          | Sang        | Khi nào                                                                |
| ----------- | ----------- | ---------------------------------------------------------------------- |
| `lobby`     | `scanning`  | Chủ phòng `StartMatch`; mỗi đội ≥ 1 người, mọi người `ready`           |
| `scanning`  | `countdown` | Mọi người `profiled` (chế độ `apriltag`: mọi người đã có `TagBinding`) |
| `countdown` | `live`      | Hết `COUNTDOWN_SEC`                                                    |
| `live`      | `ended`     | Một đội đạt `killTarget`, hết `durationSec`, hoặc một đội không còn ai |
| `scanning`  | `lobby`     | Chủ phòng `ReturnToLobby`, hoặc một đội không còn ai (người chơi rời)  |
| `countdown` | `lobby`     | Chủ phòng `ReturnToLobby`                                              |
| `countdown` | `lobby`     | Một đội không còn ai                                                   |
| `ended`     | `lobby`     | Chủ phòng `ReturnToLobby` (bắt đầu ván mới)                            |

## 4. Events (socket messages)

Tên event Socket.IO trùng tên trong bảng. Schema: `packages/shared/src/protocol.ts`.

### Lệnh client → server (có ack `{ ok: true, … } | { ok: false, error: ErrorCode }`)

| Lệnh               | Payload                                                                                                                     | Ack          | Hiệu ứng                                                                                                                                                                     |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------- | ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CreateRoom`       | `nickname`                                                                                                                  | `RoomJoined` | tạo `Room`, người tạo là chủ phòng                                                                                                                                           |
| `JoinRoom`         | `roomCode`, `nickname`                                                                                                      | `RoomJoined` | thêm `Player` vào đội ít người hơn                                                                                                                                           |
| `ResumeSession`    | `roomCode`, `playerToken`                                                                                                   | `RoomJoined` | gắn lại kết nối cho `Player` cũ                                                                                                                                              |
| `LeaveRoom`        | —                                                                                                                           | —            | rời phòng; chủ phòng chuyển cho người kế tiếp                                                                                                                                |
| `SetTeam`          | `teamId`                                                                                                                    | —            | đổi đội (chỉ trong `lobby`)                                                                                                                                                  |
| `SetReady`         | `ready`                                                                                                                     | —            | bật/tắt sẵn sàng (chỉ trong `lobby`)                                                                                                                                         |
| `UpdateSettings`   | `Partial<MatchSettings>`                                                                                                    | —            | chỉ chủ phòng, chỉ trong `lobby`                                                                                                                                             |
| `StartMatch`       | —                                                                                                                           | —            | `lobby` → `scanning`                                                                                                                                                         |
| `ProfileSubmitted` | `subjectId`, `embeddings`, `embedderVersion`                                                                                | —            | lưu `AppearanceProfile` của `subjectId` (người gửi là người quét), `subjectId` → `profiled`; ai cũng `profiled` → `countdown`                                                |
| `TagScanned`       | `subjectId`, `tagId`                                                                                                        | —            | chỉ chế độ `apriltag`: lưu `TagBinding` của `subjectId` (người gửi là người quét), `subjectId` → `profiled`; ai cũng `profiled` → `countdown`                                |
| `ReturnToLobby`    | —                                                                                                                           | —            | chỉ chủ phòng; `scanning`/`countdown`/`ended` → `lobby`, xoá mọi `AppearanceProfile` và `TagBinding`                                                                         |
| `GeoPoseUpdate`    | `GeoPose`                                                                                                                   | —            | server lưu vị trí mới nhất (≈1 Hz; `t` đóng dấu lại bằng giờ server, I16)                                                                                                    |
| `ShotClaim`        | `shotId`, `weaponId`, `t`, `targetEmbedding \| null`, `bbox \| null`, `hitZone \| null`, `geoPose \| null`, `tagId \| null` | `AmmoState`  | trừ đạn; server chạy fusion → `Hit` (+ `Kill`) hoặc `ShotRejected`. `targetEmbedding = null` khi không có ai trong tâm ngắm; chế độ `apriltag` dùng `tagId` thay re-ID (I21) |
| `Reload`           | `weaponId`                                                                                                                  | `AmmoState`  | bắt đầu nạp đạn (server tự nạp khi hết đạn)                                                                                                                                  |

### Sự kiện server → client

| Event               | Tới       | Payload                                                                                                               | Ý nghĩa                                                       |
| ------------------- | --------- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `RoomSnapshot`      | cả phòng  | `RoomSnapshot` (danh sách `PublicPlayer`, settings, trạng thái, mốc thời gian, `scanAssignments`, `scores`, `winner`) | gửi lại sau mỗi thay đổi công khai (phát bắn trượt thì không) |
| `MatchStateChanged` | cả phòng  | `state`, `countdownEndsAt`, `endsAt`                                                                                  | chuyển `MatchState`                                           |
| `Hit`               | cả phòng  | `shotId`, `shooterId`, `targetId`, `damage`, `hitZone`, `hp` (máu còn lại)                                            | trừ `hp`                                                      |
| `Kill`              | cả phòng  | `killerId`, `victimId`, `weaponId`                                                                                    | victim `dead`, cộng điểm đội                                  |
| `Respawned`         | cả phòng  | `playerId`                                                                                                            | `dead` → `alive`, đầy máu và đạn                              |
| `ShotRejected`      | người bắn | `shotId`, `reason: RejectReason`                                                                                      | không có hiệu ứng                                             |

### Value objects của giao thức

- `RoomJoined` — `roomCode`, `playerId`, `playerToken` (bí mật, chỉ người đó giữ, lưu trong sessionStorage).
- `PublicPlayer` — `playerId`, `nickname`, `teamId`, `status`, `ready`, `connected`, `isHost`, `vitals: PlayerVitals`, `tagId: number | null` (`TagBinding`). Không chứa token, profile hay đạn.
- `RoomSnapshot.scores` — số `Kill` của mỗi đội; `winner: TeamId | 'draw' | null` (khác null khi `ended`).
- `ErrorCode` — `invalid`, `room-not-found`, `room-full`, `team-full`, `not-in-room`, `not-host`, `bad-state`, `not-ready`, `teams-unbalanced`, `bad-token`, `bad-profile` (embedding sai số chiều, sai `embedderVersion`, hoặc vector rỗng), `not-alive`, `duplicate-shot`, `stale-shot`, `fire-rate`, `reloading`, `tag-taken` (`tagId` đã gắn với người khác trong phòng).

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
- I16. `GeoPose.t` được server đóng dấu lại bằng giờ server khi nhận (đồng hồ các máy lệch nhau).
- I17. `ShotClaim` có `t` lệch giờ server quá `SHOT_MAX_SKEW_MS` bị loại (`stale-shot`); hai phát cùng súng phải cách nhau
  ≥ `fireRateMs × FIRE_RATE_TOLERANCE` (chừa độ trễ mạng).
- I18. Hết đạn thì server tự nạp (`reloadEndsAt`); trong lúc nạp, `ShotClaim` của súng đó bị loại (`reloading`).
  Hồi sinh thì đầy máu, đầy đạn mọi súng.
- I19. Đạt `killTarget` thì `ended` ngay trong lần xử lý `Kill` đó; `winner` là đội nhiều `Kill` hơn, bằng nhau là `draw`.
- I20. Chế độ `apriltag`: mỗi `tagId` gắn với nhiều nhất một người trong phòng (`tag-taken`); không ai tự quét mã của
  mình; quét lại thì ghi đè; `TagBinding` bị xoá khi về `lobby`.
- I21. Chế độ `apriltag`: server xác định mục tiêu bằng `ShotClaim.tagId` (không dùng re-ID) rồi vẫn áp cổng geo
  (`out-of-view`) và luật đồng đội (`friendly`). `ProfileSubmitted` chỉ nhận ở chế độ `fusion`, `TagScanned` chỉ nhận
  ở chế độ `apriltag` (sai chế độ → `bad-state`).

## Changelog

- 2026-12-20 — v0 khởi tạo từ ý tưởng ban đầu và ADR 0001.
- 2026-12-20 — v1: `Candidate` tách thành `FusionCandidate`/`FusionScore` khớp `packages/shared/src/fusion.ts`; thêm `Embedding`, `RejectReason`, `FusionParams`; `ShotClaim` gửi `targetEmbedding` thay vì `candidates`; `modelVersion` → `embedderVersion`; thêm I8, I9 (ADR 0003).
- 2026-12-20 — v2 (Phase 1): bảng chuyển `MatchState`; `ready` thành cờ, bỏ khỏi `PlayerStatus`; thêm lệnh phòng (`CreateRoom`, `JoinRoom`, `ResumeSession`, `LeaveRoom`, `SetTeam`, `SetReady`, `UpdateSettings`, `StartMatch`), `RoomSnapshot`, `RoomJoined`, `PublicPlayer`, `ErrorCode`; I10–I12.
- 2026-12-20 — v3 (Phase 2): `ScanAssignment`; `ProfileSubmitted` có ack; lệnh `ReturnToLobby`; `scanning`/`countdown`/`ended` → `lobby`; `RoomSnapshot.scanAssignments`; `AppearanceProfile.scannedBy`; lỗi `bad-profile`; I13–I15.
- 2026-12-20 — v4 (Phase 3): `ShotClaim` có ack `AmmoState`, trường mục tiêu có thể null; lệnh `Reload`; `Hit` thêm `shotId`, `hp`; `PlayerVitals` công khai trong `PublicPlayer.vitals` (bỏ `ammo`), thêm `AmmoState`; `RoomSnapshot.scores`, `winner`; `RejectReason` thêm `no-target`; lỗi chiến đấu; `countdown` → `lobby` và `live` → `ended` khi một đội trống; `FusionParams.minGeo` (cổng geo cứng); I16–I19.
- 2026-12-20 — v5 (Phase 4): `TagBinding` (công khai qua `PublicPlayer.tagId`); lệnh `TagScanned`; `ShotClaim.tagId`; lỗi `tag-taken`; `ReturnToLobby` xoá `TagBinding`; I20–I21 (ADR 0005).
