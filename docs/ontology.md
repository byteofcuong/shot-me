# Shot Me — Domain Ontology

Nguồn sự thật cho tên gọi. Sửa bằng skill `ontology`. Bản v8.

Ký hiệu privacy: **device-only** = không bao giờ rời máy · **server** = gửi lên server · **public** = broadcast cho mọi người trong phòng.

## 1. Entities

| Code name           | Tiếng Việt       | Định nghĩa                                                                                   | Thuộc tính chính                                                                                                                                                                                                                | Quan hệ                                                                                              | Privacy                                 |
| ------------------- | ---------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | --------------------------------------- |
| `Player`            | Người chơi       | Một người tham gia, gắn với một thiết bị                                                     | `playerId`, `nickname`, `teamId`, `status`                                                                                                                                                                                      | ∈ 1 `Team`; có 1 `AppearanceProfile`; có 1 `TagBinding` (chế độ `apriltag`); có 1 `GeoPose` hiện tại | public (trừ profile)                    |
| `Team`              | Đội              | Nhóm người chơi cùng phe                                                                     | `teamId` (`red`/`blue`), `color`, `score` (số hiệp thắng)                                                                                                                                                                       | có N `Player`                                                                                        | public                                  |
| `Room`              | Phòng            | Sảnh chờ trước trận, vào bằng mã                                                             | `roomCode`, `hostId`, `settings: MatchSettings`                                                                                                                                                                                 | có N `Player`; tạo ra 1 `Match`                                                                      | public                                  |
| `Match`             | Trận đấu         | Nhiều hiệp (`Round`) giữa hai đội, đội đạt `roundsToWin` hiệp trước thì thắng                | `state: MatchState`, `round`, `phaseEndsAt`, `scores`, `winner`                                                                                                                                                                 | thuộc 1 `Room`; có tối đa `2 × roundsToWin − 1` `Round`                                              | public                                  |
| `Round`             | Hiệp             | Mua đồ (`buying`) → đấu (`live`) → kết quả (`round-over`); mỗi người có `livesPerRound` mạng | `round` (từ 1), `RoundResult` khi xong                                                                                                                                                                                          | thuộc 1 `Match`; có N `Kill`                                                                         | public                                  |
| `Weapon`            | Súng             | Loại vũ khí với chỉ số cố định (`WEAPONS`)                                                   | `weaponId`, `slot`, `price`, `damage`, `fireRateMs`, `auto`, `burst` (mấy viên mỗi lần bóp cò, nghỉ bao lâu), `magazine`, `reloadMs`, `maxRangeM`, `falloffStartM`, `minDamageFactor`, `zoom`, `recoil`, `adsRecoil`, `spread*` | nằm trong `Loadout`                                                                                  | public                                  |
| `Gear`              | Trang bị         | Đồ mua được không phải súng (`GEAR`)                                                         | `gearId` (`vest-light`/`vest-heavy`/`helmet`/`medkit`), `price`, `vest`                                                                                                                                                         | nằm trong `Loadout`                                                                                  | public                                  |
| `AppearanceProfile` | Hồ sơ ngoại hình | Tập embedding re-ID của một người, quét ở sảnh                                               | `playerId`, `embeddings: Embedding[]`, `embedderVersion`, `scannedBy`                                                                                                                                                           | thuộc 1 `Player`                                                                                     | server-only, không broadcast (ADR 0003) |

## 2. Value objects

