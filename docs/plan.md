# Kế hoạch: Shot Me — game tử chiến đồng đội AR bằng camera điện thoại

## Context

Repo `shot-me` mới chỉ có cấu hình Claude (CLAUDE.md, rules, hooks, skill handoff/ontology, ADR 0001,
`docs/ontology.md` v0). Chưa có code. Mục tiêu: webapp (PWA) chạy trên Safari iOS và Chrome Android.
Người chơi chĩa camera sau vào người thật và bắn; hai đội, tối đa **4 đấu 4**, luật tử chiến đồng đội.
Phương pháp nhận diện đã chốt (ADR 0001): **phát hiện người + pose → nhận dạng ngoại hình (re-ID) → lọc
GPS/la bàn ở server**, có chế độ AprilTag tuỳ chọn. Triển khai trên **gói miễn phí** (web: Vercel,
server: Render). Tên game: **Shot Me**.

Rủi ro lớn nhất là độ chính xác của re-ID ngoài thực tế, nên **Phase 0 là phòng thử nghiệm đo đạc có cổng
quyết định**. Các phase sau được lên chi tiết đầy đủ, nhưng ngưỡng và tham số sẽ hiệu chỉnh theo số liệu
Phase 0.

## Kiến trúc & stack

Monorepo pnpm (Node 22):
- `packages/shared` — zod schema cho mọi message, hằng số luật, **toán fusion dạng hàm thuần**
  (`fusion.ts`, `geo.ts`: haversine, bearing, góc lệch). Server dùng để quyết định; client dùng để debug.
- `apps/server` — Fastify + Socket.IO, server có thẩm quyền. Logic luật tách thành hàm thuần
  (`rules/engine.ts`), tầng socket chỉ chuyển message. Lưu trạng thái trong bộ nhớ (không DB).
- `apps/web` — Vite + React + TypeScript. Màn hình chơi = `<video>` + canvas HUD; vision chạy trong Web
  Worker. Thư viện: `@mediapipe/tasks-vision`, `onnxruntime-web`, `js-aruco2` (AprilTag),
  `socket.io-client`, `vite-plugin-pwa`.
- Công cụ: vitest, Playwright (camera giả bằng file `.y4m`), ESLint + Prettier, GitHub Actions CI.

**Quyết định mới (cập nhật ADR 0001 + ontology):** client **không** tự so khớp. `ShotClaim` gửi
**embedding của người trong tâm ngắm** (vector ~512 số, không phải ảnh) kèm `hitZone`, `bbox`, `geoPose`.
Server so với `AppearanceProfile` của đội địch, cộng điểm geo rồi quyết định. Lý do: chống gian lận tốt
hơn và profile không cần phát cho mọi máy. `AppearanceProfile` chỉ nằm trên server, không broadcast.

## Thuật toán fusion (packages/shared/src/fusion.ts)

1. `reid_i` = cosine(embedding bắn, profile_i), lấy max qua các embedding trong profile, chỉ xét địch còn sống.
2. `geo_i`: nếu `accuracyM` của cả hai ≤ 25 m và có heading thì
   `geo_i = exp(-(Δbearing / σ)^2)` với σ = headingAccuracy + atan(gpsErr / distance), và = 0 nếu
   distance > `maxRangeM` + sai số. Nếu GPS hoặc la bàn kém (trong nhà) thì `geo_i = 1` (trung lập).
3. `fused_i = softmax(reid / T)_i × geo_i`, chuẩn hoá lại.
4. Trúng nếu `top1 ≥ τ` và `top1 − top2 ≥ margin`; ngược lại `ShotRejected(ambiguous)`.
   `T`, `τ`, `margin` nằm trong `constants.ts` và được hiệu chỉnh bằng dữ liệu Phase 0.

## Phase 0 — Nền móng + phòng thử nghiệm re-ID (có cổng quyết định)

1. Scaffold monorepo, tsconfig, ESLint/Prettier, vitest, CI (`typecheck`, `lint`, `test`, `build`).
   Điền lệnh vào CLAUDE.md.
2. `apps/web/src/camera/` — mở camera sau sau một lần chạm, xử lý quyền, dừng track khi rời màn hình.
3. `apps/web/src/vision/` — worker chạy MediaPipe Pose Landmarker (lite, `numPoses: 4`) → bbox và
   keypoint; `zones.ts` tìm người có bbox chứa tâm ngắm và vùng trúng (head/torso/limb); crop người.
