package com.crewfit.app;

import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.location.*;
import android.os.*;
import androidx.core.app.NotificationCompat;
import androidx.core.location.LocationManagerCompat;
import com.google.android.gms.common.ConnectionResult;
import com.google.android.gms.common.GoogleApiAvailability;
import com.google.android.gms.location.CurrentLocationRequest;
import com.google.android.gms.location.FusedLocationProviderClient;
import com.google.android.gms.location.Granularity;
import com.google.android.gms.location.LocationCallback;
import com.google.android.gms.location.LocationRequest;
import com.google.android.gms.location.LocationResult;
import com.google.android.gms.location.LocationServices;
import com.google.android.gms.location.Priority;
import com.google.android.gms.tasks.CancellationTokenSource;
import java.util.concurrent.Executor;

/** User-started location foreground service; never restarted after process death. */
public final class TrackingService extends Service {
    static final String STOP = "com.crewfit.app.TRACKING_STOP";
    private static final String CHANNEL = "crewfit_tracking";
    private static final int NOTIFICATION = 4201;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Executor mainExecutor = command -> handler.post(command);
    private LocationManager locations;
    private TrackingStore store;
    private boolean collecting;
    private String sessionId;
    private long generation;
    private FusedLocationProviderClient fused;
    private LocationCallback fusedCallback;
    private CancellationTokenSource oneShot;
    private LocationListener gpsListener;
    private long checkpointAt;

    private final Runnable heartbeat = new Runnable() {
        @Override public void run() {
            if (!collecting) return;
            if (!store.owns(sessionId)) { cleanup(); stopSelf(); return; }
            try {
                if (!precise()) { finish("정확한 위치 권한이 해제되어 측정을 종료했어요."); return; }
                if (!locationEnabled()) { finish("기기의 위치 기능을 켠 뒤 다시 시작해 주세요."); return; }
                if (!store.active()) { finish("측정을 종료했어요. 기록을 저장해 주세요."); return; }
                if (store.waitingExpired()) { finish("현재 위치를 찾지 못했어요. 건물 밖에서 다시 시작해 주세요."); return; }
                if (store.limitReached()) { finish("6시간 또는 경로 수집 한도에 도달해 종료했어요."); return; }
                long now = SystemClock.elapsedRealtime();
                if (now - checkpointAt >= 5000) { store.checkpoint(); checkpointAt = now; }
            } catch (RuntimeException exception) { finish("기기에 기록을 보관하지 못해 측정을 종료했어요."); return; }
            handler.postDelayed(this, store.waiting() ? 1000 : 5000);
        }
    };

