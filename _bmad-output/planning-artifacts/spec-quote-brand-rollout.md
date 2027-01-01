# Tự bật chọn thương hiệu khi triển khai báo giá

## Mục tiêu

Sau khi triển khai `main`, khách mở trang chi tiết sản phẩm có thể chọn thương hiệu và gửi yêu cầu báo giá theo luồng của PR #7. Bản triển khai tự cập nhật form hiện có trong Payload. App bỏ phụ thuộc vào `QUOTE_REQUEST_FORM_ID` và `QUOTE_VALIDATION_ENABLED` ở cả trang sản phẩm lẫn API nhận báo giá.

Production hiện có một form `Quote Request` với ID `1`, còn thiếu ba trường bên dưới. ID `1` là dữ liệu của production. Mỗi môi trường tự tra ID form theo tiêu đề chính xác `Quote Request`.

## Cập nhật dữ liệu form khi triển khai

Migration chỉ cập nhật cấu hình form trong schema hiện có. Form giữ nguyên ID, thứ tự và cấu hình của các trường đã có, nội dung xác nhận, cấu hình email và lịch sử báo giá. Các trường mới là block `text` của Form Builder, dùng bảng `forms_blocks_text` hiện có và giữ nhãn đồng nhất với `quoteFormFields`.

| Tên trường | Nhãn | Bắt buộc |
| --- | --- | --- |
| `productId` | Product ID | Có |
| `brandId` | Brand ID | Tùy chọn |
| `brandName` | Brand Name | Tùy chọn |

Ví dụ, form production ID `1` giữ bảy trường hiện có và được nối thêm ba trường ở cuối. Báo giá mới cho sản phẩm có hãng lưu ID sản phẩm, ID hãng và tên hãng. Với sản phẩm thiếu hãng, bản ghi có `brandName` rỗng và bỏ qua `brandId`. Lịch sử vẫn trỏ về form ID `1`.

1. Đăng ký migration dữ liệu sau migration danh sách thương hiệu. Migration chạy trong luồng `prodMigrations` của Payload khi container production khởi tạo, cùng transaction của migration.
2. Nếu tìm thấy đúng một form `Quote Request`, thêm các trường còn thiếu. Nếu form đã đủ cấu hình tương thích, lần chạy lại giữ nguyên dữ liệu. Nếu có nhiều form cùng tên, trường trùng tên hoặc cấu hình trường xung đột, dừng với lỗi đủ để xác định form hoặc trường cần sửa. Transaction hoàn tác phần ghi của lần chạy lỗi.
3. Với database chưa có form `Quote Request`, migration kết thúc thành công. Luồng seed hiện có tạo form với đủ ba trường. Môi trường production hiện hữu phải có đúng một form trước khi phát hành.
4. Sau migration, đối chiếu lại ID, danh sách trường và cấu hình email. Khi cần quay về phiên bản app cũ, giữ lại các trường bổ sung và kiểm tra app cũ vẫn gửi được báo giá. Giữ nguyên các yêu cầu đã lưu sau khi bật luồng mới.

## Hành vi của app

- Dùng chung một cách tra form phía server theo tiêu đề chính xác `Quote Request`, phát hiện được nhiều kết quả. Trang chi tiết truyền ID đã tra cho form báo giá. API xác thực lại ID theo form hiện tại trước khi lưu. Bỏ bước gọi `/api/forms` từ trình duyệt khi khách gửi.
- Với form hợp lệ, luôn hiển thị bộ chọn nếu sản phẩm có ít nhất một hãng và chọn sẵn hãng đầu tiên. Nếu thiếu hãng, hiện nội dung «Thương hiệu: Đang cập nhật» và cho gửi báo giá với trạng thái «Chưa xác định». Giữ hành vi chọn hãng của PR #7 trên VI/EN và desktop/mobile.
- API yêu cầu `productId` của sản phẩm đã xuất bản. Nếu sản phẩm có hãng, API yêu cầu `brandId` thuộc danh sách hãng của sản phẩm. Nếu sản phẩm thiếu hãng, API chấp nhận yêu cầu không chọn hãng. Server dùng tên sản phẩm, SKU và tên hãng từ dữ liệu đã xác minh. Với sản phẩm thiếu SKU, báo giá vẫn gửi được. Yêu cầu thiếu `productId` từ trang mở trước đợt deploy có thể bị từ chối.
- Nếu form bị thiếu, bị đổi tên hoặc có nhiều kết quả trong lúc app chạy, báo giá hiển thị trạng thái tạm không khả dụng bằng đúng locale. Trang sản phẩm vẫn tải. API xử lý yêu cầu gửi vào form có tiêu đề `Quote Request` hoặc mang `productId` hay `brandId` theo luồng báo giá và từ chối nếu ID form đích không khớp. Form `Contact` tiếp tục nhận yêu cầu theo luồng hiện tại.

## Tiêu chí nghiệm thu

1. Khi cả hai biến đều vắng mặt, chạy quy trình triển khai với database có một form `Quote Request` kiểu cũ. App khởi động, form giữ nguyên ID và có đủ ba trường. Chạy lại phần nâng cấp không sinh trường trùng. Đối chiếu lịch sử, cấu hình email và form `Contact` trước và sau.
2. Với database trống, migration hoàn tất và seed tạo form đầy đủ. Với fixture có hai form `Quote Request` hoặc trường xung đột, migration báo lỗi và dữ liệu giữ nguyên.
3. Trên trang chi tiết VI/EN, sản phẩm một hãng vẫn có nút chọn và chọn sẵn. Với sản phẩm nhiều hãng, đổi hãng rồi gửi báo giá và đối chiếu ID cùng tên hãng đã lưu. Với sản phẩm thiếu hãng hoặc SKU, gửi thành công và đối chiếu dữ liệu đã lưu.
4. Gửi báo giá thiếu `productId`, có hãng ngoài danh sách hoặc thiếu hãng khi sản phẩm có hãng. API trả lỗi và không tạo bản ghi. Kiểm tra riêng một yêu cầu qua form `Contact` vẫn gửi được. Kiểm tra quay lại bản app cũ trên database đã bổ sung trường bằng một yêu cầu theo định dạng cũ.
5. Sau deploy production, mở một trang có hãng và xác nhận UI mới xuất hiện. Gửi một báo giá thử có hãng trong đợt nghiệm thu, đối chiếu bản ghi CMS và kiểm tra email nếu form đã cấu hình gửi.

[Ticket Trello](https://trello.com/c/5Jzs6VVo) · [PR #7](https://github.com/tant/vies-web/pull/7) · [PR #8](https://github.com/tant/vies-web/pull/8) · [Hướng dẫn triển khai](https://github.com/tant/vies-web/blob/main/DEPLOYMENT.md)