4. Ba bộ embedding có thể chuyển đổi, cùng interface `Embedder`:
   a. **OSNet** (re-ID chuyên dụng, ONNX, `onnxruntime-web` WASM/WebGPU);
   b. **MediaPipe Image Embedder** (MobileNetV3, model tổng quát);
   c. **Histogram màu theo vùng cơ thể** (HSV vùng thân/chân lấy theo keypoint; rẻ, ổn định).
   Có thể kết hợp (ghép vector có trọng số).
5. Trang lab `/lab`:
   - **Đăng ký**: lần lượt quét từng người khoảng 8 giây khi họ xoay một vòng → lưu profile cục bộ.
   - **Nhận dạng**: hiện xếp hạng ứng viên, độ tự tin, FPS và độ trễ.
   - **Ghi log**: bấm "đúng là X" để ghi nhãn → xuất JSON.
   - Có chế độ chéo máy: xuất profile từ máy A rồi nhập vào máy B.
6. `tools/analyze-lab.ts` — đọc JSON log, tính độ chính xác top-1 theo khoảng cách/ánh sáng/bộ
   embedding, đề xuất `T`, `τ`, `margin`.
7. Deploy bản lab lên Vercel (chỉ web, chưa cần server). Viết `docs/field-test.md`: 4–8 người,
   khoảng cách 3/8/15 m, nắng/râm/trong nhà, quét và nhận dạng trên hai máy khác nhau.
8. **Cổng quyết định** (ghi kết quả vào ADR 0002):
   - Top-1 ≥ 90% ở ≤ 10 m với 4 địch, và ≥ 10 FPS trên iPhone tầm iPhone 12 và Android tầm trung → giữ fusion làm mặc định.
   - Nếu không đạt → AprilTag thành chế độ mặc định, re-ID chuyển thành phụ trợ.

## Phase 1 — Lõi nhiều người chơi

- `packages/shared/src/schemas.ts`: zod schema cho mọi event trong ontology.
- Server `rooms/`:
  - Tạo phòng với mã 4 ký tự; vào phòng; chia đội tự động, cho đổi đội; giới hạn 4 người mỗi đội.
  - Người tạo phòng sửa `MatchSettings`.
  - `playerToken` lưu trong sessionStorage để vào lại phòng khi mất kết nối (giữ chỗ 30 giây).
- `rules/engine.ts`: state machine `MatchState` (lobby → scanning → countdown → live → ended) và
  `PlayerStatus`; hàm thuần `applyEvent(state, event, now) → {state, outEvents}`.
- Web: màn hình Trang chủ (tạo/vào phòng, nhập tên), Sảnh chờ (danh sách hai đội, sẵn sàng, cài đặt).

## Phase 2 — Quét ngoại hình trong sảnh (`scanning`)

- Quét chéo: server giao cặp "A quét B" để mỗi người được một đồng đội quét (camera sau cần người khác
  cầm). Người được quét xoay một vòng trong khoảng 8 giây, máy quét lấy 12–20 embedding chất lượng tốt
  (đủ người trong khung, không mờ).
- `ProfileSubmitted { subjectId, embeddings, embedderVersion }` → server kiểm tra số chiều, chuẩn hoá,
  `embedderVersion` phải trùng với phòng → người được quét chuyển sang `profiled`.
- Chế độ AprilTag thay bước này bằng gán mã tag cho người chơi.
- Màn hình xin quyền nói rõ: chỉ gửi vector số, không gửi ảnh, xoá khi trận kết thúc.

## Phase 3 — Bắn, fusion, luật tử chiến

- Cảm biến `sensors/`:
  - `geo.ts`: `watchPosition`, gửi `GeoPoseUpdate` mỗi giây.
  - `compass.ts`: dùng `webkitCompassHeading` trên iOS; xin quyền `DeviceOrientationEvent.requestPermission` sau một lần chạm; Android dùng `deviceorientationabsolute`.
- Súng (`constants.ts`), giá trị khởi điểm:

  | Súng | Sát thương | Tốc độ bắn | Băng đạn | Nạp đạn | Tầm | Zoom |
  |---|---|---|---|---|---|---|
  | Súng lục | 25 | 400 ms | 12 | 1,2 s | 15 m | — |
  | Súng trường | 20 | 150 ms | 30 | 2 s | 25 m | — |
  | Súng bắn tỉa | 80 | 1,5 s | 5 | 2,5 s | 40 m | 2× (camera zoom nếu có, không thì zoom số) |

  Hệ số theo vùng trúng: đầu ×2, thân ×1, tay chân ×0,75. HP 100.