    @Override public void onCreate() {
        super.onCreate();
        store = TrackingStore.get(this);
        locations = (LocationManager) getSystemService(LOCATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel channel = new NotificationChannel(CHANNEL, "GPS 운동 측정", NotificationManager.IMPORTANCE_LOW);
            channel.setDescription("화면이 꺼져 있어도 사용자가 시작한 운동 위치를 수집합니다.");
            getSystemService(NotificationManager.class).createNotificationChannel(channel);
        }
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && !store.owns(intent.getStringExtra("sessionId"))) {
            if (!collecting) stopSelf();
            return START_NOT_STICKY;
        }
        if (intent == null || STOP.equals(intent.getAction()) || !store.active()) {
            if (sessionId == null && intent != null) sessionId = intent.getStringExtra("sessionId");
            finish(store.waiting() ? "위치 확인을 취소했어요." : "측정을 종료했어요. 기록을 저장해 주세요.");
            return START_NOT_STICKY;
        }
        if (collecting && store.owns(sessionId)) return START_NOT_STICKY;
        cleanup();
        sessionId = intent.getStringExtra("sessionId");
        try {
            Notification notification = notification();
            if (Build.VERSION.SDK_INT >= 29) startForeground(NOTIFICATION, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION);
            else startForeground(NOTIFICATION, notification);
            if (!precise()) { finish("정확한 위치 권한을 허용한 뒤 다시 시작해 주세요."); return START_NOT_STICKY; }
            if (!locationEnabled()) { finish("기기의 위치 기능을 켠 뒤 다시 시작해 주세요."); return START_NOT_STICKY; }
            collecting = true;
            checkpointAt = SystemClock.elapsedRealtime();
            long token = generation;
            String session = sessionId;
            if (GoogleApiAvailability.getInstance().isGooglePlayServicesAvailable(this) == ConnectionResult.SUCCESS) {
                startFused(token, session);
            } else startGpsFallback(token, session);
            if (collecting) handler.post(heartbeat);
        } catch (RuntimeException exception) {
            if (collecting) {
                startGpsFallback(generation, sessionId);
                if (collecting) { handler.removeCallbacks(heartbeat); handler.post(heartbeat); }
            }
            else finish("위치 측정을 시작하지 못했어요. 정확한 위치 권한과 기기 설정을 확인해 주세요.");
        }
        return START_NOT_STICKY;
    }

    private boolean precise() { return checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED; }
    private boolean locationEnabled() { return locations != null && LocationManagerCompat.isLocationEnabled(locations); }
    private boolean current(long token, String session) {
        return collecting && token == generation && session != null && session.equals(sessionId) && store.owns(session) && store.active();
    }

    private void startFused(long token, String session) {
        if (!current(token, session)) return;
        try {
            final FusedLocationProviderClient client = LocationServices.getFusedLocationProviderClient(this);
            final LocationCallback callback = new LocationCallback() {
                @Override public void onLocationResult(LocationResult result) {
                    if (!current(token, session)) return;
                    if (result == null || result.getLocations().isEmpty()) { startGpsFallback(token, session); return; }
                    for (Location location : result.getLocations()) accept(location, token, session);
                }
            };
            fused = client; fusedCallback = callback;
            LocationRequest request = new LocationRequest.Builder(Priority.PRIORITY_HIGH_ACCURACY, 2000)
                .setGranularity(Granularity.GRANULARITY_FINE).setMinUpdateIntervalMillis(1000)
                .setMaxUpdateAgeMillis(5000).setWaitForAccurateLocation(true).setMaxUpdateDelayMillis(0).build();
            client.requestLocationUpdates(request, callback, Looper.getMainLooper())
                .addOnSuccessListener(mainExecutor, ignored -> {
                    // Registration may finish after stop/remove; remove that exact old callback again.
                    if (!current(token, session)) removeFused(client, callback);
                })
                .addOnFailureListener(mainExecutor, error -> startGpsFallback(token, session));
            if (!current(token, session)) return;
            final CancellationTokenSource cancellation = new CancellationTokenSource();
            oneShot = cancellation;
            CurrentLocationRequest first = new CurrentLocationRequest.Builder().setPriority(Priority.PRIORITY_HIGH_ACCURACY)
                .setGranularity(Granularity.GRANULARITY_FINE).setMaxUpdateAgeMillis(5000).setDurationMillis(30000).build();
            client.getCurrentLocation(first, cancellation.getToken())
                .addOnSuccessListener(mainExecutor, location -> {
                    if (!current(token, session) || oneShot != cancellation) return;
                    oneShot = null;
                    if (location == null) startGpsFallback(token, session);
                    else accept(location, token, session);
                })
                .addOnFailureListener(mainExecutor, error -> {
                    if (oneShot == cancellation) startGpsFallback(token, session);
                });
        } catch (RuntimeException exception) { startGpsFallback(token, session); }
    }

    private void startGpsFallback(long expected, String session) {
        if (!current(expected, session) || gpsListener != null) return;
        // Invalidate FLP delivery before switching providers within the same session.
        generation++;
        stopFused();
        long token = generation;
        try {
            if (!precise()) { finish("정확한 위치 권한을 허용한 뒤 다시 시작해 주세요."); return; }
            if (!locationEnabled()) { finish("기기의 위치 기능을 켠 뒤 다시 시작해 주세요."); return; }
            if (!locations.isProviderEnabled(LocationManager.GPS_PROVIDER)) {
                finish("GPS 위성 위치를 사용할 수 없어요. 기기의 위치 설정을 확인한 뒤 다시 시작해 주세요."); return;
            }
            gpsListener = new LocationListener() {
                @Override public void onLocationChanged(Location location) { accept(location, token, session); }
                @Override public void onProviderDisabled(String provider) {
                    if (current(token, session) && LocationManager.GPS_PROVIDER.equals(provider)) finish("기기의 GPS 위치 기능이 꺼져 측정을 종료했어요.");
                }
                @Override public void onProviderEnabled(String provider) {}
                @Override public void onStatusChanged(String provider, int status, Bundle extras) {}
            };
            locations.requestLocationUpdates(LocationManager.GPS_PROVIDER, 2000, 0, gpsListener, Looper.getMainLooper());
        } catch (RuntimeException exception) { finish("GPS 위치를 요청하지 못했어요. 정확한 위치 권한과 기기 설정을 확인해 주세요."); }
    }

    private void accept(Location location, long token, String session) {
        if (!current(token, session) || location == null) return;
        try {
            if (store.waitingExpired()) { finish("현재 위치를 찾지 못했어요. 건물 밖에서 다시 시작해 주세요."); return; }
            if (store.limitReached()) { finish("측정 한도에 도달해 종료했어요."); return; }
            boolean waiting = store.waiting();
            store.accept(location);
            if (waiting && !store.waiting()) {
                cancelOneShot();
                getSystemService(NotificationManager.class).notify(NOTIFICATION, notification());
            }
            if (store.limitReached()) finish("측정 한도에 도달해 종료했어요.");
        } catch (RuntimeException exception) { finish("기기에 기록을 보관하지 못해 측정을 종료했어요."); }
    }

    private Notification notification() {
        boolean waiting = store.waiting();
        Intent open = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent content = PendingIntent.getActivity(this, 4201, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        PendingIntent stop = PendingIntent.getService(this, 4202, new Intent(this, TrackingService.class).setAction(STOP)
            .setData(android.net.Uri.parse("crewfit-tracking://stop/" + sessionId)).putExtra("sessionId", sessionId), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        return new NotificationCompat.Builder(this, CHANNEL).setSmallIcon(android.R.drawable.ic_menu_mylocation)
            .setContentTitle(waiting ? "현재 위치 찾는 중" : "CrewFit GPS 측정 중")
            .setContentText(waiting ? "정확한 위치를 찾으면 측정을 시작해요." : "화면이 꺼져 있어도 위치를 수집해요. 완료하면 종료해 주세요.")
            .setContentIntent(content).setOngoing(true).setOnlyAlertOnce(true)
            .addAction(android.R.drawable.ic_media_pause, waiting ? "취소" : "측정 종료", stop).build();
    }

    private void cancelOneShot() {
        CancellationTokenSource cancellation = oneShot; oneShot = null;
        if (cancellation != null) cancellation.cancel();
    }
    private void removeFused(FusedLocationProviderClient client, LocationCallback callback) {
        try { client.removeLocationUpdates(callback); } catch (RuntimeException ignored) {}
    }
    private void stopFused() {
        cancelOneShot();
        if (fused != null && fusedCallback != null) removeFused(fused, fusedCallback);
        fused = null; fusedCallback = null;
    }
    private void cleanup() {
        collecting = false; generation++;
        // Keep task completion callbacks: stale registration success still needs its cleanup.
        handler.removeCallbacks(heartbeat);
        stopFused();
        LocationListener listener = gpsListener; gpsListener = null;
        if (locations != null && listener != null) { try { locations.removeUpdates(listener); } catch (RuntimeException ignored) {} }
        stopForeground(STOP_FOREGROUND_REMOVE);
    }
    private void finish(String message) {
        cleanup();
        try { if (store.owns(sessionId)) store.finish(message); } catch (RuntimeException ignored) { /* Prior atomic checkpoint remains recoverable. */ }
        stopSelf();
    }
    @Override public void onDestroy() {
        cleanup();
        try { if (store.owns(sessionId)) store.finish("측정 서비스가 종료됐어요. 기록을 확인하고 저장해 주세요."); } catch (RuntimeException ignored) {}
        super.onDestroy();
    }
    @Override public IBinder onBind(Intent intent) { return null; }
}
