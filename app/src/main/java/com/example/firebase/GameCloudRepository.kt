package com.example.firebase

import android.content.Context
import android.os.SystemClock
import com.example.R
import com.google.firebase.Firebase
import com.google.firebase.auth.auth
import com.google.firebase.firestore.DocumentSnapshot
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.FirebaseFirestoreException
import com.google.firebase.firestore.FirebaseFirestoreSettings
import com.google.firebase.firestore.PersistentCacheSettings
import com.google.firebase.firestore.Query
import com.google.firebase.firestore.Source
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.tasks.await
import org.json.JSONArray
import java.util.concurrent.atomic.AtomicBoolean

data class CloudBootstrapData(
    val saveJson: String?,
    val settingsJson: String?,
    val totalRuns: Int,
    val bestFloor: Int,
    val victories: Int,
    val totalKills: Int = 0,
    val recentRunsJson: String = "[]",
    val latencyMs: Long = 0L,
    val fromCache: Boolean = false
)

class GameCloudRepository(context: Context) {

    private val db: FirebaseFirestore = FirebaseFirestore.getInstance(
        context.applicationContext.getString(R.string.firestore_database_id)
    ).also { instance ->
        // Configure persistent offline cache (50 MB) for instant cold starts and resilient offline sync.
        runCatching {
            val cacheSettings = PersistentCacheSettings.newBuilder()
                .setSizeBytes(50L * 1024L * 1024L)
                .build()
            instance.firestoreSettings = FirebaseFirestoreSettings.Builder()
                .setLocalCacheSettings(cacheSettings)
                .build()
        }
    }

    // Track doc existence per session so steady-state saves use a single write (no transaction round-trip).
    private val saveExistsKnown = AtomicBoolean(false)
    private val saveExists = AtomicBoolean(false)
    private val settingsExistsKnown = AtomicBoolean(false)
    private val settingsExists = AtomicBoolean(false)

    private fun requireUserId(): String =
        Firebase.auth.currentUser?.uid
            ?: throw IllegalStateException("No authenticated user session")

    private fun saveDocRef(uid: String) =
        db.collection("users").document(uid).collection("gameData").document("save")

    private fun settingsDocRef(uid: String) =
        db.collection("users").document(uid).collection("gameData").document("settings")

    private fun runsColRef(uid: String) =
        db.collection("users").document(uid).collection("runs")

    fun resetSessionHints() {
        saveExistsKnown.set(false)
        saveExists.set(false)
        settingsExistsKnown.set(false)
        settingsExists.set(false)
    }

    /**
     * Fast parallel cache read so the WebView launches instantly without waiting for network I/O.
     */
    suspend fun loadCachedBootstrap(): CloudBootstrapData? = runCatching {
        val uid = requireUserId()
        val start = SystemClock.elapsedRealtime()
        fetchBootstrap(uid, Source.CACHE, start, fromCache = true)
    }.getOrNull()

    /**
     * Parallel server/default refresh fetching save, settings, and recent runs simultaneously.
     */
    suspend fun loadBootstrapData(): Result<CloudBootstrapData> = runCatching {
        val uid = requireUserId()
        val start = SystemClock.elapsedRealtime()
        fetchBootstrap(uid, Source.DEFAULT, start, fromCache = false)
    }.onFailure { err ->
        if (err is CancellationException) throw err
        logFirestoreError(err, OperationType.GET, "users/${Firebase.auth.currentUser?.uid}/gameData")
    }