- Luật mặc định: 20 mạng hạ hoặc 7 phút, hồi sinh sau 8 giây, không bắn đồng đội.
- Luồng bắn:
  1. Chạm nút bắn.
  2. Lấy kết quả vision của frame gần nhất (≤ 100 ms).
  3. Gửi `ShotClaim`.
  4. Server kiểm tra trạng thái sống, tốc độ bắn, `shotId` trùng, rồi chạy fusion.
  5. Server phát `Hit`, `Kill` hoặc `ShotRejected`.
- HUD: tâm ngắm, máu, đạn, nạp đạn, dấu hiệu trúng, bảng thông báo hạ gục, đồng hồ, tỉ số, la bàn nhỏ.
  Có màn hình chết đếm ngược hồi sinh và bảng kết quả cuối trận.
- Phản hồi: âm thanh tự làm hoặc CC0, rung trên Android, nháy đỏ khi bị trúng.
- Debug overlay (bật bằng `?debug=1`): bbox, ứng viên, điểm fused, FPS.

## Phase 4 — Chế độ AprilTag

- `vision/apriltag.ts` dùng `js-aruco2` (họ tag 36h11) trong worker. Tag nằm trong tâm ngắm → biết thẳng
  người bị bắn; vùng trúng vẫn lấy theo pose.
- Trang `/print` sinh tờ A4 cho mỗi người (tag ngực và tag lưng, cỡ 18 cm) và gán `tagId → playerId` trong sảnh.

## Phase 5 — Hoàn thiện & PWA

- `vite-plugin-pwa`: manifest, service worker cache model và wasm, thêm vào màn hình chính.
- Screen Wake Lock để màn hình không tắt khi chơi; giảm FPS vision khi không ngắm; theo dõi pin và nhiệt.
- Toàn bộ chuỗi tiếng Việt qua `src/i18n/vi.ts`.
- Màn hình cảnh báo an toàn trước trận.
- Logo và giao diện Shot Me tự thiết kế (dùng skill frontend-design nếu đã cài).
- Kiểm tra trên Safari iOS 16.4+ và Chrome Android 10+.

## Phase 6 — Triển khai

- Web → Vercel (`apps/web`, biến môi trường `VITE_SERVER_URL`).
- Server → Render free (`render.yaml`, route health check `/health`).
- Ghi chú về gói Render free:
  - Server ngủ sau 15 phút không có request; lần gọi tiếp theo mất khoảng 1 phút để thức dậy.
  - Cách xử lý: web gọi `/health` ngay khi mở trang và hiện "Đang khởi động máy chủ…".
  - Giới hạn 750 giờ chạy mỗi tháng.
- CORS chỉ cho phép domain web. Viết `docs/deploy.md` hướng dẫn từng bước kết nối Vercel và Render với
  GitHub (người dùng tự bấm).

## Phase 7 — Hiệp đấu, cửa hàng, súng 3D và giao diện mới

Thay luật và bảng súng của Phase 3 (ADR 0007, 0008):

- Trận nhiều hiệp: `buying` → `live` → `round-over`; mạng mỗi hiệp, tiền, súng, giáp, mũ, túi y tế.
- Súng 3D trên tay, giật, ngắm, nạp đạn, hiệu ứng và âm thanh tự tổng hợp.
- Tìm người bằng hai model cộng theo vết, để vẫn thấy người khi điện thoại che mặt hoặc ở xa.
- Thiết kế lại toàn bộ màn hình.
- Còn lại: chơi thử trên điện thoại thật theo `docs/field-test.md`, rồi chỉnh số liệu súng và tiền.

## Phase 8 — Sửa sau lần chơi thử đầu tiên

Theo phản hồi: lag, trượt vẫn trừ máu, bắn chậm, headshot nhầm, giao diện chưa đủ chất (ADR 0009):

- Đạn chỉ trúng cơ thể; vùng đầu không phụ thuộc khuôn mặt; phát bắn xét theo lúc bóp cò.
- AI chạy trong worker và tự khởi động lại; nhịp bắn có đồng hồ riêng.
- Giao diện "camera nhiệt": bảng màu, tranh chính (`tools/key-art`), biểu tượng và slogan mới.
- Còn lại: đo FPS, độ nóng và độ chính xác trên điện thoại thật.

## Phase 9 — Bắn là thấy ngay, thêm súng, nhân vật mới

Theo phản hồi: trễ khi trúng đạn, nhân vật xấu, giao diện chưa ấn tượng, ít súng (ADR 0010):

- Dấu trúng hiện ngay lúc bóp cò; server vẫn quyết định máu.
- 200 máu, chia lại sát thương, 13 khẩu súng.
- Mỗi người đeo một mặt nạ thú suốt trận. Trang chủ có ống ngắm nhiệt kéo được trên tranh.
- Sảnh thành đội hình, làm lại cửa hàng, HUD, màn bị hạ, kết quả hiệp và trận.
- Còn lại: đo độ trễ và cảm giác từng khẩu súng trên điện thoại thật.

