package com.crewfit.app;

import android.content.Context;
import android.content.ContextWrapper;
import android.location.Location;
import android.os.SystemClock;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import com.getcapacitor.JSObject;
import java.io.File;
import java.lang.reflect.Constructor;
import java.lang.reflect.Field;
import java.util.UUID;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import static org.junit.Assert.*;

/** Real Android Location/AtomicFile checks using an isolated cache, never the user's GPS store. */
@RunWith(AndroidJUnit4.class)
public class TrackingStoreInstrumentedTest {
    private static final String OWNER = "11111111-1111-4111-8111-111111111111";
    private static final String SESSION = "22222222-2222-4222-8222-222222222222";
    private Context isolated;
    private File directory;
    private TrackingStore store;

    @Before public void setup() throws Exception {
        Context target = InstrumentationRegistry.getInstrumentation().getTargetContext();
        directory = new File(target.getCacheDir(), "gps-store-check-" + UUID.randomUUID());
        assertTrue(directory.mkdir());
        isolated = new ContextWrapper(target) { @Override public File getNoBackupFilesDir() { return directory; } };
        store = freshStore();
    }
    private TrackingStore freshStore() throws Exception {
        Constructor<TrackingStore> constructor = TrackingStore.class.getDeclaredConstructor(Context.class);
        constructor.setAccessible(true);
        return constructor.newInstance(isolated);
    }
    private Location fix(long ageMillis, float accuracy) {
        Location location = new Location("synthetic-unit-test");
        location.setLatitude(0); location.setLongitude(0);
        // A deliberately stale wall-clock timestamp proves monotonic freshness is used instead.
        location.setTime(1);
        location.setElapsedRealtimeNanos(SystemClock.elapsedRealtimeNanos() - ageMillis * 1000000);
        location.setAccuracy(accuracy);
        return location;
    }
    private JSObject snapshot() { return store.snapshot(OWNER); }

    @Test public void firstValidFixStartsClockAndPreparationDoesNotCount() {
        store.begin(OWNER, SESSION, "running");
        SystemClock.sleep(1100);
        assertEquals(0, snapshot().optLong("elapsed"));
        assertFalse(snapshot().has("startedAt"));
        store.accept(fix(0, 80));
        assertEquals("waiting", snapshot().getString("status"));
        store.accept(fix(0, 10));
        assertEquals("running", snapshot().getString("status"));
        assertEquals(1, snapshot().optJSONArray("points").length());
        assertTrue(snapshot().optLong("elapsed") < 1000);
        SystemClock.sleep(1100);
        assertTrue(snapshot().optLong("elapsed") >= 1000);
    }
    @Test public void staleFixCannotStartAndDuplicateCannotAddDistance() {
        store.begin(OWNER, SESSION, "running");
        store.accept(fix(6000, 10));
        assertEquals("waiting", snapshot().getString("status"));
        Location fresh = fix(0, 10);
        store.accept(fresh); store.accept(fresh);
        assertEquals(1, snapshot().optJSONArray("points").length());
        assertEquals(0, snapshot().optDouble("distance"), 0);
    }
    @Test public void cancelledPreparationLeavesNoResultAndAllowsRetry() {
        store.begin(OWNER, SESSION, "walking");
        store.finish("cancelled");
        assertEquals("idle", snapshot().getString("status"));
        assertEquals(0, snapshot().optJSONArray("points").length());
        assertFalse(snapshot().has("startedAt"));
        assertFalse(store.owns(SESSION));
        assertTrue(store.begin("another-synthetic-owner", UUID.randomUUID().toString(), "walking"));
    }
    @Test public void expiredPreparationRejectsLateFixAndReturnsIdle() throws Exception {
        store.begin(OWNER, SESSION, "running");
        Field field = TrackingStore.class.getDeclaredField("timer"); field.setAccessible(true);
        ((TrackingTimer) field.get(store)).prepare(SystemClock.elapsedRealtime() - 30000);
        assertTrue(store.waitingExpired());
        store.accept(fix(0, 10));
        assertEquals("waiting", snapshot().getString("status"));
        assertEquals(0, snapshot().optLong("elapsed"));
        store.finish("retry");
        assertEquals("idle", snapshot().getString("status"));
        assertEquals("retry", snapshot().getString("message"));
    }
    @Test public void interruptedPreparationRecoversToIdleButRealFixIsPreserved() throws Exception {
        store.begin(OWNER, SESSION, "running");
        store = freshStore();
        assertEquals("idle", snapshot().getString("status"));
        store.begin(OWNER, UUID.randomUUID().toString(), "running");
        store.accept(fix(0, 10));
        store = freshStore();
        assertEquals("done", snapshot().getString("status"));
        assertEquals(1, snapshot().optJSONArray("points").length());
        try { store.snapshot("another-synthetic-owner"); fail("owner boundary"); }
        catch (IllegalStateException expected) { assertEquals("OWNER_MISMATCH", expected.getMessage()); }
    }
    @Test public void duplicateDeliveryCannotRefreshSignalAge() throws Exception {
        store.begin(OWNER, SESSION, "running");
        Location first = fix(0, 10);
        store.accept(first);
        Field field = TrackingStore.class.getDeclaredField("lastFixAt"); field.setAccessible(true);
        long before = field.getLong(store);
        SystemClock.sleep(20);
        store.accept(first);
        assertEquals(before, field.getLong(store));
    }
    @After public void teardown() {
        // Only this test's UUID-named cache folder; never TrackingStore.get() or the production no-backup folder.
        if (directory != null) {
            File[] files = directory.listFiles();
            if (files != null) for (File file : files) assertTrue(file.delete());
            assertTrue(directory.delete());
        }
    }
}
