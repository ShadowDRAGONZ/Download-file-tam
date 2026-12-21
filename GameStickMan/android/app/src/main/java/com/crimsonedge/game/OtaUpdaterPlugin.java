package com.crimsonedge.game;

import android.content.Context;
import android.content.SharedPreferences;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Pattern;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

/**
 * CRIMSON EDGE — Hardened Native OTA Self-Extractor Plugin (web-security-defender)
 * Controls:
 *  - Exact HTTPS host allowlist (https://crimson-edge.pages.dev/ only, redirects disabled)
 *  - Strict semver + 64-hex SHA-256 verification (constant-time MessageDigest.isEqual)
 *  - Zip-Slip canonical path traversal protection + Zip-Bomb entry/size caps
 *  - Atomic activation via Capacitor Bridge.setServerBasePath + old bundle cleanup
 */
@CapacitorPlugin(name = "OtaUpdater")
public class OtaUpdaterPlugin extends Plugin {
    public static final String PREFS_NAME = "crimson_ota";
    public static final String KEY_ACTIVE_PATH = "active_bundle_path";
    public static final String KEY_ACTIVE_VERSION = "active_version";

    private static final String TRUSTED_PREFIX = "https://crimson-edge.pages.dev/";
    private static final Pattern SEMVER_RE = Pattern.compile("^[0-9]+\\.[0-9]+\\.[0-9]+(-[0-9A-Za-z.-]+)?$");
    private static final Pattern SHA256_RE = Pattern.compile("^[a-f0-9]{64}$");
    private static final long MAX_ZIP_BYTES = 25L * 1024L * 1024L;
    private static final long MAX_UNZIPPED_BYTES = 50L * 1024L * 1024L;
    private static final int MAX_ZIP_ENTRIES = 250;

    private final ExecutorService executor = Executors.newSingleThreadExecutor();

    private void emitProgress(String stage, int percent, String message) {
        JSObject data = new JSObject();
        data.put("stage", stage);
        data.put("percent", Math.max(0, Math.min(100, percent)));
        data.put("message", message);
        notifyListeners("otaProgress", data);
    }

    @PluginMethod
    public void getCurrentVersion(PluginCall call) {
        SharedPreferences prefs = getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String ver = prefs.getString(KEY_ACTIVE_VERSION, "1.2.1");
        JSObject ret = new JSObject();
        ret.put("version", ver);
        call.resolve(ret);
    }