## Phase 10 — Ngầu mà đơn giản

Theo phản hồi: hình cũ "rối chứ không ngầu" (ADR 0011):

- Bốn nhân vật mới: đồ liền màu đen, mũ trơn màu đội. Dựng bằng Blender, vải mô phỏng thật.
- Trang chủ có nhân vật 3D xoay được và chọn mũ. Mũ theo người chơi vào phòng, cả đội không trùng.
- Mọi màn hình dùng xám, đen, trắng và hai màu đội; khối phẳng, chữ thật đậm.
- Còn lại: xem trên điện thoại thật, nhất là tốc độ xoay ở trang chủ và độ rõ của HUD ngoài nắng.

## Phase 11 — Ngập màu, chuyển cảnh liền mạch

Theo phản hồi: bản Phase 10 "đơn điệu, không có nhiều ấn tượng" (ADR 0012):

- Màu đội tràn màn hình; vòng nòng súng trắng là chữ O, nút bắn và đường đi giữa các màn.
- Cửa hàng là một kệ súng; màn trận chỉ còn dải máu, chân dung và nút bắn; màn bị hạ giữ hình camera.
- Chuyển động chỉ dùng `transform` và `opacity`; việc nặng làm lúc không ai nhìn.
- Còn lại: đo trên điện thoại thật, nhất là iPhone.

## Phase 12 — Nhận đúng người hơn

Theo câu hỏi "đã detect được ai là ai trong 3v3 chưa" (ADR 0013):

- Nhận người qua quần áo từng phần cơ thể, chỉ lấy màu ở lõi thân; server so từng phần.
- Tên và máu hiện trên đầu người được nhận ra, trước khi bắn (`Identify`); cảnh báo cặp mặc giống nhau (`LookAlike`).
- Khoảng cách đo theo thân, người ngồi không bị coi là ở xa.
- Còn lại: đo bằng người thật theo `docs/field-test.md`; cân nhắc model OSNet nếu số đo thật chưa đạt.

## Việc dọn theo kèm

- Cập nhật `docs/ontology.md`:
  - `ShotClaim` đổi `candidates` thành `targetEmbedding` và `bbox`.
  - Thêm `ScanAssignment`, `TagBinding`, `playerToken`, `embedderVersion`.
  - `AppearanceProfile` chỉ nằm trên server.
- Thêm ADR 0002 (kết quả Phase 0) và ADR 0003 (so khớp re-ID ở server).
- Ghi handoff sau mỗi phase.

## Rủi ro đã biết

- **Model OSNet:** trọng số pretrained thường nằm trên Google Drive hoặc huggingface.co, cả hai không có
  trong danh sách mạng được phép của phiên này. Khi đến bước đó, mình sẽ xin bạn cho phép thêm
  `huggingface.co`, hoặc dùng tạm bộ (b) và (c), vốn lấy được từ storage.googleapis.com.
- **MediaPipe dùng GPU trên Safari iOS chưa được xác nhận:** Phase 0 đo cả hai chế độ GPU và CPU.
- **Máy nóng khi chơi lâu:** giới hạn FPS vision ở mức 15.
- **Mình không thể tự thử trên điện thoại thật:** buổi thử ngoài sân do bạn làm theo `docs/field-test.md`.

## Kiểm chứng

- `pnpm -r typecheck && pnpm -r lint && pnpm -r test && pnpm -r build` chạy trong CI mỗi lần push.
- Unit test (vitest):
  - `fusion.ts`: các trường hợp mơ hồ, GPS kém → điểm geo trung lập, địch ngoài tầm.
  - `geo.ts`: bearing và khoảng cách với toạ độ đã biết.
  - `rules/engine.ts`: các bất biến I1–I7, hồi sinh, điều kiện thắng, `shotId` trùng, vượt tốc độ bắn.
- Test tích hợp: 8 bot `socket.io-client` chạy trọn một trận (bắn giả bằng embedding tổng hợp) cho tới `ended`.
- Playwright (Chromium, `--use-file-for-fake-video-capture` với video mẫu): mở camera, vision chạy,
  HUD hiện, bắn được. Chụp ảnh màn hình ở kích thước iPhone 13 và Pixel 7.
- Thử thật: buổi thử ngoài sân theo `docs/field-test.md` (cổng Phase 0), rồi chơi thử một trận 2v2 trên
  Vercel + Render bằng ít nhất 1 iPhone và 1 Android.
