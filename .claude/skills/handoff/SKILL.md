---
name: handoff
description: Write or resume a session handoff note for the Shot Me project. Use at the end of a work session, before switching to a different task, when context is getting long, or when the user says "handoff", "bàn giao", "ghi lại tiến độ", "tiếp tục từ lần trước" or "resume". Writes docs/handoff/<timestamp>-<slug>.md; in resume mode reads the latest note and restates the next steps.
---

# Handoff

Mục tiêu: phiên sau (người hoặc Claude) đọc 1 file là làm tiếp được, không phải đọc lại cả lịch sử chat.

## Chọn chế độ

- **write** (mặc định): kết thúc phiên, chuyển việc, hoặc người dùng yêu cầu bàn giao.
- **resume**: người dùng nói "tiếp tục", "resume", "lần trước làm tới đâu".

## Chế độ write

1. Thu thập sự thật, không đoán:
   - `git status --short`, `git log --oneline -15`, `git diff --stat` so với lần handoff trước.
   - Kết quả build/test gần nhất (chạy lại nếu rẻ; nếu không chạy, ghi rõ "chưa chạy").
   - Các task đang mở (TaskList nếu có).
2. Tạo file `docs/handoff/$(date -u +%Y-%m-%d-%H%M)-<slug>.md`, `<slug>` là 2–4 từ tiếng Anh, kebab-case.
3. Dùng đúng template dưới đây. Mỗi mục ngắn, cụ thể, có đường dẫn file:dòng khi có thể.
4. Nếu có quyết định kiến trúc mới, tạo/cập nhật ADR trong `docs/decisions/` và link tới.
5. Nếu có thuật ngữ mới, chạy skill `ontology` trước khi kết thúc.
6. Commit file handoff cùng với commit cuối của phiên.

### Template

```markdown
# Handoff: <tiêu đề ngắn>

- Ngày (UTC): <YYYY-MM-DD HH:MM>
- Nhánh: <branch> @ <short sha>
- Giai đoạn: <phase trong kế hoạch, vd. "Phase 0 – Re-ID prototype">

## Đã xong

- <việc> — <file/commit>

## Đang dở

- <việc> — <trạng thái chính xác, chỗ dừng>

## Bước tiếp theo (theo thứ tự)

1. <hành động cụ thể, kiểm chứng được>

## Quyết định & lý do

- <quyết định> — <vì sao> (ADR: docs/decisions/XXXX-...)

## Rủi ro / câu hỏi mở

- <cần người dùng trả lời gì, hoặc điều chưa chắc>

## Trạng thái kiểm chứng

- Build: <pass/fail/chưa chạy> · Test: <pass/fail/chưa chạy> · Thử trên điện thoại thật: <có/chưa>
```

## Chế độ resume

1. Đọc file mới nhất trong `docs/handoff/` (sắp xếp theo tên).
2. Đối chiếu với `git log` từ sau sha trong note; báo nếu có commit mới chưa được ghi.
3. Tóm tắt cho người dùng bằng tiếng Việt trong ≤ 8 dòng: đang ở giai đoạn nào, bước tiếp theo, câu hỏi mở.
4. Hỏi xác nhận trước khi bắt đầu bước tiếp theo nếu note có câu hỏi mở chưa được trả lời.

## Không làm

- Không chép nguyên lịch sử chat. Không ghi bí mật, token, email, vị trí GPS thật.
- Không đánh dấu "xong" khi test chưa chạy hoặc đang fail.