| Code name         | Tiếng Việt        | Định nghĩa                                                                                                                                      | Trường                                                                                                                                                     | Privacy                                                       |
| ----------------- | ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `MatchSettings`   | Cài đặt trận      | Luật của phòng                                                                                                                                  | `roundsToWin`, `livesPerRound`, `roundSec`, `respawnSec`, `detectionMode: 'fusion' \| 'apriltag'`                                                          | public                                                        |
| `GeoPose`         | Vị trí & hướng    | GPS + la bàn tại một thời điểm                                                                                                                  | `lat`, `lng`, `accuracyM`, `headingDeg`, `headingAccuracyDeg`, `t`                                                                                         | server (không lưu sau trận)                                   |
| `HitZone`         | Vùng trúng        | Phần cơ thể bị trúng theo pose                                                                                                                  | `'head' \| 'torso' \| 'limb'`                                                                                                                              | server                                                        |
| `Embedding`       | Vector ngoại hình | Vector re-ID đã chuẩn hoá L2 (không phải ảnh)                                                                                                   | `number[]` / `Float32Array`                                                                                                                                | server                                                        |
| `FusionCandidate` | Ứng viên          | Người chơi còn sống (trừ người bắn, **gồm cả đồng đội**) được xét cho một phát bắn                                                              | `playerId`, `isEnemy`, `profile`, `geoPose`                                                                                                                | server                                                        |
| `FusionScore`     | Điểm ứng viên     | Kết quả chấm điểm một ứng viên                                                                                                                  | `playerId`, `isEnemy`, `reid`, `geo`, `fused`                                                                                                              | server                                                        |
| `RejectReason`    | Lý do trượt       | Vì sao server không tính trúng                                                                                                                  | `no-target` (không có ai trong tâm ngắm), `no-candidates`, `out-of-view`, `low-confidence`, `ambiguous`, `friendly`, `protected` (mục tiêu vừa hồi sinh)   | server → shooter                                              |
| `FusionParams`    | Tham số fusion    | Ngưỡng hiệu chỉnh từ dữ liệu Phase 0                                                                                                            | `temperature`, `minFused`, `minMargin`, `minReid`, `gpsMaxAccuracyM`, `defaultHeadingAccuracyDeg`, `maxPoseAgeMs`, `minGeo`, `minRange`                    | server                                                        |
| `ScanAssignment`  | Nhiệm vụ quét     | Ai quét ai trong `scanning`: mỗi người quét đúng một người khác và được một người quét                                                          | `scannerId`, `subjectId`                                                                                                                                   | public                                                        |
| `PlayerVitals`    | Chỉ số            | Trạng thái công khai của người chơi (`PublicPlayer.vitals`)                                                                                     | `hp`, `lives` (tính cả mạng đang chơi), `kills`, `deaths`, `assists`, `damage`, `respawnAt \| null`, `protectedUntil \| null`, `vest`, `helmet`, `primary` | public                                                        |
| `Loadout`         | Hành trang        | Tiền và đồ của một người                                                                                                                        | `money`, `primary: WeaponId \| null`, `sidearm`, `armor: Armor`, `medkits`, `ammo: AmmoState[]`                                                            | server → chính chủ                                            |
| `WeaponSlot`      | Ô súng            | Mỗi người có một súng chính và một súng ngắn                                                                                                    | `'primary' \| 'sidearm'`                                                                                                                                   | public                                                        |
| `Armor`           | Giáp              | Đồ bảo vệ đang mặc                                                                                                                              | `vest` (điểm giáp còn lại), `helmet`                                                                                                                       | public (qua `PlayerVitals`)                                   |
| `ShopItem`        | Món hàng          | Thứ mua được trong `buying`: súng (trừ `pistol`) hoặc `Gear`                                                                                    | `itemId: ShopItemId`, giá qua `priceOf`                                                                                                                    | public                                                        |
| `RoundResult`     | Kết quả hiệp      | Hiệp vừa xong ai thắng, vì sao                                                                                                                  | `round`, `winner: TeamId \| 'draw'`, `reason: 'eliminated' \| 'time'`                                                                                      | public                                                        |
| `AmmoState`       | Băng đạn          | Đạn của một `Weapon` của một người; server giữ, chỉ gửi cho chính người đó (qua ack và `Loadout`)                                               | `weaponId`, `ammo`, `reloadEndsAt: number \| null`                                                                                                         | server → chủ súng                                             |
| `TagBinding`      | Mã dán áo         | Một AprilTag in sẵn (họ 36h11) gắn với một người chơi trong chế độ `apriltag`; quét ở `scanning`, dùng hết trận                                 | `playerId`, `tagId` (0…`TAG_ID_MAX`), người quét                                                                                                           | public (`PublicPlayer.tagId`): mã in trên áo vốn ai cũng thấy |
| `Prediction`      | Đoán trước        | Kết quả điện thoại đoán ngay lúc bóp cò để hiện dấu trúng; **chỉ là hình ảnh**, `Hit` hoặc `ShotRejected` sửa lại (`game/predict.ts`, ADR 0010) | `shotId`, `zone`, `damage` (**device-only**)                                                                                                               |
| `Mask`            | Mũ                | Nhân vật của một người: chọn ở trang chủ, gửi kèm `CreateRoom`/`JoinRoom`, server giữ cho cả đội không trùng (I32); công khai qua `PublicPlayer.mask` | `'cone' \| 'plain' \| 'slit' \| 'lens'` (Nón Lá, Vô Diện, Vạch Đen, Mắt Thần)                                                                             |
| `Outfit`          | Bộ đồ             | `Embedding` của trận đấu từ `game-v3`: quần áo theo sáu phần cơ thể, mỗi phần 19 số; server so từng phần (`matchOutfit`, ADR 0013) | `OUTFIT_PARTS`: `head`, `chest`, `waist`, `thigh`, `shin`, `arm` |
| `LookAlike`       | Cặp dễ nhầm       | Hai người chơi có `AppearanceProfile` khớp nhau từ `LOOK_ALIKE` trở lên; công khai qua `RoomSnapshot.lookAlikes` (I33) | `[playerId, playerId]` |

