package com.crewfit.app;

/** Elapsed-realtime clock: independent of GPS fixes and wall-clock changes. */
final class TrackingTimer {
    static final long PREPARATION_MS = 30000;
    private long prepared = -1;
    private long started = -1;
    void prepare(long now) { prepared = now; started = -1; }
    void start(long now) { started = now; prepared = -1; }
    void reset() { started = -1; prepared = -1; }
    boolean preparationExpired(long now) { return prepared >= 0 && now - prepared >= PREPARATION_MS; }
    long elapsed(long now) {
        return started < 0 ? 0 : Math.min(TrackingMath.MAX_MS, Math.max(0, now - started));
    }
}
