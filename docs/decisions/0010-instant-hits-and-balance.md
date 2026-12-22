# ADR 0010 — Báo trúng ngay lúc bóp cò, 200 máu, 13 khẩu súng, mặt nạ

- Trạng thái: **Accepted** (2026-12-22)
- Liên quan: ADR 0001 (server quyết định), ADR 0008 (số liệu cũ, bản này thay), ADR 0009 (thay điểm 4: không còn luôn chờ lần nhìn kế tiếp)

## Bối cảnh

Chơi thử Phase 8: từ lúc bắn tới lúc thấy trừ máu vẫn trễ. Đo với CPU chậm ×4 và mạng 70 ms: người bắn chờ 310 ms, người bị
bắn 270 ms. Thời gian mất ở ba chỗ: chờ AI nhìn lại một lần nữa, tính embedding, rồi đợi server trả lời.

Người chơi cũng muốn 200 máu, sát thương hợp lý hơn, nhiều súng hơn và hình nhân vật đẹp hơn.

## Quyết định

### Độ trễ

1. **Xét phát bắn bằng lần nhìn gần nhất** nếu nó chưa quá `FRESH_LOOK_MS`. Trượt rõ hoặc trúng rõ thì gửi luôn; chỉ phát sát mép
   người mới chờ lần nhìn kế tiếp.
2. **Embedding tính trước** cho người đang ở gần tâm ngắm, không đợi bóp cò.
3. **Điện thoại đoán trước kết quả** (`game/predict.ts`) và hiện dấu trúng ngay. Công thức sát thương nằm ở `packages/shared`
   (`bulletDamage`), server và điện thoại dùng chung. Đây chỉ là hình ảnh: máu, giáp và mạng vẫn do server quyết định. Server
   từ chối thì dấu trúng biến mất và hiện lý do.
4. **Gói `Nudge`** gửi 20 ms sau một phát bắn lẻ. Gói TCP cuối cùng bị mất chỉ được gửi lại sớm khi có gói khác theo sau.
5. **AI chạy nhanh hơn khi đang ngắm hoặc vừa bắn** (`engaged` trong `visionBudget.ts`).

### Cân bằng

6. `MAX_HP = 200`. Mọi súng cần từ 0,5 tới 2 giây để hạ một người đứng yên, bắn vào thân, không giáp. Test "balance" ở server
   giữ điều này. Chỉ súng săn ở sát người và súng bắn tỉa hạ được bằng một phát vào đầu.
7. **13 khẩu**, thêm 7: `machine-pistol`, `pdw`, `auto-shotgun`, `burst-rifle`, `heavy-rifle`, `lmg`, `marksman`. `burst-rifle` bắn ba viên
   mỗi lần bóp cò (`Weapon.burst`).

### Nhân vật

8. **Mỗi người đeo một mặt nạ giấy suốt trận** (`ui/masks.tsx`): hổ, trâu, ưng, rồng, theo thứ tự trong đội. Mặt nạ suy ra từ
   `RoomSnapshot.players`, nên mọi máy khớp nhau mà không cần thêm dữ liệu. Mặt nạ mất màu khi người đó chưa sẵn sàng hoặc bị hạ.
9. **Tranh dựng bằng Blender từ mã nguồn** (`tools/key-art`), không dùng asset của ai. Cách dựng lại ở `tools/key-art/README.md`.

## Kết quả đo

Máy bàn, Edge, CPU chậm ×4, mạng giả lập 70 ms, một ảnh mẫu.

| Từ lúc bóp cò tới lúc        | Trước  | Sau    |
| ---------------------------- | ------ | ------ |
| Người bắn thấy sát thương    | 310 ms | 7 ms   |
| Người bị bắn thấy mình trúng | 270 ms | 113 ms |

Tới máy chủ Render thật, `Nudge` hạ mức p75 của một lượt đi về từ khoảng 330 xuống 155 ms.

## Hệ quả

- Đôi khi dấu trúng hiện rồi biến mất: server loại vì sai hướng, vì không chắc là ai, hoặc người đó vừa bị hạ.
- Mạng di động rớt gói vẫn gây trễ (mức p90 trở lên không đổi). Muốn hết hẳn phải đổi sang UDP (WebRTC) hoặc máy chủ gần hơn.
- Vào hoặc rời đội ở sảnh có thể đổi mặt nạ của người khác. Trong trận thì không.
- **Chưa đo trên điện thoại thật.**