## 3. States

### `MatchState`

`lobby` → `scanning` (quét AppearanceProfile) → [ `buying` → `live` → `round-over` ] lặp theo hiệp → `ended`

### `PlayerStatus`

`joined` → `profiled` (đã có `AppearanceProfile`, hoặc `TagBinding` ở chế độ `apriltag`) → `alive` ⇄ `dead` (chờ `respawnAt`;
`dead` và `lives = 0` là bị loại khỏi hiệp, `respawnAt = null`); `left` khi rời phòng giữa trận
(giữ lại để tính bảng điểm). Trong sảnh và lúc `buying`, "sẵn sàng" là cờ `ready: boolean`, không phải một trạng thái.

### Chuyển trạng thái `MatchState`

| Từ                             | Sang         | Khi nào                                                                                |
| ------------------------------ | ------------ | -------------------------------------------------------------------------------------- |
| `lobby`                        | `scanning`   | Chủ phòng `StartMatch`; mỗi đội ≥ 1 người, mọi người `ready`                           |
| `scanning`                     | `buying`     | Mọi người `profiled` (chế độ `apriltag`: mọi người đã có `TagBinding`)                 |
| `buying`                       | `live`       | Hết `BUY_SEC`; mọi người còn kết nối đều `ready` thì chỉ còn `COUNTDOWN_SEC`           |
| `live`                         | `round-over` | Một đội hết mạng (`eliminated`), hoặc hết `roundSec` (`time`)                          |
| `round-over`                   | `buying`     | Hết `ROUND_OVER_SEC`, chưa đội nào đủ `roundsToWin` và chưa hết số hiệp tối đa         |
| `round-over`                   | `ended`      | Hết `ROUND_OVER_SEC`, một đội đủ `roundsToWin` hoặc đã chơi `2 × roundsToWin − 1` hiệp |
| `buying`, `live`, `round-over` | `ended`      | Một đội không còn ai (người chơi rời)                                                  |
| `scanning`                     | `lobby`      | Chủ phòng `ReturnToLobby`, hoặc một đội không còn ai                                   |
| `buying`, `ended`              | `lobby`      | Chủ phòng `ReturnToLobby`                                                              |

## 4. Events (socket messages)

Tên event Socket.IO trùng tên trong bảng. Schema: `packages/shared/src/protocol.ts`.

### Lệnh client → server (có ack `{ ok: true, … } | { ok: false, error: ErrorCode }`)