    private suspend fun fetchBootstrap(
        uid: String,
        source: Source,
        startMs: Long,
        fromCache: Boolean
    ): CloudBootstrapData = coroutineScope {
        val saveDeferred = async { saveDocRef(uid).get(source).await() }
        val settingsDeferred = async { settingsDocRef(uid).get(source).await() }
        val runsDeferred = async {
            runsColRef(uid)
                .orderBy("createdAt", Query.Direction.DESCENDING)
                .limit(30)
                .get(source)
                .await()
        }

        val saveSnap = saveDeferred.await()
        val settingsSnap = settingsDeferred.await()
        val runsSnap = runsDeferred.await()

        // Record authoritative doc existence for fast single-write updates on subsequent saves.
        if (!fromCache || saveSnap.exists()) {
            saveExists.set(saveSnap.exists())
            saveExistsKnown.set(true)
        }
        if (!fromCache || settingsSnap.exists()) {
            settingsExists.set(settingsSnap.exists())
            settingsExistsKnown.set(true)
        }

        val saveJson = if (saveSnap.exists()) {
            saveSnap.toGameSave()?.toGameJson()?.toString()
        } else {
            null
        }
        val settingsJson = if (settingsSnap.exists()) {
            settingsSnap.toObject(GameSettings::class.java)?.toGameJson()?.toString()
        } else {
            null
        }

        val runs = runsSnap.documents.mapNotNull { it.toObject(MissionRun::class.java) }
        val recentJson = JSONArray().apply {
            runs.take(12).forEach { run -> put(run.toSummaryJson()) }
        }.toString()

        CloudBootstrapData(
            saveJson = saveJson,
            settingsJson = settingsJson,
            totalRuns = runs.size,
            bestFloor = runs.maxOfOrNull { it.floorReached } ?: 0,
            victories = runs.count { it.outcome == "victory" },
            totalKills = runs.sumOf { it.kills },
            recentRunsJson = recentJson,
            latencyMs = (SystemClock.elapsedRealtime() - startMs).coerceAtLeast(1L),
            fromCache = fromCache
        )
    }

    /**
     * Single-round-trip save: uses update() when doc existence is known, avoiding transaction reads.
     * Falls back cleanly to create/transaction only if doc state is unknown or deleted remotely.
     */
    suspend fun saveProgress(save: GameSave): Result<Long> = runCatching {
        val uid = requireUserId()
        val ref = saveDocRef(uid)
        val fields = save.toWriteFields()
        val start = SystemClock.elapsedRealtime()
        fastUpsertWithImmutableCreatedAt(
            docRef = ref,
            fields = fields,
            existsKnown = saveExistsKnown,
            existsFlag = saveExists
        )
        (SystemClock.elapsedRealtime() - start).coerceAtLeast(1L)
    }.onFailure { err ->
        if (err is CancellationException) throw err
        logFirestoreError(err, OperationType.WRITE, "users/${Firebase.auth.currentUser?.uid}/gameData/save")
    }

    suspend fun clearProgress(): Result<Long> = runCatching {
        val uid = requireUserId()
        val start = SystemClock.elapsedRealtime()
        saveDocRef(uid).delete().await()
        saveExists.set(false)
        saveExistsKnown.set(true)
        (SystemClock.elapsedRealtime() - start).coerceAtLeast(1L)
    }.onFailure { err ->
        if (err is CancellationException) throw err
        logFirestoreError(err, OperationType.DELETE, "users/${Firebase.auth.currentUser?.uid}/gameData/save")
    }

    suspend fun saveSettings(settings: GameSettings): Result<Long> = runCatching {
        val uid = requireUserId()
        val ref = settingsDocRef(uid)
        val fields = settings.toWriteFields()
        val start = SystemClock.elapsedRealtime()
        fastUpsertWithImmutableCreatedAt(
            docRef = ref,
            fields = fields,
            existsKnown = settingsExistsKnown,
            existsFlag = settingsExists
        )
        (SystemClock.elapsedRealtime() - start).coerceAtLeast(1L)
    }.onFailure { err ->
        if (err is CancellationException) throw err
        logFirestoreError(err, OperationType.WRITE, "users/${Firebase.auth.currentUser?.uid}/gameData/settings")
    }

