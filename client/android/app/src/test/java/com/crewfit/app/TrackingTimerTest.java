package com.crewfit.app;

import org.junit.Test;
import static org.junit.Assert.*;

public class TrackingTimerTest {
    @Test public void startsOnlyAfterFirstValidFixAndExcludesPreparationTime() {
        TrackingTimer timer = new TrackingTimer();
        timer.prepare(1000);
        assertEquals(0, timer.elapsed(25000));
        assertFalse(timer.preparationExpired(30999));
        timer.start(25000);
        assertEquals(1000, timer.elapsed(26000));
        assertFalse(timer.preparationExpired(99999));
    }
    @Test public void preparationTimesOutWithoutCreatingExerciseDuration() {
        TrackingTimer timer = new TrackingTimer();
        timer.prepare(1000);
        assertFalse(timer.preparationExpired(30999));
        assertTrue(timer.preparationExpired(31000));
        assertEquals(0, timer.elapsed(60000));
        timer.reset();
        assertFalse(timer.preparationExpired(90000));
        timer.prepare(100000);
        assertFalse(timer.preparationExpired(100001));
    }
    @Test public void afterStartAdvancesWithoutAnyIntermediateFixOrTick() {
        TrackingTimer timer = new TrackingTimer();
        timer.start(1000);
        assertEquals(1000, timer.elapsed(2000));
        assertEquals(60000, timer.elapsed(61000));
        assertEquals(3600000, timer.elapsed(3601000));
    }
    @Test public void capsRunningSessionsAtSixHours() {
        TrackingTimer timer = new TrackingTimer();
        timer.start(1000);
        assertEquals(TrackingMath.MAX_MS, timer.elapsed(TrackingMath.MAX_MS + 1001));
    }
    @Test public void resetAndNewSessionCannotReusePreviousElapsedTime() {
        TrackingTimer timer = new TrackingTimer();
        assertEquals(0, timer.elapsed(1000));
        timer.start(1000);
        assertEquals(5000, timer.elapsed(6000));
        timer.reset();
        assertEquals(0, timer.elapsed(9000));
        timer.start(10000);
        assertEquals(1000, timer.elapsed(11000));
        assertEquals(0, timer.elapsed(9999));
    }
}