| Lệnh               | Payload                                                                                                                     | Ack          | Hiệu ứng                                                                                                                                                                                                                     |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------- | ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CreateRoom`       | `nickname`                                                                                                                  | `RoomJoined` | tạo `Room`, người tạo là chủ phòng                                                                                                                                                                                           |
| `JoinRoom`         | `roomCode`, `nickname`                                                                                                      | `RoomJoined` | thêm `Player` vào đội ít người hơn                                                                                                                                                                                           |
| `ResumeSession`    | `roomCode`, `playerToken`                                                                                                   | `RoomJoined` | gắn lại kết nối cho `Player` cũ                                                                                                                                                                                              |
| `LeaveRoom`        | —                                                                                                                           | —            | rời phòng; chủ phòng chuyển cho người kế tiếp                                                                                                                                                                                |
| `SetTeam`          | `teamId`                                                                                                                    | —            | đổi đội (chỉ trong `lobby`)                                                                                                                                                                                                  |
| `SetReady`         | `ready`                                                                                                                     | —            | bật/tắt sẵn sàng (`lobby`: vào trận; `buying`: mua xong)                                                                                                                                                                     |
| `UpdateSettings`   | `Partial<MatchSettings>`                                                                                                    | —            | chỉ chủ phòng, chỉ trong `lobby`                                                                                                                                                                                             |
| `StartMatch`       | —                                                                                                                           | —            | `lobby` → `scanning`                                                                                                                                                                                                         |
| `ProfileSubmitted` | `subjectId`, `embeddings`, `embedderVersion`                                                                                | —            | lưu `AppearanceProfile` của `subjectId` (người gửi là người quét), `subjectId` → `profiled`; ai cũng `profiled` → `buying`                                                                                                   |
| `TagScanned`       | `subjectId`, `tagId`                                                                                                        | —            | chỉ chế độ `apriltag`: lưu `TagBinding` của `subjectId` (người gửi là người quét), `subjectId` → `profiled`; ai cũng `profiled` → `buying`                                                                                   |
| `ReturnToLobby`    | —                                                                                                                           | —            | chỉ chủ phòng; `scanning`/`buying`/`ended` → `lobby`, xoá mọi `AppearanceProfile` và `TagBinding`                                                                                                                            |
| `GeoPoseUpdate`    | `GeoPose`                                                                                                                   | —            | server lưu vị trí mới nhất (≈1 Hz; `t` đóng dấu lại bằng giờ server, I16)                                                                                                                                                    |
| `ShotClaim`        | `shotId`, `weaponId`, `t`, `targetEmbedding \| null`, `bbox \| null`, `stature \| null`, `hitZone \| null`, `geoPose \| null`, `tagId \| null` | `AmmoState`  | trừ đạn; server chạy fusion → `Hit` (+ `Kill`) hoặc `ShotRejected`. `targetEmbedding` gửi dạng nén (`packEmbedding`); nó hoặc `hitZone` là null khi đạn không chạm ai (I29); chế độ `apriltag` dùng `tagId` thay re-ID (I21) |
| `Reload`           | `weaponId`                                                                                                                  | `AmmoState`  | bắt đầu nạp đạn (server tự nạp khi hết đạn)                                                                                                                                                                                  |
| `BuyItem`          | `itemId: ShopItemId`                                                                                                        | —            | chỉ trong `buying`: trừ tiền, thêm đồ vào `Loadout` (I22, I23)                                                                                                                                                               |
| `UseMedkit`        | —                                                                                                                           | —            | chỉ khi `live` và `alive`: hồi `MEDKIT_HEAL` máu, tốn một túi                                                                                                                                                                |
| `Identify`         | `targetEmbedding`, `bbox \| null`, `stature \| null` | `playerId \| null` | hỏi người gần tâm ngắm là ai, không bắn, chỉ theo ngoại hình: địch mà fusion sẽ tính trúng, hoặc đồng đội; `null` khi không chắc. Không trừ đạn, không đổi gì (I34) |
| `Nudge`            | —                                                                                                                           | không có ack | gói rỗng gửi sau một phát bắn lẻ để TCP sớm phát hiện gói bị mất; server bỏ qua                                                                                                                                              |

### Sự kiện server → client

| Event               | Tới       | Payload                                                                                                               | Ý nghĩa                                                          |
| ------------------- | --------- | --------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `RoomSnapshot`      | cả phòng  | `RoomSnapshot` (danh sách `PublicPlayer`, settings, trạng thái, mốc thời gian, `scanAssignments`, `scores`, `winner`) | gửi lại sau mỗi thay đổi công khai (phát bắn trượt thì không)    |
| `MatchStateChanged` | cả phòng  | `state`, `round`, `phaseEndsAt`                                                                                       | chuyển `MatchState`                                              |
| `Hit`               | cả phòng  | `shotId`, `shooterId`, `targetId`, `damage`, `absorbed` (phần giáp đỡ), `vestBroken`, `hitZone`, `hp` (máu còn lại)   | trừ `vest` và `hp`                                               |
| `Kill`              | cả phòng  | `killerId`, `victimId`, `weaponId`, `headshot`, `firstBlood`, `multiKill`, `eliminated`, `reward`, `assistIds`        | victim `dead`, mất một mạng; người hạ và người hỗ trợ được tiền  |
| `Respawned`         | cả phòng  | `playerId`                                                                                                            | `dead` → `alive`, đầy máu và đạn, được bảo vệ `SPAWN_PROTECT_MS` |
| `ShotRejected`      | người bắn | `shotId`, `reason: RejectReason`                                                                                      | không có hiệu ứng                                                |
| `LoadoutChanged`    | chính chủ | `Loadout`                                                                                                             | tiền hoặc đồ thay đổi (đạn bắn ra thì báo qua ack)               |

### Value objects của giao thức

- `RoomJoined` — `roomCode`, `playerId`, `playerToken` (bí mật, chỉ người đó giữ, lưu trong sessionStorage).
- `PublicPlayer` — `playerId`, `nickname`, `teamId`, `status`, `ready`, `connected`, `isHost`, `vitals: PlayerVitals`, `tagId: number | null` (`TagBinding`). Không chứa token, profile hay đạn.
- `RoomSnapshot.scores` — số hiệp thắng của mỗi đội; `round`, `phaseEndsAt`, `lastRound: RoundResult | null`; `winner: TeamId | 'draw' | null` (khác null khi `ended`).
- `ErrorCode` — `invalid`, `room-not-found`, `room-full`, `team-full`, `not-in-room`, `not-host`, `bad-state`, `not-ready`, `teams-unbalanced`, `bad-token`, `bad-profile` (embedding sai số chiều, sai `embedderVersion`, hoặc vector rỗng), `not-alive`, `duplicate-shot`, `stale-shot`, `fire-rate`, `reloading`, `tag-taken` (`tagId` đã gắn với người khác trong phòng), `not-owned`, `already-owned`, `not-enough-money`, `no-effect` (dùng túi y tế khi đầy máu).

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
- I11. Phòng luôn có đúng một chủ phòng khi còn người. Chủ phòng mất kết nối quá `RECONNECT_GRACE_SEC` thì vai trò chuyển
  cho người đang kết nối. Phòng trống, hoặc mọi người mất kết nối quá `ABANDONED_ROOM_SEC`, thì bị xoá. Một socket chỉ
  giữ một chỗ: vào phòng khác là rời chỗ cũ.
- I12. `playerToken` không bao giờ xuất hiện trong `RoomSnapshot`.
- I13. `AppearanceProfile` bị xoá khi `Match` sang `ended` hoặc `lobby`, và khi phòng bị xoá.
- I14. Không ai tự gửi `AppearanceProfile` cho chính mình (`scannerId ≠ subjectId`). Ai cũng quét được bất kỳ người
  nào khác chưa xong (`ScanAssignment` chỉ là gợi ý), quét lại thì ghi đè.
- I15. Mỗi `AppearanceProfile` có từ `PROFILE_MIN_EMBEDDINGS` đến `PROFILE_MAX_EMBEDDINGS` embedding, cùng số chiều,
  đã chuẩn hoá L2 ở server.
- I16. `GeoPose.t` được server đóng dấu lại bằng giờ server khi nhận (đồng hồ các máy lệch nhau).
- I17. `ShotClaim` có `t` lệch giờ server quá `SHOT_MAX_SKEW_MS` bị loại (`stale-shot`). Tốc độ bắn bị chặn hai lớp:
  theo `t`, hai phát cùng súng cách nhau ≥ `fireRateMs × FIRE_RATE_TOLERANCE`; theo lúc tới server, một súng chỉ được đi
  trước tốc độ bắn của nó tối đa `SHOT_BURST_MS` (mạng di động hay dồn nhiều phát vào một lúc).
- I18. Hết đạn thì server tự nạp (`reloadEndsAt`); trong lúc nạp, `ShotClaim` của súng đó bị loại (`reloading`).
  Hồi sinh thì đầy máu, đầy đạn mọi súng đang mang.
- I19. Hiệp kết thúc ngay khi một đội hết mạng. Hết giờ thì đội còn nhiều mạng hơn thắng, bằng nhau thì xét tổng máu,
  vẫn bằng nhau là `draw` (không đội nào được điểm). Phát bắn tới server sau `phaseEndsAt` không tính. Trận hoà khi hết số hiệp tối đa mà số hiệp thắng bằng nhau.
- I20. Chế độ `apriltag`: mỗi `tagId` gắn với nhiều nhất một người trong phòng (`tag-taken`); không ai tự quét mã của
  mình; quét lại thì ghi đè; `TagBinding` bị xoá khi về `lobby`.
- I21. Chế độ `apriltag`: server xác định mục tiêu bằng `ShotClaim.tagId` (không dùng re-ID) rồi vẫn áp cổng geo
  (`out-of-view`) và luật đồng đội (`friendly`). `ProfileSubmitted` chỉ nhận ở chế độ `fusion`, `TagScanned` chỉ nhận
  ở chế độ `apriltag` (sai chế độ → `bad-state`).
- I22. Tiền ∈ [0, `ECONOMY.max`], chỉ server thay đổi, chỉ tiêu được trong `buying`, bắt đầu lại từ `ECONOMY.start` mỗi trận.
- I23. Mỗi người có nhiều nhất một súng chính và luôn có đúng một súng ngắn. Mua súng cùng ô thì thay súng cũ, không hoàn tiền.
- I24. Sát thương = súng × vùng trúng × suy giảm theo tầm. `vest` đỡ `VEST_ABSORB` sát thương vào thân và tay chân cho tới
  khi hết điểm; `helmet` hạ hệ số trúng đầu xuống `HELMET_HEAD_MULTIPLIER`; `vest` không đỡ phát trúng đầu.
- I25. Ai hết mạng trong hiệp thì mất hết đồ, hiệp sau bắt đầu với `pistol`. Ai còn mạng thì giữ đồ và giáp còn lại.
- I26. Sau mỗi hiệp mọi người được tiền: thắng, hoà hoặc thua; đội thua liên tiếp được cộng thêm (`ECONOMY`).
- I27. Người vừa hồi sinh không trúng đạn trong `SPAWN_PROTECT_MS`; tự bắn thì mất bảo vệ ngay.
- I28. Người trong khung trông xa hơn `maxRangeM × VISUAL_RANGE_SLACK` thì phát bắn bị loại (`out-of-view`), kể cả khi
  không có GPS.
- I29. Chế độ ngoại hình: đạn phải chạm cơ thể. `ShotClaim` có `hitZone = null` hoặc `targetEmbedding = null` thì bị loại (`no-target`),
  dù có người ngay cạnh tâm ngắm (ADR 0009).
- I30. `Prediction` không bao giờ đổi máu, giáp, mạng hay điểm trên màn hình; các số đó chỉ lấy từ server.
- I31. Súng có `burst`: tốc độ trung bình (`sustainedRateMs`) tính cả lúc nghỉ, và server chặn theo số đó.
- I32. Trong một đội không có hai `Mask` giống nhau. Mũ đã có đồng đội đội thì người vào sau nhận mũ trống đầu tiên; đổi đội thì xét lại
  từ mũ người đó muốn, người khác giữ nguyên mũ.
- I33. `RoomSnapshot.lookAlikes` tính lại cho người vừa được quét mỗi khi một `ProfileSubmitted` được chấp nhận, rỗng ở `lobby` và trong chế độ `apriltag`; chỉ chứa `playerId`, không lộ `AppearanceProfile` (I8).
- I34. `Identify` chỉ được trả lời khi `live`, người hỏi `alive`, chế độ `fusion`; mỗi người tối đa một lần mỗi `IDENTIFY_MIN_INTERVAL_MS` (`too-fast`). Nó không đổi máu, đạn, tiền hay điểm, không mang vị trí và không dùng `GeoPose` của ai (để không dò được ai đang ở đâu).
- I35. `ShotClaim.stature` (chiều cao khi đứng thẳng, tính theo khung hình) và `bbox.h` (khi khung hình không cắt người): `visualRangeM` lấy số lớn hơn.

## Changelog

- 2026-12-20 — v0 khởi tạo từ ý tưởng ban đầu và ADR 0001.
- 2026-12-20 — v1: `Candidate` tách thành `FusionCandidate`/`FusionScore` khớp `packages/shared/src/fusion.ts`; thêm `Embedding`, `RejectReason`, `FusionParams`; `ShotClaim` gửi `targetEmbedding` thay vì `candidates`; `modelVersion` → `embedderVersion`; thêm I8, I9 (ADR 0003).
- 2026-12-20 — v2 (Phase 1): bảng chuyển `MatchState`; `ready` thành cờ, bỏ khỏi `PlayerStatus`; thêm lệnh phòng (`CreateRoom`, `JoinRoom`, `ResumeSession`, `LeaveRoom`, `SetTeam`, `SetReady`, `UpdateSettings`, `StartMatch`), `RoomSnapshot`, `RoomJoined`, `PublicPlayer`, `ErrorCode`; I10–I12.
- 2026-12-20 — v3 (Phase 2): `ScanAssignment`; `ProfileSubmitted` có ack; lệnh `ReturnToLobby`; `scanning`/`countdown`/`ended` → `lobby`; `RoomSnapshot.scanAssignments`; `AppearanceProfile.scannedBy`; lỗi `bad-profile`; I13–I15.
- 2026-12-20 — v4 (Phase 3): `ShotClaim` có ack `AmmoState`, trường mục tiêu có thể null; lệnh `Reload`; `Hit` thêm `shotId`, `hp`; `PlayerVitals` công khai trong `PublicPlayer.vitals` (bỏ `ammo`), thêm `AmmoState`; `RoomSnapshot.scores`, `winner`; `RejectReason` thêm `no-target`; lỗi chiến đấu; `countdown` → `lobby` và `live` → `ended` khi một đội trống; `FusionParams.minGeo` (cổng geo cứng); I16–I19.
- 2026-12-20 — v5 (Phase 4): `TagBinding` (công khai qua `PublicPlayer.tagId`); lệnh `TagScanned`; `ShotClaim.tagId`; lỗi `tag-taken`; `ReturnToLobby` xoá `TagBinding`; I20–I21 (ADR 0005).
- 2026-12-22 — v6 (Phase 7): đánh theo `Round`; `countdown` → `buying`, thêm `round-over`; `MatchSettings` bỏ `killTarget`/`durationSec`, thêm `roundsToWin`/`livesPerRound`/`roundSec`; `Gear`, `Loadout`, `WeaponSlot`, `Armor`, `ShopItem`, `RoundResult`; lệnh `BuyItem`, `UseMedkit`; event `LoadoutChanged`; `Hit`, `Kill`, `PlayerVitals` thêm trường; `RejectReason` thêm `protected`; lỗi cửa hàng; sửa I17–I19, thêm I22–I28 (ADR 0007, 0008).
- 2026-12-22 — v7: `ShotClaim.targetEmbedding` nhận dạng nén; `hitZone = null` nghĩa là đạn trượt; thêm I29 (ADR 0009).
- 2026-12-22 — v8 (Phase 9): `Prediction`, `Mask`, lệnh `Nudge`; `Weapon.burst`; 13 `weaponId`; `MAX_HP` 200; I30–I31 (ADR 0010).
- 2026-12-22 — v9 (Phase 10): `Mask` đổi giá trị, do người chơi chọn và server giữ (`PublicPlayer.mask`, `mask` tuỳ chọn trong `CreateRoom`, `JoinRoom`); I32 (ADR 0011).
- 2026-12-31 — v10 (Phase 12): `Outfit`, `LookAlike`, lệnh `Identify`, `ShotClaim.stature`, lỗi `too-fast`; `PROFILE_MAX_EMBEDDINGS` 72; I33–I35 (ADR 0013).
- 2026-12-31 — v10.1: `DEFAULT_MATCH_SETTINGS.livesPerRound` từ 3 xuống 1 (không đổi tên hay kiểu nào).