    private suspend fun fastUpsertWithImmutableCreatedAt(
        docRef: com.google.firebase.firestore.DocumentReference,
        fields: Map<String, Any>,
        existsKnown: AtomicBoolean,
        existsFlag: AtomicBoolean
    ) {
        if (existsKnown.get()) {
            if (existsFlag.get()) {
                try {
                    docRef.update(fields + mapOf("updatedAt" to FieldValue.serverTimestamp())).await()
                    return
                } catch (e: FirebaseFirestoreException) {
                    if (e.code != FirebaseFirestoreException.Code.NOT_FOUND) throw e
                    existsFlag.set(false)
                }
            }
            docRef.set(
                fields + mapOf(
                    "createdAt" to FieldValue.serverTimestamp(),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
            existsFlag.set(true)
            return
        }

        // First-time unknown state: perform one safe transaction to initialize flag + preserve createdAt.
        var existed = false
        db.runTransaction { tx ->
            val snap = tx.get(docRef)
            existed = snap.exists()
            if (!existed) {
                tx.set(
                    docRef,
                    fields + mapOf(
                        "createdAt" to FieldValue.serverTimestamp(),
                        "updatedAt" to FieldValue.serverTimestamp()
                    )
                )
            } else {
                tx.update(docRef, fields + mapOf("updatedAt" to FieldValue.serverTimestamp()))
            }
        }.await()
        existsFlag.set(true)
        existsKnown.set(true)
    }

    suspend fun logMissionRun(run: MissionRun): Result<Pair<String, Long>> = runCatching {
        val uid = requireUserId()
        val start = SystemClock.elapsedRealtime()
        val docRef = runsColRef(uid).document()
        val payload = run.toWriteFields() + mapOf("createdAt" to FieldValue.serverTimestamp())
        docRef.set(payload).await()
        docRef.id to (SystemClock.elapsedRealtime() - start).coerceAtLeast(1L)
    }.onFailure { err ->
        if (err is CancellationException) throw err
        logFirestoreError(err, OperationType.CREATE, "users/${Firebase.auth.currentUser?.uid}/runs")
    }
}

private fun DocumentSnapshot.toGameSave(): GameSave? {
    if (!exists()) return null
    val rawAmmo = (get("ammo") as? List<*>)?.mapNotNull { entry ->
        val map = entry as? Map<*, *> ?: return@mapNotNull null
        AmmoSlot(
            mag = (map["mag"] as? Number)?.toInt() ?: 0,
            res = (map["res"] as? Number)?.toInt() ?: 0
        )
    }.orEmpty()
    val safeAmmo = if (rawAmmo.size == 3) rawAmmo else listOf(AmmoSlot(30, 150), AmmoSlot(40, 200), AmmoSlot(12, 60))
    return GameSave(
        floor = (get("floor") as? Number)?.toInt() ?: 1,
        x = (get("x") as? Number)?.toDouble() ?: 0.0,
        y = (get("y") as? Number)?.toDouble() ?: 0.0,
        z = (get("z") as? Number)?.toDouble() ?: 8.0,
        yaw = (get("yaw") as? Number)?.toDouble() ?: 0.0,
        hp = (get("hp") as? Number)?.toDouble() ?: 100.0,
        inBuilding = getBoolean("inBuilding") ?: true,
        missionActive = getBoolean("missionActive") ?: true,
        curWeaponIndex = (get("curWeaponIndex") as? Number)?.toInt() ?: 0,
        grenades = (get("grenades") as? Number)?.toInt() ?: 3,
        smokes = (get("smokes") as? Number)?.toInt() ?: 2,
        ammo = safeAmmo,
        elapsedSec = (get("elapsedSec") as? Number)?.toDouble() ?: 0.0,
        kills = (get("kills") as? Number)?.toInt() ?: 0,
        headshots = (get("headshots") as? Number)?.toInt() ?: 0,
        shots = (get("shots") as? Number)?.toInt() ?: 0,
        hits = (get("hits") as? Number)?.toInt() ?: 0
    )
}
