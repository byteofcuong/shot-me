# Shot Me — AR team deathmatch on real phones

Webapp (PWA) chạy trên Safari iOS và Chrome Android. Người chơi giơ camera sau,
ngắm vào người thật và "bắn". Hai đội, đấu theo hiệp: mỗi hiệp có số mạng, trước hiệp mua súng và giáp (ADR 0008).

## Phương pháp nhận diện trúng đạn (ĐÃ CHỐT, xem docs/decisions/0001-hit-detection-fusion.md)

Kết hợp 3 lớp, theo thứ tự:

1. **Person detection + pose** (MediaPipe Tasks Vision, hai model + theo vết, xem ADR 0007): có người thật trong tâm ngắm không, trúng vùng nào (head/torso/limb).
2. **Appearance re-ID**: so ngoại hình người trong tâm ngắm với hồ sơ ngoại hình (AppearanceProfile) đã quét ở sảnh chờ → xếp hạng ứng viên.
3. **GeoPose gate** (GPS + la bàn): server loại ứng viên sai hướng/quá xa, đồng thời là lớp chống gian lận.
   Chế độ tuỳ chọn: **AprilTag** cho nhóm muốn chính xác tuyệt đối.

## Thuật ngữ

Mọi tên entity, event, state PHẢI khớp `docs/ontology.md`. Thêm khái niệm mới → cập nhật ontology trước
(dùng skill `ontology`). Không tự đặt tên đồng nghĩa (vd. đã có `Hit` thì không tạo `Damage Event`).

## Kiến trúc (monorepo pnpm)

- `apps/web` — Vite + TypeScript, camera, vision pipeline, HUD, PWA.
- `apps/server` — Node.js + Socket.IO, server có thẩm quyền (authoritative) cho phòng, máu, điểm, hồi sinh.
- `packages/shared` — kiểu dữ liệu và schema message (zod) dùng chung client/server.

## Lệnh

```bash
pnpm install            # cài phụ thuộc (Node >= 22, pnpm 10)
pnpm dev:web            # Vite dev server (http://localhost:5173, --host để thử trên điện thoại cùng mạng)
pnpm dev:server         # server Socket.IO (http://localhost:3001, /health)
pnpm check              # typecheck + lint + test + build — chạy trước mỗi commit
pnpm --filter @shot-me/shared test   # test một package
```

Kế hoạch đầy đủ theo phase: `docs/plan.md`.

## Quy tắc bắt buộc

- **Quyền riêng tư:** khung hình camera và ảnh người KHÔNG BAO GIỜ rời khỏi máy. Chỉ gửi vector embedding
  (đã chuẩn hoá) và kết quả suy luận. Không log embedding ra console ở production.
- **Server có thẩm quyền:** client chỉ gửi `ShotClaim`; server mới quyết định `Hit`, trừ máu, tính `Kill`.
- **Bản quyền:** không dùng tên, nhân vật, hình, âm thanh, UI của Free Fire hay game thương mại nào.
  Thương hiệu, asset tự làm hoặc có license rõ ràng.
- **An toàn:** game hiển thị cảnh báo chơi ở bãi trống, không chơi gần đường xe.
- **Tương thích iOS:** mọi API trình duyệt mới phải kiểm tra hỗ trợ trên Safari iOS (Vibration, Fullscreen,
  WebGPU, DeviceOrientation cần xin quyền). Luôn có fallback.
- **Hiệu năng:** mục tiêu ≥ 15 FPS vision trên máy tầm trung; không chạy model nặng trên main thread khi tránh được.
- **Ngôn ngữ:** code, tên biến, commit message bằng tiếng Anh; chuỗi UI tiếng Việt qua file i18n, không hard-code.
- **Test:** logic game ở server (luật, máu, hồi sinh, fusion scoring) phải có unit test. Không skip test để qua CI.

## Làm việc giữa các phiên

- Đầu phiên: hook SessionStart in handoff mới nhất. Đọc nó trước khi làm.
- Cuối phiên hoặc khi chuyển việc: chạy skill `handoff` để ghi `docs/handoff/`.
- Quyết định kiến trúc quan trọng → ghi ADR trong `docs/decisions/`.

## Git

Nhánh phát triển: `claude/tender-hopper-4dga7i`. Commit nhỏ, mô tả rõ. Không force-push.
`main` là nhánh deploy (Render + Vercel tự deploy khi `main` đổi). Người dùng cho phép tạo, push và merge vào
`main` bất cứ lúc nào; chạy `pnpm check` trước, vẫn không force-push. Hướng dẫn deploy: `docs/deploy.md`.