    @PluginMethod
    public void downloadAndApply(PluginCall call) {
        String urlStr = call.getString("url", "");
        String expectedSha = call.getString("sha256", "").toLowerCase();
        String version = call.getString("version", "");

        if (urlStr == null || !urlStr.startsWith(TRUSTED_PREFIX) || !urlStr.endsWith(".zip")) {
            call.reject("Nguồn cập nhật không hợp lệ (chỉ chấp nhận HTTPS chính chủ).");
            return;
        }
        if (!SHA256_RE.matcher(expectedSha).matches()) {
            call.reject("Mã kiểm tra SHA-256 không hợp lệ.");
            return;
        }
        if (!SEMVER_RE.matcher(version).matches()) {
            call.reject("Định dạng phiên bản không hợp lệ.");
            return;
        }

        executor.execute(() -> {
            File zipFile = null;
            File extractDir = null;
            try {
                File otaRoot = new File(getContext().getFilesDir(), "ota_bundles");
                if (!otaRoot.exists()) otaRoot.mkdirs();

                String safeFolder = "v_" + version.replaceAll("[^0-9A-Za-z._-]", "_") + "_" + System.currentTimeMillis();
                zipFile = new File(otaRoot, safeFolder + ".zip");
                extractDir = new File(otaRoot, safeFolder);

                // 1. Download over HTTPS (redirects disabled to prevent SSRF/host hijack)
                emitProgress("downloading", 8, "Đang tải gói cập nhật...");
                HttpURLConnection conn = (HttpURLConnection) new URL(urlStr).openConnection();
                conn.setInstanceFollowRedirects(false);
                conn.setConnectTimeout(15000);
                conn.setReadTimeout(30000);
                conn.setRequestMethod("GET");

                int code = conn.getResponseCode();
                if (code != 200) {
                    throw new IllegalStateException("Máy chủ trả mã lỗi HTTP " + code);
                }
                long totalLen = conn.getContentLengthLong();
                if (totalLen > MAX_ZIP_BYTES) {
                    throw new IllegalStateException("Gói cập nhật vượt giới hạn dung lượng an toàn.");
                }

                MessageDigest digest = MessageDigest.getInstance("SHA-256");
                long downloaded = 0;
                int lastPct = 8;
                try (
                    InputStream in = new BufferedInputStream(conn.getInputStream());
                    FileOutputStream out = new FileOutputStream(zipFile)
                ) {
                    byte[] buf = new byte[8192];
                    int read;
                    while ((read = in.read(buf)) != -1) {
                        downloaded += read;
                        if (downloaded > MAX_ZIP_BYTES) {
                            throw new IllegalStateException("Dung lượng tải vượt ngưỡng 25MB.");
                        }
                        digest.update(buf, 0, read);
                        out.write(buf, 0, read);
                        if (totalLen > 0) {
                            int pct = 8 + (int) ((downloaded * 52L) / totalLen);
                            if (pct - lastPct >= 4) {
                                lastPct = pct;
                                emitProgress("downloading", pct, "Đang tải gói cập nhật (" + pct + "%)...");
                            }
                        }
                    }
                } finally {
                    conn.disconnect();
                }

                // 2. Constant-time SHA-256 integrity verification
                emitProgress("verifying", 65, "Đang kiểm tra toàn vẹn SHA-256...");
                byte[] actualHash = digest.digest();
                byte[] expectedHash = hexToBytes(expectedSha);
                if (!MessageDigest.isEqual(actualHash, expectedHash)) {
                    throw new SecurityException("Xác thực SHA-256 thất bại! Gói cập nhật bị lỗi hoặc giả mạo.");
                }

                // 3. Zip-Slip & Zip-Bomb protected extraction
                emitProgress("extracting", 75, "Đang tự giải nén gói cập nhật...");
                if (!extractDir.mkdirs() && !extractDir.isDirectory()) {
                    throw new IllegalStateException("Không thể tạo thư mục giải nén.");
                }
                String canonicalDest = extractDir.getCanonicalPath() + File.separator;
                long totalExtracted = 0;
                int entryCount = 0;

                try (ZipInputStream zis = new ZipInputStream(new BufferedInputStream(new FileInputStream(zipFile)))) {
                    ZipEntry entry;
                    byte[] buf = new byte[8192];
                    while ((entry = zis.getNextEntry()) != null) {
                        entryCount++;
                        if (entryCount > MAX_ZIP_ENTRIES) {
                            throw new SecurityException("Quá số lượng file cho phép trong gói ZIP.");
                        }
                        File outFile = new File(extractDir, entry.getName());
                        String canonicalOut = outFile.getCanonicalPath();
                        if (!canonicalOut.startsWith(canonicalDest)) {
                            throw new SecurityException("Phát hiện Zip-Slip path traversal: " + entry.getName());
                        }
                        if (entry.isDirectory()) {
                            outFile.mkdirs();
                        } else {
                            File parent = outFile.getParentFile();
                            if (parent != null && !parent.exists()) parent.mkdirs();
                            try (BufferedOutputStream bos = new BufferedOutputStream(new FileOutputStream(outFile))) {
                                int len;
                                while ((len = zis.read(buf)) > 0) {
                                    totalExtracted += len;
                                    if (totalExtracted > MAX_UNZIPPED_BYTES) {
                                        throw new SecurityException("Dung lượng giải nén vượt giới hạn an toàn.");
                                    }
                                    bos.write(buf, 0, len);
                                }
                            }
                        }
                        zis.closeEntry();
                    }
                }

                File indexFile = new File(extractDir, "index.html");
                if (!indexFile.isFile()) {
                    throw new IllegalStateException("Gói cập nhật thiếu index.html.");
                }

                // Clean up ZIP archive immediately
                if (zipFile.exists()) zipFile.delete();

                // 4. Persist active bundle & switch Capacitor WebView immediately
                emitProgress("applying", 95, "Đang áp dụng bản cập nhật v" + version + "...");
                final String finalPath = extractDir.getCanonicalPath();
                SharedPreferences prefs = getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
                prefs.edit()
                    .putString(KEY_ACTIVE_PATH, finalPath)
                    .putString(KEY_ACTIVE_VERSION, version)
                    .apply();

                cleanupOldBundles(otaRoot, extractDir.getName());

                getActivity().runOnUiThread(() -> {
                    try {
                        getBridge().setServerBasePath(finalPath);
                        JSObject ret = new JSObject();
                        ret.put("applied", true);
                        ret.put("version", version);
                        call.resolve(ret);
                    } catch (Exception uiErr) {
                        call.reject("Không thể khởi động lại bản mới: " + uiErr.getMessage());
                    }
                });
            } catch (Exception ex) {
                if (zipFile != null && zipFile.exists()) zipFile.delete();
                if (extractDir != null && extractDir.exists()) deleteRecursive(extractDir);
                emitProgress("error", 0, "Cập nhật thất bại.");
                call.reject(ex.getMessage() != null ? ex.getMessage() : "Lỗi cập nhật OTA.");
            }
        });
    }

    private static byte[] hexToBytes(String hex) {
        int len = hex.length();
        byte[] out = new byte[len / 2];
        for (int i = 0; i < len; i += 2) {
            out[i / 2] = (byte) ((Character.digit(hex.charAt(i), 16) << 4)
                + Character.digit(hex.charAt(i + 1), 16));
        }
        return out;
    }

    private static void cleanupOldBundles(File root, String keepName) {
        File[] children = root.listFiles();
        if (children == null) return;
        for (File child : children) {
            if (!child.getName().equals(keepName)) {
                deleteRecursive(child);
            }
        }
    }

    private static void deleteRecursive(File target) {
        if (target.isDirectory()) {
            File[] files = target.listFiles();
            if (files != null) {
                for (File f : files) deleteRecursive(f);
            }
        }
        target.delete();
    }
}
