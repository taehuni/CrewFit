package com.crewfit.app;

import org.junit.Test;
import static org.junit.Assert.*;

public class TrackingMathTest {
    private final long now = 1700000000000L;
    @Test public void firstFixNeedsFiveSecondFreshnessAndSubsequentFixesAllowTwentySeconds() {
        assertEquals(now - 5000, TrackingMath.fixTime(now, 100000, 100000, 95000, true));
        assertEquals(-1, TrackingMath.fixTime(now, 100000, 100000, 94999, true));
        assertEquals(now - 20000, TrackingMath.fixTime(now, 100000, 100000, 80000, false));
        assertEquals(-1, TrackingMath.fixTime(now, 100000, 100000, 79999, false));
        assertEquals(-1, TrackingMath.fixTime(now, 100000, 100000, 102001, false));
        assertEquals(-1, TrackingMath.fixTime(now, 100000, 100000, -1, false));
    }
    @Test public void locationWallClockDriftCannotRejectFreshFixesOrReverseTheirOrder() {
        // A session anchors epoch time once; location.getTime() and later device clock changes are never used.
        long first = TrackingMath.fixTime(now, 100000, 101000, 100500, true);
        long second = TrackingMath.fixTime(now, 100000, 103000, 102500, false);
        assertEquals(2000, second - first);
        assertTrue(TrackingMath.validFix(37, 127, second, 10, now + 3000));
        assertEquals(0, TrackingMath.acceptedDistance(37, 127, first, 10, null, "running", now + 1000), 0);
        assertEquals(-1, TrackingMath.acceptedDistance(37, 127, first, 10, new double[]{37,127,second}, "running", now + 3000), 0);
    }
    @Test public void rejectsInaccurateStaleAndFutureFixes() {
        assertEquals(-1, TrackingMath.acceptedDistance(37, 127, now, 51, null, "running", now), 0);
        assertEquals(-1, TrackingMath.acceptedDistance(37, 127, now - 20001, 10, null, "running", now), 0);
        assertEquals(-1, TrackingMath.acceptedDistance(37, 127, now + 2001, 10, null, "running", now), 0);
        assertEquals(-1, TrackingMath.acceptedDistance(Double.NaN, 127, now, 10, null, "running", now), 0);
        assertEquals(0, TrackingMath.acceptedDistance(37, 127, now, 50, null, "running", now), 0);
    }
    @Test public void appliesSportSpeedAndJitterFilters() {
        double[] previous = {37, 127, now - 1000};
        assertEquals(-1, TrackingMath.acceptedDistance(37.00001, 127, now, 10, previous, "running", now), 0);
        assertEquals(-1, TrackingMath.acceptedDistance(37.00009, 127, now, 10, previous, "walking", now), 0);
        assertTrue(TrackingMath.acceptedDistance(37.00009, 127, now, 10, previous, "running", now) > 9);
        assertEquals(-1, TrackingMath.acceptedDistance(37.0002, 127, now, 10, previous, "running", now), 0);
        assertTrue(TrackingMath.acceptedDistance(37.0002, 127, now, 10, previous, "cycling", now) > 20);
    }
    @Test public void freshStationaryFixKeepsSignalAliveWithoutAddingJitter() {
        assertTrue(TrackingMath.validFix(37, 127, now, 10, now));
        assertEquals(-1, TrackingMath.acceptedDistance(37, 127, now, 10, new double[]{37,127,now-2000}, "walking", now), 0);
        assertFalse(TrackingMath.validFix(37, 127, now-20001, 10, now));
        assertFalse(TrackingMath.validFix(37, 127, now, 51, now));
        assertFalse(TrackingMath.validFix(37, 127, now, Double.NaN, now));
    }
    @Test public void breaksLongGapsWithoutAddingDistance() {
        assertEquals(0, TrackingMath.acceptedDistance(38, 128, now, 10, new double[]{37,127,now-30001}, "walking", now), 0);
        assertEquals(-1, TrackingMath.acceptedDistance(38, 128, now, 10, new double[]{37,127,now-30000}, "walking", now), 0);
        assertEquals(-1, TrackingMath.acceptedDistance(37,127,now,10,new double[]{37,127,now},"running",now),0);
    }
}
