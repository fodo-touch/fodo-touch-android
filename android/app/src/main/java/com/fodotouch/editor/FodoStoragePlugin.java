package com.fodotouch.editor;

import android.Manifest;
import android.app.Activity;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;

import androidx.activity.result.ActivityResult;
import androidx.documentfile.provider.DocumentFile;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.io.InputStream;
import java.io.OutputStream;

/** Penyimpanan hasil ekspor (Download/Fodo Touch atau folder pilihan). Tanpa MANAGE_EXTERNAL_STORAGE. */
@CapacitorPlugin(name = "FodoStorage", permissions = {
        @Permission(alias = "storage", strings = { Manifest.permission.WRITE_EXTERNAL_STORAGE })
})
public class FodoStoragePlugin extends Plugin {

    @PluginMethod
    public void pickExportFolder(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION
                | Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION
                | Intent.FLAG_GRANT_PREFIX_URI_PERMISSION);
        startActivityForResult(call, intent, "onFolderPicked");
    }

    @ActivityCallback
    private void onFolderPicked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        JSObject out = new JSObject();
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            out.put("cancelled", true);
            call.resolve(out);
            return;
        }
        Uri tree = result.getData().getData();
        int flags = Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION;
        try {
            getContext().getContentResolver().takePersistableUriPermission(tree, flags);
        } catch (Exception e) {
            call.reject("Izin folder tidak bisa dipertahankan: " + e.getMessage());
            return;
        }
        DocumentFile dir = DocumentFile.fromTreeUri(getContext(), tree);
        out.put("uri", tree.toString());
        out.put("name", dir != null && dir.getName() != null ? dir.getName() : "Folder pilihan");
        call.resolve(out);
    }

    @PluginMethod
    public void checkFolder(PluginCall call) {
        JSObject out = new JSObject();
        boolean ok = false;
        try {
            Uri tree = Uri.parse(call.getString("uri", ""));
            DocumentFile dir = DocumentFile.fromTreeUri(getContext(), tree);
            boolean persisted = false;
            for (android.content.UriPermission p : getContext().getContentResolver().getPersistedUriPermissions()) {
                if (p.getUri().equals(tree) && p.isWritePermission()) { persisted = true; break; }
            }
            ok = persisted && dir != null && dir.exists() && dir.canWrite();
        } catch (Exception ignored) { /* ok tetap false */ }
        out.put("accessible", ok);
        call.resolve(out);
    }

    @PluginMethod
    public void copyToFolder(PluginCall call) {
        try {
            Uri tree = Uri.parse(call.getString("uri", ""));
            Uri source = Uri.parse(call.getString("sourceUri", ""));
            String filename = call.getString("filename", "export");
            DocumentFile dir = DocumentFile.fromTreeUri(getContext(), tree);
            if (dir == null || !dir.exists() || !dir.canWrite()) { call.reject("FOLDER_UNAVAILABLE"); return; }
            String name = uniqueName(dir, filename);
            // octet-stream: Android tidak mengubah atau membuang ekstensi nama file
            DocumentFile target = dir.createFile("application/octet-stream", name);
            if (target == null) { call.reject("FOLDER_UNAVAILABLE"); return; }
            copy(source, target.getUri());
            JSObject out = new JSObject();
            out.put("name", target.getName());
            call.resolve(out);
        } catch (Exception e) {
            call.reject("Gagal menyalin: " + e.getMessage());
        }
    }

    @PermissionCallback
    private void storagePermissionCallback(PluginCall call) {
        if (getPermissionState("storage") == PermissionState.GRANTED) saveToDownloads(call);
        else call.reject("Izin penyimpanan ditolak");
    }

    @PluginMethod
    public void saveToDownloads(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q && getPermissionState("storage") != PermissionState.GRANTED) {
            requestPermissionForAlias("storage", call, "storagePermissionCallback");
            return;
        }
        try {
            Uri source = Uri.parse(call.getString("sourceUri", ""));
            String filename = call.getString("filename", "export");
            String mime = call.getString("mime", "application/octet-stream");
            String sub = call.getString("subfolder", "Fodo Touch");
            ContentResolver resolver = getContext().getContentResolver();
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
                // Android 9 ke bawah: tulis langsung ke Download/<sub> (butuh WRITE_EXTERNAL_STORAGE di manifest, maxSdkVersion=28)
                java.io.File dir = new java.io.File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), sub);
                if (!dir.exists() && !dir.mkdirs()) { call.reject("FOLDER_UNAVAILABLE"); return; }
                java.io.File out = uniqueFile(dir, filename);
                try (InputStream in = resolver.openInputStream(source); OutputStream os = new java.io.FileOutputStream(out)) { pipe(in, os); }
                JSObject res = new JSObject(); res.put("name", out.getName()); res.put("path", "Download/" + sub + "/" + out.getName());
                call.resolve(res);
                return;
            }
            ContentValues values = new ContentValues();
            values.put(MediaStore.MediaColumns.DISPLAY_NAME, filename);
            values.put(MediaStore.MediaColumns.MIME_TYPE, mime);
            values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/" + sub);
            values.put(MediaStore.MediaColumns.IS_PENDING, 1);
            Uri target = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values); // nama bentrok -> sistem menambah "(1)"
            if (target == null) { call.reject("FOLDER_UNAVAILABLE"); return; }
            try {
                copy(source, target);
                ContentValues done = new ContentValues();
                done.put(MediaStore.MediaColumns.IS_PENDING, 0);
                resolver.update(target, done, null, null);
            } catch (Exception e) {
                resolver.delete(target, null, null);
                throw e;
            }
            try (android.database.Cursor c = resolver.query(target, new String[] { MediaStore.MediaColumns.DISPLAY_NAME }, null, null, null)) {
                if (c != null && c.moveToFirst()) filename = c.getString(0); // nama sebenarnya, mis. "a (1).png"
            }
            JSObject res = new JSObject();
            res.put("name", filename);
            res.put("path", "Download/" + sub + "/" + filename);
            call.resolve(res);
        } catch (Exception e) {
            call.reject("Gagal menyimpan ke Download: " + e.getMessage());
        }
    }

    /* ---------- util ---------- */
    private void copy(Uri from, Uri to) throws Exception {
        ContentResolver r = getContext().getContentResolver();
        try (InputStream in = r.openInputStream(from); OutputStream out = r.openOutputStream(to, "w")) { pipe(in, out); }
    }
    private static void pipe(InputStream in, OutputStream out) throws Exception {
        byte[] buf = new byte[64 * 1024]; int n;
        while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
        out.flush();
    }
    private static String uniqueName(DocumentFile dir, String filename) {
        if (dir.findFile(filename) == null) return filename;
        int dot = filename.lastIndexOf('.');
        String base = dot > 0 ? filename.substring(0, dot) : filename, ext = dot > 0 ? filename.substring(dot) : "";
        for (int i = 2; i < 1000; i++) { String c = base + " (" + i + ")" + ext; if (dir.findFile(c) == null) return c; }
        return base + "-" + System.currentTimeMillis() + ext;
    }
    private static java.io.File uniqueFile(java.io.File dir, String filename) {
        java.io.File f = new java.io.File(dir, filename); if (!f.exists()) return f;
        int dot = filename.lastIndexOf('.');
        String base = dot > 0 ? filename.substring(0, dot) : filename, ext = dot > 0 ? filename.substring(dot) : "";
        for (int i = 2; i < 1000; i++) { f = new java.io.File(dir, base + " (" + i + ")" + ext); if (!f.exists()) return f; }
        return new java.io.File(dir, base + "-" + System.currentTimeMillis() + ext);
    }
}
