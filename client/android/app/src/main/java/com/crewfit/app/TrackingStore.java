package com.crewfit.app;

import android.content.Context;
import android.os.SystemClock;
import android.util.AtomicFile;
import com.getcapacitor.JSObject;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;

/** Process-local owner lock plus atomic, private recovery file. No automatic restart. */
final class TrackingStore {
    private static TrackingStore instance;
    static synchronized TrackingStore get(Context context) {
        if (instance == null) instance = new TrackingStore(context.getApplicationContext());
        return instance;
    }
    private final AtomicFile file;
    private JSObject state = idle();
    private String owner = "";
    private final TrackingTimer timer = new TrackingTimer();
    private long lastFixAt = -1;
    private long wallAnchor;
    private long elapsedAnchor;
    private boolean storageFailed;
    private TrackingStore(Context context) {
        file = new AtomicFile(new File(context.getNoBackupFilesDir(), "gps-session.json"));
        if (!file.getBaseFile().exists()) return;
        try {
            JSObject saved = new JSObject(new String(file.readFully(), StandardCharsets.UTF_8));
            owner = saved.getString("ownerId", "");
            state = new JSObject(saved.getJSONObject("state").toString());
            if (active()) {
                if (waiting() && state.optJSONArray("points").length() == 0) {
                    owner = "";
                    state = idle().put("message", "위치 확인이 중단됐어요. 다시 시작해 주세요.");
                } else {
                    state.put("status", "done");
                    state.put("message", "앱이 중단되어 측정을 종료했어요. 복구한 기록을 확인하고 저장해 주세요.");
                }
                persist();
            }
        } catch (Exception exception) { storageFailed = true; }
    }
    private static JSObject idle() {
        return new JSObject().put("status", "idle").put("sessionId", "").put("sport", "running")
            .put("points", new JSONArray()).put("elapsed", 0).put("distance", 0).put("message", "").put("awake", false);
    }
    synchronized void guard(String user) {
        if (user == null || user.trim().isEmpty() || user.length() > 128) throw new IllegalStateException("INVALID_OWNER");
        if (storageFailed) throw new IllegalStateException("STORAGE_ERROR");
        if (!owner.isEmpty() && !owner.equals(user)) throw new IllegalStateException("OWNER_MISMATCH");
    }
    synchronized boolean active() { return "waiting".equals(state.getString("status")) || "running".equals(state.getString("status")); }
    synchronized boolean waiting() { return "waiting".equals(state.getString("status")); }
    synchronized boolean waitingExpired() { return waiting() && timer.preparationExpired(SystemClock.elapsedRealtime()); }
    synchronized String sessionId() { return state.getString("sessionId", ""); }
    synchronized boolean owns(String session) { return session != null && !session.isEmpty() && session.equals(sessionId()); }
    synchronized boolean begin(String user, String session, String sport) {
        guard(user);
        if (session == null || !session.matches("[a-zA-Z0-9-]{16,80}") || !TrackingMath.sport(sport)) throw new IllegalStateException("INVALID_SESSION");
        if (!state.getString("sessionId", "").isEmpty()) {
            if (session.equals(state.getString("sessionId"))) return false;
            throw new IllegalStateException("SESSION_EXISTS");
        }
        owner = user; state = idle();
        lastFixAt = -1;
        elapsedAnchor = SystemClock.elapsedRealtime(); wallAnchor = System.currentTimeMillis();
        timer.prepare(elapsedAnchor);
        state.put("sessionId", session).put("sport", sport)
            .put("status", "waiting").put("message", "현재 위치를 확인하고 있어요.");
        try { persist(); } catch (RuntimeException exception) { state.put("status", "done"); throw exception; }
        return true;
    }
    synchronized JSObject snapshot(String user) {
        return snapshot(user, false);
    }
    synchronized JSObject snapshot(String user, boolean summaryOnly) {
        guard(user); elapsed();
        try {
            if (!summaryOnly) return new JSObject(state.toString());
            return new JSObject(state, new String[]{"status", "sessionId", "sport", "startedAt", "elapsed", "distance", "message", "awake"});
        } catch (Exception exception) { throw new IllegalStateException("STORAGE_ERROR"); }
    }
    synchronized void elapsed() {
        if (!active()) return;
        long now = SystemClock.elapsedRealtime();
        state.put("elapsed", timer.elapsed(now));
        if (waiting()) return;
        if (lastFixAt >= 0 && now - lastFixAt >= 30000) {
            state.put("message", "위치 신호를 기다리고 있어요. 시간은 계속 기록 중이에요.");
        } else if (state.optJSONArray("points").length() > 0) state.put("message", "GPS 수집 중");
    }
    synchronized boolean limitReached() { elapsed(); return state.optLong("elapsed") >= TrackingMath.MAX_MS || state.optJSONArray("points").length() >= TrackingMath.MAX_POINTS; }
    synchronized void accept(android.location.Location location) {
        if (!active() || waitingExpired()) return;
        long now = SystemClock.elapsedRealtime();
        long wallNow = wallAnchor + now - elapsedAnchor;
        long fixElapsed = location.getElapsedRealtimeNanos() / 1000000;
        long fixTime = TrackingMath.fixTime(wallAnchor, elapsedAnchor, now, fixElapsed, waiting());
        double accuracy = location.hasAccuracy() ? location.getAccuracy() : Double.NaN;
        if (!TrackingMath.validFix(location.getLatitude(), location.getLongitude(), fixTime, accuracy, wallNow)) {
            if (waiting() && (!Double.isFinite(accuracy) || accuracy > 50)) {
                state.put("message", "위치가 아직 부정확해요. 창가나 야외에서 확인해 주세요.");
            }
            return;
        }
        // Fresh stationary fixes keep the signal healthy without adding route jitter.
        lastFixAt = Math.max(lastFixAt, Math.min(now, fixElapsed));
        JSONArray points = state.optJSONArray("points");
        JSONArray last = points.optJSONArray(points.length() - 1);
        double[] previous = last == null ? null : new double[]{last.optDouble(0), last.optDouble(1), last.optDouble(2)};
        double delta = TrackingMath.acceptedDistance(location.getLatitude(), location.getLongitude(), fixTime,
            accuracy, previous, state.getString("sport"), wallNow);
        if (delta < 0) { elapsed(); return; }
        if (waiting()) { timer.start(now); state.put("startedAt", wallNow); }
        points.put(new JSONArray(java.util.Arrays.asList(location.getLatitude(), location.getLongitude(), fixTime)));
        state.put("distance", state.optDouble("distance") + delta).put("status", "running").put("message", "GPS 수집 중");
        elapsed(); persist();
    }
    synchronized void checkpoint() { if (active()) { elapsed(); persist(); } }
    synchronized void finish(String message) {
        if (!active()) return;
        elapsed(); timer.reset(); lastFixAt = -1;
        if (waiting() && state.optJSONArray("points").length() == 0) {
            owner = ""; state = idle().put("message", message);
        } else state.put("status", "done").put("message", message);
        persist();
    }
    synchronized void clear(String user, String session) {
        guard(user);
        if (active()) throw new IllegalStateException("SESSION_ACTIVE");
        if (session == null || !session.equals(state.getString("sessionId"))) throw new IllegalStateException("SESSION_MISMATCH");
        file.delete();
        if (file.getBaseFile().exists()) throw new IllegalStateException("STORAGE_ERROR");
        owner = ""; state = idle(); timer.reset(); lastFixAt = -1;
    }
    private void persist() {
        FileOutputStream stream = null;
        try {
            stream = file.startWrite();
            stream.write(new JSObject().put("ownerId", owner).put("state", state).toString().getBytes(StandardCharsets.UTF_8));
            file.finishWrite(stream);
        } catch (Exception exception) {
            if (stream != null) file.failWrite(stream);
            throw new IllegalStateException("STORAGE_ERROR");
        }
    }
}
