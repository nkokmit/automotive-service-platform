package com.example.booking_service.controller;

import com.example.booking_service.common.ApiResponse;
import com.example.booking_service.exception.ApiException;
import com.example.booking_service.exception.ErrorCode;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.Resource;
import org.springframework.core.io.UrlResource;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.Base64;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;

@RestController
@RequestMapping("/api/bookings/damage-images")
public class BookingDamageImageController {

    private static final int MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10MB
    private static final Pattern SAFE_FILENAME = Pattern.compile("^[a-f0-9-]{36}\\.(jpg|jpeg|png|webp)$");

    private final Path uploadDir;

    public BookingDamageImageController(
            @Value("${app.booking.damage-images-dir:/app/uploads/booking-damages}") String dir
    ) {
        this.uploadDir = Path.of(dir).toAbsolutePath().normalize();
    }

    public record UploadDamageImageRequest(@NotBlank String imageBase64) {
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("isAuthenticated()")
    public ApiResponse<Map<String, String>> uploadDamageImage(
            @Valid @RequestBody UploadDamageImageRequest request
    ) {
        String raw = request.imageBase64().trim();
        String ext = "jpg";
        if (raw.startsWith("data:")) {
            int commaIdx = raw.indexOf(',');
            if (commaIdx < 0) {
                throw new ApiException(ErrorCode.INVALID_REQUEST, "Dữ liệu ảnh base64 không hợp lệ");
            }
            String meta = raw.substring(0, commaIdx).toLowerCase();
            if (meta.contains("image/png")) {
                ext = "png";
            } else if (meta.contains("image/webp")) {
                ext = "webp";
            }
            raw = raw.substring(commaIdx + 1).trim();
        }

        byte[] bytes;
        try {
            bytes = Base64.getDecoder().decode(raw);
        } catch (IllegalArgumentException ex) {
            throw new ApiException(ErrorCode.INVALID_REQUEST, "Không thể giải mã ảnh base64");
        }

        if (bytes.length < 32 || bytes.length > MAX_IMAGE_BYTES) {
            throw new ApiException(ErrorCode.INVALID_REQUEST, "Kích thước ảnh phải từ 32B đến 10MB");
        }

        // Phát hiện lại định dạng thực từ magic bytes
        if (bytes[0] == (byte) 0x89 && bytes[1] == (byte) 0x50 && bytes[2] == (byte) 0x4E && bytes[3] == (byte) 0x47) {
            ext = "png";
        } else if (bytes[0] == (byte) 0xFF && bytes[1] == (byte) 0xD8) {
            ext = "jpg";
        } else if (bytes.length >= 12 && bytes[0] == 'R' && bytes[1] == 'I' && bytes[2] == 'F' && bytes[3] == 'F'
                && bytes[8] == 'W' && bytes[9] == 'E' && bytes[10] == 'B' && bytes[11] == 'P') {
            ext = "webp";
        } else {
            throw new ApiException(ErrorCode.INVALID_REQUEST, "Chỉ hỗ trợ định dạng ảnh JPG, PNG hoặc WEBP");
        }

        String filename = UUID.randomUUID() + "." + ext;
        try {
            Files.createDirectories(uploadDir);
            Path target = uploadDir.resolve(filename).normalize();
            if (!target.startsWith(uploadDir)) {
                throw new ApiException(ErrorCode.INVALID_REQUEST, "Đường dẫn lưu ảnh không hợp lệ");
            }
            Files.write(target, bytes);
        } catch (IOException ex) {
            throw new ApiException(ErrorCode.INVALID_REQUEST, "Không thể lưu file ảnh hư hỏng");
        }

        String url = "/api/bookings/damage-images/" + filename;
        return ApiResponse.success("Tải ảnh hư hỏng thành công", Map.of("url", url));
    }

    @GetMapping("/{filename}")
    @PreAuthorize("permitAll()")
    public ResponseEntity<Resource> getDamageImage(@PathVariable String filename) {
        if (filename == null || !SAFE_FILENAME.matcher(filename).matches()) {
            return ResponseEntity.notFound().build();
        }
        try {
            Path target = uploadDir.resolve(filename).normalize();
            if (!target.startsWith(uploadDir) || !Files.exists(target)) {
                return ResponseEntity.notFound().build();
            }
            Resource resource = new UrlResource(target.toUri());
            MediaType mediaType = MediaType.IMAGE_JPEG;
            if (filename.endsWith(".png")) {
                mediaType = MediaType.IMAGE_PNG;
            } else if (filename.endsWith(".webp")) {
                mediaType = MediaType.parseMediaType("image/webp");
            }
            return ResponseEntity.ok()
                    .contentType(mediaType)
                    .cacheControl(CacheControl.maxAge(Duration.ofDays(7)).cachePublic())
                    .body(resource);
        } catch (IOException ex) {
            return ResponseEntity.notFound().build();
        }
    }
}
